// Shared shot/panel inspector for manga panels and anime shots.
import { awake } from '@shared/gifts.js';
import { useMemo, useRef, useState } from 'react';
import { Plus, X, Sparkles, Copy, Upload, Play, Mic, Film, Trash2 } from 'lucide-react';
import { SHOT_TYPES, ANGLES, MOVES, formatOf } from '@shared/schema.js';
import { orderOf, shapeLines } from '@shared/pages.js';
import { soundOf } from '@shared/onoma.js';
import { framePrompt, reletter, tokens, sceneContext } from '@shared/compile.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { copyShot } from '../lib/copyprompt.js';
import { SmartText } from '../ui/SmartText.jsx';
import { AutoText, ExtraOption, Picker, useMenu, Spinner, useAsync } from '../ui/kit.jsx';
import { RefField } from '../ui/fields.jsx';
import { OutfitSelect } from './Uniforms.jsx';
import { portraitOf } from './Record.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { useNarrator } from '../lib/narrator.js';
import { JobBar } from '../ui/Tasks.jsx';

const uid = () => Math.random().toString(36).slice(2, 12);

export function FrameInspector({ e, path, frame, scene, onChange, onVoice, medium }) {
  const set = (k, v) => onChange({ ...frame, [k]: v });
  return (
    <div className="col" style={{ gap: 14 }}>
      <FrameImage e={e} path={path} frame={frame} medium={medium} onChange={onChange} scene={scene} />
      <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div><label className="f">Shot</label><select className="sel" value={frame.shot || ''} onChange={(ev) => set('shot', ev.target.value)}><option value="">—</option>{SHOT_TYPES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label className="f">Angle</label><select className="sel" value={frame.angle || ''} onChange={(ev) => set('angle', ev.target.value)}><option value="">—</option>{ANGLES.map((s) => <option key={s}>{s}</option>)}</select></div>
        {medium === 'anime' && <>
          <div><label className="f">Camera</label><select className="sel" value={frame.move || ''} onChange={(ev) => set('move', ev.target.value)}><option value="">—</option>{MOVES.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label className="f">Seconds</label><input className="inp" type="number" min="0.25" step="0.25" value={frame.duration ?? 3} onChange={(ev) => set('duration', +ev.target.value)} /></div>
          <label className="row small" style={{ gridColumn: '1/-1', gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={!!frame.key} onChange={(ev) => set('key', ev.target.checked)} />Key shot</label>
          {frame.bank && <span className="row small" style={{ gridColumn: '1/-1', gap: 8 }}><span className="chip">Reuses an earlier drawing</span><a className="wl" onClick={() => set('bank', undefined)}>Draw its own</a></span>}
        </>}
      </div>
      <div><label className="f">Action</label><SmartText value={frame.action} onChange={(v) => set('action', v)} placeholder="What we see" /></div>
      <div><label className="f">Location{scene?.location && !frame.location ? ' (from scene)' : ''}</label><RefField type="location" value={frame.location} onChange={(v) => set('location', v)} /></div>
      <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div><label className="f">Time</label><input className="inp" value={frame.time || ''} onChange={(ev) => set('time', ev.target.value)} placeholder={scene?.time || 'Dusk'} /></div>
        <div><label className="f">Mood</label><input className="inp" value={frame.mood || ''} onChange={(ev) => set('mood', ev.target.value)} placeholder={scene?.mood || 'Tense'} /></div>
      </div>
      <CastEditor cast={frame.cast || []} onChange={(v) => set('cast', v)} />
      <DialogueEditor lines={frame.dialogue || []} cast={frame.cast || []} medium={medium} onVoice={onVoice} onChange={(v) => set('dialogue', v)} />
    </div>
  );
}

// marked: the wounds, dirt and damage each person already shows, the same way.
// carried: what each person has with them when the shot starts, from this shot or an earlier one. Leave out for manga.
export function CastEditor({ cast, onChange, carried, marked }) {
  const { byType, ents } = useStudio();
  const m = useMenu();
  const chars = (byType.character || []).map((c) => ({ id: c.id, label: c.name, hint: c.data.role }));
  // Their abilities, and the ones that run in their clan once awakened.
  const canDo = (ch) => { const l = ch.data.abilities || []; return [...awake(ch, ents).filter((x) => !l.some((a) => a.name === x.p.name)).map((x) => ({ id: x.p.id, name: x.p.name })), ...l]; };
  const setC = (i, k, v) => onChange(cast.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  return (
    <div>
      <label className="f">Cast</label>
      <div className="col" style={{ gap: 8 }}>
        {cast.map((c, i) => { const ch = ents[c.id]; if (!ch) return null; const p = portraitOf(ch); return (
          <div key={c.id} className="item" style={{ margin: 0, padding: 10 }}>
            <div className="row">
              <div style={{ width: 28, height: 28, borderRadius: 8, overflow: 'hidden', background: 'var(--panel2)', flex: 'none' }}>{p && <img src={assetUrl(p)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" />}</div>
              <b className="sp">{ch.name}</b>
              <button className="btn ghost sm icon" onClick={() => onChange(cast.filter((_, j) => j !== i))}><X size={13} /></button>
            </div>
            {(ch.data.outfits?.length > 0 || byType.uniform?.length > 0 || ch.data.forms?.length > 0) && <div className="row" style={{ marginTop: 8 }}>
              <OutfitSelect ch={ch} value={c.outfit} onChange={(v) => setC(i, 'outfit', v)} />
              {ch.data.forms?.length > 0 && <select className="sel" value={c.form || ''} onChange={(ev) => setC(i, 'form', ev.target.value)}><option value="">Base form</option>{ch.data.forms.map((o) => <option key={o.id}>{o.name}</option>)}</select>}
            </div>}
            {carried && <div className="row" style={{ marginTop: 8 }}><input className="inp sp" value={c.holds ?? ''} placeholder={carried[c.id] ? `Still has ${carried[c.id]}` : 'Carrying'} aria-label={`What ${ch.name} is carrying`} onChange={(ev) => setC(i, 'holds', ev.target.value || undefined)} />{carried[c.id] && c.holds === undefined && <button className="btn sm" onClick={() => setC(i, 'holds', '')}>Put down</button>}{c.holds === '' && <button className="btn sm" onClick={() => setC(i, 'holds', undefined)}>Pick back up</button>}</div>}
            {marked && <div className="row" style={{ marginTop: 8 }}><input className="inp sp" value={c.state ?? ''} placeholder={marked[c.id] ? `Still: ${marked[c.id]}` : 'Wounds, dirt, damage'} aria-label={`What ${ch.name} looks like by now`} onChange={(ev) => setC(i, 'state', ev.target.value || undefined)} />{marked[c.id] && c.state === undefined && <button className="btn sm" onClick={() => setC(i, 'state', '')}>Clear</button>}{c.state === '' && <button className="btn sm" onClick={() => setC(i, 'state', undefined)}>Bring back</button>}</div>}
            {canDo(ch).length > 0 && <div className="row wrap" style={{ marginTop: 8, gap: 4 }}>{canDo(ch).map((a) => {
              const on = (c.abilities || []).includes(a.name);
              return <span key={a.id} className={'chip click' + (on ? ' acc' : '')} onClick={() => setC(i, 'abilities', on ? c.abilities.filter((x) => x !== a.name) : [...(c.abilities || []), a.name])}>{a.name}</span>;
            })}</div>}
          </div>); })}
        <button className="btn sm" onClick={m.open} style={{ alignSelf: 'flex-start' }}><Plus size={14} />Add character</button>
        {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={chars.filter((x) => !cast.some((c) => c.id === x.id))} onPick={(x) => onChange([...cast, { id: x.id }])} />}
      </div>
    </div>
  );
}

const KINDS = ['speech', 'thought', 'caption', 'sfx'];
export function DialogueEditor({ lines, cast, medium, onChange, onVoice, reads }) {
  const jobs = useJobs();
  const { ents, byType, sid, toast } = useStudio();
  const narrator = useNarrator();
  const [busy, setBusy] = useState(null);
  const speakers = cast.length ? cast.map((c) => ents[c.id]).filter(Boolean) : byType.character || [];
  const setL = (i, k, v) => onChange(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const voice = async (i) => {
    const l = lines[i]; setBusy(i);
    try { const a = await jobs.run('voice', { text: l.text, direction: l.direction }); if (onVoice && l.id) onVoice(l.id, a.id); else setL(i, 'audio', a.id); new Audio(assetUrl(a.id)).play(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  return (
    <div>
      <label className="f">{medium === 'anime' ? 'Dialogue' : 'Text for AI to draw'}</label>
      <div className="col" style={{ gap: 8 }}>
        {lines.map((l, i) => (
          <div key={l.id || i} className="item" style={{ margin: 0, padding: 10 }}>
            <div className="row">
              {(l.kind || 'speech') !== 'caption' && (l.kind || 'speech') !== 'sfx' && <select className="sel" style={{ flex: 1 }} value={l.speaker || ''} onChange={(ev) => setL(i, 'speaker', ev.target.value)}><option value="">{medium === 'anime' ? 'Narrator' : 'Speaker'}</option>{speakers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<ExtraOption v={l.speaker} /></select>}
              {medium === 'manga' && <select className="sel" style={{ width: 110 }} value={l.kind || 'speech'} onChange={(ev) => setL(i, 'kind', ev.target.value)}>{KINDS.map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</select>}
              <button className="btn ghost sm icon" onClick={() => onChange(lines.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
            </div>
            <SmartText className="ta" value={l.text} onChange={(v) => setL(i, 'text', v)} placeholder={l.kind === 'sfx' ? 'KRRSH' : 'Line'} style={{ marginTop: 6 }} />
            {medium === 'manga' && l.kind === 'sfx' && l.text?.trim() && soundOf(l.text) !== l.text.trim() && <div className="small mute" style={{ marginTop: 4 }}>{soundOf(l.text) ? `Drawn as ${soundOf(l.text)}` : 'Not drawn'}</div>}
            {medium === 'anime' && <div className="row" style={{ marginTop: 6 }}>
              <input className="inp" value={l.direction || ''} onChange={(ev) => setL(i, 'direction', ev.target.value)} placeholder="Delivery — e.g. whispering, afraid" />
              {l.audio && <button className="btn sm icon" onClick={() => new Audio(assetUrl(l.audio)).play()} title="Play"><Play size={13} /></button>}
              {narrator?.ready && l.text && reads?.(l) && <button className="btn sm ai-btn" disabled={busy === i} onClick={() => voice(i)} title="Read by the narrator" aria-label="Read by the narrator">{busy === i ? <Spinner /> : <Mic size={13} />}</button>}
            </div>}
          </div>
        ))}
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...lines, { id: uid(), kind: 'speech', speaker: cast[0]?.id || '', text: '' }])}><Plus size={14} />Add line</button>
      </div>
    </div>
  );
}

export function FrameImage({ e, path, frame, medium, onChange, scene }) {
  const { sid, ents, series, toast, saved } = useStudio();
  const canImg = useConnected('image'), canVid = useConnected('video');
  const [showP, setShowP] = useState(false);
  const inp = useRef();
  const point = { track: medium, at: e.data.number || 0 };
  const order = orderOf(series, medium === 'manga' ? e : null);
  const prompt = useMemo(() => framePrompt(ents, { series, frame: { ...frame, location: frame.location || scene?.location, time: frame.time || scene?.time, mood: frame.mood || scene?.mood }, medium, point, ...(medium === 'manga' ? { staging: shapeLines(e, frame, order), rtl: order === 'rtl', color: !!formatOf('manga', e.data.format).color } : {}) }), [ents, series, e, frame, scene, medium]);
  const own = medium === 'manga' ? reletter(ents, frame, frame.prompt, order === 'rtl') : frame.prompt;
  const full = useMemo(() => sceneContext(ents, { series, cast: frame.cast || [], loc: frame.location || scene?.location, focus: 'all' }), [ents, series, frame, scene]);
  // Runs in the task queue: leaving the page doesn't stop it, and coming back shows it still going.
  const q = useJobs();
  const where = frame.id ? { frameId: frame.id } : { frame: path };
  const live = q.find('image', e.id, where) || q.find('video', e.id, where);
  const busy = live ? live.kind : null;
  const gen = (kind) => q.run(kind, { id: e.id, frame: path, frameId: frame.id, prompt: frame.prompt || undefined }).catch((err) => { if (!err.cancelled) toast(err.message, 'error'); });
  const copy = async () => { try { await saved(e.id); toast(await copyShot(sid, { id: e.id, frame: path, frameId: frame.id, prompt: own })); } catch (err) { toast(err.message, 'error'); } };
  const aspect = medium === 'anime' ? '16/9' : '4/3';
  return (
    <div>
      <div className="slot" style={{ aspectRatio: aspect, borderStyle: frame.image ? 'solid' : 'dashed' }}>
        {frame.video ? <video src={assetUrl(frame.video)} controls loop style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : frame.image ? <img src={assetUrl(frame.image)} alt="" style={medium === 'manga' ? { position: 'absolute', inset: 0, objectFit: 'contain' } : undefined} /> : <span className="small">No art yet</span>}
        {live && <div className="busy col"><Spinner /><JobBar job={live} /></div>}
      </div>
      <input ref={inp} type="file" accept="image/*,video/*" hidden onChange={async (ev) => { const f = ev.target.files[0]; if (!f) return; const a = await api.upload(sid, f); onChange(f.type.startsWith('video') ? { ...frame, video: a.id, seek: undefined } : { ...frame, image: a.id, takes: [...(frame.takes || []), a.id] }); ev.target.value = ''; }} />
      <div className="row wrap" style={{ marginTop: 8 }}>
        {!canImg && <button className="btn sm" onClick={copy}><Copy size={14} />Copy prompt</button>}
        {canImg && <button className="btn sm ai-btn" disabled={!!busy} onClick={() => gen('image')}><Sparkles size={14} />{frame.image ? 'New take' : 'Generate'}</button>}
        {medium === 'anime' && canVid && frame.image && <button className="btn sm ai-btn" disabled={!!busy} onClick={() => gen('video')}><Film size={14} />Animate</button>}
        <button className="btn sm" onClick={() => inp.current.click()}><Upload size={14} />Upload</button>
        <span className="sp" />
        <button className="btn sm ghost" onClick={() => setShowP(!showP)}>{showP ? 'Hide prompt' : 'Prompt'}</button>
      </div>
      {frame.takes?.length > 1 && <div className="row" style={{ marginTop: 8, overflowX: 'auto' }}>{frame.takes.filter((t) => t).map((t) => <img key={t} src={assetUrl(t)} onClick={() => onChange({ ...frame, image: t })} style={{ width: 56, height: 42, objectFit: 'cover', borderRadius: 6, cursor: 'pointer', outline: frame.image === t ? '2px solid var(--acc)' : 'none', flex: 'none' }} alt="" />)}</div>}
      {showP && <div style={{ marginTop: 8 }}>
        <AutoText className="ta mono" value={own ?? prompt} onChange={(v) => onChange({ ...frame, prompt: v === prompt ? undefined : v })} />
        <div className="meter"><span>{tokens(own ?? prompt)} tokens</span><span><b>{Math.max(0, Math.round(100 - tokens(own ?? prompt) / Math.max(1, tokens(full)) * 100))}%</b> smaller than full sheets</span>
          {frame.prompt !== undefined && <a className="wl" onClick={() => onChange({ ...frame, prompt: undefined })}>Reset</a>}
          <a className="wl" onClick={() => { navigator.clipboard.writeText(own ?? prompt); toast('Prompt copied'); }}><Copy size={11} /> Copy</a></div>
      </div>}
    </div>
  );
}
