package main

import (
	"os/exec"
	"strings"
	"syscall"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
)

var user32 = syscall.NewLazyDLL("user32.dll")

func wide(s string) uintptr {
	p, _ := syscall.UTF16PtrFromString(s)
	return uintptr(unsafe.Pointer(p))
}

func showError(message string) {
	user32.NewProc("MessageBoxW").Call(0, wide(message), wide("LedgerSheet"), 0x10)
}

// focusWindow brings an already running LedgerSheet to the front.
func focusWindow() {
	if hwnd, _, _ := user32.NewProc("FindWindowW").Call(wide("webview"), wide("LedgerSheet")); hwnd != 0 {
		user32.NewProc("ShowWindow").Call(hwnd, 9) // restore
		user32.NewProc("SetForegroundWindow").Call(hwnd)
	}
}

// Links to other sites open in the normal browser; sign-in popups stay with the app.
const linkScript = `(() => {
  const external = (url) => {
    try {
      const u = new URL(url, location.href);
      if (u.hostname === 'accounts.google.com' || u.hostname.endsWith('.firebaseapp.com')) return null;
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

func runWindow(profile string) {
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		DataPath:  profile,
		AutoFocus: true,
		WindowOptions: webview2.WindowOptions{
			Title: "LedgerSheet", Width: 1280, Height: 800, Center: true, IconId: 2,
		},
	})
	if w == nil {
		showError("LedgerSheet needs the Microsoft Edge WebView2 Runtime. Install it from developer.microsoft.com/microsoft-edge/webview2 and try again.")
		return
	}
	defer w.Destroy()
	w.Bind("ledgerOpen", func(url string) {
		for _, scheme := range []string{"https:", "mailto:", "tel:"} {
			if strings.HasPrefix(url, scheme) {
				exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
				return
			}
		}
	})
	w.Init(linkScript)
	w.Navigate(appURL)
	w.Run()
}
