// Proves the person at the keyboard is the one signed in to Windows, to reset a forgotten PIN or
// to use a face or fingerprint in place of it. Windows shows the dialog and does the check. A password that is typed
// stays in this process for as long as the check takes and is then wiped. The studio service
// only ever hears one word back.
package main

import (
	"encoding/base64"
	"fmt"
	"io"
	"os"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	proved   = "ok"
	canceled = "cancel"
	wrong    = "wrong"
	noNeed   = "none"   // the account has no password
	unable   = "unable" // Windows could not check
)

var (
	advapi32 = windows.NewLazySystemDLL("advapi32.dll")
	credui   = windows.NewLazySystemDLL("credui.dll")
	combase  = windows.NewLazySystemDLL("combase.dll")
	user32   = windows.NewLazySystemDLL("user32.dll")
	wtsapi32 = windows.NewLazySystemDLL("wtsapi32.dll")

	logonUser        = advapi32.NewProc("LogonUserW")
	promptForCreds   = credui.NewProc("CredUIPromptForWindowsCredentialsW")
	packCreds        = credui.NewProc("CredPackAuthenticationBufferW")
	unpackCreds      = credui.NewProc("CredUnPackAuthenticationBufferW")
	roInitialize     = combase.NewProc("RoInitialize")
	roUninitialize   = combase.NewProc("RoUninitialize")
	roGetFactory     = combase.NewProc("RoGetActivationFactory")
	newHString       = combase.NewProc("WindowsCreateString")
	freeHString      = combase.NewProc("WindowsDeleteString")
	lockWorkStation  = user32.NewProc("LockWorkStation")
	setForeground    = user32.NewProc("SetForegroundWindow")
	querySessionInfo = wtsapi32.NewProc("WTSQuerySessionInformationW")
	freeSessionInfo  = wtsapi32.NewProc("WTSFreeMemory")
)

// answerGuard handles one "INKFRAME_GUARD <id> <way> <base64 message>" line from the service.
var guarding sync.Mutex

func answerGuard(line string, hwnd uintptr, reply io.Writer) {
	f := strings.Fields(line)
	if len(f) < 4 {
		return
	}
	msg, _ := base64.StdEncoding.DecodeString(f[3])
	guarding.Lock()
	defer guarding.Unlock()
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	r := prove(f[2], string(msg), hwnd)
	if hwnd != 0 {
		setForeground.Call(hwnd)
	}
	fmt.Fprintf(reply, "%s %s\n", f[1], r)
}

// prove asks in one of three ways: "hello" uses PIN, face or fingerprint where they are set up and the
// password otherwise, "password" always uses the password, "signin" locks Windows and waits for the
// sign-in, which works for every kind of account.
func prove(way, msg string, hwnd uintptr) string {
	if way == "signin" {
		return proveBySignIn()
	}
	if way == "hello" {
		if r := proveByHello(msg, hwnd); r != unable {
			return r
		}
	}
	return proveByPassword(msg, hwnd)
}

// ---------- Password ----------

type account struct {
	domain, name string
	local        bool
}

// The signed-in account, under every name Windows may know it by. A Microsoft account also has its email.
func accounts() []account {
	var out []account
	n := uint32(256)
	b := make([]uint16, n)
	if e := syscall.GetUserNameEx(syscall.NameSamCompatible, &b[0], &n); e == nil {
		if d, u, ok := strings.Cut(syscall.UTF16ToString(b), `\`); ok {
			host, _ := os.Hostname()
			nb := os.Getenv("COMPUTERNAME")
			out = append(out, account{d, u, strings.EqualFold(d, host) || strings.EqualFold(d, nb)})
		}
	}
	if k, e := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\IdentityCRL\UserExtendedProperties`, registry.ENUMERATE_SUB_KEYS); e == nil {
		defer k.Close()
		mails, _ := k.ReadSubKeyNames(3)
		for _, m := range mails {
			if strings.Contains(m, "@") {
				out = append(out, account{"MicrosoftAccount", m, false})
			}
		}
	}
	return out
}

func mySid() string {
	u, e := windows.GetCurrentProcessToken().GetTokenUser()
	if e != nil {
		return ""
	}
	return u.User.Sid.String()
}

// checkPassword asks Windows whether pass opens the account. sid: whose account it has to be.
func checkPassword(a account, pass []uint16, sid string) string {
	u, _ := windows.UTF16PtrFromString(a.name)
	d, _ := windows.UTF16PtrFromString(a.domain)
	var t windows.Token
	ok, _, e := logonUser.Call(uintptr(unsafe.Pointer(u)), uintptr(unsafe.Pointer(d)), uintptr(unsafe.Pointer(&pass[0])), 2, 0, uintptr(unsafe.Pointer(&t)))
	if ok != 0 {
		defer t.Close()
		if who, e := t.GetTokenUser(); e == nil && sid != "" && who.User.Sid.String() != sid {
			return wrong
		}
		return proved
	}
	no, _ := e.(syscall.Errno)
	switch no {
	case 1326, 1909: // wrong password, or locked after too many
		return wrong
	case 1328, 1329, 1330, 1385, 1907: // the password is right, but this account may not start a second session now
		return proved
	case 1327: // the same, or a blank password, which Windows only takes at the sign-in screen
		if a.local {
			return proved
		}
	}
	return unable
}

var blank struct {
	sync.Once
	yes bool
}

// Tried once per run, because Windows counts it as a failed attempt when there is a password.
func hasNoPassword(all []account) bool {
	blank.Do(func() {
		blank.yes = len(all) > 0 && all[0].local && checkPassword(all[0], []uint16{0}, mySid()) == proved
	})
	return blank.yes
}

type creduiInfo struct {
	size       uint32
	parent     uintptr
	message    *uint16
	caption    *uint16
	bannerIcon uintptr
}

func proveByPassword(msg string, hwnd uintptr) string {
	all := accounts()
	if len(all) == 0 {
		return unable
	}
	if hasNoPassword(all) {
		return noNeed
	}
	sid := mySid()
	var said uintptr // the error Windows shows in the dialog
	for try := 0; try < 3; try++ {
		pass, r := askPassword(all[len(all)-1], msg, hwnd, said)
		if r != proved {
			return r
		}
		r = wrong
		for _, a := range all {
			got := checkPassword(a, pass, sid)
			if got == proved || got == unable && r == wrong {
				r = got
			}
			if r == proved {
				break
			}
		}
		for i := range pass {
			pass[i] = 0
		}
		runtime.KeepAlive(pass)
		if r != wrong {
			return r
		}
		said = 1326
	}
	return wrong
}

// The Windows Security dialog, with the account filled in.
func askPassword(a account, msg string, hwnd, said uintptr) ([]uint16, string) {
	name := a.name
	if a.domain != "MicrosoftAccount" {
		name = a.domain + `\` + a.name
	}
	u, _ := windows.UTF16PtrFromString(name)
	none := []uint16{0}
	var inSize uint32
	packCreds.Call(4, uintptr(unsafe.Pointer(u)), uintptr(unsafe.Pointer(&none[0])), 0, uintptr(unsafe.Pointer(&inSize)))
	if inSize == 0 {
		return nil, unable
	}
	in := make([]byte, inSize)
	if ok, _, _ := packCreds.Call(4, uintptr(unsafe.Pointer(u)), uintptr(unsafe.Pointer(&none[0])), uintptr(unsafe.Pointer(&in[0])), uintptr(unsafe.Pointer(&inSize))); ok == 0 {
		return nil, unable
	}
	m, _ := windows.UTF16PtrFromString(msg)
	c, _ := windows.UTF16PtrFromString("Inkframe Studio")
	info := creduiInfo{parent: hwnd, message: m, caption: c}
	info.size = uint32(unsafe.Sizeof(info))
	var pack, size uint32
	var out unsafe.Pointer
	// Generic: the dialog hands back what was typed. Only the account filled in above is shown.
	r, _, _ := promptForCreds.Call(uintptr(unsafe.Pointer(&info)), said, uintptr(unsafe.Pointer(&pack)), uintptr(unsafe.Pointer(&in[0])), uintptr(inSize), uintptr(unsafe.Pointer(&out)), uintptr(unsafe.Pointer(&size)), 0, 0x1|0x20)
	if r == 1223 {
		return nil, canceled
	}
	if r != 0 || out == nil {
		return nil, unable
	}
	defer windows.CoTaskMemFree(out)
	defer clear(unsafe.Slice((*byte)(out), size))
	user, dom, pass := make([]uint16, 514), make([]uint16, 338), make([]uint16, 514)
	un, dn, pn := uint32(len(user)), uint32(len(dom)), uint32(len(pass))
	if ok, _, _ := unpackCreds.Call(0, uintptr(out), uintptr(size), uintptr(unsafe.Pointer(&user[0])), uintptr(unsafe.Pointer(&un)), uintptr(unsafe.Pointer(&dom[0])), uintptr(unsafe.Pointer(&dn)), uintptr(unsafe.Pointer(&pass[0])), uintptr(unsafe.Pointer(&pn))); ok == 0 {
		return nil, unable
	}
	return pass, proved
}

// ---------- Windows Hello ----------

var (
	iidVerifierStatics = windows.GUID{Data1: 0xaf4f3f91, Data2: 0x564c, Data3: 0x4ddc, Data4: [8]byte{0xb8, 0xb5, 0x97, 0x34, 0x47, 0x62, 0x7c, 0x65}}
	iidVerifierInterop = windows.GUID{Data1: 0x39e050c3, Data2: 0x4e74, Data3: 0x441a, Data4: [8]byte{0x8d, 0xc0, 0xb8, 0x11, 0x04, 0xdf, 0x94, 0x9c}}
	iidVerifierResult  = windows.GUID{Data1: 0xfd596ffd, Data2: 0x2318, Data3: 0x558f, Data4: [8]byte{0x9d, 0xbe, 0xd2, 0x1d, 0xf4, 0x37, 0x64, 0xa5}}
	iidAsyncInfo       = windows.GUID{Data1: 0x00000036, Data4: [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
)

type comObject struct{ vtbl *[16]uintptr }

func (o *comObject) call(i int, args ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vtbl[i], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return r & 0xffffffff
}
func (o *comObject) release() { o.call(2) }

func hstring(s string) uintptr {
	u, _ := windows.UTF16FromString(s)
	var h uintptr
	newHString.Call(uintptr(unsafe.Pointer(&u[0])), uintptr(len(u)-1), uintptr(unsafe.Pointer(&h)))
	return h
}

func verifier(iid *windows.GUID) *comObject {
	h := hstring("Windows.Security.Credentials.UI.UserConsentVerifier")
	defer freeHString.Call(h)
	var o *comObject
	if r, _, _ := roGetFactory.Call(h, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(&o))); int32(r) < 0 {
		return nil
	}
	return o
}

// await waits for a Windows async operation and returns its number, or -1.
func await(op *comObject) int32 {
	defer op.release()
	var info *comObject
	if r := op.call(0, uintptr(unsafe.Pointer(&iidAsyncInfo)), uintptr(unsafe.Pointer(&info))); int32(r) < 0 || info == nil {
		return -1
	}
	defer info.release()
	for {
		var st int32
		if r := info.call(7, uintptr(unsafe.Pointer(&st))); int32(r) < 0 {
			return -1
		}
		if st == 1 {
			break
		}
		if st != 0 {
			return -1
		}
		time.Sleep(40 * time.Millisecond)
	}
	var v int32
	if r := op.call(8, uintptr(unsafe.Pointer(&v))); int32(r) < 0 {
		return -1
	}
	return v
}

// helloState: 0 when a PIN, face or fingerprint is set up for this account.
func helloState() int32 {
	if combase.Load() != nil || roGetFactory.Find() != nil {
		return -1
	}
	s := verifier(&iidVerifierStatics)
	if s == nil {
		return -1
	}
	defer s.release()
	var op *comObject
	if r := s.call(6, uintptr(unsafe.Pointer(&op))); int32(r) < 0 || op == nil {
		return -1
	}
	return await(op)
}

func proveByHello(msg string, hwnd uintptr) string {
	if combase.Load() != nil || roInitialize.Find() != nil {
		return unable
	}
	if r, _, _ := roInitialize.Call(1); int32(r) >= 0 {
		defer roUninitialize.Call()
	}
	if helloState() != 0 {
		return unable
	}
	v := verifier(&iidVerifierInterop)
	if v == nil {
		return unable
	}
	defer v.release()
	m := hstring(msg)
	defer freeHString.Call(m)
	var op *comObject
	if r := v.call(6, hwnd, m, uintptr(unsafe.Pointer(&iidVerifierResult)), uintptr(unsafe.Pointer(&op))); int32(r) < 0 || op == nil {
		return unable
	}
	switch await(op) {
	case 0:
		return proved
	case 5:
		return wrong
	case 6:
		return canceled
	}
	return unable
}

// ---------- Lock and sign back in ----------

// sessionLocked: 0 locked, 1 unlocked, -1 unknown.
func sessionLocked() int32 {
	var p unsafe.Pointer
	var n uint32
	if ok, _, _ := querySessionInfo.Call(0, 0xffffffff, 25, uintptr(unsafe.Pointer(&p)), uintptr(unsafe.Pointer(&n))); ok == 0 || p == nil {
		return -1
	}
	defer freeSessionInfo.Call(uintptr(p))
	if n < 20 {
		return -1
	}
	// WTSINFOEXW: the level, then session id, state and flags after 8-byte alignment.
	return *(*int32)(unsafe.Add(p, 16))
}

func proveBySignIn() string {
	if sessionLocked() != 1 {
		return unable
	}
	if ok, _, _ := lockWorkStation.Call(); ok == 0 {
		return unable
	}
	wait := func(want int32, d time.Duration) bool {
		for end := time.Now().Add(d); time.Now().Before(end); time.Sleep(200 * time.Millisecond) {
			if sessionLocked() == want {
				return true
			}
		}
		return false
	}
	if !wait(0, 10*time.Second) {
		return unable
	}
	if !wait(1, 30*time.Minute) {
		return canceled
	}
	return proved
}
