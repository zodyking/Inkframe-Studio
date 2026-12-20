// Inkframe Studio desktop shell: unpacks the bundled app + Node runtime, starts the local
// studio service on loopback, and hosts the UI in a native WebView2 window.
package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"

	web "github.com/jchv/go-webview2"
)

//go:embed payload.zip
var payload []byte

func dataDir() string {
	exe, _ := os.Executable()
	d := filepath.Join(filepath.Dir(exe), "InkframeData")
	if os.MkdirAll(d, 0700) == nil {
		if f, e := os.CreateTemp(d, "w"); e == nil {
			f.Close()
			os.Remove(f.Name())
			return d
		}
	}
	d = filepath.Join(os.Getenv("APPDATA"), "Inkframe Studio")
	os.MkdirAll(d, 0700)
	return d
}

func unpack(root string) (string, error) {
	dir := filepath.Join(root, fmt.Sprintf("app-%x", sha256.Sum256(payload))[:16])
	if _, e := os.Stat(filepath.Join(dir, "runtime", "node.exe")); e == nil {
		return dir, nil
	}
	tmp, e := os.MkdirTemp(root, "unpack-")
	if e != nil {
		return "", e
	}
	defer os.RemoveAll(tmp)
	z, e := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if e != nil {
		return "", e
	}
	for _, f := range z.File {
		if !filepath.IsLocal(f.Name) {
			return "", fmt.Errorf("bad package entry")
		}
		p := filepath.Join(tmp, f.Name)
		if f.FileInfo().IsDir() {
			continue
		}
		if e = os.MkdirAll(filepath.Dir(p), 0755); e != nil {
			return "", e
		}
		src, e := f.Open()
		if e != nil {
			return "", e
		}
		dst, e := os.Create(p)
		if e == nil {
			_, e = io.Copy(dst, src)
			dst.Close()
		}
		src.Close()
		if e != nil {
			return "", e
		}
	}
	// remove older app versions
	old, _ := filepath.Glob(filepath.Join(root, "app-*"))
	for _, o := range old {
		os.RemoveAll(o)
	}
	return dir, os.Rename(tmp, dir)
}

func run() error {
	data := dataDir()
	app, e := unpack(data)
	if e != nil {
		return e
	}
	log, _ := os.Create(filepath.Join(data, "startup.log"))
	defer log.Close()
	cmd := exec.Command(filepath.Join(app, "runtime", "node.exe"), "--disable-warning=ExperimentalWarning", filepath.Join(app, "server", "index.mjs"))
	cmd.Dir = app
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	cmd.Env = append(os.Environ(), "INKFRAME_DESKTOP=1", "INKFRAME_HOME="+filepath.Join(data, "Studio"), "NODE_OPTIONS=", "NODE_PATH=")
	cmd.Stderr = log
	stdin, _ := cmd.StdinPipe()
	out, _ := cmd.StdoutPipe()
	if e = cmd.Start(); e != nil {
		return e
	}
	defer func() {
		stdin.Close()
		done := make(chan struct{})
		go func() { cmd.Wait(); close(done) }()
		select {
		case <-done:
		case <-time.After(3 * time.Second):
			cmd.Process.Kill()
		}
	}()
	ready := make(chan string, 1)
	go func() {
		s := bufio.NewScanner(out)
		for s.Scan() {
			line := s.Text()
			fmt.Fprintln(log, line)
			if strings.HasPrefix(line, "INKFRAME_URL ") {
				ready <- strings.TrimPrefix(line, "INKFRAME_URL ")
			}
		}
		close(ready)
	}()
	var url string
	select {
	case url = <-ready:
	case <-time.After(40 * time.Second):
	}
	if url == "" {
		return fmt.Errorf("Inkframe Studio could not start. Details are in %s", filepath.Join(data, "startup.log"))
	}
	w := web.NewWithOptions(web.WebViewOptions{AutoFocus: true, DataPath: filepath.Join(data, "WebView"), WindowOptions: web.WindowOptions{Title: "Inkframe Studio", Width: 1480, Height: 940, Center: true, IconId: 2}})
	if w == nil {
		return fmt.Errorf("Inkframe Studio needs the Microsoft Edge WebView2 Runtime. Install it from microsoft.com/edge/webview2 and open Inkframe Studio again.")
	}
	defer w.Destroy()
	w.SetSize(1100, 700, web.HintMin)
	syscall.NewLazyDLL("user32.dll").NewProc("ShowWindow").Call(uintptr(w.Window()), 3)
	w.Navigate(url)
	w.Run()
	return nil
}

func main() {
	if e := run(); e != nil {
		t, _ := syscall.UTF16PtrFromString("Inkframe Studio")
		m, _ := syscall.UTF16PtrFromString(e.Error())
		syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10)
		os.Exit(1)
	}
}
