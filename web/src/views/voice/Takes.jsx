import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square, X, Dices, Volume2, Smile, Sparkles, Download } from 'lucide-react';
import { useStudio } from '../../lib/store.jsx';
import { api, assetUrl } from '../../lib/api.js';
import { useJobs, LIVE, progressOf, useTick } from '../../lib/jobs.jsx';
import { useNarrator, loadNarrator } from '../../lib/narrator.js';
import { Menu, Spinner, useMenu } from '../../ui/kit.jsx';
import { dressed as shaped, fetchAsset, openTake, playTake, stopTake, usePlaying } from '../../lib/voiceplay.js';
import { CARRIER, DESIGNER, ENGINES, LANGS, MOODS, TAGS, codeOf, copierFor, homeOf, paceOf, pitchAt, quickRequest, request, speakable } from '@shared/voices.js';
import { requestFor } from '@shared/voiceuse.js';
import { heardAccent } from '@shared/accents.js';
import { MODELS, SAMPLES } from '@shared/narrator.js';
import { Caps } from './Sources.jsx';

const MAX = 10; // takes kept for each voice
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

// Trying a voice: say something, hear it, keep the good ones. Only what the model speaking can do is offered.
export default function Takes({ subject, onChoose, onModel }) {
  const { sid, series, saveSeries, settings, toast } = useStudio(), jobs = useJobs(), state = useNarrator(), on = usePlaying(), { id, t, v, c } = subject, who = c?.name || v.name;
  const all = series.data.voiceTakes || {}, takes = all[id] || [], has = (m) => state?.models?.includes(m);
  // Several can be on their way at once, so each is added to whatever is there by then.
  const keep = (f) => saveSeries((s) => ({ data: { voiceTakes: { ...(s.data.voiceTakes || {}), [id]: f(s.data.voiceTakes?.[id] || []) } } }));
  const drop = (gone) => gone.flatMap((x) => [x.id, x.ref?.asset]).filter(Boolean).forEach((a) => setTimeout(() => api.del(`/series/${sid}/takes/${a}`).catch(() => {}), 1500));
  const design = !v || v.src === 'design', req = design ? quickRequest(t, who) : requestFor(v, 'take', settings?.voices);
  const eng = ENGINES[req.model], lang = LANGS[design ? codeOf(t.lang) : req.lang], sample = (c?.data.catchphrases || []).find((x) => lang === 'English' && x.split(' ').length > 4) || SAMPLES[lang] || SAMPLES.English;
  const [typed, setTyped] = useState(null), text = typed ?? sample, [mood, setMood] = useState(''), box = useRef(), moods = useMenu(), tags = useMenu();
  const [job, setJob] = useState(null), [tries, setTries] = useState(0), halt = useRef(false), live = job && jobs.jobs[job], busy = !!job, [open, setOpen] = useState(null), take = takes.find((x) => x.id === open) || takes[0];
  const elsewhere = !busy && Object.values(jobs.jobs).find((j) => j.kind === 'audition' && LIVE(j) && j.label === `${who}: audition`);
  useTick(busy);
  // Takes are kept at their own pace, and the pace chosen is put on as they play. Older ones already carry it.
  const fx = v ? v.fx : [], rate = v ? paceOf(v) : request({ src: 'design', traits: t }).pace, pace = !take || take.raw || (v && v.src !== 'design') ? rate : 1, dressed = (fx.some((x) => x.enabled) || Math.abs(pace - 1) > 0.004), key = take && (dressed ? `${take.id}${JSON.stringify(fx)}${pace}` : take.id);
  const [sound, setSound] = useState(null), [wait, setWait] = useState(false), auto = useRef(null), heard = useRef(null), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  // What this take was asked to be. When that has changed since, the page says so.
  const { pace: _, fx: __, ...what } = req, sig = JSON.stringify(what), castSig = JSON.stringify([t.gender, t.age, t.pitch, t.tone, t.accent, t.strength, t.lang, t.note]), stale = take?.cast ? design && take.sig !== castSig : take?.sig && take.sig !== sig && take.by === eng.name, look = JSON.stringify([fx, rate]), shape = useRef(look);
  useEffect(() => { stopTake(); setSound(null); heard.current = null; return stopTake; }, [id]);
  useEffect(() => {
    if (!take) return; let off = false; const again = heard.current === take.id || shape.current !== look; shape.current = look;
    const h = setTimeout(async () => { setWait(true); try { const s = await openTake(key, dressed ? shaped(take.id, fx, pace) : fetchAsset(take.id)); if (off) return; setSound({ key, id: take.id, ...s }); if (auto.current === take.id || again) { auto.current = null; heard.current = take.id; playTake(key, s.buffer); } } catch (e) { if (!off) toast(e.message, 'error'); } finally { if (!off) setWait(false); } }, dressed && sound ? 160 : 0);
    return () => { off = true; clearTimeout(h); };
  }, [key]);
  const add = (x) => { let gone = []; keep((l) => { const next = [x, ...l]; gone = next.slice(MAX); return next.slice(0, MAX); }); setTimeout(() => drop(gone), 100); if (here.current) { auto.current = x.id; setOpen(x.id); } };
  const say = async (more) => {
    const ask = { ...req, ...more, fx: [], pace: 1 }; setJob('wait');
    try {
      const a = await jobs.run('voice', { text: text.trim() || sample, direction: eng.act ? mood : '', voice: ask }, `${who}: take`, (j) => setJob(j.id));
      add({ id: a.id, text: text.trim() || sample, mood: eng.act ? mood : '', by: eng.name, quick: design, raw: true, sig: more ? undefined : sig, at: Date.now() });
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setJob(null); loadNarrator(); }
  };
  // Three different voices from the same description. Each can be heard as soon as it is there.
  const audition = async () => {
    halt.current = false; setJob('wait');
    try { for (let i = 1; i <= 3 && !halt.current; i++) { setTries(i); const a = await jobs.run('audition', { traits: t, text, seed: 1 + Math.floor(Math.random() * 1e6) }, `${who}: audition`, (j) => setJob(j.id)); add({ id: a.take, ref: { asset: a.ref, text: a.text }, cast: true, text: text.trim().length >= 20 ? text.trim() : sample, by: 'Audition', raw: true, sig: castSig, at: Date.now() }); loadNarrator(); } }
    catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setTries(0); setJob(null); loadNarrator(); }
  };
  // An accent is judged by ear: picking one speaks the line again.
  const accent = v?.src === 'preset' ? `${v.accent}${v.strength}` : `${t.accent}${t.strength || ''}`, plain = v?.src === 'preset' ? v.accent : t.accent, had = useRef([v?.src, accent]), instant = req.model === 'kokoro';
  useEffect(() => { const [src, was] = had.current; had.current = [v?.src, accent]; if (src !== v?.src || was === accent) return; if (state?.ready && instant && !busy && (!plain || heardAccent(plain))) say(); }, [accent, v?.src]);
  const toggle = () => { if (on.key === key) { heard.current = null; return stopTake(); } if (sound?.key === key) { heard.current = take.id; playTake(key, sound.buffer); } };
  const mid = sound?.id === take?.id && sound?.pitch.mid;
  const insert = (tag) => { const el = box.current, p = el?.selectionStart ?? text.length; setTyped(`${text.slice(0, p)}[${tag}] ${text.slice(p)}`); tags.close(); };
  const canSpeak = !v || speakable(v), size = has(req.model) ? 0 : MODELS[req.model], needs = v && design ? [DESIGNER, ...(homeOf(t) ? [CARRIER] : [])].filter((m) => !has(m)).reduce((a, m) => a + MODELS[m], 0) : 0;
  const stop = () => { halt.current = true; jobs.cancel(job); }, progress = <span className="row small mute">{live?.total ? <span className="gen-bar" style={{ width: 90 }}><i style={{ width: `${Math.max(3, progressOf(live) * 100)}%` }} /></span> : <Spinner />}<span className="ell">{live?.note || (live && !LIVE(live) ? '' : 'Starting')}</span></span>;
  const remove = (x) => { if (x.id === take.id) { stopTake(); setSound(null); } keep((l) => l.filter((y) => y.id !== x.id)); drop([x]); };
  const mine = v && design && takes.filter((x) => x.cast), rest = takes.filter((x) => !mine || !x.cast);
  const row = (x, n) => <div key={x.id} className={'take' + (x.id === take.id ? ' on' : '')}>
    <button className="take-b" onClick={() => { if (x.id === take.id) return toggle(); auto.current = x.id; setOpen(x.id); }}>{on.key && x.id === take.id && on.key === key ? <Square size={12} /> : <Play size={12} />}<span className="ell">{n ? `Audition ${n}` : x.text}</span>{!n && <small>{x.quick ? 'Draft' : x.mood || x.by}</small>}</button>
    {n > 0 && <button className="btn sm" title="Every line will be spoken by this voice" onClick={() => onChoose(x)}>Choose</button>}
    <a className="btn ghost icon sm" aria-label="Save sound" href={assetUrl(x.id)} download={`${who}.wav`}><Download size={13} /></a>
    <button className="btn ghost icon sm" aria-label="Delete take" onClick={() => remove(x)}><X size={13} /></button></div>;
  return (
    <aside className="takes">
      <div className="vs-by">{design ? <dl><dt>Draft</dt><dd>{eng.name}, at once</dd>{v && <><dt>Your voice</dt><dd>{ENGINES[DESIGNER].name}, then {ENGINES[copierFor(t)].name}</dd></>}</dl> : <><div className="row"><small className="mute">Spoken by</small><b className="sp">{eng.name}</b>{onModel && <button className="btn ghost sm" onClick={onModel}>Change</button>}</div><Caps model={req.model} /></>}</div>
      {state?.ready ? <>
        <textarea ref={box} className="ta" rows={3} value={text} maxLength={1200} aria-label="Line to try" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !busy && canSpeak) say(); }} />
        {(eng.act || eng.tags || (v?.src === 'own')) && <div className="row take-r">
          {eng.act && <button className={'btn sm' + (mood ? ' ai-btn' : '')} onClick={moods.open}><Smile size={14} />{mood || 'Delivery'}{mood && <X size={12} onClick={(e) => { e.stopPropagation(); setMood(''); }} />}</button>}
          {eng.tags && <button className="btn sm" onClick={tags.open}><Smile size={14} />Laughs and sighs</button>}
          {v?.src === 'own' && <button className="btn sm" title="The same voice, read another way" disabled={busy || !canSpeak} onClick={() => { const seed = Math.floor(Math.random() * 1e6); subject.set({ seed }); say({ seed }); }}><Dices size={14} />Read it differently</button>}
        </div>}
        {busy && !tries ? <button className="btn vs-say" onClick={stop}><Square size={14} />Stop{progress}</button> : <button className={'btn vs-say' + (mine ? '' : ' pri')} disabled={!canSpeak || busy} onClick={() => say()}><Volume2 size={16} />{design ? 'Hear a draft' : 'Speak'}{size ? ` · ${gb(size)}` : ''}</button>}
        {mine && (tries || elsewhere ? <button className="btn vs-say" onClick={tries ? stop : () => jobs.cancel(elsewhere.id)}><Square size={14} />{tries ? `Voice ${tries} of 3` : 'Stop'}{tries ? progress : <Spinner />}</button> : <button className="btn pri vs-say" disabled={busy} onClick={audition}><Sparkles size={16} />{mine.length ? 'Make 3 more' : 'Make 3 voices to choose from'}{needs ? ` · ${gb(needs)}` : ''}</button>)}
      </> : <Setup state={state} />}
      {take && <div className="take-now">
        <button className="btn pri icon play" aria-label={on.key === key ? 'Stop' : 'Play'} disabled={sound?.key !== key} onClick={toggle}>{wait && sound?.key !== key ? <Spinner /> : on.key === key ? <Square size={16} /> : <Play size={18} />}</button>
        <div className="sp">{sound?.id === take.id ? <Wave take={take} sound={sound} k={key} /> : <div className="wave" />}<small className={stale ? 'stale' : ''}>{stale ? 'Changed since this take' : mid ? `${Math.round(mid)} Hz · ${pitchAt(mid, t).toLowerCase()} pitch` : ' '}</small></div>
      </div>}
      {mine?.length > 0 && <div className="take-l"><h4>Auditions</h4>{mine.map((x, i) => row(x, mine.length - i))}</div>}
      {rest.length > 0 && <div className="take-l"><h4>Takes</h4>{rest.map((x) => row(x, 0))}</div>}
      {moods.anchor && <Menu anchor={moods.anchor} onClose={moods.close} width={250}><input autoFocus className="inp" placeholder="Say it like…" onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value.trim()) { setMood(e.target.value.trim()); moods.close(); } }} />{MOODS.map(([n, s]) => <button key={n} onClick={() => { setMood(s); moods.close(); }}>{n}</button>)}</Menu>}
      {tags.anchor && <Menu anchor={tags.anchor} onClose={tags.close} width={200}>{TAGS.map((x) => <button key={x} onClick={() => insert(x)}>{x[0].toUpperCase() + x.slice(1)}</button>)}</Menu>}
    </aside>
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
