// Opens a page in the user's own browser, where they are signed in, not in a window of the app.
import { spawn } from 'node:child_process';

export function browse(url) {
  const cmd = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}
