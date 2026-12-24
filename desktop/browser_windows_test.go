package main

import (
	"encoding/base64"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// A page opens inside a real window, is really drawn where it was asked to be, and goes away again.
func TestBrowser(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	windows.NewLazySystemDLL("ole32.dll").NewProc("CoInitializeEx").Call(0, 2)
	class, _ := windows.UTF16PtrFromString("STATIC")
	owner, _, e := createWindow.Call(8, uintptr(unsafe.Pointer(class)), 0, 0x90000000, 40, 40, 900, 640, 0, 0, 0, 0) // topmost, WS_POPUP | WS_VISIBLE
	if owner == 0 {
		t.Fatal(e)
	}
	defer user32.NewProc("DestroyWindow").Call(owner)
	pump := func(until func() bool) bool {
		var msg [12]uintptr
		for end := time.Now().Add(30 * time.Second); time.Now().Before(end); time.Sleep(5 * time.Millisecond) {
			for {
				if got, _, _ := user32.NewProc("PeekMessageW").Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0, 1); got == 0 {
					break
				}
				user32.NewProc("TranslateMessage").Call(uintptr(unsafe.Pointer(&msg)))
				user32.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&msg)))
			}
			if until() {
				return true
			}
		}
		return false
	}
	screen, _, _ := user32.NewProc("GetDC").Call(0)
	pixel := func(x, y int) uintptr {
		c, _, _ := windows.NewLazySystemDLL("gdi32.dll").NewProc("GetPixel").Call(screen, uintptr(x), uintptr(y))
		return c
	}
	painted := time.Now().Add(time.Second)
	pump(func() bool { return time.Now().After(painted) })
	empty := pixel(150, 590)
	t.Logf("empty is %x", empty)
	data, _ := os.MkdirTemp("", "ink-browser-") // Edge still holds it when the test ends
	var said []string
	os.Setenv("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF123456")
	b := newBrowser(owner, data, func(js string) { said = append(said, js) })
	send := func(url string) { b.visit("INKFRAME_BROWSE " + base64.StdEncoding.EncodeToString([]byte(url))) }
	send("http://example.com")
	if b.open {
		t.Fatal("only https pages may open")
	}
	b.act("place", [4]int{100, 80, 600, 480})
	send("https://localhost:1/nobody-home") // Edge's own error page does for this
	if !pump(func() bool { return len(said) > 0 }) || !strings.Contains(said[0], "nobody-home") {
		t.Fatalf("told: %v", said)
	}
	var r rect
	user32.NewProc("GetWindowRect").Call(b.hwnd, uintptr(unsafe.Pointer(&r)))
	if r != (rect{140, 120, 740, 600}) {
		t.Fatalf("at %v", r)
	}
	if !pump(func() bool { return pixel(150, 590) != empty && pixel(730, 130) != empty }) {
		t.Fatalf("nothing is drawn: %x, empty is %x", pixel(150, 590), empty)
	}
	t.Logf("drawn: %x", pixel(150, 590))
	b.act("close", [4]int{})
	if !pump(func() bool { return pixel(150, 590) == empty }) {
		t.Fatalf("still there after closing: %x", pixel(150, 590))
	}
	send("https://localhost:1/again")
	b.act("place", [4]int{100, 80, 600, 480})
	if !pump(func() bool { return pixel(150, 590) != empty }) {
		t.Fatal("nothing the second time")
	}
}
