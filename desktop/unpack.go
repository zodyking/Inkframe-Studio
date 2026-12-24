// The app travels inside the exe and is unpacked next to the browser profile, in a folder named after its contents.
package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

// unpack returns the folder of this version, whole. A folder that lost files (an older copy of the app used to empty
// the folder of one that was running) is made again, or filled in when Windows still holds part of it.
func unpack(root string, payload []byte) (string, error) {
	dir := filepath.Join(root, fmt.Sprintf("app-%x", sha256.Sum256(payload))[:16])
	z, e := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if e != nil {
		return "", e
	}
	if whole(dir, z) {
		return dir, nil
	}
	tmp, e := os.MkdirTemp(root, "unpack-")
	if e != nil {
		return "", e
	}
	defer os.RemoveAll(tmp)
	if e = fill(tmp, z); e != nil {
		return "", e
	}
	// Versions that are not running make room. The rename fails for one that is, so it keeps all its files.
	old, _ := filepath.Glob(filepath.Join(root, "app-*"))
	for i, o := range old {
		gone := filepath.Join(root, fmt.Sprintf("gone-%d-%d", os.Getpid(), i))
		os.Rename(o, gone)
	}
	defer func() {
		left, _ := filepath.Glob(filepath.Join(root, "gone-*"))
		for _, o := range left {
			os.RemoveAll(o)
		}
	}()
	if os.Rename(tmp, dir) == nil || whole(dir, z) {
		return dir, nil
	}
	return dir, fill(dir, z)
}

func whole(dir string, z *zip.Reader) bool {
	for _, f := range z.File {
		if f.FileInfo().IsDir() {
			continue
		}
		if s, e := os.Stat(filepath.Join(dir, filepath.FromSlash(f.Name))); e != nil || s.Size() != int64(f.UncompressedSize64) {
			return false
		}
	}
	return true
}

// fill writes the files that are missing or cut short.
func fill(dir string, z *zip.Reader) error {
	for _, f := range z.File {
		if !filepath.IsLocal(f.Name) {
			return fmt.Errorf("bad package entry")
		}
		p := filepath.Join(dir, filepath.FromSlash(f.Name))
		if f.FileInfo().IsDir() {
			continue
		}
		if s, e := os.Stat(p); e == nil && s.Size() == int64(f.UncompressedSize64) {
			continue
		}
		if e := os.MkdirAll(filepath.Dir(p), 0755); e != nil {
			return e
		}
		src, e := f.Open()
		if e != nil {
			return e
		}
		dst, e := os.Create(p)
		if e == nil {
			_, e = io.Copy(dst, src)
			if c := dst.Close(); e == nil {
				e = c
			}
		}
		src.Close()
		if e != nil {
			return e
		}
	}
	return nil
}
