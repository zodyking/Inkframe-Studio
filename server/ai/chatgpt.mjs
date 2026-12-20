// "Sign in with ChatGPT" via OpenAI's DevKit (vendored, noncommercial license in vendor/chatgpt-devkit/LICENSE).
// Loaded lazily so the app runs even if the DevKit or its dependencies are absent.
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { STATE, seal, unseal } from '../db.mjs';

let client, failed;
async function get() {
  if (client || failed) return client;
  try {
    const { createChatGPT } = await import('../vendor/chatgpt-devkit/index.js');
    client = createChatGPT({
      appId: 'inkframe-studio', appName: 'Inkframe Studio', sendHostId: true, redirectPort: 0,
      storageDir: join(STATE, 'account'),
      credentialEncryption: { id: 'inkframe-aes-v1', isAvailable: () => true, encrypt: seal, decrypt: unseal },
      openBrowser: (url) => {
        if (new URL(url).origin !== 'https://auth.openai.com') throw Error('Unexpected sign-in destination');
        const cmd = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
        spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      },
    });
  } catch (e) { failed = e; }
  return client;
}

export const available = async () => !!(await get());
export async function session() { const c = await get(); if (!c) return { status: 'unavailable' }; try { return await c.getSession(); } catch (e) { return { status: 'disconnected', error: { message: e.message } }; } }
export async function signIn() { const c = await get(); if (!c) throw new Error('ChatGPT sign-in is not included in this build.'); return c.signIn(); }
export async function signOut() { const c = await get(); return c?.disconnect(); }
export async function models() { const c = await get(); return c ? c.listModels() : []; }
export async function respond({ model, input, instructions, signal }) { const c = await get(); if (!c) throw new Error('ChatGPT is not connected.'); return c.streamResponse({ model, input, instructions, signal }); }
