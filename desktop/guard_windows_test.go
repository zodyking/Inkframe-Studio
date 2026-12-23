package main

import (
	"os"
	"testing"

	"golang.org/x/sys/windows"
)

// Runs on a real Windows machine (see build.yml), with two throwaway accounts made for it.
func TestPasswords(t *testing.T) {
	name, pass := os.Getenv("INK_TEST_USER"), os.Getenv("INK_TEST_PASS")
	if name == "" {
		t.Skip("no test account")
	}
	host, _ := os.Hostname()
	u16 := func(s string) []uint16 { b, _ := windows.UTF16FromString(s); return b }
	a := account{host, name, true}
	if r := checkPassword(a, u16(pass), ""); r != proved {
		t.Errorf("right password: %s", r)
	}
	if r := checkPassword(a, u16(pass+"x"), ""); r != wrong {
		t.Errorf("wrong password: %s", r)
	}
	if r := checkPassword(a, u16(""), ""); r != wrong {
		t.Errorf("empty password for an account that has one: %s", r)
	}
	if r := checkPassword(a, u16(pass), mySid()); r != wrong {
		t.Errorf("somebody else's password: %s", r)
	}
	if b := os.Getenv("INK_TEST_BLANK"); b != "" {
		if r := checkPassword(account{host, b, true}, u16(""), ""); r != proved {
			t.Errorf("account without a password: %s", r)
		}
	}
}

func TestWindowsAnswers(t *testing.T) {
	all := accounts()
	if len(all) == 0 || all[0].name == "" || mySid() == "" {
		t.Fatalf("signed-in account not found: %v", all)
	}
	t.Logf("signed in, local account: %v", all[0].local)
	roInitialize.Call(1)
	if s := helloState(); s < 0 || s > 4 {
		t.Errorf("Windows Hello did not answer: %d", s)
	} else {
		t.Logf("Windows Hello: %d", s)
	}
	if verifier(&iidVerifierInterop) == nil {
		t.Error("Windows Hello has no window version")
	}
	if s := sessionLocked(); s != 0 && s != 1 {
		t.Logf("lock state unknown here: %d", s)
	} else {
		t.Logf("lock state: %d", s)
	}
}
