// Puts a downloaded version in place of the exe that is running, under the name and in the folder it
// already has, then restarts into it. Windows lets a running exe be renamed but not overwritten, so
// the old one steps aside as "<name>.old" and is deleted once the new one has opened. If the new one
// does not open, the old one takes its place back.
package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/windows"
)

// As Windows gave it to us. run() adds settings of its own, which the next copy must not inherit.
var startEnv = os.Environ()

var (
	errFolder  = errors.New("folder")
	errSpace   = errors.New("space")
	errChanged = errors.New("changed")
	errBusy    = errors.New("busy")
)

const oldNames = 5

func oldName(exe string, i int) string {
	if i == 0 {
		return exe + ".old"
	}
	return fmt.Sprintf("%s.old%d", exe, i)
}

// Virus scanners hold a new file for a moment.
func patiently(f func() error) (e error) {
	for i := 0; i < 20; i++ {
		if e = f(); e == nil || os.IsNotExist(e) {
			return e
		}
		time.Sleep(200 * time.Millisecond)
	}
	return e
}

func reason(e error) error {
	switch {
	case errors.Is(e, windows.ERROR_DISK_FULL), errors.Is(e, windows.ERROR_HANDLE_DISK_FULL):
		return errSpace
	case os.IsPermission(e), errors.Is(e, windows.ERROR_WRITE_PROTECT):
		return errFolder
	}
	return errBusy
}

// swap returns where the old exe went. After an error the running exe is where it was.
func swap(exe, staged, sum string) (string, error) {
	in, e := os.Open(staged)
	if e != nil {
		return "", errChanged
	}
	defer in.Close()
	next := exe + ".new"
	out, e := os.Create(next)
	if e != nil {
		return "", reason(e)
	}
	defer os.Remove(next)
	h := sha256.New()
	_, e = io.Copy(io.MultiWriter(out, h), in)
	if e == nil {
		e = out.Sync()
	}
	if c := out.Close(); e == nil {
		e = c
	}
	if e != nil {
		return "", reason(e)
	}
	if hex.EncodeToString(h.Sum(nil)) != sum {
		return "", errChanged
	}
	old := ""
	for i := 0; i < oldNames && old == ""; i++ {
		if f := oldName(exe, i); os.Remove(f) == nil || notThere(f) {
			old = f
		}
	}
	if old == "" {
		return "", errBusy
	}
	if e = patiently(func() error { return os.Rename(exe, old) }); e != nil {
		return "", reason(e)
	}
	if e = patiently(func() error { return os.Rename(next, exe) }); e != nil {
		patiently(func() error { return os.Rename(old, exe) })
		return "", errBusy
	}
	return old, nil
}

func notThere(f string) bool { _, e := os.Lstat(f); return os.IsNotExist(e) }

type update struct {
	exe, old, version string
	restart           bool
	mu                sync.Mutex
}

// tidy deletes what earlier updates left next to the exe. A copy still in use stays for next time.
func (u *update) tidy() {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.old != "" {
		return
	}
	os.Remove(u.exe + ".new")
	for i := 0; i < oldNames; i++ {
		os.Remove(oldName(u.exe, i))
	}
}

// answer handles one "INKFRAME_UPDATE <id> <sha256> <version> <base64 path>" line from the service.
func (u *update) answer(line string, reply io.Writer) {
	f := strings.Fields(line)
	if len(f) != 5 {
		return
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	path, _ := base64.StdEncoding.DecodeString(f[4])
	r := "ok"
	if u.old == "" {
		if old, e := swap(u.exe, string(path), f[2]); e != nil {
			r = e.Error()
		} else {
			u.old, u.version = old, f[3]
		}
	}
	fmt.Fprintf(reply, "%s %s\n", f[1], r)
}

func (u *update) swapped() bool { u.mu.Lock(); defer u.mu.Unlock(); return u.old != "" }

func launch(exe string, args ...string) (*exec.Cmd, error) {
	cmd := exec.Command(exe, args...)
	cmd.Dir, cmd.Env = filepath.Dir(exe), startEnv
	return cmd, cmd.Start()
}

// handOver leaves the old copy watching the new one, as a process of its own so that this one can end
// and let go of the library and the browser profile.
func (u *update) handOver(data string) error {
	_, e := launch(u.old, "--watch-update", strconv.Itoa(os.Getpid()), u.exe, u.version, filepath.Join(data, "update.ready"))
	if e != nil {
		_, e = launch(u.exe)
	}
	return e
}

// watchUpdate starts the new exe once the process that was updated is gone, and undoes the update if it ends without opening.
func watchUpdate(old, pid, exe, version, ready string) {
	id, _ := strconv.Atoi(pid)
	if h, e := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(id)); e == nil {
		windows.WaitForSingleObject(h, 30000)
		windows.CloseHandle(h)
	}
	// The browser part closes a moment after the app. Its lock file goes with it.
	lock := filepath.Join(filepath.Dir(ready), "WebView", "EBWebView", "lockfile")
	for i := 0; i < 50 && !notThere(lock); i++ {
		time.Sleep(200 * time.Millisecond)
	}
	os.Remove(ready)
	defer os.Remove(ready)
	if cmd, e := launch(exe, "--updated", ready); e == nil {
		gone := make(chan struct{})
		go func() { cmd.Wait(); close(gone) }()
		for start, over := time.Now(), false; !over; {
			if !notThere(ready) || time.Since(start) > 10*time.Minute {
				return
			}
			select {
			case <-gone:
				over = true
			case <-time.After(200 * time.Millisecond):
			}
		}
		if !notThere(ready) {
			return
		}
	}
	if e := patiently(func() error { return os.Remove(exe) }); e != nil && !os.IsNotExist(e) {
		launch(old, "--update-failed", version)
		return
	}
	if patiently(func() error { return os.Rename(old, exe) }) != nil {
		exe = old
	}
	launch(exe, "--update-failed", version)
}
