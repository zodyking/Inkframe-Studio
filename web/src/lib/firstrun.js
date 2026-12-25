// First launch, played again for filming the app on a PC that is already set up. Typing the word on the project
// picker starts it, typing it again or closing the app ends it. The welcome then asks for both plugs as usual, but
// signs in nowhere and stores nothing: the connections already there do the work. Series from before stay out of sight.
import { useEffect, useRef } from 'react';
import { SAMPLE, spelled } from '@shared/welcome.js';
import { api } from './api.js';

const KEY = 'ink.first', read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
// Fixed for the life of the page, since starting and ending both reload it.
export const firstRun = read();
export const toWelcome = () => !!firstRun && !read()?.welcomed;
export const welcomed = () => sessionStorage.setItem(KEY, JSON.stringify({ ...firstRun, welcomed: true }));

export const allSeries = async () => { const list = await api.get('/series'); return firstRun ? list.filter((s) => !firstRun.hide.includes(s.id)) : list; };

async function start(settings, toast) {
  if (!['chatgpt', 'openrouter'].every((id) => settings?.providers[id]?.connected)) return toast('Connect ChatGPT and OpenRouter first', 'warn');
  const list = await api.get('/series'), sample = list.find((s) => s.name === SAMPLE);
  sessionStorage.setItem(KEY, JSON.stringify({ hide: list.filter((s) => s !== sample).map((s) => s.id) }));
  sessionStorage.removeItem('ink.launched');
  location.hash = ''; location.reload();
}
function end() { sessionStorage.removeItem(KEY); location.hash = ''; location.reload(); }

export function useFirstRun(settings, toast) {
  const typed = useRef('');
  useEffect(() => {
    const add = (text) => { typed.current = (typed.current + text).slice(-40); if (!spelled(typed.current)) return; typed.current = ''; if (firstRun) end(); else start(settings, toast).catch((e) => toast(e.message, 'error')); };
    const off = (e) => document.documentElement.dataset.launch || e.target.closest?.('input, textarea, [role=dialog]');
    const key = (e) => { if (e.key.length === 1 && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !off(e)) add(e.key); };
    const paste = (e) => { if (!off(e)) add(e.clipboardData?.getData('text').trim() || ''); };
    addEventListener('keydown', key); addEventListener('paste', paste);
    return () => { removeEventListener('keydown', key); removeEventListener('paste', paste); };
  }, [settings, toast]);
}
