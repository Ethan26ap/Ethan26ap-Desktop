// LedgerSheet desktop launcher: serves the app on this computer and shows it in its own window.
package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"encoding/json"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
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

const desktopScript = `<script>window.ledgerDesktop={isDesktop:true}</script>`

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
	client := http.Client{Timeout: 5 * time.Minute}
	res, err := client.Get(url)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, os.ErrNotExist
	}
	return io.ReadAll(io.LimitReader(res.Body, 200<<20))
}

// update downloads a newer app from GitHub Releases. It takes effect at the next start.
func update(current int) int {
	body, err := get("https://api.github.com/repos/" + repo + "/releases/latest")
	if err != nil {
		return current
	}
	var release struct {
		Tag    string `json:"tag_name"`
		Assets []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if json.Unmarshal(body, &release) != nil || number(release.Tag) <= current {
		return current
	}
	for _, a := range release.Assets {
		if a.Name != "web.zip" {
			continue
		}
		data, err := get(a.URL)
		if err != nil {
			return current
		}
		if _, err := zip.NewReader(bytes.NewReader(data), int64(len(data))); err != nil {
			return current
		}
		tmp := filepath.Join(dataDir(), "web.zip.tmp")
		if os.WriteFile(tmp, data, 0o600) != nil || os.Rename(tmp, filepath.Join(dataDir(), "web.zip")) != nil {
			return current
		}
		os.WriteFile(filepath.Join(dataDir(), "web.version"), []byte(release.Tag), 0o600)
		return number(release.Tag)
	}
	return current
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
	files, current := webFiles()
	go http.Serve(listener, handler(files))
	if repo != "" {
		go func() {
			for {
				current = update(current)
				time.Sleep(time.Hour)
			}
		}()
	}
	// Returns when the window is closed.
	runWindow(filepath.Join(dataDir(), "window"))
}
