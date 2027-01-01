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
	googleAuthMu      sync.Mutex
	googleAuthResults = make(map[string]googleAuthEntry)
)

type googleAuthEntry struct {
	Status      string    `json:"status"`
	IDToken     string    `json:"idToken,omitempty"`
	AccessToken string    `json:"accessToken,omitempty"`
	Error       string    `json:"error,omitempty"`
	ExpiresAt   time.Time `json:"-"`
}

const googleAuthCallbackHTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Returning to UG Online Produce Store</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#FAFBF9;color:#1C0E05;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="max-width:420px;background:#fff;border:1px solid #DCE5DF;border-radius:16px;padding:28px;text-align:center;">
    <h1 id="title" style="font-size:18px;margin:0 0 8px;color:#184C35;">Completing Google Sign-In...</h1>
    <p id="msg" style="font-size:14px;color:#475569;margin:0;">Please wait a moment.</p>
  </div>
  <script>
    (async () => {
      const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
      const params = new URLSearchParams(rawHash);
      try { history.replaceState(null, '', '/google-auth-callback'); } catch {}
      const state = params.get('state') || '';
      const idToken = params.get('id_token') || '';
      const accessToken = params.get('access_token') || '';
      const error = params.get('error') || '';
      const titleEl = document.getElementById('title');
      const msgEl = document.getElementById('msg');
      if (!state) {
        titleEl.textContent = 'Sign-In Session Missing';
        msgEl.textContent = 'You can close this tab and try again in the desktop app.';
        return;
      }
      try {
        const res = await fetch('/google-auth-complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, idToken, accessToken, error }),
        });
        if (!res.ok) throw new Error('Could not deliver sign-in token');
        if (error) {
          titleEl.textContent = 'Sign-In Cancelled';
          msgEl.textContent = 'You can close this browser tab and return to UG Online Produce Store.';
        } else {
          titleEl.textContent = 'Google Sign-In Complete';
          msgEl.textContent = 'You can close this browser tab and return to UG Online Produce Store.';
          try { window.close(); } catch {}
        }
      } catch {
        titleEl.textContent = 'Could Not Return to App';
        msgEl.textContent = 'Please close this tab and try signing in again inside the desktop app.';
      }
    })();
  </script>
</body>
</html>`

func isValidAuthState(s string) bool {
	if len(s) < 16 || len(s) > 128 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		isAlphaNum := (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
		if !isAlphaNum && c != '-' && c != '_' {
			return false
		}
	}
	return true
}

func pruneExpiredAuthLocked(now time.Time) {
	for k, v := range googleAuthResults {
		if now.After(v.ExpiresAt) {
			delete(googleAuthResults, k)
		}
	}
}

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
		case r.URL.Path == "/google-auth-callback":
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write([]byte(googleAuthCallbackHTML))
		case r.URL.Path == "/google-auth-complete":
			w.Header().Set("Content-Type", "application/json")
			if r.Method != http.MethodPost {
				w.WriteHeader(http.StatusMethodNotAllowed)
				w.Write([]byte(`{"error":"Method not allowed"}`))
				return
			}
			body, err := io.ReadAll(io.LimitReader(r.Body, 32*1024))
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				w.Write([]byte(`{"error":"Invalid request body"}`))
				return
			}
			var payload struct {
				State       string `json:"state"`
				IDToken     string `json:"idToken"`
				AccessToken string `json:"accessToken"`
				Error       string `json:"error"`
			}
			if err := json.Unmarshal(body, &payload); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				w.Write([]byte(`{"error":"Invalid JSON"}`))
				return
			}
			payload.State = strings.TrimSpace(payload.State)
			payload.IDToken = strings.TrimSpace(payload.IDToken)
			payload.AccessToken = strings.TrimSpace(payload.AccessToken)
			payload.Error = strings.TrimSpace(payload.Error)
			if !isValidAuthState(payload.State) || (payload.Error == "" && payload.IDToken == "" && payload.AccessToken == "") {
				w.WriteHeader(http.StatusBadRequest)
				w.Write([]byte(`{"error":"Invalid sign-in callback payload"}`))
				return
			}
			now := time.Now()
			googleAuthMu.Lock()
			pruneExpiredAuthLocked(now)
			if len(googleAuthResults) >= 20 {
				for k := range googleAuthResults {
					delete(googleAuthResults, k)
					break
				}
			}
			status := "complete"
			if payload.Error != "" {
				status = "error"
			}
			googleAuthResults[payload.State] = googleAuthEntry{
				Status:      status,
				IDToken:     payload.IDToken,
				AccessToken: payload.AccessToken,
				Error:       payload.Error,
				ExpiresAt:   now.Add(2 * time.Minute),
			}
			googleAuthMu.Unlock()
			if payload.Error == "" {
				go focusWindow()
			}
			w.Write([]byte(`{"ok":true}`))
		case r.URL.Path == "/google-auth-poll":
			w.Header().Set("Content-Type", "application/json")
			if r.Method != http.MethodGet {
				w.WriteHeader(http.StatusMethodNotAllowed)
				w.Write([]byte(`{"error":"Method not allowed"}`))
				return
			}
			state := strings.TrimSpace(r.URL.Query().Get("state"))
			if !isValidAuthState(state) {
				w.WriteHeader(http.StatusBadRequest)
				w.Write([]byte(`{"error":"Invalid state"}`))
				return
			}
			googleAuthMu.Lock()
			pruneExpiredAuthLocked(time.Now())
			entry, ok := googleAuthResults[state]
			if ok {
				delete(googleAuthResults, state)
			}
			googleAuthMu.Unlock()
			if !ok {
				w.Write([]byte(`{"status":"pending"}`))
				return
			}
			json.NewEncoder(w).Encode(entry)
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
