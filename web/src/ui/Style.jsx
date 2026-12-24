// The art style of the open series: a sample scene drawn in it, starting points, and the words behind it.
// Reads and saves the open series itself, so it fits on the Story page and in the project wizard alike.
import './style.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Images, Maximize2, SquareSplitHorizontal, Trash2, Upload, Wand2, X } from 'lucide-react';
import { SLOTS, PRESETS, STYLE_KEYS, addTake, chooseTake, dropTake, isCurrent, mangaFinish, mangaMono, presetFields, presetOf, sampleOf, styleSig, takesOf } from '@shared/style.js';
import { isMono } from '@shared/palette.js';
import { api, assetUrl } from '../lib/api.js';
import { copyWithImage } from '../lib/copyprompt.js';
import { useConnected, useStudio } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { AutoText, Lightbox, useAsync } from './kit.jsx';
import { Label } from './Draft.jsx';
import { JobBar } from './Tasks.jsx';

const SCENE = '/api/style-scene';
const READS = ['image/png', 'image/jpeg', 'image/webp'];

// The sample for one medium. take: { asset, of } or null. current: it still fits the words. busy: the running task.
export function useStyleArt(slot = 'anime') {
  const { series, sid, saved, saveSeries } = useStudio(), { jobs, run } = useJobs(), [, go] = useAsync();
  const d = series?.data || {};
  const busy = Object.values(jobs).find((j) => LIVE(j) && j.kind === 'style' && j.sid === sid && JSON.parse(j.key).slot === slot);
  // The task list merges the finished sample into the open series.
  const draw = useCallback(() => go(async () => { await saved(); await run('style', { slot }).catch((e) => { if (!e.cancelled) throw e; }); }), [go, saved, run, slot]);
  const add = useCallback((file) => go(async () => {
    if (!READS.includes(file.type)) throw new Error('Use a PNG, JPEG or WebP picture');
    const a = await api.upload(sid, file);
    saveSeries((s) => (s.id === sid ? { data: { styleArt: addTake(s.data.styleArt, slot, { asset: a.id, of: styleSig(s.data, slot), own: true }) } } : {}));
  }), [go, saveSeries, sid, slot]);
  return { take: sampleOf(d, slot), current: isCurrent(d, slot), busy, draw, add };
}

// The sample on its own, or the bundled scene while there is none.
export function StyleDemo({ slot = 'anime', className = '' }) {
  const { series } = useStudio(), take = sampleOf(series?.data, slot);
  return <img className={'sty-pic ' + className} src={take ? assetUrl(take.asset) : SCENE} alt={take ? `${SLOTS[slot].label} style sample` : 'Base scene'} draggable={false} />;
}

function Stage({ slot, setSlot, art }) {
  const { series, sid, saved, saveSeries, toast } = useStudio(), { cancel } = useJobs(), can = useConnected('image'), [, go] = useAsync();
  const [split, setSplit] = useState(null), [big, setBig] = useState(null), [price, setPrice] = useState(null), file = useRef();
  const { take, current, busy, draw, add } = art, d = series.data, takes = takesOf(d, slot), off = !!d.styleArt?.off;
  useEffect(() => { if (can) api.get('/style-price').then((r) => setPrice(r.each ?? null)).catch(() => {}); }, [can]);
  useEffect(() => { setSplit(null); }, [slot, take?.asset]);
  // A picture made elsewhere can be pasted straight in.
  useEffect(() => {
    const paste = (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f && !e.target.closest?.('input, textarea, [contenteditable=true]')) { e.preventDefault(); add(f); } };
    addEventListener('paste', paste); return () => removeEventListener('paste', paste);
  }, [add]);
  const copy = () => go(async () => {
    await saved();
    const { prompt } = await api.get(`/series/${sid}/style-prompt?slot=${slot}`);
    const both = await copyWithImage(prompt, SCENE).then(() => true, () => false);
    if (!both) await navigator.clipboard.writeText(prompt);
    toast(both ? 'Prompt and scene copied' : 'Prompt copied. Attach the scene picture.', 'ok');
  });
  const setArt = (styleArt) => saveSeries({ data: { styleArt } });
  const stale = take && !current;
  return (
    <div className="sty-stage">
      <div className="sty-frame">
        <StyleDemo slot={slot} />
        {split !== null && <>
          <img className="sty-pic sty-base" src={SCENE} alt="" draggable={false} style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
          <i className="sty-cut" style={{ left: `${split}%` }} />
          <input type="range" min="0" max="100" step="0.5" value={split} onChange={(e) => setSplit(+e.target.value)} aria-label="Compare with the base scene" />
        </>}
        <div className="seg sty-slot">{Object.entries(SLOTS).map(([k, s]) => <button key={k} className={k === slot ? 'on' : ''} aria-pressed={k === slot} onClick={() => setSlot(k)}>{s.label}</button>)}</div>
        {take ? <div className="sty-tools">
          <button className={'btn sm icon' + (split !== null ? ' pri' : '')} title="Compare" aria-label="Compare" aria-pressed={split !== null} onClick={() => setSplit(split === null ? 50 : null)}><SquareSplitHorizontal size={15} /></button>
          <button className="btn sm icon" title="Enlarge" aria-label="Enlarge" onClick={() => setBig(assetUrl(take.asset))}><Maximize2 size={15} /></button>
        </div> : <span className="sty-tag">Base scene</span>}
        {busy && <div className="sty-busy" role="status"><b>{busy.state === 'queued' ? 'Waiting' : 'Drawing your style'}</b><JobBar job={busy} /><button className="btn sm" onClick={() => cancel(busy.id)}><X size={14} />Stop</button></div>}
      </div>
      {stale && !busy && <div className="banner warn"><AlertTriangle size={15} /><span className="sp">Style changed since this was drawn</span><button className="btn sm" onClick={() => setArt(chooseTake(d, slot, take.asset))}>Keep</button></div>}
      <div className="sty-acts">
        {can && <button className={'btn' + (current ? '' : ' pri')} disabled={!!busy} onClick={draw}><Wand2 size={15} />{take ? 'Redraw' : 'Draw sample'}{price ? <small>${price.toFixed(price < 0.1 ? 3 : 2)}</small> : null}</button>}
        <button className={'btn' + (can || current ? '' : ' pri')} onClick={copy}>{!can && <Copy size={15} />}Copy prompt</button>
        <button className="btn" onClick={() => file.current.click()}>{!can && <Upload size={15} />}Add picture</button>
        <input ref={file} type="file" hidden accept={READS.join()} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) add(f); }} />
      </div>
      {takes.length > 1 && <div className="sty-takes" role="group" aria-label="Samples">{takes.map((t, i) => <span key={t.asset} className={t.asset === take.asset ? 'on' : ''}>
        <button aria-label={`Sample ${takes.length - i}`} aria-pressed={t.asset === take.asset} onClick={() => setArt(chooseTake(d, slot, t.asset))}><img src={assetUrl(t.asset)} alt="" draggable={false} /></button>
        <button className="sty-x" title="Remove" aria-label={`Remove sample ${takes.length - i}`} onClick={() => setArt(dropTake(d.styleArt, slot, t.asset))}><Trash2 size={12} /></button></span>)}</div>}
      {take && <label className="sty-use"><input type="checkbox" checked={!off} onChange={(e) => setArt({ ...d.styleArt, off: !e.target.checked })} /><Images size={15} /><span>Guide every new picture</span></label>}
      <Lightbox src={big} onClose={() => setBig(null)} />
    </div>
  );
}

function Presets() {
  const { series, saveSeries, toast } = useStudio(), d = series.data, on = presetOf(d);
  const pick = (p) => {
    if (p === on) return;
    const was = Object.fromEntries(STYLE_KEYS.map((k) => [k, d[k] || '']));
    saveSeries({ data: presetFields(p) });
    // Going from one untouched starting point to another loses nothing.
    if (!on && STYLE_KEYS.some((k) => was[k].trim())) toast(`${p.name} applied`, 'ok', { label: 'Undo', run: () => saveSeries((s) => (s.id === series.id ? { data: was } : {})) });
  };
  return <div className="sty-presets" role="group" aria-label="Starting points">{PRESETS.map((p) => <button key={p.id} className={p === on ? 'on' : ''} aria-pressed={p === on} onClick={() => pick(p)}>
    <i>{p.swatch.map((c) => <b key={c} style={{ background: c }} />)}</i><span>{p.name}</span>{p === on && <Check size={14} strokeWidth={3} />}</button>)}</div>;
}

// compact: for a wizard step. Shows the fields that matter most.
export function StylePicker({ compact }) {
  const { series, saveSeries } = useStudio(), [slot, setSlot] = useState('anime'), [typing, setTyping] = useState(false), art = useStyleArt(slot);
  if (!series) return null;
  const d = series.data, finish = SLOTS[slot].finish;
  const bw = mangaMono(d), ink = (v) => saveSeries({ data: { mangaInk: v, mangaStyle: mangaFinish({ ...d, mangaInk: v }) } });
  // Writing the finish in the other ink is a change of mind about the pick.
  const type = (k, v) => saveSeries({ data: { [k]: v, ...(k === 'mangaStyle' && d.mangaInk && isMono(v) !== bw ? { mangaInk: '' } : {}) } });
  const line = (k, label, ph) => <div key={k}><Label text={{ at: 'series', k }}>{label}</Label><AutoText className="ta" value={k === 'mangaStyle' && !typing ? mangaFinish(d) : d[k]} onFocus={k === 'mangaStyle' ? () => { if (mangaFinish(d) !== (d.mangaStyle || '').trim()) saveSeries({ data: { mangaStyle: mangaFinish(d) } }); setTyping(true); } : undefined} onBlur={k === 'mangaStyle' ? () => setTyping(false) : undefined} onChange={(v) => type(k, v)} placeholder={ph} aria-label={label} /></div>;
  return (
    <div className={'sty' + (compact ? ' compact' : '')}><div className="sty-in">
      <Stage slot={slot} setSlot={setSlot} art={art} />
      <div className="sty-words">
        <Presets />
        {line('artStyle', 'Style', 'Line weight, shading, proportions')}
        {line('coloring', 'Color script', 'Teal, coral and pearl')}
        {slot === 'manga' && <div><label className="f">Manga pages</label><div className="seg" role="group" aria-label="Manga pages">{[[false, 'Color'], [true, 'Black and white']].map(([v, l]) => <button key={l} className={bw === v ? 'on' : ''} aria-pressed={bw === v} onClick={() => ink(v ? 'bw' : 'color')}>{l}</button>)}</div></div>}
        {line(finish, `${SLOTS[slot].label} finish`, slot === 'manga' ? bw ? 'Black and white, screentones' : 'Clean inking, soft shading' : 'Cel shading, cinematic lighting')}
        {!compact && line('negative', 'Never draw', 'text, watermark')}
      </div>
    </div></div>
  );
}
