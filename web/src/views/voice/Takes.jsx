import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square, X, Check, Dices, Volume2, Smile, Download } from 'lucide-react';
import { useStudio } from '../../lib/store.jsx';
import { api, assetUrl } from '../../lib/api.js';
import { useJobs, LIVE, progressOf, useTick } from '../../lib/jobs.jsx';
import { useNarrator, loadNarrator } from '../../lib/narrator.js';
import { Menu, Spinner, useMenu } from '../../ui/kit.jsx';
import { dressed as shaped, fetchAsset, openTake, playTake, stopTake, usePlaying } from '../../lib/voiceplay.js';
import { DESIGNER, ENGINES, LANGS, MOODS, TAGS, codeOf, effect, hzOf, paceAt, paceOf, pitchAt, quickRequest, request, speakable } from '@shared/voices.js';
import { requestFor } from '@shared/voiceuse.js';
import { heardAccent } from '@shared/accents.js';
import { MODELS, SAMPLES } from '@shared/narrator.js';
import { PacePick } from './Shape.jsx';

export const gb = (mb) => (mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${mb} MB`);

// The sound, with its melody drawn over it.
function Wave({ take, sound, k }) {
  const on = usePlaying(), mine = on.key === k, x = mine ? on.at / on.dur : 0, { peaks, pitch } = sound, top = Math.max(0.05, ...peaks), hz = pitch.hz.filter(Boolean);
  const lo = Math.log(Math.min(...hz, 400) * 0.94), hi = Math.log(Math.max(...hz, 80) * 1.06), W = 640, H = 84, y = (f) => H - 8 - ((Math.log(f) - lo) / (hi - lo)) * (H - 16);
  const line = useMemo(() => { let d = '', pen = false; pitch.hz.forEach((f, i) => { if (!f) { pen = false; return; } d += `${pen ? 'L' : 'M'}${((i * pitch.step) / sound.buffer.duration) * W} ${y(f).toFixed(1)}`; pen = true; }); return d; }, [pitch]);
  return (
    <svg className="wave" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={take.text} onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); playTake(k, sound.buffer, ((e.clientX - r.left) / r.width) * sound.buffer.duration); }}>
      {peaks.map((p, i) => { const h = Math.max(2, (p / top) * (H - 12)); return <rect key={i} x={i * 4 + 0.6} y={(H - h) / 2} width="2.8" height={h} rx="1.4" className={i / peaks.length < x ? 'on' : ''} />; })}
      <path d={line} className="melody" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Trying a voice: say something, hear it, keep the good ones.
export default function Takes({ subject, onLock, onPace }) {
  const { sid, series, saveSeries, settings, toast } = useStudio(), jobs = useJobs(), state = useNarrator(), on = usePlaying(), { id, t, v, c } = subject;
  const all = series.data.voiceTakes || {}, takes = all[id] || [], latest = useRef(); latest.current = series;
  const keep = (l) => saveSeries({ data: { voiceTakes: { ...(latest.current.data.voiceTakes || {}), [id]: l } } }), drop = (gone) => gone.forEach((x) => setTimeout(() => api.del(`/series/${sid}/takes/${x.id}`).catch(() => {}), 1500));
  const designed = !v || v.src === 'design', has = (m) => state?.models?.includes(m);
  const [full, setFull] = useState(false), real = !designed || full, req = real ? requestFor(v || { src: 'design', traits: t, lang: codeOf(t.lang) }, 'take', settings?.voices) : quickRequest(t, c?.name || v?.name || '');
  const eng = ENGINES[req.model], lang = LANGS[req.lang], sample = (c?.data.catchphrases || []).find((x) => lang === 'English' && x.split(' ').length > 4) || SAMPLES[lang] || SAMPLES.English;
  const [typed, setTyped] = useState(null), text = typed ?? sample, [mood, setMood] = useState(''), box = useRef(), moods = useMenu(), tags = useMenu();
  const [job, setJob] = useState(null), live = job && jobs.jobs[job], busy = !!job, [open, setOpen] = useState(null), take = takes.find((x) => x.id === open) || takes[0];
  useTick(busy);
  // Takes are kept at their own pace, and the pace chosen is put on as they play. Older ones already carry it.
  const fx = v ? v.fx : [], rate = v ? paceOf(v) : request({ src: 'design', traits: t }).pace, pace = !take || take.raw || (v && v.src !== 'design') ? rate : 1, dressed = (fx.some((x) => x.enabled) || Math.abs(pace - 1) > 0.004), key = take && (dressed ? `${take.id}${JSON.stringify(fx)}${pace}` : take.id);
  const [sound, setSound] = useState(null), [wait, setWait] = useState(false), auto = useRef(null), heard = useRef(null);
  // What this take was asked to be. When that has changed since, the page says so.
  const { pace: _, fx: __, ...what } = req, sig = JSON.stringify(what), stale = take?.sig && take.sig !== sig && take.by === eng.name && !!take.quick === !real, look = JSON.stringify([fx, rate]), shape = useRef(look);
  useEffect(() => { stopTake(); setSound(null); heard.current = null; return stopTake; }, [id]);
  useEffect(() => {
    if (!take) return; let off = false; const again = heard.current === take.id || shape.current !== look; shape.current = look;
    const h = setTimeout(async () => { setWait(true); try { const s = await openTake(key, dressed ? shaped(take.id, fx, pace) : fetchAsset(take.id)); if (off) return; setSound({ key, id: take.id, ...s }); if (auto.current === take.id || again) { auto.current = null; heard.current = take.id; playTake(key, s.buffer); } } catch (e) { if (!off) toast(e.message, 'error'); } finally { if (!off) setWait(false); } }, dressed && sound ? 160 : 0);
    return () => { off = true; clearTimeout(h); };
  }, [key]);
  const say = async (more) => {
    const ask = { ...req, ...more, fx: [], pace: 1 }; setJob('wait');
    try {
      const p = jobs.run('voice', { text: text.trim() || sample, direction: eng.act ? mood : '', voice: ask }, `${c?.name || v.name}: take`, (j) => setJob(j.id)), a = await p;
      const cur = latest.current.data.voiceTakes?.[id] || [], next = [{ id: a.id, text: text.trim() || sample, mood: eng.act ? mood : '', by: eng.name, quick: !real, raw: true, sig: more ? undefined : sig, at: Date.now() }, ...cur];
      auto.current = a.id; keep(next.slice(0, 8)); drop(next.slice(8)); setOpen(a.id);
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setJob(null); loadNarrator(); }
  };
  // An accent is judged by ear: picking one speaks the line again.
  const accent = v?.src === 'preset' ? v.accent : t.accent, had = useRef([v?.src, accent]), instant = req.model === 'kokoro';
  useEffect(() => { const [src, was] = had.current; had.current = [v?.src, accent]; if (src !== v?.src || was === accent) return; if (state?.ready && instant && !busy && (!accent || heardAccent(accent))) say(); }, [accent, v?.src]);
  const deaf = designed && !real && t.accent && !(req.accent || '').length;
  const toggle = () => { if (on.key === key) { heard.current = null; return stopTake(); } if (sound?.key === key) { heard.current = take.id; playTake(key, sound.buffer); } };
  const mid = sound?.id === take?.id && sound?.pitch.mid, off = v?.src === 'design' && mid && !take.quick ? Math.round(12 * Math.log2(hzOf(t) / mid) * 2) / 2 : 0;
  const add = (tag) => { const el = box.current, p = el?.selectionStart ?? text.length; setTyped(`${text.slice(0, p)}[${tag}] ${text.slice(p)}`); tags.close(); };
  const canSpeak = !v || speakable(v), size = has(req.model) ? 0 : MODELS[req.model];
  const list = takes.length > 0 && <div className="take-l">{takes.map((x) => (
        <div key={x.id} className={'take' + (x.id === take.id ? ' on' : '')}>
          <button className="take-b" onClick={() => { if (x.id === take.id) return toggle(); auto.current = x.id; setOpen(x.id); }}><Play size={12} /><span className="ell">{x.text}</span><small>{[x.quick ? 'Draft' : x.by, x.mood].filter(Boolean).join(' · ')}</small></button>
          <a className="btn ghost icon sm" aria-label="Save sound" href={assetUrl(x.id)} download={`${c?.name || v.name}.wav`}><Download size={13} /></a>
          <button className="btn ghost icon sm" aria-label="Delete take" onClick={() => { if (x.id === take.id) { stopTake(); setSound(null); } keep(takes.filter((y) => y.id !== x.id)); drop([x]); }}><X size={13} /></button>
        </div>))}</div>;
  return (
    <section className="vcard takes">
      {take && <div className="take-now">
        <button className="btn pri icon play" aria-label={on.key === key ? 'Stop' : 'Play'} disabled={sound?.key !== key} onClick={toggle}>{wait && sound?.key !== key ? <Spinner /> : on.key === key ? <Square size={16} /> : <Play size={18} />}</button>
        <div className="sp">{sound?.id === take.id ? <Wave take={take} sound={sound} k={key} /> : <div className="wave" />}</div>
        <div className="heard">{stale ? <span className="stale">Changed since this take</span> : mid ? <><b>{Math.round(mid)} Hz</b><span>{pitchAt(mid, t)} pitch</span></> : null}{!stale && Math.abs(off) >= 1.5 && <button className="btn sm" onClick={() => subject.set({ look: undefined, fx: [effect('pitch_shift', { semitones: Math.max(-12, Math.min(12, off)) }), ...fx.filter((x) => x.type !== 'pitch_shift')] })}>Tune to {t.pitch.toLowerCase()}</button>}</div>
        {onLock && !take.quick && v?.src === 'design' && <button className="btn pri" title="Every line will copy this take" onClick={() => onLock(take)}><Check size={15} />Keep this voice</button>}
      </div>}
      {state?.ready ? <>
        <div className="say-in">
          <textarea ref={box} className="ta" rows={1} value={text} maxLength={1200} aria-label="Line to try" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !busy && canSpeak) say(); }} />
          {busy ? <button className="btn" onClick={() => jobs.cancel(job)}><Square size={14} />Stop</button> : <button className="btn pri" disabled={!canSpeak} onClick={() => say()}><Volume2 size={16} />Speak{size ? ` · ${gb(size)}` : ''}</button>}
        </div>
        <div className="row take-r">
          <PacePick value={paceAt(rate)} onPick={onPace} />
          {designed && <div className="seg"><button className={full ? '' : 'on'} title="Heard in seconds" onClick={() => setFull(false)}>Draft</button><button className={full ? 'on' : ''} title="Made from the whole description" onClick={() => setFull(true)}>Final voice{has(DESIGNER) ? '' : ` · ${gb(MODELS[DESIGNER])}`}</button></div>}
          {eng.act && <button className={'btn sm' + (mood ? ' ai-btn' : '')} onClick={moods.open}><Smile size={14} />{mood || 'Delivery'}{mood && <X size={12} onClick={(e) => { e.stopPropagation(); setMood(''); }} />}</button>}
          {eng.tags && <button className="btn sm" onClick={tags.open}><Smile size={14} />Laughs & sighs</button>}
          {v && real && v.src !== 'preset' && <button className="btn sm" title="Another reading of the same voice" disabled={busy || !canSpeak} onClick={() => { const seed = Math.floor(Math.random() * 1e6); subject.set({ seed }); say({ seed }); }}><Dices size={14} />Try another reading</button>}
          {deaf && <span className="small mute">{t.accent} is heard in the final voice</span>}
          {busy && <span className="row small mute sp">{live?.total ? <span className="gen-bar" style={{ width: 120 }}><i style={{ width: `${Math.max(3, progressOf(live) * 100)}%` }} /></span> : <Spinner />}{live?.note || (live && !LIVE(live) ? '' : 'Starting')}</span>}
        </div>
        {list}
      </> : <><Setup state={state} />{list}</>}
      {moods.anchor && <Menu anchor={moods.anchor} onClose={moods.close} width={250}><input autoFocus className="inp" placeholder="Say it like…" onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value.trim()) { setMood(e.target.value.trim()); moods.close(); } }} />{MOODS.map(([n, s]) => <button key={n} onClick={() => { setMood(s); moods.close(); }}>{n}</button>)}</Menu>}
      {tags.anchor && <Menu anchor={tags.anchor} onClose={tags.close} width={200}>{TAGS.map((x) => <button key={x} onClick={() => add(x)}>{x[0].toUpperCase() + x.slice(1)}</button>)}</Menu>}
    </section>
  );
}

export function Setup({ state }) {
  const jobs = useJobs(), { toast } = useStudio(), live = Object.values(jobs.jobs).find((j) => j.kind === 'voicebox' && LIVE(j));
  useTick(!!live);
  const go = async () => { try { await jobs.run('voicebox', {}); toast('Voices are ready', 'ok'); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } loadNarrator(); };
  if (!state) return <Spinner />;
  if (live) return <div className="row"><div className="gen-bar sp"><i style={{ width: `${Math.max(2, progressOf(live) * 100)}%` }} /></div><span className="small">{live.note || 'Waiting'}</span><button className="btn sm" onClick={() => jobs.cancel(live.id)}><Square size={13} />Stop</button></div>;
  if (!state.supported) return <span className="mute">Hearing voices needs the Windows app.</span>;
  return <div className="row wrap"><button className="btn pri" onClick={go}><Download size={16} />Set up sound · {gb(Math.round(state.size / 1e6))}</button><span className="mute small">Free, runs on this PC</span></div>;
}
