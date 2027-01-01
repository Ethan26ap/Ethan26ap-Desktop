// UG Online Produce Store desktop launcher: serves the app on this computer and shows it in its own window.
package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed web.zip
var builtIn []byte

// Set at build time.
var version = "0"
var repo = ""

// Never change the port: saved logins and offline data belong to this exact address.
const address = "127.0.0.1:47615"
const appURL = "http://localhost:47615/"

const desktopScript = `<script>window.ledgerDesktop=Object.assign(window.ledgerDesktop||{},{isDesktop:true})</script>`

// UpdateStatus is reported to the web app over the shared update interface.
type UpdateStatus struct {
	State   string `json:"state"`
	Message string `json:"message,omitempty"`
	Version string `json:"version,omitempty"`
}

const maxUpdateBytes = 200 << 20

var (
	updateMu          sync.Mutex
	bootVersion       atomic.Int64
	currentVersion    atomic.Int64
	restartRequested  atomic.Bool
	serverListener    net.Listener
	closeListenerOnce sync.Once
)

func releasePort() {
	closeListenerOnce.Do(func() {
		if serverListener != nil {
			_ = serverListener.Close()
		}
	})
}

func dataDir() string {
	base, err := os.UserCacheDir() // %LOCALAPPDATA% on Windows
	if err != nil {
		base = os.TempDir()
	}
	dir := filepath.Join(base, "LedgerSheet")
	os.MkdirAll(dir, 0o700)
	return dir
}

func number(s string) int {
	n, _ := strconv.Atoi(strings.TrimPrefix(strings.TrimSpace(s), "v"))
	return n
}

// webFiles picks the newest copy of the app: a downloaded update, else the built-in one.
func webFiles() (fs.FS, int) {
	saved, _ := os.ReadFile(filepath.Join(dataDir(), "web.version"))
	if n := number(string(saved)); n > number(version) {
		if data, err := os.ReadFile(filepath.Join(dataDir(), "web.zip")); err == nil {
			if z, err := zip.NewReader(bytes.NewReader(data), int64(len(data))); err == nil {
				if _, err := fs.Stat(z, "index.html"); err == nil {
					return z, n
				}
			}
		}
	}
	z, err := zip.NewReader(bytes.NewReader(builtIn), int64(len(builtIn)))
	if err != nil {
		panic(err)
	}
	return z, number(version)
}

func get(url string) ([]byte, error) {
	if !strings.HasPrefix(strings.ToLower(url), "https://") {
		return nil, errors.New("Update download must use HTTPS.")
	}
	client := http.Client{
		Timeout: 5 * time.Minute,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if !strings.EqualFold(req.URL.Scheme, "https") {
				return errors.New("Update redirect downgraded from HTTPS.")
			}
			if len(via) >= 10 {
				return errors.New("Too many redirects while downloading update.")
			}
			return nil
		},
	}
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "UG Online Produce Store")
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Server returned HTTP %d.", res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, maxUpdateBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxUpdateBytes {
		return nil, errors.New("Downloaded update is too large.")
	}
	if res.ContentLength > 0 && int64(len(data)) != res.ContentLength {
		return nil, errors.New("Download was incomplete. Please try again.")
	}
	return data, nil
}

func writeFileAtomic(dest string, data []byte) error {
	tmp := dest + ".tmp"
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		_ = f.Close()
		_ = os.Remove(tmp)
		return err
	}
	if err := f.Sync(); err != nil {
		_ = f.Close()
		_ = os.Remove(tmp)
		return err
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}

// validateWebZip verifies the archive is complete, readable, and contains a non-empty index.html.
func validateWebZip(data []byte) error {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return errors.New("Downloaded web.zip is invalid or incomplete.")
	}
	info, err := fs.Stat(z, "index.html")
	if err != nil || info.IsDir() || info.Size() <= 0 {
		return errors.New("Downloaded web.zip does not contain a valid index.html.")
	}
	f, err := z.Open("index.html")
	if err != nil {
		return errors.New("Could not read index.html inside web.zip.")
	}
	defer f.Close()
	content, err := io.ReadAll(io.LimitReader(f, 5<<20))
	if err != nil || len(content) == 0 {
		return errors.New("index.html inside web.zip is empty or corrupted.")
	}
	return nil
}

// performUpdate downloads and verifies a newer app from GitHub Releases over HTTPS.
// Returns (newVersion, didInstall, releaseTag, error).
func performUpdate(current int, emit func(UpdateStatus)) (int, bool, string, error) {
	isManual := emit != nil
	if emit == nil {
		emit = func(UpdateStatus) {}
	}
	updateMu.Lock()
	defer updateMu.Unlock()

	if loaded := int(currentVersion.Load()); loaded > current {
		current = loaded
	}
	cleanRepo := strings.TrimSpace(repo)
	if cleanRepo == "" {
		return current, false, "", errors.New("Update repository is not configured in this build.")
	}

	emit(UpdateStatus{State: "downloading", Message: "Checking latest GitHub release..."})
	body, err := get("https://api.github.com/repos/" + cleanRepo + "/releases/latest")
	if err != nil {
		return current, false, "", fmt.Errorf("Could not check for updates: %w", err)
	}
	var release struct {
		Tag    string `json:"tag_name"`
		Assets []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if err := json.Unmarshal(body, &release); err != nil {
		return current, false, "", errors.New("Could not read release information from GitHub.")
	}
	latest := number(release.Tag)
	if latest <= 0 {
		return current, false, release.Tag, errors.New("Latest release tag is invalid.")
	}
	if latest <= current {
		if isManual && current > int(bootVersion.Load()) {
			if data, err := os.ReadFile(filepath.Join(dataDir(), "web.zip")); err == nil && validateWebZip(data) == nil {
				return current, true, release.Tag, nil
			}
		}
		emit(UpdateStatus{State: "up-to-date", Message: "You already have the latest version.", Version: release.Tag})
		return current, false, release.Tag, nil
	}
	for _, a := range release.Assets {
		if a.Name != "web.zip" {
			continue
		}
		if !strings.HasPrefix(strings.ToLower(a.URL), "https://") {
			return current, false, release.Tag, errors.New("Update download URL must use HTTPS.")
		}
		emit(UpdateStatus{State: "downloading", Message: "Downloading " + release.Tag + "...", Version: release.Tag})
		data, err := get(a.URL)
		if err != nil {
			return current, false, release.Tag, fmt.Errorf("Could not download web.zip: %w", err)
		}
		if err := validateWebZip(data); err != nil {
			return current, false, release.Tag, err
		}
		dir := dataDir()
		if err := writeFileAtomic(filepath.Join(dir, "web.zip"), data); err != nil {
			return current, false, release.Tag, fmt.Errorf("Could not save update: %w", err)
		}
		if err := writeFileAtomic(filepath.Join(dir, "web.version"), []byte(release.Tag)); err != nil {
			return current, false, release.Tag, fmt.Errorf("Could not save update version: %w", err)
		}
		currentVersion.Store(int64(latest))
		return latest, true, release.Tag, nil
	}
	return current, false, release.Tag, errors.New("Latest release does not contain web.zip.")
}

// update downloads a newer app from GitHub Releases. It takes effect at the next start.
func update(current int) int {
	next, _, _, _ := performUpdate(current, nil)
	return next
}

func handler(files fs.FS) http.Handler {
	static := http.FileServer(http.FS(files))
	index, _ := fs.ReadFile(files, "index.html")
	index = bytes.Replace(index, []byte("<head>"), []byte("<head>"+desktopScript), 1)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		switch {
		case strings.HasPrefix(r.URL.Path, "/api/"):
			w.Header().Set("Content-Type", "application/json")
			if r.URL.Path == "/api/whatsapp/send-salary" {
				// The app then offers ready-to-send wa.me links.
				w.Write([]byte(`{"configured":false,"sent":0,"failed":0,"results":[]}`))
				return
			}
			w.WriteHeader(http.StatusServiceUnavailable)
			w.Write([]byte(`{"error":"This feature is not available in the lite desktop app. Please use the online app."}`))
		default:
			name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
			if info, err := fs.Stat(files, name); name != "" && name != "index.html" && err == nil && !info.IsDir() {
				static.ServeHTTP(w, r)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write(index)
		}
	})
}

func main() {
	listener, err := net.Listen("tcp", address)
	if err != nil {
		// Already running: just open another window.
		if res, e := http.Get(appURL); e == nil {
			page, _ := io.ReadAll(res.Body)
			res.Body.Close()
			if strings.Contains(string(page), "ledgerDesktop") {
				focusWindow()
				return
			}
		}
		showError("Another program is using port 47615. Close it and try again.")
		return
	}
	serverListener = listener
	files, current := webFiles()
	bootVersion.Store(int64(current))
	currentVersion.Store(int64(current))
	go http.Serve(listener, handler(files))
	if repo != "" {
		go func() {
			for {
				current = update(current)
				time.Sleep(time.Hour)
			}
		}()
	}
	// Returns when the window is closed or terminated for an update restart.
	runWindow(filepath.Join(dataDir(), "window"))
	// Ensure port 47615 is fully released before launching the updated copy.
	releasePort()
	if restartRequested.Load() {
		exe, err := os.Executable()
		if err != nil || exec.Command(exe).Start() != nil {
			showError("The update was saved, but UG Online Produce Store could not restart automatically. Please open UG Online Produce Store again.")
		}
	}
}
