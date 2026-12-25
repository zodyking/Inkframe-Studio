# Runs the finished exe on Windows with a real mouse and keyboard, and checks that it fills the
# screen, every way out, and that the first launch opens a sign-in page inside the window:  tests/live/screen.ps1 <InkframeStudio.exe>
param([string]$exe)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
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
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr h, IntPtr after, string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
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
  try { [Windows.Automation.AutomationElement]::FromHandle($script:hwnd).FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) | Select-Object -First 40 | ForEach-Object { Write-Host "    $($_.Current.ClassName) | $($_.Current.Name)" } } catch { Write-Host $_ }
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

if (-not $env:CI) { Close; return } # the rest starts from an empty library
# The first launch, up to ChatGPT's sign-up page on the narrator's screen. What the site itself shows is only written
# down: this must not fail because of somebody else's page.
$ENTER = 0x0D
function Named($name) {
  $of = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::NameProperty), $name
  [Windows.Automation.AutomationElement]::FromHandle($script:hwnd).FindFirst('Descendants', $of)
}
function Press($name) { (Named $name).GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
function Page { [Win]::FindWindowEx($script:hwnd, [IntPtr]::Zero, 'Static', $null) }
Close
$docs = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'InkFrame Studio'
if (Test-Path $docs) { Move-Item $docs "$docs before" }
Open
Until 'opens over the whole screen without a library' { Full } 30
Start-Sleep 6
[void][Win]::SetForegroundWindow($hwnd); Click $middle ([int]($screen.Height * 0.95))
Until 'the welcome asks which way to set up' { if (Named 'Start with ChatGPT') { $true } else { Key $ENTER; Start-Sleep -Milliseconds 700; $false } } 90
Shot 'welcome-ways'; Press 'Start with ChatGPT'
Until 'the welcome asks about a ChatGPT account' { if (Named 'No, make me one') { $true } else { Key $ENTER; Start-Sleep -Milliseconds 700; $false } } 60
Press 'No, make me one'
$r = New-Object Box
Until 'the sign-up page opens inside the window' { [void][Win]::GetWindowRect((Page), [ref]$r); [Win]::IsWindowVisible((Page)) -and $r.L -ge 0 } 40
if (($r.R - $r.L) -lt 400 -or ($r.B - $r.T) -lt 300 -or $r.R -gt $screen.Width -or $r.B -gt $screen.Height) { throw "The page is at $($r.L),$($r.T),$($r.R),$($r.B)" }
Start-Sleep 8; Shot 'welcome-page'
$all = [Windows.Automation.AutomationElement]::FromHandle((Page)).FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)
$all | ForEach-Object { $_.Current.Name } | Where-Object { $_ } | Select-Object -Unique -First 40 | ForEach-Object { Write-Host "    $_" }
Press 'Close'
Until 'closing it takes the page away' { -not [Win]::IsWindowVisible((Page)) }
# Five clicks on the logo under Settings > Updates count down and ask for the first launch again, which says why it
# can't play without OpenRouter.
function Like($name) {
  [Windows.Automation.AutomationElement]::FromHandle($script:hwnd).FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) |
    Where-Object { $_.Current.Name -like $name -and $_.Current.BoundingRectangle.Width -gt 0 } | Select-Object -First 1
}
function ToUpdates {
  $open = Like 'Open the sample'
  if (-not $open) { $open = [Windows.Automation.AutomationElement]::FromHandle($script:hwnd).FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.ClassName -like 'vol c*' -and $_.Current.Name -like '*Thirteenth Bell*' } | Select-Object -First 1 }
  if (-not $open) { $open = Like 'Continue*' }
  Tap $open
  # A series that was not made just now asks for a PIN first.
  Until 'the series opens' { if (Named 'Not now') { Press 'Not now'; Start-Sleep 1 }; Like 'Settings*' } 20
  Start-Sleep 2; Tap (Like 'Settings*')
  Until 'the settings open' { Like 'Updates' } 20
  Start-Sleep 1; Tap (Like 'Updates')
  Until 'the updates page opens' { Named 'Check now' } 20
  (Named 'Check now').SetFocus() # scrolls the card into view
  Start-Sleep 1; Shot 'updates'
  Until 'the updates page shows the version' { Like 'Inkframe Studio ?*.*' } 10
  $b = (Like 'Inkframe Studio ?*.*').Current.BoundingRectangle
  $x = [int]($b.X - 36); $y = [int]($b.Y + $b.Height)
  Click $x $y; Start-Sleep -Milliseconds 400
  if (Like '3') { throw 'The first click already counts' }
  foreach ($n in '3', '2', '1') { Click $x $y; Until "the count shows $n" { Like $n } 4; Shot "first-launch-$n" }
  Click $x $y
}
function Tap($e) { $b = $e.Current.BoundingRectangle; Click ([int]($b.X + $b.Width / 2)) ([int]($b.Y + $b.Height / 2)) }
Press 'Skip'
Until 'skipping the welcome shows the series' { Like 'Import' } 20
Start-Sleep 3
ToUpdates
Until 'the last click says what is missing' { Like 'Connect OpenRouter first' } 8
Shot 'first-launch-refused'
Close

# The whole of it with a stand-in for OpenRouter alone, from the count to the wizard's first question, and back to normal.
$env:PORT = '8977'; $env:INKFRAME_TOKEN = 'live-replay-test'; $env:INKFRAME_UPDATE_FEED = 'http://127.0.0.1:9/none'
$said = "$pwd\accounts.txt"
$stand = Start-Process node 'tests/live/accounts.mjs', $env:PORT, $env:INKFRAME_TOKEN -PassThru -NoNewWindow -RedirectStandardOutput $said
function Start-Full { Open; Until 'opens over the whole screen' { Full } 30; Start-Sleep 6; [void][Win]::SetForegroundWindow($script:hwnd); Click $middle ([int]($screen.Height * 0.95)); Start-Sleep 3 }
# Goes on through the talk until the button is there.
function On($button) { Until "the welcome gets to '$button'" { if (Named $button) { $true } else { Key $ENTER; Start-Sleep -Milliseconds 700; $false } } 90 }
Start-Full
Until 'the stand-in is connected' { (Get-Content $said -Raw -ErrorAction SilentlyContinue) -like '*chatgpt=false openrouter=true*' } 60
Close; Start-Full # the page learns of them when it opens
Until 'the series from before is there' { Like 'Mine from before*' } 20; Shot 'replay-0-before'
ToUpdates
Until 'the fifth click plays the launch screen' { Like 'Click anywhere to continue' } 20; Shot 'replay-1-launch'
Start-Sleep 3; Click $middle ([int]($screen.Height * 0.95))
On 'Start with both'; Shot 'replay-1-ways'; Press 'Start with both'
On 'Yes, plug it in'; Shot 'replay-2-chatgpt'; Press 'Yes, plug it in'
# The talk goes on to OpenRouter, and then to the first series, only once each plug is in.
On 'I have a key'; Press 'I have a key'
Until 'it asks for the key' { Named 'Back' } 10
Start-Sleep 1; [Windows.Forms.SendKeys]::SendWait('demo'); Start-Sleep 1; Shot 'replay-3-key'; Press 'Plug it in'
if ([Win]::IsWindowVisible((Page))) { throw 'A sign-in page opened' }
Until 'the room is lit and offers a first series' { Named 'Make my first series' } 40; Shot 'replay-4-done'
Press 'Make my first series'
Until 'the wizard opens' { Like "Let*s begin" } 30; Start-Sleep 1; Press (Like "Let*s begin").Current.Name
Start-Sleep 3; [Windows.Forms.SendKeys]::SendWait('A diver finds a memory from next week.'); [Windows.Forms.SendKeys]::SendWait('{ENTER}')
Until 'the wizard asks its first question' { Like '*A memory from a week that has not come yet*' } 60; Shot 'replay-5-wizard'
Close; Start-Full
Until 'a restart is back to normal, with the series from before' { Like 'Mine from before*' } 20; Shot 'replay-6-after'
if (Named 'Skip') { throw 'The welcome is still there after a restart' }
Close
Stop-Process -Id $stand.Id -Force
