import { useEffect, useState } from 'react';
import { api } from './api.js';

// Whether this PC can speak for the narrator yet: { supported, ready, models, version, size }.
let last = null; const subs = new Set();
export const loadNarrator = () => api.get('/voicebox').then((s) => { last = s; subs.forEach((f) => f(s)); return s; }).catch(() => last);
export function useNarrator() {
  const [s, set] = useState(last);
  useEffect(() => { subs.add(set); if (last) set(last); else loadNarrator(); return () => { subs.delete(set); }; }, []);
  return s;
}
