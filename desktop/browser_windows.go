// A small browser inside the app's window, for signing in to ChatGPT and OpenRouter. The page draws a
// frame around it and says where it goes. It has a profile of its own, emptied on every start, and
// none of the app's bindings: whatever is open in it can't reach the studio.
package main

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"strings"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2/pkg/edge"
	"golang.org/x/sys/windows"
)

var (
	createWindow = user32.NewProc("CreateWindowExW")
	coTaskFree   = windows.NewLazySystemDLL("ole32.dll").NewProc("CoTaskMemFree")
)

const (
	childStyle = 0x56000000     // WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS | WS_CLIPCHILDREN
	outside    = ^uintptr(9999) // -10000, left of the window
	noActivate = 0x0010         // SWP_NOACTIVATE
	hideNow    = 0x0097         // SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_HIDEWINDOW
	showNow    = 0x0040         // SWP_SHOWWINDOW
)

// browser is only touched on the window's own thread.
type browser struct {
	owner, hwnd uintptr
	data        string
	view        *edge.Chromium
	start       string // the address it was opened with
	at          [4]int // left, top, width and height in the window, in pixels
	open, shown bool
	tell        func(js string)
}

func newBrowser(owner uintptr, data string, tell func(string)) *browser {
	os.RemoveAll(data)
	return &browser{owner: owner, data: data, tell: tell}
}

// visit answers the service's "INKFRAME_BROWSE <base64 address>".
func (b *browser) visit(line string) {
	raw, e := base64.StdEncoding.DecodeString(strings.TrimPrefix(line, "INKFRAME_BROWSE "))
	if e != nil || !strings.HasPrefix(string(raw), "https://") {
		return
	}
	b.start = string(raw)
	b.open = true
	if b.view == nil {
		// WebView2 draws nothing if the window it is made in is hidden at that moment, so it is made off to the side.
		class, _ := syscall.UTF16PtrFromString("STATIC")
		b.hwnd, _, _ = createWindow.Call(0, uintptr(unsafe.Pointer(class)), 0, childStyle, outside, 0, 800, 600, b.owner, 0, 0, 0)
		if b.hwnd == 0 {
			b.say("failed", "")
			return
		}
		v := edge.NewChromium()
		v.DataPath = b.data
		v.NavigationCompletedCallback = func(sender *edge.ICoreWebView2, _ *edge.ICoreWebView2NavigationCompletedEventArgs) {
			if b.open {
				b.say("page", sourceOf(sender))
			}
		}
		if !v.Embed(b.hwnd) {
			b.say("failed", "")
			return
		}
		b.view = v
		b.hide()
	}
	b.view.Navigate(b.start)
	b.place()
}

// act answers the page around it.
func (b *browser) act(what string, at [4]int) {
	switch what {
	case "place":
		b.at = at
		b.place()
	case "start":
		if b.open && b.view != nil {
			b.view.Navigate(b.start)
		}
	case "close":
		b.open = false
		b.at = [4]int{}
		b.place()
		if b.view != nil {
			b.view.Navigate("about:blank")
		}
	}
}

func (b *browser) place() {
	if b.view == nil {
		return
	}
	if !b.open || b.at[2] < 1 || b.at[3] < 1 {
		if b.shown {
			b.hide()
			setFocus.Call(b.owner)
		}
		return
	}
	setWindowPos.Call(b.hwnd, 0, uintptr(b.at[0]), uintptr(b.at[1]), uintptr(b.at[2]), uintptr(b.at[3]), noActivate|showNow)
	b.view.Resize()
	b.view.NotifyParentWindowPositionChanged()
	if !b.shown {
		b.shown = true
		b.view.Show()
		b.view.Focus()
	}
}

func (b *browser) hide() {
	b.shown = false
	b.view.Hide()
	setWindowPos.Call(b.hwnd, 0, 0, 0, 0, 0, hideNow)
}

func (b *browser) say(what, url string) {
	d, _ := json.Marshal(map[string]string{"what": what, "url": url})
	b.tell("dispatchEvent(new CustomEvent('ink-browser',{detail:" + string(d) + "}))")
}

// sourceOf reads the address of the open page, which the library has no method for: get_Source is
// the fifth entry of the ICoreWebView2 interface.
func sourceOf(v *edge.ICoreWebView2) string {
	table := *(**[5]uintptr)(unsafe.Pointer(v))
	var p *uint16
	syscall.SyscallN(table[4], uintptr(unsafe.Pointer(v)), uintptr(unsafe.Pointer(&p)))
	if p == nil {
		return ""
	}
	defer coTaskFree.Call(uintptr(unsafe.Pointer(p)))
	return windows.UTF16PtrToString(p)
}
