package main

import (
	"os"
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

// A real window goes to full screen and comes back the way it was.
func TestFullScreen(t *testing.T) {
	class, _ := windows.UTF16PtrFromString("STATIC")
	hwnd, _, e := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(class)), 0, framed, 60, 50, 700, 500, 0, 0, 0, 0)
	if hwnd == 0 {
		t.Fatal(e)
	}
	defer user32.NewProc("DestroyWindow").Call(hwnd)
	where := func() (r rect) {
		user32.NewProc("GetWindowRect").Call(hwnd, uintptr(unsafe.Pointer(&r)))
		return
	}
	style := func() uintptr { v, _, _ := getStyle.Call(hwnd, styleIndex); return v }
	m := monitorInfo{}
	m.size = uint32(unsafe.Sizeof(m))
	near, _, _ := monitorOf.Call(hwnd, 2)
	monitorDetail.Call(near, uintptr(unsafe.Pointer(&m)))
	now := func(f func()) { f() }

	dir := t.TempDir()
	s := newScreen(hwnd, dir)
	s.open()
	if where() != m.monitor || style()&framed != 0 {
		t.Fatalf("first launch: %v on %v, style %x", where(), m.monitor, style())
	}
	if s.act("window", now) || style()&(framed|maximized) != framed|maximized {
		t.Fatalf("leaving should maximize, style %x", style())
	}
	big := where()
	if _, e := os.Stat(s.memo); e != nil {
		t.Fatal("the choice was not kept")
	}
	if !s.act("borrow", now) || where() != m.monitor {
		t.Fatalf("borrowed: %v on %v", where(), m.monitor)
	}
	if s.act("return", now) || where() != big {
		t.Fatalf("returned to %v, was %v", where(), big)
	}
	showWindow.Call(hwnd, 1)
	small := where()
	s.act("full", now)
	s.act("fit", now)
	s.act("window", now)
	if where() != small || style()&maximized != 0 {
		t.Fatalf("back to %v, was %v", where(), small)
	}
	s.act("full", now)
	if _, e := os.Stat(s.memo); e == nil {
		t.Fatal("still remembered as a window")
	}
}
