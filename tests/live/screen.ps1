# Runs the finished exe on Windows with a real mouse and keyboard, and checks that it fills the
# screen and every way out:  tests/live/screen.ps1 <InkframeStudio.exe>
param([string]$exe)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public struct Box { public int L, T, R, B; }
public static class Win {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Box r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
}
'@
$screen = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$middle = [int]($screen.Width / 2)
$none = [UIntPtr]::Zero
New-Item -ItemType Directory -Force shots | Out-Null
function Shot($name) {
  $i = New-Object Drawing.Bitmap $screen.Width, $screen.Height
  [Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size)
  $i.Save("$pwd\shots\$name.png")
}
function Rect { $r = New-Object Box; [void][Win]::GetWindowRect($script:hwnd, [ref]$r); $r }
# No frame, and exactly as large as the screen.
function Full { $r = Rect; ($r.L -eq 0) -and ($r.T -eq 0) -and ($r.R -eq $screen.Width) -and ($r.B -eq $screen.Height) -and -not ([Win]::GetWindowLong($script:hwnd, -16) -band 0x00C00000) }
function Until($what, $test, $sec = 8, $again = $null) {
  $end = (Get-Date).AddSeconds($sec); $next = (Get-Date).AddSeconds(5)
  while ((Get-Date) -lt $end) {
    if (& $test) { Write-Host "ok  $what"; return }
    if ($again -and (Get-Date) -gt $next) { & $again; $next = (Get-Date).AddSeconds(5) }
    Start-Sleep -Milliseconds 150
  }
  Shot 'screen-stuck'
  $r = Rect; Write-Host "window $($script:hwnd) $($r.L),$($r.T),$($r.R),$($r.B) of $screen, in front: $([Win]::GetForegroundWindow()), ended: $($script:app.HasExited)"
  Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Select-Object -First 3 | ForEach-Object { Write-Host $_.CommandLine }
  Get-Content "$env:LOCALAPPDATA\InkFrame Studio\startup.log" -ErrorAction SilentlyContinue | Write-Host
  throw "Timed out: $what"
}
function Key($k, $ms = 40) { [Win]::keybd_event($k, 0, 0, $none); Start-Sleep -Milliseconds $ms; [Win]::keybd_event($k, 0, 2, $none) }
function Click($x, $y) { [void][Win]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 120; [Win]::mouse_event(2, 0, 0, 0, $none); [Win]::mouse_event(4, 0, 0, 0, $none) }
function Open {
  $script:app = Start-Process $exe -PassThru
  $script:hwnd = [IntPtr]::Zero
  Until 'the window opens' { $script:app.Refresh(); $script:hwnd = $script:app.MainWindowHandle; $script:hwnd -ne [IntPtr]::Zero } 120
}
function Close { [void]$script:app.CloseMainWindow(); Until 'the app closes' { $script:app.HasExited } 20 }

$F11 = 0x7A; $ESC = 0x1B
# Nothing of an earlier test may still hold the app's browser profile.
Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
# Left behind by versions that remembered a normal window: it must not matter any more.
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\InkFrame Studio" | Out-Null
New-Item -ItemType File -Force "$env:LOCALAPPDATA\InkFrame Studio\windowed" | Out-Null

Open
Until 'opens over the whole screen' { Full } 30
Start-Sleep 8
[void][Win]::SetForegroundWindow($hwnd); Click $middle ([int]($screen.Height * 0.4)) # past the launch screen
Start-Sleep 3; Shot 'screen-full'
Key $F11; Until 'F11 leaves' { -not (Full) } 30 { Key $F11 }
Start-Sleep 1; Shot 'screen-window'
Key $F11; Until 'F11 returns' { Full }
Start-Sleep 5
Key $ESC; Start-Sleep 1; if (-not (Full)) { throw 'A tap of Esc left full screen' }
Key $ESC 1500; Until 'holding Esc leaves' { -not (Full) }
Key $F11; Until 'F11 returns again' { Full }
Start-Sleep 5
[void][Win]::SetCursorPos($middle, 200); Start-Sleep -Milliseconds 200; [void][Win]::SetCursorPos($middle, 0); Start-Sleep 1; Shot 'screen-bar'
Click $middle 24; Until 'the bar at the top edge leaves' { -not (Full) }
Close
Open
Until 'opens over the whole screen again after leaving it' { Full } 30
Close
