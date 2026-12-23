// Editing an episode's cut: undo history and the one way to change it, shared by Storyboard, Shoot and Edit.
import { useCallback, useEffect, useRef } from 'react';
import { applyOps, carryMedia, onlyMedia } from '@shared/editor.js';
import { useStudio } from './store.jsx';

// ---------- Undo: every change to the episode, coalesced into bursts ----------
export function useHistory(e, update) {
  const h = useRef({ past: [], future: [], prev: e.data, updated: e.updated, at: 0, skip: false });
  useEffect(() => {
    const s = h.current;
    const outside = s.updated !== e.updated; s.updated = e.updated;
    if (s.prev === e.data) return;
    // Art, clips and voices arriving from the AI are not an edit: undo keeps them.
    if (outside) { s.skip = false; const add = (d) => carryMedia(s.prev, e.data, d); s.past = s.past.map(add); s.future = s.future.map(add); if (!onlyMedia(s.prev, e.data)) { s.past.push(add(s.prev)); s.future = []; s.at = 0; } }
    else if (s.skip) s.skip = false;
    else { const now = Date.now(); if (now - s.at > 700) { s.past.push(s.prev); if (s.past.length > 200) s.past.shift(); s.future = []; } s.at = now; }
    s.prev = e.data;
  }, [e.data, e.updated]);
  const go = useCallback((from, to) => {
    const s = h.current; if (!s[from].length) return false;
    const d = s[from].pop(); s[to].push(s.prev); s.skip = true; s.at = 0;
    update(e.id, (cur) => ({ ...cur, data: d }));
    return true;
  }, [e.id, update]);
  // brk: the next change is its own undo step. quiet: apply to every version without making a step.
  const brk = useCallback(() => { h.current.at = 0; }, []);
  const quiet = useCallback((fn) => { const s = h.current; s.past = s.past.map(fn); s.future = s.future.map(fn); s.skip = true; }, []);
  return { brk, quiet, undo: () => go('past', 'future'), redo: () => go('future', 'past'), can: () => [h.current.past.length > 0, h.current.future.length > 0] };
}

// run(ops) applies cut operations as one undo step and returns the id of anything it made.
export function useCut(e) {
  const { update } = useStudio(), hist = useHistory(e, update);
  const latest = useRef(e.data); latest.current = e.data;
  const run = useCallback((ops) => {
    if (ops.some((o) => !/^set_/.test(o.op))) hist.brk();
    const next = applyOps(latest.current, ops);
    latest.current = next;
    update(e.id, (cur) => ({ ...cur, data: next }));
    return next._last;
  }, [e.id, update, hist.brk]);
  return { run, hist };
}
export const typing = (el) => el && (el.isContentEditable || (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(range|checkbox|color|button|file)$/.test(el.type))));
// The shot being worked on is remembered between Storyboard, Shoot and Edit.
export const lastShot = { get: (id) => sessionStorage.getItem(`ink.shot.${id}`), set: (id, shot) => { try { sessionStorage.setItem(`ink.shot.${id}`, shot || ''); } catch { /* storage full */ } } };
