// First launch, played again for filming the app on a PC that is already set up. Five clicks on the logo of
// the project picker start it, five more or closing the app end it. The welcome then asks for both plugs as usual, but
// signs in nowhere and stores nothing: the connections already there do the work. Series from before stay out of sight.
import { useRef } from 'react';
import { SAMPLE } from '@shared/welcome.js';
import { api } from './api.js';

const KEY = 'ink.first', read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
// Fixed for the life of the page, since starting and ending both reload it.
export const firstRun = read();
export const toWelcome = () => !!firstRun && !read()?.welcomed;
export const welcomed = () => sessionStorage.setItem(KEY, JSON.stringify({ ...firstRun, welcomed: true }));

export const allSeries = async () => { const list = await api.get('/series'); return firstRun ? list.filter((s) => !firstRun.hide.includes(s.id)) : list; };

async function start(toast) {
  const { providers } = await api.get('/settings'), off = [['chatgpt', 'ChatGPT'], ['openrouter', 'OpenRouter']].filter(([id]) => !providers[id]?.connected).map(([, name]) => name);
  if (off.length) return toast(`First launch can't play: ${off.join(' and ')} ${off.length > 1 ? 'are' : 'is'} not connected. Connect in Settings > Connections.`, 'error');
  const list = await api.get('/series'), sample = list.find((s) => s.name === SAMPLE);
  sessionStorage.setItem(KEY, JSON.stringify({ hide: list.filter((s) => s !== sample).map((s) => s.id) }));
  sessionStorage.removeItem('ink.launched');
  location.hash = ''; location.reload();
}
function end() { sessionStorage.removeItem(KEY); location.hash = ''; location.reload(); }

// Clicks may be slow, since whoever films may not be a person.
const CLICKS = 5, APART = 5000;
export function useFirstRun(toast) {
  const n = useRef(0), last = useRef(0);
  return () => {
    n.current = Date.now() - last.current < APART ? n.current + 1 : 1; last.current = Date.now();
    if (n.current < CLICKS) return;
    n.current = 0;
    if (firstRun) end(); else start(toast).catch((e) => toast(`First launch can't play: ${e.message}`, 'error'));
  };
}
