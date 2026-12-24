// The window without its frame, over the whole screen, taskbar included.
package main

import (
	"os"
	"path/filepath"
	"unsafe"
)

var (
	getStyle      = user32.NewProc("GetWindowLongPtrW")
	setStyle      = user32.NewProc("SetWindowLongPtrW")
	getPlacement  = user32.NewProc("GetWindowPlacement")
	setPlacement  = user32.NewProc("SetWindowPlacement")
	setWindowPos  = user32.NewProc("SetWindowPos")
	showWindow    = user32.NewProc("ShowWindow")
	postMessage   = user32.NewProc("PostMessageW")
	monitorOf     = user32.NewProc("MonitorFromWindow")
	monitorDetail = user32.NewProc("GetMonitorInfoW")
)

const (
	styleIndex   = ^uintptr(15) // GWL_STYLE, -16
	framed       = 0x00CF0000   // WS_OVERLAPPEDWINDOW
	maximized    = 0x01000000   // WS_MAXIMIZE
	showMaximize = 3
	showMinimize = 6
	frameChanged = 0x0220 // SWP_FRAMECHANGED | SWP_NOOWNERZORDER
	stayPut      = 0x0017 // SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
	closeMessage = 0x0010
	leastWidth   = 1100
	leastHeight  = 700
)

type rect struct{ Left, Top, Right, Bottom int32 }

type placement struct {
	length, flags, show uint32
	min, max            [2]int32
	normal              rect
}

type monitorInfo struct {
	size          uint32
	monitor, work rect
	flags         uint32
}

// screen is only touched on the window's own thread.
type screen struct {
	hwnd uintptr
	memo string // exists while the person prefers a normal window
	full bool
	was  placement
	// least sets the smallest size of the window. Windows holds full screen to it too, so on a
	// smaller screen it has to give way. It puts the frame's resize border back.
	least func(width, height int)
}

func newScreen(hwnd uintptr, dir string) *screen {
	return &screen{hwnd: hwnd, memo: filepath.Join(dir, "windowed")}
}

// open shows the window the way it was last left. A first launch fills the screen.
func (s *screen) open() {
	if _, e := os.Stat(s.memo); e == nil {
		showWindow.Call(s.hwnd, showMaximize)
		return
	}
	s.set(true)
	s.was.show = showMaximize
}

func (s *screen) set(full bool) {
	style, _, _ := getStyle.Call(s.hwnd, styleIndex)
	if !full {
		if !s.full {
			return
		}
		s.full = false
		if s.least != nil {
			s.least(leastWidth, leastHeight)
		}
		setStyle.Call(s.hwnd, styleIndex, style|framed)
		setWindowPos.Call(s.hwnd, 0, 0, 0, 0, 0, frameChanged|stayPut)
		setPlacement.Call(s.hwnd, uintptr(unsafe.Pointer(&s.was)))
		return
	}
	m := monitorInfo{}
	m.size = uint32(unsafe.Sizeof(m))
	near, _, _ := monitorOf.Call(s.hwnd, 2)
	if ok, _, _ := monitorDetail.Call(near, uintptr(unsafe.Pointer(&m))); ok == 0 {
		return
	}
	if !s.full {
		s.was.length = uint32(unsafe.Sizeof(s.was))
		getPlacement.Call(s.hwnd, uintptr(unsafe.Pointer(&s.was)))
	}
	s.full = true
	r := m.monitor
	if s.least != nil {
		s.least(min(leastWidth, int(r.Right-r.Left)), min(leastHeight, int(r.Bottom-r.Top)))
	}
	// Still marked as maximized, Windows would not maximize it again on the way back.
	setStyle.Call(s.hwnd, styleIndex, style&^(framed|maximized))
	setWindowPos.Call(s.hwnd, 0, uintptr(r.Left), uintptr(r.Top), uintptr(r.Right-r.Left), uintptr(r.Bottom-r.Top), frameChanged)
}

// remember keeps the choice for the next launch.
func (s *screen) remember(full bool) {
	if full {
		os.Remove(s.memo)
	} else {
		os.WriteFile(s.memo, nil, 0600)
	}
}

// act answers the page, which has the buttons, and says whether the window will fill the screen.
// The change itself waits until the page's message has been handled.
func (s *screen) act(what string, later func(func())) bool {
	switch what {
	case "full", "window":
		full := what == "full"
		s.remember(full)
		later(func() { s.set(full) })
		return full
	case "borrow", "return": // for one player or reader, not a choice to keep
		full := what == "borrow"
		later(func() { s.set(full) })
		return full
	case "fit": // the screen itself changed
		if s.full {
			later(func() { s.set(true) })
		}
	case "minimize":
		later(func() { showWindow.Call(s.hwnd, showMinimize) })
	case "close":
		later(func() { postMessage.Call(s.hwnd, closeMessage, 0, 0) })
	}
	return s.full
}
