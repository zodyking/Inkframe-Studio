import { useMemo, useRef, useState } from 'react';
import { Mic, Upload, Play, X, Square, Check, Ear, Download, Minus } from 'lucide-react';
import { useStudio } from '../../lib/store.jsx';
import { api } from '../../lib/api.js';
import { useJobs } from '../../lib/jobs.jsx';
import { useNarrator, loadNarrator } from '../../lib/narrator.js';
import { AutoText, Spinner, useAsync } from '../../ui/kit.jsx';
import { fetchAsset, openTake, playTake, record, toWav } from '../../lib/voiceplay.js';
import { ENGINES, FEATURES, LANGS, can, langOfPreset, codeOf } from '@shared/voices.js';
import { pinned } from '@shared/voiceuse.js';
import { VOICES, MODELS, naturalOf } from '@shared/narrator.js';
import { HUE } from './Shape.jsx';
import { gb } from './Takes.jsx';

const sexOf = (v) => (/\bwoman$/i.test(v.note) ? 'Female' : 'Male'), wordsOf = (v) => v.note.replace(/,? ?(wo)?man$/i, '').trim();

// Voicebox's 63 ready-made voices.
export function Gallery({ v, set }) {
  const [lang, setLang] = useState(langOfPreset(v.preset)), [sex, setSex] = useState(''), langs = useMemo(() => [...new Set(VOICES.map((x) => langOfPreset(x.id)))], []);
  const list = VOICES.filter((x) => langOfPreset(x.id) === lang && (!sex || sexOf(x) === sex));
  return (
    <>
      <div className="vcard-h"><div className="fx-pre">{langs.map((l) => <button key={l} className={'chip click' + (l === lang ? ' acc' : '')} onClick={() => setLang(l)}>{l}</button>)}</div>
        <div className="seg">{[['', 'All'], ['Male', 'Men'], ['Female', 'Women']].map(([k, l]) => <button key={k} className={sex === k ? 'on' : ''} onClick={() => setSex(k)}>{l}</button>)}</div></div>
      <div className="vgal">{list.map((x) => (
        <button key={x.id} className={'vpick' + (x.id === v.preset ? ' on' : '')} aria-pressed={x.id === v.preset} onClick={() => set({ preset: x.id, model: x.model, lang: codeOf(langOfPreset(x.id)) })}>
          <i style={{ background: HUE[sexOf(x)] }}>{x.name[0]}</i><span><b>{x.name}</b><small>{[wordsOf(x) || sexOf(x), naturalOf(x.id) && `${naturalOf(x.id)} Hz`].filter(Boolean).join(' · ')}</small></span>{ENGINES[x.model].act && <em>Acts</em>}
        </button>))}</div>
    </>
  );
}

export function Recordings({ v, set }) {
  const { sid, toast, discard } = useStudio(), jobs = useJobs(), state = useNarrator(), file = useRef(), rec = useRef(), [live, setLive] = useState(null), [busy, run] = useAsync(), [hearing, setHearing] = useState('');
  const cur = useRef(); cur.current = v;
  const hear = async (asset) => { setHearing(asset); try { const r = await jobs.run('hear', { asset, lang: v.lang }); set({ samples: cur.current.samples.map((s) => (s.asset === asset ? { ...s, text: r.text } : s)) }); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setHearing(''); loadNarrator(); } };
  const add = (blob, name) => run(async () => { const a = await api.upload(sid, await toWav(blob, name)); set({ samples: [...cur.current.samples, { asset: a.id, text: '' }] }); if (state?.ready) hear(a.id); });
  const stop = async () => { const r = rec.current; if (!r) return; rec.current = null; clearInterval(r.clock); setLive(null); add(await r.stop(), 'Recording'); };
  const start = async () => { try { const r = await record((l) => setLive((x) => x && { ...x, l: [...x.l.slice(-59), l] })); setLive({ s: 0, l: [] }); r.clock = setInterval(() => setLive((x) => { if (!x) return x; if (x.s >= 28) setTimeout(stop); return { ...x, s: x.s + 1 }; }), 1000); rec.current = r; } catch (e) { toast(e.message, 'error'); } };
  return (
    <>
      <div className="vcard-h"><span className="mute small sp">Only a voice you may use</span>
        <button className="btn sm" disabled={busy || !!live || v.samples.length >= 5} onClick={() => file.current.click()}><Upload size={14} />Add file</button><input ref={file} type="file" accept="audio/*,video/*" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) add(f, f.name.replace(/\.\w+$/, '')); }} /></div>
      {v.samples.length < 5 && <div className="rec">{live ? <><button className="btn pri" onClick={stop}><Square size={15} />Stop</button><div className="rec-m">{Array.from({ length: 60 }, (_, i) => <i key={i} style={{ height: `${6 + (live.l[i] || 0) * 90}%` }} />)}</div><b>0:{String(live.s).padStart(2, '0')}</b></> : <button className="btn rec-b" disabled={busy} onClick={start}>{busy ? <Spinner /> : <Mic size={18} />}Record</button>}</div>}
      {v.samples.map((s, i) => (
        <div key={s.asset} className="sample">
          <button className="btn icon sm" aria-label="Play recording" onClick={async () => { try { const o = await openTake(s.asset, fetchAsset(s.asset)); playTake(s.asset, o.buffer); } catch (e) { toast(e.message, 'error'); } }}><Play size={13} /></button>
          <AutoText value={s.text} placeholder={hearing === s.asset ? 'Listening…' : 'Words in this recording'} aria-label="Words in this recording" onChange={(text) => set({ samples: v.samples.map((x, n) => (n === i ? { ...x, text } : x)) })} />
          {state?.ready && <button className="btn sm ai-btn" disabled={!!hearing} onClick={() => hear(s.asset)}>{hearing === s.asset ? <Spinner /> : <Ear size={13} />}Write down</button>}
          <button className="btn ghost icon sm" aria-label="Remove recording" onClick={() => discard([s], 'recording', () => set({ samples: cur.current.samples.filter((x) => x.asset !== s.asset) }))}><X size={13} /></button>
        </div>))}
    </>
  );
}

// What a model can and can't do, in the same order everywhere.
export const Caps = ({ model, all = true }) => <span className="caps">{FEATURES.filter(([k]) => (k !== 'copy' && k !== 'design') && (all || can(model, k))).map(([k, l]) => { const copied = k === 'accent' && can(model, 'copy'), on = copied || can(model, k); return <span key={k} className={on ? 'on' : ''}>{on ? <Check size={12} /> : <Minus size={12} />}{copied ? 'Keeps its accent' : l}</span>; })}<span className="on">{langs(model)}</span></span>;
export const langs = (m) => (ENGINES[m].langs.length > 1 ? `${ENGINES[m].langs.length} languages` : LANGS[ENGINES[m].langs[0]]);

// Which model speaks this voice, for voices that leave a choice.
export const enginesOf = (v) => (v.src === 'design' ? [] : Object.entries(ENGINES).filter(([, e]) => e.use === v.src && (v.src === 'own' || e.engine === ENGINES[v.model].engine)));
export function EnginePick({ v, set }) {
  const { settings, nav } = useStudio(), state = useNarrator(), other = pinned(v, 'take', settings?.voices);
  return (<>
    <div className="vmodels">{enginesOf(v).map(([id, e]) => <button key={id} className={'vmodel' + (id === v.model ? ' on' : '')} aria-pressed={id === v.model} onClick={() => set({ model: id })}><span className="row"><b>{e.name}</b><small className="sp ell">{e.note}</small><Speed n={e.speed} /><em>{state?.models?.includes(id) ? <Check size={13} /> : <><Download size={11} />{gb(MODELS[id])}</>}</em></span><Caps model={id} /></button>)}</div>
    {other && other !== v.model && <button className="wl small vs-pin" onClick={() => nav('settings', 'voices')}>Settings plays takes with {ENGINES[other].name}</button>}
  </>);
}
export const Speed = ({ n }) => <span className="spd" title={`Speed ${n} of 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}</span>;
export const LangPick = ({ v, set }) => <select className="sel" aria-label="Language" value={v.lang} onChange={(e) => set({ lang: e.target.value })}>{ENGINES[v.model].langs.map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}</select>;
