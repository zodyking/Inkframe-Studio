import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { useStudio } from './store.jsx';

// The OpenRouter balance, live: every request that costs something is taken off at once, and OpenRouter's own
// figure follows a few seconds later.
const Ctx = createContext({ wallet: null, load: () => {} });
export const useWallet = () => useContext(Ctx);
export const SPENT = 'ink-spent';
const SETTLE = 5e3, IDLE = 5 * 60e3;

export function WalletProvider({ children }) {
  const { settings } = useStudio(), on = !!settings?.providers.openrouter?.connected;
  const [wallet, setWallet] = useState(null), [ticks, setTicks] = useState([]); // ticks: amounts just spent, on their way out
  const seq = useRef(0);
  const load = useCallback(async (fresh) => { const n = ++seq.current; try { const w = await api.get(`/wallet${fresh ? '?fresh=1' : ''}`); if (n === seq.current) setWallet(w); } catch {} }, []);
  useEffect(() => { if (settings) load(true); }, [on, !!settings, load]);
  useEffect(() => {
    if (!on) return;
    let t, last = Date.now();
    const spent = (e) => {
      const cost = e.detail, id = Math.random();
      setWallet((w) => (w?.left == null ? w : { ...w, left: w.left - cost }));
      setTicks((l) => [...l.slice(-3), { id, cost }]); setTimeout(() => setTicks((l) => l.filter((x) => x.id !== id)), 1600);
      clearTimeout(t); t = setTimeout(() => { last = Date.now(); load(true); }, SETTLE);
    };
    const back = () => { if (Date.now() - last > 30e3) { last = Date.now(); load(); } };
    const idle = setInterval(() => { if (!document.hidden) { last = Date.now(); load(); } }, IDLE);
    addEventListener(SPENT, spent); addEventListener('focus', back);
    return () => { clearTimeout(t); clearInterval(idle); removeEventListener(SPENT, spent); removeEventListener('focus', back); };
  }, [on, load]);
  return <Ctx.Provider value={{ wallet, ticks, load }}>{children}</Ctx.Provider>;
}

// A number that runs to its new value instead of jumping.
export function useRunning(to, ms = 700) {
  const [v, setV] = useState(to), at = useRef(to);
  useEffect(() => {
    if (to == null || at.current == null || matchMedia('(prefers-reduced-motion: reduce)').matches) { at.current = to; setV(to); return; }
    const from = at.current, t0 = performance.now(); let f;
    const step = (t) => { const k = Math.min(1, (t - t0) / ms), x = from + (to - from) * (1 - (1 - k) ** 3); at.current = x; setV(x); if (k < 1) f = requestAnimationFrame(step); };
    f = requestAnimationFrame(step); return () => cancelAnimationFrame(f);
  }, [to, ms]);
  return v;
}
