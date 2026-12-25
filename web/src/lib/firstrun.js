// First launch, played again for filming the app on a PC that is already set up. Five clicks on the logo
// under Settings > Updates start it, closing the app ends it. The welcome then asks for both plugs as usual, but
// signs in nowhere and stores nothing: the connections already there do the work. Series from before stay out of sight.
import { useEffect, useState } from 'react';
import { SAMPLE } from '@shared/welcome.js';
import { api } from './api.js';

const KEY = 'ink.first', read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
// Fixed for the life of the page, since starting reloads it.
export const firstRun = read();
export const toWelcome = () => !!firstRun && !read()?.welcomed;
export const welcomed = () => sessionStorage.setItem(KEY, JSON.stringify({ ...firstRun, welcomed: true }));

export const allSeries = async () => { const list = await api.get('/series'); return firstRun ? list.filter((s) => !firstRun.hide.includes(s.id)) : list; };

async function start() {
  const { providers } = await api.get('/settings'), off = [['chatgpt', 'ChatGPT'], ['openrouter', 'OpenRouter']].filter(([id]) => !providers[id]?.connected).map(([, name]) => name);
  if (off.length) return `Connect ${off.join(' and ')} first`;
  const list = await api.get('/series'), sample = list.find((s) => s.name === SAMPLE);
  sessionStorage.setItem(KEY, JSON.stringify({ hide: list.filter((s) => s !== sample).map((s) => s.id) }));
  sessionStorage.removeItem('ink.launched');
  location.hash = ''; location.reload();
}

// The first click shows nothing, the next ones count down, the last one starts. Clicks may be slow, since whoever films
// may not be a person.
const CLICKS = 5, APART = 5000;
export function useFirstRun() {
  const [n, setN] = useState(0), [why, setWhy] = useState('');
  useEffect(() => { if (!n) return; const t = setTimeout(() => setN(0), APART); return () => clearTimeout(t); }, [n]);
  useEffect(() => { if (!why) return; const t = setTimeout(() => setWhy(''), 7000); return () => clearTimeout(t); }, [why]);
  const tap = () => {
    if (firstRun) return;
    setWhy('');
    if (n + 1 < CLICKS) return setN(n + 1);
    setN(0); start().catch((e) => e.message).then((no) => setWhy(no || ''));
  };
  return { tap, say: n > 1 ? CLICKS - n : why };
}
