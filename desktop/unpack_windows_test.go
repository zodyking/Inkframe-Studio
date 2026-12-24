package main

import (
	"archive/zip"
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func packed(t *testing.T, version string) []byte {
	ping, e := os.ReadFile(filepath.Join(os.Getenv("SystemRoot"), "System32", "PING.EXE"))
	if e != nil {
		t.Fatal(e)
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for name, data := range map[string][]byte{"runtime/node.exe": ping, "server/index.mjs": []byte(version), "web/dist/index.html": []byte("page")} {
		w, _ := z.Create(name)
		w.Write(data)
	}
	z.Close()
	return b.Bytes()
}

// Two versions side by side: opening one must leave the running one alone, and a folder that lost files comes back.
func TestUnpack(t *testing.T) {
	root := t.TempDir()
	one, two := packed(t, "one"), packed(t, "two")
	must := func(p []byte, want string) string {
		t.Helper()
		dir, e := unpack(root, p)
		if e != nil {
			t.Fatal(e)
		}
		if b, _ := os.ReadFile(filepath.Join(dir, "server", "index.mjs")); string(b) != want {
			t.Fatalf("%s holds %q, not %q", dir, b, want)
		}
		return dir
	}
	a := must(one, "one")
	run := exec.Command(filepath.Join(a, "runtime", "node.exe"), "-n", "60", "127.0.0.1")
	run.Dir = a
	if e := run.Start(); e != nil {
		t.Fatal(e)
	}
	running := true
	stop := func() {
		if running {
			running = false
			run.Process.Kill()
			run.Wait()
		}
	}
	defer stop()
	b := must(two, "two")
	if _, e := os.Stat(filepath.Join(a, "web", "dist", "index.html")); e != nil {
		t.Fatal("the running version lost a file")
	}
	// What versions before 1.78.2 did to it: everything gone but the program that is running.
	os.RemoveAll(filepath.Join(a, "server"))
	os.RemoveAll(filepath.Join(a, "web"))
	must(one, "one")
	stop()
	os.RemoveAll(filepath.Join(a, "server"))
	must(one, "one")
	os.WriteFile(filepath.Join(a, "server", "index.mjs"), nil, 0644)
	must(one, "one")
	must(two, "two")
	if !notThere(a) {
		t.Fatal("an old version was left behind")
	}
	if left, _ := filepath.Glob(filepath.Join(root, "*")); len(left) != 1 || left[0] != b {
		t.Fatalf("left behind: %v", left)
	}
}
