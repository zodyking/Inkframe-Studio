// "Sign in with ChatGPT" via OpenAI's DevKit (vendored, noncommercial license in vendor/chatgpt-devkit/LICENSE).
// Loaded lazily so the app runs even if the DevKit or its dependencies are absent.
import { join } from 'node:path';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { visit } from '../browser.mjs';
import { STATE, seal, unseal } from '../db.mjs';

// The sign-in lives outside Documents but is sealed with the vault's key. With a new vault (the Documents folder was
// deleted or replaced) nothing can open it, and the DevKit would refuse every new sign-in. It is set aside, not
// deleted, so it opens again if the old vault is put back.
export function settle(dir) {
  const file = join(dir, 'chatgpt-auth.json'), aside = join(dir, 'chatgpt-auth.other-vault.json');
  const opens = (f) => { try { const r = JSON.parse(readFileSync(f, 'utf8')); if (r.version !== 3) return true; unseal(Buffer.from(r.ciphertext, 'base64')); return true; } catch { return false; } };
  const back = existsSync(aside) && opens(aside);
  if (!existsSync(file)) { if (back) renameSync(aside, file); return; }
  if (opens(file)) return;
  const spare = join(dir, 'chatgpt-auth.moving.json');
  renameSync(file, spare); if (back) renameSync(aside, file); renameSync(spare, aside);
}

let client, failed, within = false;
async function get() {
  if (client || failed) return client;
  try {
    const { createChatGPT } = await import('../vendor/chatgpt-devkit/index.js');
    const dir = join(STATE, 'account');
    settle(dir);
    client = createChatGPT({
      appId: 'inkframe-studio', appName: 'Inkframe Studio', sendHostId: true, redirectPort: 0,
      storageDir: dir,
      credentialEncryption: { id: 'inkframe-aes-v1', isAvailable: () => true, encrypt: seal, decrypt: unseal },
      openBrowser: (url) => {
        if (new URL(url).origin !== 'https://auth.openai.com') throw Error('Unexpected sign-in destination');
        visit(url, within);
      },
    });
  } catch (e) { failed = e; }
  return client;
}

export const available = async () => !!(await get());
export async function session() { const c = await get(); if (!c) return { status: 'unavailable' }; try { return await c.getSession(); } catch (e) { return { status: 'disconnected', error: { message: e.message } }; } }
export async function signIn(inside) { const c = await get(); if (!c) throw new Error('ChatGPT sign-in is not included in this build.'); within = !!inside; return c.signIn(); }
export async function cancel() { (await get())?.cancelSignIn(); }
export async function signOut() { const c = await get(); return c?.disconnect(); }
export async function models() { const c = await get(); return c ? c.listModels() : []; }
export async function respond({ model, input, instructions, signal }) { const c = await get(); if (!c) throw new Error('ChatGPT is not connected.'); return c.streamResponse({ model, input, instructions, signal }); }
