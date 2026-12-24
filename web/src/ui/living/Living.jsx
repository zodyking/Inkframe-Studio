// Text that is spoken into being: words land as the voice reaches them, or at reading pace when there is none, and the
// ones that mean something act it out. Touch such a word and it does it again.
import './living.css';
import { useEffect, useMemo, useRef } from 'react';
import { beatOf, wordsOf } from '@shared/living.js';
import { play, soundsOn } from '../../lib/foley.js';
import { perform } from './screen.js';
import { burst } from './sparks.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const MOOD = { burn: '#ff7a2b', zap: '#82b1ff', slam: '#ffd23f', cut: '#e0412a', bleed: '#c62828', freeze: '#8fd0ff', shake: '#a89cc8', rage: '#e0412a', ghost: '#a89cc8', love: '#ff8fa3', droop: '#82b1ff', wave: '#4f9fe0', twist: '#a05cc4', drift: '#b7dcff' };
const JOLT = { slam: [[0, 9], [0, -5], [0, 2]], rage: [[-6, 2], [6, -2], [-3, 1]], zap: [[4, -3], [-3, 3], [2, 0]], shake: [[-3, 0], [3, 0], [-2, 0]] };

// A word doing what it means. The page around it, marked data-stage, feels the heavy ones.
// screen: something for the whole app to do at that word.
export function act(el, feel, { big = 1, sound = true, screen } = {}) {
  if (!el?.isConnected || !soundsOn()) return;
  if (screen && !still.matches) perform(screen, el);
  if (!feel) return;
  if (sound) play(feel);
  if (still.matches) return;
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); clearTimeout(el.calm); el.calm = setTimeout(() => el.classList.remove('go'), 2400);
  burst(feel, el.getBoundingClientRect(), big);
  const stage = el.closest('[data-stage]'); if (!stage) return;
  stage.style.setProperty('--mood', MOOD[feel] || '#ffd23f');
  if (JOLT[feel]) stage.animate([{ translate: '0 0' }, ...JOLT[feel].map(([x, y]) => ({ translate: `${x * big}px ${y * big}px` })), { translate: '0 0' }], { duration: 320, easing: 'ease-out' });
}

const Word = ({ w }) => (w.feel ? <span className={`lw f-${w.feel}`} data-feel={w.feel}>{[...w.t].map((c, i) => <i key={i} style={{ '--c': i }}>{c}</i>)}</span> : <span className="lw">{w.t}</span>);
// Words that have been said already: only the ones that can act are pieces of their own.
const Said = ({ text, words }) => { const out = []; let at = 0; for (const w of words) if (w.feel) { out.push(text.slice(at, w.from), <Word key={w.from} w={w} />); at = w.to; } out.push(text.slice(at)); return out; };
const Coming = ({ text, words }) => words.map((w, i) => <span key={i} className="lw-w wait">{text.slice(i ? words[i - 1].to : 0, w.from)}<Word w={w} /></span>);

// guide: useGuide(), to follow its voice. parts: [{ text, as, className } or { node }] for several texts said in one go,
// joined by line breaks. said: nothing left to wait for. quick: the author's own words. grow: takes up room as it comes.
function Speech({ list, full, guide, onDone, onWord, said, quick, grow, as: Box, className }) {
  const root = useRef(), st = useRef({ shown: 0, voice: -1, done: said }), call = useRef({}); call.current = { onDone, onWord, guide };
  const parts = useMemo(() => { let at = 0; return list.map((p) => { if (p.node !== undefined) return p; const words = wordsOf(p.text, p.cues), r = { ...p, words, at }; at += p.text.length + 1; return r; }); }, [full]);
  const words = useMemo(() => parts.flatMap((p) => (p.words || []).map((w) => ({ ...w, from: w.from + p.at }))), [parts]);
  const show = (n, quietly) => {
    if (!root.current) return;
    const s = st.current, els = root.current.querySelectorAll('.lw-w');
    for (; s.shown < n; s.shown++) { const el = els[s.shown], w = words[s.shown]; el?.classList.remove('wait'); if (quietly) el?.classList.add('at-once'); else if ((w.feel || w.screen) && el && s.voice < 0) act(el.lastElementChild, w.feel, { big: quick ? 0.7 : 1, screen: w.screen }); }
    root.current.querySelectorAll('[data-after]').forEach((el) => { if (+el.dataset.after <= s.shown) el.classList.remove('wait'); });
    call.current.onWord?.();
    if (s.shown >= words.length && !s.done) { s.done = true; call.current.onDone?.(); }
  };
  useEffect(() => {
    const s = st.current, key = guide?.key; if (s.done && !key) return;
    let f, next = 0, moved = performance.now(), began = moved; s.voice = -1;
    const step = (t) => {
      if (!root.current) return;
      const h = call.current.guide?.heard(full) ?? null, els = root.current.querySelectorAll('.lw-w');
      let v = -1; if (h > 0) while (v + 1 < words.length && words[v + 1].from < h) v++;
      if (v > s.voice && h !== null) {
        if (els.length) els[s.voice]?.classList.remove('now');
        const from = s.voice + 1; s.voice = v; moved = t; show(Math.max(s.shown, v + 1));
        const said = els.length ? els : null;
        for (let i = from; i <= v; i++) if (words[i].feel || words[i].screen) { const el = said ? said[i]?.lastElementChild : root.current.querySelectorAll('[data-feel]')[words.slice(0, i).filter((w) => w.feel).length]; if (v - i < 3) act(el, words[i].feel, { screen: words[i].screen }); }
        els[v]?.classList.add('now');
      }
      // No voice, or one that keeps everybody waiting: the words go on by themselves.
      if (!s.done && (h === null ? t - began > (quick || s.voice >= 0 ? 0 : 260) : t - moved > 5000)) {
        if (h === null && s.voice >= 0) { els[s.voice]?.classList.remove('now'); s.voice = -1; }
        if (!next) next = t;
        let n = s.shown; while (n < words.length && next <= t) { next += beatOf(words[n].t) * (quick ? 0.22 : 1); n++; }
        if (n > s.shown || !words.length) show(n);
      }
      if (s.done && h === null) { els[s.voice]?.classList.remove('now'); s.voice = -1; return; }
      f = requestAnimationFrame(step);
    };
    f = requestAnimationFrame(step); return () => cancelAnimationFrame(f);
  }, [guide?.key, full]);
  const touch = (e) => {
    const el = e.target.closest?.('[data-feel]');
    if (el && !el.closest('.wait')) { if (e.type === 'click') act(el, el.dataset.feel, { big: 1.5 }); else if (!el.contains(e.relatedTarget)) act(el, el.dataset.feel, { big: 0.35, sound: false }); } else if (e.type === 'click' && !st.current.done) show(words.length, true);
  };
  let after = 0;
  const body = (p) => <><span className="lw-sr">{p.text}</span><span aria-hidden="true">{said ? <Said {...p} /> : <Coming {...p} />}</span></>;
  const own = parts.length === 1 && !parts[0].as, C = ['lw-t', grow && 'grow', className].filter(Boolean).join(' ');
  return <Box ref={root} className={C} onClick={touch} onPointerOver={touch}>{own ? body(parts[0]) : parts.map((p, i) => {
    if (p.node !== undefined) return p.node ? <span key={i} className={'lw-n' + (said ? '' : ' wait')} data-after={after + 1}>{p.node}</span> : null;
    after += p.words.length; const As = p.as || 'p'; return <As key={i} className={p.className}>{body(p)}</As>;
  })}</Box>;
}
// cues: where the AI wants which effect, [[letter, name]], next to a text or in one of the parts.
export function Living({ text = '', cues, parts, as = 'div', ...rest }) {
  const list = (parts || [{ text, cues }]).filter((p) => p && (p.node !== undefined || p.text)), full = list.filter((p) => p.node === undefined).map((p) => p.text).join('\n');
  return <Speech key={full + (rest.said ? '|' : '')} list={list} full={full} as={as} {...rest} />;
}
// What the narrator has to be given so that it says exactly what is shown.
export const spoken = (...texts) => texts.filter(Boolean).join('\n');
