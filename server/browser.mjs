// Opens a page in the user's own browser, where they are signed in, not in a window of the app.
import { spawn } from 'node:child_process';

export function browse(url) {
  const cmd = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}

// Signing in happens in the app's own small browser when the page asks for that (desktop/browser_windows.go), and in the
// user's browser otherwise. The same address opens in either, so a sign-in can move over halfway.
const can = !!process.env.INKFRAME_BROWSER;
let last = '';
export function visit(url, inside) {
  last = url;
  if (inside && can) console.log(`INKFRAME_BROWSE ${Buffer.from(url).toString('base64')}`); else browse(url);
}
export const moveOut = () => { if (last) browse(last); return { ok: !!last }; };
