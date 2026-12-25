// A stand-in OpenRouter for the live test of the first launch played again:  node tests/live/accounts.mjs <port> <token>
// connects an open app to it, adds a series of its own, and stays up until it is stopped.
import { studio } from '../lib/studio.mjs';

const s = await studio({ lag: 200 }), [port, token] = process.argv.slice(2);
const call = async (method, path, body) => { const r = await fetch(`http://127.0.0.1:${port}/api${path}`, { method, headers: { 'x-inkframe': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
for (let i = 0; ; i++) try { await call('GET', '/update'); break; } catch (e) { if (i > 300) throw e; await new Promise((ok) => setTimeout(ok, 400)); }
await call('PUT', '/providers/openrouter', { key: 'live', base: s.base });
if (!(await call('GET', '/series')).some((x) => x.name === 'Mine from before')) await call('POST', '/series', { name: 'Mine from before' });
const { providers } = await call('GET', '/settings');
console.log(`ready chatgpt=${providers.chatgpt.connected} openrouter=${providers.openrouter.connected}`);
