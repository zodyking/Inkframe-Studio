// Stand-in accounts for the live test of the first launch played again:  node tests/live/accounts.mjs sign <state folder>
// signs the app in to a made-up ChatGPT account before it opens;  node tests/live/accounts.mjs serve <port> <token>
// connects an open app to a stand-in for OpenRouter, adds a series of its own, and stays up until it is stopped.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [what, ...rest] = process.argv.slice(2);
if (what === 'sign') {
  const dir = join(rest[0], 'account'), savedAt = new Date().toISOString(); mkdirSync(dir, { recursive: true });
  const profile = { version: 1, id: 'live', label: 'Live', clientId: 'live-test', status: 'connected', scopes: [], savedAt, identity: { email: 'live@person.test' }, credentials: { accessToken: 'live', expiresAt: Date.now() + 864e5 } };
  writeFileSync(join(dir, 'chatgpt-auth.json'), JSON.stringify({ version: 2, activeProfileId: 'live', profiles: [profile], pendingRegistrations: [] }), { mode: 0o600 });
} else {
  const { studio } = await import('../lib/studio.mjs'), s = await studio({ lag: 200 }), [port, token] = rest;
  const call = async (method, path, body) => { const r = await fetch(`http://127.0.0.1:${port}/api${path}`, { method, headers: { 'x-inkframe': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
  for (let i = 0; ; i++) try { await call('GET', '/update'); break; } catch (e) { if (i > 300) throw e; await new Promise((ok) => setTimeout(ok, 400)); }
  await call('PUT', '/providers/openrouter', { key: 'live', base: s.base });
  if (!(await call('GET', '/series')).some((x) => x.name === 'Mine from before')) await call('POST', '/series', { name: 'Mine from before' });
  const { providers } = await call('GET', '/settings');
  console.log(`ready chatgpt=${providers.chatgpt.connected} openrouter=${providers.openrouter.connected}`);
}
