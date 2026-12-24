// Shared by the two readers of the checker: audit.mjs (what is wrong) and ripple.mjs (what a change broke).
import { chat, safeJSON } from './providers.mjs';
import { plain } from '../../shared/rich.js';

export const arr = (v) => (Array.isArray(v) ? v : []);
export const clip = (s, n) => { const t = plain(String(s ?? '')).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
export const brief = (e) => [`${e.name} (${e.type})`, ...['kind', 'role', 'status', 'age'].map((k) => e.data[k] && `${k}=${e.data[k]}`), e.data.summary && clip(e.data.summary, 80)].filter(Boolean).join(' | ');

export async function ask(task, system, user, signal, maxTokens) {
  const r = await chat({ task, json: true, system, messages: [{ role: 'user', content: user }], signal, maxTokens });
  const out = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, ''));
  if (!Array.isArray(out?.flags)) throw Object.assign(new Error('The check came back unreadable. Try again, or pick another model in Settings.'), { code: 'bad_reply' });
  return { out, cost: +r.usage?.cost || 0 };
}
