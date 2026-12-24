// Inkframe Studio desktop shell: unpacks the bundled app + Node runtime, starts the local
// studio service on loopback, and hosts the UI in a native WebView2 window.
package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	web "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

//go:embed payload.zip
var payload []byte

// Machine-local runtime: unpacked app, WebView profile, DPAPI-protected device key, logs.
func stateDir() string {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base, _ = os.UserCacheDir()
	}
	d := filepath.Join(base, "InkFrame Studio")
	os.MkdirAll(d, 0700)
	return d
}

// Projects live in Documents\InkFrame Studio (follows a redirected or OneDrive Documents folder).
func projectsDir() string {
	docs, e := windows.KnownFolderPath(windows.FOLDERID_Documents, windows.KF_FLAG_CREATE)
	if e != nil || docs == "" {
		home, _ := os.UserHomeDir()
		docs = filepath.Join(home, "Documents")
	}
	d := filepath.Join(docs, "InkFrame Studio")
	os.MkdirAll(d, 0700)
	return d
}

// Older builds kept a plain-text library in InkframeData next to the exe (or %APPDATA%).
// The studio service moves it into the encrypted vault and deletes the Studio folder.
func legacyRoots() []string {
	exe, _ := os.Executable()
	home, _ := os.UserHomeDir()
	c := []string{filepath.Join(filepath.Dir(exe), "InkframeData")}
	if home != "" {
		c = append(c, filepath.Join(home, "Downloads", "InkframeData"), filepath.Join(home, "Desktop", "InkframeData"))
	}
	if a := os.Getenv("APPDATA"); a != "" {
		c = append(c, filepath.Join(a, "Inkframe Studio"))
	}
	seen, out := map[string]bool{}, []string{}
	for _, d := range c {
		k := strings.ToLower(filepath.Clean(d))
		if seen[k] {
			continue
		}
		seen[k] = true
		if _, e := os.Stat(filepath.Join(d, "Studio", "studio.db")); e == nil {
			out = append(out, d)
		}
	}
	return out
}

func dpapi(in []byte, protect bool) ([]byte, error) {
	if len(in) == 0 {
		return nil, fmt.Errorf("empty key")
	}
	blob, out := windows.DataBlob{Size: uint32(len(in)), Data: &in[0]}, windows.DataBlob{}
	var e error
	if protect {
		e = windows.CryptProtectData(&blob, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out)
	} else {
		e = windows.CryptUnprotectData(&blob, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out)
	}
	if e != nil {
		return nil, e
	}
	defer windows.LocalFree(windows.Handle(unsafe.Pointer(out.Data)))
	return append([]byte(nil), unsafe.Slice(out.Data, out.Size)...), nil
}

// The device key unlocks the vault's data key; DPAPI ties it to this Windows account.
func deviceKey(dir string) (string, error) {
	f := filepath.Join(dir, "device.key")
	if b, e := os.ReadFile(f); e == nil {
		k, e := dpapi(b, false)
		if e != nil || len(k) != 32 {
			return "", fmt.Errorf("InkFrame Studio could not unlock its library for this Windows account.")
		}
		return hex.EncodeToString(k), nil
	}
	k := make([]byte, 32)
	if _, e := rand.Read(k); e != nil {
		return "", e
	}
	p, e := dpapi(k, true)
	if e != nil {
		return "", e
	}
	if e = os.WriteFile(f, p, 0600); e != nil {
		return "", e
	}
	return hex.EncodeToString(k), nil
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

// opened: a file to make once the window is open, when an update started this copy. failed: a version that did not open.
func run(u *update, opened, failed string) error {
	data := stateDir()
	projects := projectsDir()
	legacy := legacyRoots()
	if _, e := os.Stat(filepath.Join(data, "WebView")); e != nil {
		for _, l := range legacy {
			if os.Rename(filepath.Join(l, "WebView"), filepath.Join(data, "WebView")) == nil {
				break
			}
		}
	}
	key, e := deviceKey(data)
	if e != nil {
		return e
	}
	app, e := unpack(data)
	if e != nil {
		return e
	}
	studios := make([]string, len(legacy))
	for i, l := range legacy {
		studios[i] = filepath.Join(l, "Studio")
	}
	log, _ := os.Create(filepath.Join(data, "startup.log"))
	defer log.Close()
	cmd := exec.Command(filepath.Join(app, "runtime", "node.exe"), "--disable-warning=ExperimentalWarning", filepath.Join(app, "server", "index.mjs"))
	cmd.Dir = app
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	cmd.Env = append(os.Environ(), "INKFRAME_DESKTOP=1", "INKFRAME_GUARD=1", "INKFRAME_BROWSER=1", "INKFRAME_UPDATER=1", "INKFRAME_UPDATED="+opened, "INKFRAME_UPDATE_FAILED="+failed, "INKFRAME_HOME="+projects, "INKFRAME_STATE="+data, "INKFRAME_KEY="+key, "INKFRAME_LEGACY="+strings.Join(studios, string(os.PathListSeparator)), "NODE_OPTIONS=", "NODE_PATH=")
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
	var window atomic.Uintptr
	restart := make(chan struct{}, 1)
	visits := make(chan string, 4)
	go func() {
		s := bufio.NewScanner(out)
		for s.Scan() {
			line := s.Text()
			if strings.HasPrefix(line, "INKFRAME_GUARD ") {
				go answerGuard(line, window.Load(), stdin)
				continue
			}
			if strings.HasPrefix(line, "INKFRAME_UPDATE ") {
				go u.answer(line, stdin)
				continue
			}
			if strings.HasPrefix(line, "INKFRAME_BROWSE ") {
				select {
				case visits <- line:
				default:
				}
				continue
			}
			if line == "INKFRAME_RESTART" && u.swapped() {
				select {
				case restart <- struct{}{}:
				default:
				}
				continue
			}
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
	case <-time.After(180 * time.Second):
	}
	if url == "" {
		return fmt.Errorf("Inkframe Studio could not start. Details are in %s", filepath.Join(data, "startup.log"))
	}
	// Old folders whose library has been moved into the vault only hold caches now.
	for _, l := range legacy {
		if _, e := os.Stat(filepath.Join(l, "Studio")); os.IsNotExist(e) {
			os.RemoveAll(l)
		}
	}
	// Pictures shown by older builds are still in the browser's cache, deleted ones too.
	for _, c := range []string{"Cache", "blob_storage"} {
		os.RemoveAll(filepath.Join(data, "WebView", "EBWebView", "Default", c))
	}
	// Paint the launch screen's color from the first frame instead of a white flash (AARRGGBB).
	os.Setenv("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF171A1B")
	// Let the launch chime sound before the first click.
	os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", strings.TrimSpace(os.Getenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS")+" --autoplay-policy=no-user-gesture-required"))
	w := web.NewWithOptions(web.WebViewOptions{AutoFocus: true, DataPath: filepath.Join(data, "WebView"), WindowOptions: web.WindowOptions{Title: "Inkframe Studio", Width: 1480, Height: 940, Center: true, IconId: 2}})
	if w == nil {
		return fmt.Errorf("Inkframe Studio needs the Microsoft Edge WebView2 Runtime. Install it from microsoft.com/edge/webview2 and open Inkframe Studio again.")
	}
	defer w.Destroy()
	window.Store(uintptr(w.Window()))
	w.SetSize(leastWidth, leastHeight, web.HintMin)
	view := newScreen(uintptr(w.Window()))
	os.Remove(filepath.Join(data, "windowed")) // versions before 1.75 kept a choice here
	view.least = func(width, height int) { w.SetSize(width, height, web.HintMin) }
	view.open()
	w.Bind("inkWindow", func(what string) bool { return view.act(what, w.Dispatch) })
	inside := newBrowser(uintptr(w.Window()), filepath.Join(data, "SignIn"), w.Eval)
	w.Bind("inkBrowser", func(what string, x, y, width, height int) {
		w.Dispatch(func() { inside.act(what, [4]int{x, y, width, height}) })
	})
	go func() {
		for line := range visits {
			w.Dispatch(func() {
				inside.visit(line)
				w.Dispatch(func() {}) // opening it the first time can swallow the call for other waiting work
			})
		}
	}()
	w.Navigate(url)
	if opened != "" {
		os.WriteFile(opened, nil, 0600)
	}
	go func() {
		// The copy this one replaced is still closing.
		for i := 0; i < 30 && !u.swapped(); i++ {
			u.tidy()
			if notThere(oldName(u.exe, 0)) {
				break
			}
			time.Sleep(time.Second)
		}
	}()
	go func() {
		<-restart
		u.restart = true
		w.Dispatch(w.Terminate)
	}()
	w.Run()
	return nil
}

func main() {
	exe, _ := os.Executable()
	ready, failed := "", ""
	switch a := os.Args[1:]; {
	case len(a) == 5 && a[0] == "--watch-update":
		watchUpdate(exe, a[1], a[2], a[3], a[4])
		return
	case len(a) == 2 && a[0] == "--updated":
		ready = a[1]
	case len(a) == 2 && a[0] == "--update-failed":
		failed = a[1]
	}
	u := &update{exe: exe}
	e := run(u, ready, failed)
	if e == nil && u.restart {
		e = u.handOver(stateDir())
	}
	if e != nil {
		// Right after an update nobody is told here: the previous version comes back and says so.
		if ready == "" {
			t, _ := syscall.UTF16PtrFromString("Inkframe Studio")
			m, _ := syscall.UTF16PtrFromString(e.Error())
			syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10)
		}
		os.Exit(1)
	}
}
