package main

import (
	"encoding/json"
	"os/exec"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
)

var user32 = syscall.NewLazyDLL("user32.dll")

func wide(s string) uintptr {
	p, _ := syscall.UTF16PtrFromString(s)
	return uintptr(unsafe.Pointer(p))
}

func showError(message string) {
	user32.NewProc("MessageBoxW").Call(0, wide(message), wide("UG Online Produce Store"), 0x10)
}

// focusWindow brings an already running UG Online Produce Store to the front.
func focusWindow() {
	if hwnd, _, _ := user32.NewProc("FindWindowW").Call(wide("webview"), wide("UG Online Produce Store")); hwnd != 0 {
		user32.NewProc("ShowWindow").Call(hwnd, 9) // restore
		user32.NewProc("SetForegroundWindow").Call(hwnd)
	}
}

// Links to other sites open in the normal browser; sign-in popups stay with the app.
const linkScript = `(() => {
  const external = (url) => {
    try {
      const u = new URL(url, location.href);
      if (u.protocol === 'about:' || u.hostname === 'accounts.google.com' || u.hostname.endsWith('.google.com') || u.hostname.endsWith('.firebaseapp.com') || u.hostname.endsWith('.web.app')) return null;
      if (u.protocol === 'mailto:' || u.protocol === 'tel:' || (u.protocol === 'https:' && u.origin !== location.origin)) return u.href;
    } catch {}
    return null;
  };
  const nativeOpen = window.open.bind(window);
  window.open = (url, ...rest) => {
    const link = url && external(url);
    if (!link) return nativeOpen(url, ...rest);
    window.ledgerOpen(link);
    return null;
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    const link = a && external(a.href);
    if (link) { e.preventDefault(); window.ledgerOpen(link); }
  }, true);
})();`

const updateBridgeScript = `(() => {
  window.__ledgerOnUpdateStatus = (status) => {
    try {
      window.__ledgerUpdateStatus = status;
      window.dispatchEvent(new CustomEvent('ledgerUpdateStatus', { detail: status }));
    } catch {}
  };
  window.ledgerDesktop = Object.assign(window.ledgerDesktop || { isDesktop: true }, {
    updateNow: () => window.ledgerUpdateNow(),
    openExternal: (url) => window.ledgerOpen(url),
  });
})();`

func runWindow(profile string) {
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		DataPath:  profile,
		AutoFocus: true,
		WindowOptions: webview2.WindowOptions{
			Title: "UG Online Produce Store", Width: 1280, Height: 800, Center: true, IconId: 2,
		},
	})
	if w == nil {
		showError("UG Online Produce Store needs the Microsoft Edge WebView2 Runtime. Install it from developer.microsoft.com/microsoft-edge/webview2 and try again.")
		return
	}
	defer w.Destroy()

	var windowClosed atomic.Bool
	var manualUpdating atomic.Bool
	emitStatus := func(st UpdateStatus) {
		if windowClosed.Load() {
			return
		}
		payload, err := json.Marshal(st)
		if err != nil {
			return
		}
		js := "window.__ledgerOnUpdateStatus && window.__ledgerOnUpdateStatus(" + string(payload) + ");"
		w.Dispatch(func() {
			if !windowClosed.Load() {
				w.Eval(js)
			}
		})
	}

	w.Bind("ledgerOpen", func(url string) {
		for _, scheme := range []string{"https:", "mailto:", "tel:"} {
			if strings.HasPrefix(url, scheme) {
				exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
				return
			}
		}
	})
	w.Bind("ledgerUpdateNow", func() {
		if !manualUpdating.CompareAndSwap(false, true) {
			return
		}
		go func() {
			defer manualUpdating.Store(false)
			_, installed, tag, err := performUpdate(int(currentVersion.Load()), emitStatus)
			if err != nil {
				emitStatus(UpdateStatus{State: "failed", Message: err.Error(), Version: tag})
				return
			}
			if !installed {
				return
			}
			emitStatus(UpdateStatus{State: "installing", Message: "Installing " + tag + " and restarting...", Version: tag})
			time.Sleep(400 * time.Millisecond)
			if windowClosed.Load() {
				return
			}
			restartRequested.Store(true)
			w.Dispatch(func() {
				if windowClosed.Load() {
					return
				}
				releasePort()
				w.Terminate()
			})
		}()
	})
	w.Init(linkScript)
	w.Init(updateBridgeScript)
	w.Navigate(appURL)
	w.Run()
	windowClosed.Store(true)
}
