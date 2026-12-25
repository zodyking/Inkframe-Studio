// Connecting in the demo. No page opens, nothing is asked for and nothing leaves this computer: the app's own
// "Waiting" screen shows for a moment and then the connection is on.
import { Settings } from '../server/db.mjs';

const WAIT = 2600, KEY = 'demo.chatgpt'; let cancelled = null, busy = false;
const pause = () => new Promise((ok, no) => { const t = setTimeout(ok, WAIT); cancelled = () => { clearTimeout(t); no(Object.assign(new Error('Sign-in was cancelled.'), { status: 400, code: 'cancelled' })); }; });
export const cancel = () => cancelled?.();

export const chatgpt = {
  settle() {}, available: async () => true, cancel,
  session: async () => (busy ? { status: 'connecting' } : Settings.get(KEY) ? { status: 'connected', account: { planType: 'demo' } } : { status: 'disconnected' }),
  signIn: async () => { busy = true; try { await pause(); Settings.set(KEY, { on: true }); return chatgpt.session(); } finally { busy = false; } },
  signOut: async () => { Settings.set(KEY, null); },
  models: async () => [{ slug: 'gpt-6.2-sol', displayName: 'GPT-6.2 Sol' }, { slug: 'gpt-6-luna', displayName: 'GPT-6 Luna' }],
  respond: async ({ input, instructions }) => globalThis.demoStudio.respond({ input, instructions }),
};
export const openrouter = { cancel, signIn: async () => { await pause(); return 'demo'; }, check: async () => {}, credits: () => ({ ok: true }) };
