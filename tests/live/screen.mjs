// Runs the finished exe on Windows and checks that it fills the screen, and every way out:
//   node tests/live/screen.mjs <InkframeStudio.exe>
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const exe = resolve(process.argv[2]), DEBUG = 9357;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('shots', { recursive: true });
const shot = (name) => spawnSync('powershell', ['-c', `Add-Type -A System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${join(process.cwd(), 'shots', `${name}.png`)}')`]);
const until = async (what, f, sec = 20) => {
  let last;
  for (const end = Date.now() + sec * 1000; Date.now() < end; await wait(250)) { last = await Promise.resolve().then(f).catch(() => null); if (last) return last; }
  shot('screen-stuck'); throw new Error(`Timed out: ${what}`);
};

async function open() {
  const app = spawn(exe, [], { env: { ...process.env, PORT: '8956', INKFRAME_TOKEN: 'live-screen-test', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${DEBUG}` }, stdio: 'ignore' });
  let ended = false; app.on('exit', () => { ended = true; });
  const tab = await until('the window to open', async () => (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find((t) => t.type === 'page' && t.url.startsWith('http://127.0.0.1:8956')), 120);
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(); let n = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d.result); waiting.delete(d.id); };
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const key = (type, k, code) => send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code });
  await until('the page', () => run('!!document.querySelector("#root > *") && !!window.inkWindow'));
  return { run, key, ended: () => ended, fills: () => run('Math.abs(innerWidth - screen.width) < 2 && Math.abs(innerHeight - screen.height) < 2'), full: () => run('inkWindow("state")') };
}

rmSync(join(process.env.LOCALAPPDATA, 'InkFrame Studio', 'windowed'), { force: true });
let a = await open();
assert.equal(await a.full(), true); await until('the app to fill the screen', a.fills); console.log('Opens over the whole screen');
await a.run('document.body.click(), dispatchEvent(new PointerEvent("pointerdown"))'); await wait(3000); shot('screen-full');
await a.key('rawKeyDown', 'F11', 122); await a.key('keyUp', 'F11', 122);
await until('F11 to leave', async () => !(await a.full()) && !(await a.fills())); shot('screen-window'); console.log('F11 leaves');
await a.key('rawKeyDown', 'F11', 122); await a.key('keyUp', 'F11', 122);
await until('F11 to return', a.fills); console.log('F11 returns');
await wait(500);
await a.key('rawKeyDown', 'Escape', 27); await until('holding Esc to leave', async () => !(await a.full()) && !(await a.fills())); await a.key('keyUp', 'Escape', 27); console.log('Holding Esc leaves');
await a.run('void inkWindow("close")'); await until('the app to close', a.ended); console.log('Close button closes');
a = await open();
assert.equal(await a.full(), false); assert.equal(await a.fills(), false); console.log('Remembers the window');
await a.run('void inkWindow("close")'); await until('the app to close', a.ended);
process.exit(0);
