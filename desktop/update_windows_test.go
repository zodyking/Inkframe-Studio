package main

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

// The exe being replaced is really running, from a name Windows gives to a repeated download.
func TestSwapRunning(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "My [new] folder")
	os.Mkdir(dir, 0755)
	exe, staged := filepath.Join(dir, "InkframeStudio (9).exe"), filepath.Join(t.TempDir(), "new.exe")
	src, e := os.Open(filepath.Join(os.Getenv("SystemRoot"), "System32", "PING.EXE"))
	if e != nil {
		t.Fatal(e)
	}
	dst, _ := os.Create(exe)
	io.Copy(dst, src)
	src.Close()
	dst.Close()
	cmd := exec.Command(exe, "-n", "60", "127.0.0.1")
	if e = cmd.Start(); e != nil {
		t.Fatal(e)
	}
	stopped := false
	stop := func() {
		if !stopped {
			stopped = true
			cmd.Process.Kill()
			cmd.Wait()
		}
	}
	defer stop()
	os.WriteFile(staged, []byte("version two"), 0600)
	h := sha256.Sum256([]byte("version two"))
	sum := hex.EncodeToString(h[:])
	was, _ := os.ReadFile(exe)

	os.WriteFile(staged, []byte("version 2wo"), 0600)
	if _, e = swap(exe, staged, sum); e != errChanged {
		t.Errorf("a changed file was accepted: %v", e)
	}
	if now, _ := os.ReadFile(exe); string(now) != string(was) {
		t.Error("a refused update touched the exe")
	}
	if _, e = swap(exe, staged+"x", sum); e != errChanged {
		t.Errorf("missing file: %v", e)
	}

	os.WriteFile(staged, []byte("version two"), 0600)
	old, e := swap(exe, staged, sum)
	if e != nil {
		t.Fatal(e)
	}
	if now, _ := os.ReadFile(exe); string(now) != "version two" {
		t.Error("the new version is not in place")
	}
	u := &update{exe: exe}
	u.tidy()
	if notThere(old) {
		t.Error("a running exe was deleted")
	}
	stop()
	patiently(func() error { return os.Remove(old) })
	if l, _ := os.ReadDir(dir); len(l) != 1 {
		t.Errorf("left behind: %v", l)
	}
}
