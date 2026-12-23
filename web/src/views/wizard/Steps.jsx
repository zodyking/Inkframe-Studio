import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Clapperboard, Dices, ExternalLink, LogIn, Plus, RefreshCw, Shuffle, Sparkles, Wand2, X } from 'lucide-react';
import { AUDIENCES, BEATS, FIRST_ROLES, GENRES, IDEAS, MAX_CAST, MOODS, UNNAMED, WORLD_CLIMATES, WORLD_SHAPES, beatsText } from '@shared/wizard.js';
import { fieldOf } from '@shared/schema.js';
import { inWorld, mapsOf } from '@shared/world.js';
import { cutout } from '@shared/workflow.js';
import { arcsOf } from '@shared/story.js';
import { api, assetUrl } from '../../lib/api.js';
import { useNarrator } from '../../lib/narrator.js';
import { progressOf, useTick } from '../../lib/jobs.jsx';
import { CLIMATES, DEFAULTS, SHAPES, STYLES } from '../../lib/mapgen.js';
import { layOut, savePlan } from '../../lib/worldplan.js';
import { AutoText, Spinner, useAsync } from '../../ui/kit.jsx';
import { StylePicker } from '../../ui/Style.jsx';
import { Mark, Troupe, hue } from '../Library.jsx';
import { useNewUnit } from '../Story.jsx';
import { ProcMap, RegionLayer } from '../WorldMap.jsx';
import { Stepper, rand } from '../WorldGenerate.jsx';
import { Setup } from '../voice/Takes.jsx';

const text = (v) => String(v || '').trim();
const named = (s) => (s.name === UNNAMED ? '' : s.name);
// What Continue does on this step. Kept fresh, because it reads what was just typed.
const useAct = (setAct, act, deps) => { const live = useRef(act); live.current = act; useEffect(() => setAct({ ...act, go: act.go && (() => live.current.go()), save: act.save && (() => live.current.save()) }), deps); };

// ---------- The first volume, filling in as the series does ----------
function Volume({ series, name, line, big }) {
  const { st } = big || {}, cast = (st?.byType.character || []).map(cutout).filter(Boolean).slice(0, 3), t = name || 'Your series';
  return <div className={`vol wz-vol c${hue(series.id)}${big ? ' big' : ''}`}><span className="book"><span className="book-f"><b className={t.length > 16 ? 'long' : ''}>{t}</b>{cast.length ? <Troupe ids={cast} /> : <Mark />}{line && <small>{line}</small>}<em>1</em></span></span></div>;
}
const Stage = ({ series, children, busy }) => <aside className={`wz-stage c${hue(series.id)}${busy ? ' working' : ''}`}><div className="rays" />{children}</aside>;
const Chips = ({ label, all, value, set, one }) => <div className="wz-row"><label className="f">{label}</label><div className="wz-chips">{[...all, ...value.filter((v) => !all.includes(v))].map((g) => { const on = value.includes(g); return <button key={g} type="button" className={'wz-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => set(on ? value.filter((x) => x !== g) : one ? [g] : [...value, g])}>{g}</button>; })}</div></div>;

// ---------- Welcome ----------
export function Hello({ st, series, settings, ai, forward, say }) {
  const state = useNarrator(), [busy, run] = useAsync(), [key, setKey] = useState(''), [open, setOpen] = useState(false);
  const chat = settings?.providers.chatgpt, router = settings?.providers.openrouter, gpt = settings?.chatgpt?.status !== 'unavailable';
  const signIn = () => run(async () => { await api.post('/chatgpt/signin'); await st.loadSettings(); }, 'Signed in to ChatGPT');
  const save = () => run(async () => { await api.put('/providers/openrouter', { key }); await api.post('/providers/openrouter/test').catch(async (e) => { await api.put('/providers/openrouter', { key: '' }); throw e; }); setKey(''); await st.loadSettings(); }, 'OpenRouter connected');
  const voice = state?.supported && !state.ready;
  return <div className={`wz-hello c${hue(series.id)}`}>
    <div className="rays" /><Mark />
    <div className="wz-hello-t">{say}
      <button className="btn lg dark wz-start" onClick={forward}>Let's begin<ArrowRight size={18} /></button>
      {settings && (!ai || voice) && <div className="wz-kit">
        {!ai && <div><b>Your AI</b><span className="row wrap">
          {gpt && chat && <button className="btn" disabled={busy} onClick={signIn}>{busy && !open ? <Spinner /> : <LogIn size={15} />}Sign in with ChatGPT</button>}
          {router && (open ? <><input className="inp" type="password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} placeholder="OpenRouter key" aria-label="OpenRouter key" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (key) save(); } }} />{key ? <button className="btn" disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Connect'}</button> : <a className="btn" href={router.key} target="_blank" rel="noreferrer">Get key<ExternalLink size={13} /></a>}</> : <button className="btn" onClick={() => setOpen(true)}>Use OpenRouter</button>)}</span></div>}
        {voice && <div><b>Your narrator</b><Setup state={state} /></div>}
      </div>}
    </div>
  </div>;
}

// ---------- Idea ----------
// Take the AI's proposal into the steps ahead, leaving everything the user already wrote.
function takePitch(pitch, { st, series, note, idea }) {
  const d = series.data, patch = {};
  if (pitch.logline) patch.logline = pitch.logline;
  if (pitch.genre && !d.genre?.length) patch.genre = pitch.genre;
  if (pitch.tone && !d.tone) patch.tone = pitch.tone;
  if (pitch.audience && !d.audience) patch.audience = pitch.audience;
  if (Object.keys(patch).length) st.saveSeries({ data: patch });
  note((n) => ({
    pitch: { titles: pitch.titles, of: idea },
    ...(pitch.world && !n.world?.mine ? { world: { ...n.world, ...pitch.world }, ...(n.world?.id ? {} : { plan: undefined }) } : {}),
    ...(pitch.cast ? { cast: [...(n.cast || []).filter((c) => !c.auto || c.id), ...pitch.cast.map((c) => ({ ...c, key: rand(), auto: true }))].slice(0, MAX_CAST) } : {}),
    ...(pitch.story && !n.beats?.mine ? { beats: pitch.story } : {}),
  }));
}
export function Idea({ st, series, w, note, notes, ask, ai, run, busy, setAct }) {
  const d = series.data, idea = w.idea ?? d.logline ?? '', has = !!text(idea), [failed, setFailed] = useState(''), stale = has && w.pitch?.of !== text(idea);
  const set = (k, v) => st.saveSeries({ data: { [k]: v } });
  const save = () => { if (has && (!d.logline || (!ai && d.logline !== text(idea)))) set('logline', text(idea)); };
  const think = async () => {
    await st.saved();
    const { pitch } = await ask('pitch', { idea: text(idea) }).catch((e) => { setFailed(text(idea)); throw e; });
    takePitch(pitch, { st, series, note, idea: text(notes.current.idea ?? idea) });
  };
  // An AI that is down never holds anyone here: after one failure Continue goes on without it.
  const without = failed && failed === text(idea);
  const go = async () => { save(); if (ai && stale && !without) await think(); else if (without && !d.logline) set('logline', text(idea)); };
  useAct(setAct, { go, save, empty: !has, wait: ai && stale && !without ? 'Thinking it over' : undefined, label: without && stale ? 'Go on without AI' : undefined }, [has, ai, stale, without]);
  const tones = text(d.tone) ? d.tone.split(/,\s*/) : [];
  return <div className="wz-two">
    <div className="wz-q">
      <div className="wz-idea"><AutoText className="ta" autoFocus value={idea} onChange={(v) => note({ idea: v })} placeholder={IDEAS[0]} aria-label="Your idea" />
        <button className="btn sm" onClick={() => { const rest = IDEAS.filter((x) => x !== idea); note({ idea: rest[Math.floor(Math.random() * rest.length)] }); }}><Dices size={15} />Surprise me</button>{without && stale && <button className="btn sm" disabled={!!busy} onClick={() => run('Thinking it over', think)}><RefreshCw size={14} />Try again</button>}</div>
      <Chips label="Genre" all={GENRES} value={d.genre || []} set={(v) => set('genre', v)} />
      <Chips label="Mood" all={MOODS} value={tones} set={(v) => set('tone', v.join(', '))} />
      <Chips label="For" all={AUDIENCES} value={d.audience ? [d.audience] : []} set={(v) => set('audience', v[0] || '')} one />
    </div>
    <Stage series={series} busy={busy === 'Thinking it over'}><Volume series={series} name={named(series)} line={(d.genre || []).slice(0, 2).join(' · ')} /></Stage>
  </div>;
}

// ---------- Title ----------
export function Title({ st, series, w, note, ask, ai, run, busy, setAct }) {
  const d = series.data, titles = w.pitch?.titles || [], name = named(series);
  const set = (v) => st.saveSeries({ name: v || UNNAMED });
  const more = () => run('Finding names', async () => { await st.saved(); const { pitch } = await ask('pitch', { only: 'titles', avoid: [...titles, ...(w.tried || [])] }); note((n) => ({ pitch: { ...n.pitch, titles: pitch.titles }, tried: [...(n.tried || []), ...titles].slice(-40) })); });
  useAct(setAct, { empty: !text(name) }, [!text(name)]);
  return <div className="wz-two">
    <div className="wz-q">
      <input className="wz-title" autoFocus value={name} onChange={(e) => set(e.target.value)} placeholder="Series title" aria-label="Series title" />
      {(titles.length > 0 || ai) && <div className="wz-names">{titles.map((t) => <button key={t} className={t === name ? 'on' : ''} onClick={() => set(t)}>{t}</button>)}
        {ai && <button className="btn sm" disabled={!!busy} onClick={more}>{busy ? <Spinner /> : <RefreshCw size={14} />}{titles.length ? 'Other names' : 'Suggest names'}</button>}</div>}
      <div className="wz-row"><label className="f">Logline</label><AutoText className="ta big" value={d.logline} onChange={(v) => st.saveSeries({ data: { logline: v } })} placeholder="The whole series in one sentence" aria-label="Logline" /></div>
    </div>
    <Stage series={series}><Volume series={series} name={name} line={(d.genre || []).slice(0, 2).join(' · ')} /></Stage>
  </div>;
}

// ---------- Style ----------
export function Look({ series, setAct }) {
  const none = !text(series.data.artStyle);
  useAct(setAct, { empty: none }, [none]);
  return <div className="wz-look"><StylePicker compact /></div>;
}

// ---------- World ----------
const terrain = (w) => ({ ...DEFAULTS, ...(w.plan?.map || {}), shape: w.world?.shape || 'continents', climate: w.world?.climate || 'temperate', style: w.world?.style || 'anime', seed: w.world?.seed || 7 });
export function World({ st, series, w, note, notes, ask, ai, run, busy, setAct, tell }) {
  const { ents, byType, create, update, saved } = st, v = w.world || {}, set = (p) => note((n) => ({ world: { ...n.world, mine: true, ...p } }));
  const world = v.id && ents[v.id], locs = (byType.location || []).filter((l) => world && inWorld(l, world.id, ents)), proc = terrain(w), sig = JSON.stringify(proc);
  // Land that is already on the map stays where it was saved, so the plan alone decides the borders shown here.
  const regs = useMemo(() => (w.plan ? layOut(w.plan, proc, []) : []), [w.plan, sig]);
  const ensure = async () => {
    const n = notes.current.world || {}, name = text(n.name) || (named(series) ? `World of ${named(series)}` : 'The world');
    const data = { summary: text(n.about), era: text(n.era) };
    if (n.id && st.ents[n.id]) { update(n.id, (e) => ({ ...e, name, data: { ...e.data, ...Object.fromEntries(Object.entries(data).filter(([, x]) => x)) } })); return { ...st.ents[n.id], name }; }
    const e = await create('world', name, data); note((x) => ({ world: { ...x.world, name, id: e.id } })); return e;
  };
  const draw = () => run('Drawing nations', async () => {
    const e = await ensure(), n = notes.current.world; await saved(e.id);
    const plan = await ask('worldplan', { world: e.id, prompt: `${text(n.about) || text(series.data.logline)} The map is "${proc.shape}" with a ${proc.climate} climate.`, nations: n.nations || 4, places: 2 });
    note({ plan: { world: plan.world, map: plan.map, regions: plan.regions } }); tell('world-made');
  });
  const any = !!(text(v.name) || text(v.about) || w.plan || world), key = JSON.stringify([sig, v.name, v.about, v.era, w.plan?.regions.map((r) => r.name)]);
  const save = async () => {
    if (!any || v.kept === key) return;
    const e = await ensure(), map = mapsOf(e.id, ents).find((m) => !m.data.of);
    if (map) update(map.id, (m) => ({ ...m, data: { world: e.id, procedural: proc } })); else await create('map', e.name, { world: e.id, procedural: proc });
    if (w.plan) await savePlan({ plan: w.plan, regs, world: e, locs, create, update });
    note((n) => ({ world: { ...n.world, kept: JSON.stringify([sig, n.world.name, v.about, v.era, w.plan?.regions.map((r) => r.name)]) } }));
  };
  useAct(setAct, { go: save, save, empty: !any, wait: 'Saving your world' }, [any]);
  const pickOne = (k, label, all, names, cur) => <div className="wz-row"><label className="f">{label}</label><div className="wz-chips">{all.map((s) => <button key={s} className={'wz-chip' + (cur === s ? ' on' : '')} aria-pressed={cur === s} onClick={() => set({ [k]: s })}>{names[s].label || names[s]}</button>)}</div></div>;
  return <div className="wz-two land">
    <div className="wz-q">
      <input className="wz-title sm" value={v.name || ''} onChange={(e) => set({ name: e.target.value })} placeholder="World name" aria-label="World name" />
      <AutoText className="ta" value={v.about} onChange={(about) => set({ about })} placeholder="A flooded country where the old towers still hum at night" aria-label="What it is like" />
      {pickOne('shape', 'Land', WORLD_SHAPES, SHAPES, proc.shape)}{pickOne('climate', 'Climate', WORLD_CLIMATES, CLIMATES, proc.climate)}{pickOne('style', 'Map style', Object.keys(STYLES), STYLES, proc.style)}
      {ai && <div className="row wrap wz-nations"><Stepper label="Nations" value={v.nations || 4} set={(nations) => note((n) => ({ world: { ...n.world, nations } }))} min={1} max={8} /><button className={'btn' + (w.plan ? '' : ' dark')} disabled={!!busy} onClick={draw}>{busy === 'Drawing nations' ? <Spinner /> : <Sparkles size={15} />}{w.plan ? 'Draw others' : 'Fill with nations'}</button></div>}
    </div>
    <div className={'wz-map' + (busy === 'Drawing nations' ? ' working' : '')}><div className="mapwrap"><ProcMap p={proc} />
      {regs.length > 0 && <><RegionLayer uid="wz" regions={regs.map((r) => ({ id: r.id, name: r.name, data: { area: r.area, color: r.color } }))} proc={proc} />
        {regs.map((r, i) => <div key={r.id} className="rlabel" title={r.summary} style={{ left: r.pin.x * 100 + '%', top: r.pin.y * 100 + '%', '--c': r.color, '--i': i }}>{r.name}</div>)}
        {regs.flatMap((r) => r.places).map((p, i) => <div key={i} className="pin" title={p.summary} style={{ left: p.pin.x * 100 + '%', top: p.pin.y * 100 + '%', '--i': i }}><span className="tag">{p.name}</span><span className="dot" /></div>)}</>}
      <button className="btn wz-dice" onClick={() => set({ seed: rand() })}><Shuffle size={15} />New land</button></div></div>
  </div>;
}

// ---------- Characters ----------
const TINT = { Protagonist: '#ffd23f', Deuteragonist: '#f29e38', Antagonist: '#c93d25', Rival: '#1f66cc', Mentor: '#187f49', Ally: '#2aa198' };
const ROLES = fieldOf('character', 'role').opts, SEX = fieldOf('character', 'gender').opts;
const Bust = () => <svg className="wz-bust" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 14c-13 0-21 9-21 22 0 8 3 15 8 20l-1 8c-14 3-25 9-28 22v14h84V86c-3-13-14-19-28-22l-1-8c5-5 8-12 8-20 0-13-8-22-21-22z" /></svg>;
const blank = (role) => ({ key: rand(), role, name: '', gender: '', age: '', concept: '' });
export function Cast({ st, w, note, notes, jobs, ask, ai, run, busy, setAct }) {
  const { ents, create, remove, sid } = st, [price, setPrice] = useState({}), live = Object.values(jobs.jobs).some((j) => j.kind === 'profile' && ['queued', 'running'].includes(j.state));
  useTick(live, 1000);
  useEffect(() => { api.get('/sheet-price').then(setPrice).catch(() => {}); if (!notes.current.cast?.length) note({ cast: FIRST_ROLES.slice(0, 3).map(blank) }); }, []);
  const cast = (w.cast || []).filter((c) => !c.id || ents[c.id]), write = w.write !== false, sheets = w.sheets !== false;
  const set = (key, p) => note((n) => ({ cast: n.cast.map((c) => (c.key === key ? { ...c, auto: undefined, ...p } : c)) }));
  const fresh = cast.filter((c) => !c.id && (text(c.name) || text(c.concept)));
  const make = async (withAi) => {
    for (const c of fresh) {
      const e = await create('character', text(c.name) || 'Untitled', { role: c.role, ...(c.gender ? { gender: c.gender } : {}), ...(text(c.age) ? { age: text(c.age) } : {}), ...(text(c.concept) ? { concept: text(c.concept) } : {}) });
      note((n) => ({ cast: n.cast.map((x) => (x.key === c.key ? { ...x, id: e.id, auto: undefined } : x)) }));
      if (withAi && write) await api.post(`/series/${sid}/jobs`, { kind: 'profile', args: { id: e.id, concept: text(c.concept), sheet: sheets } });
    }
  };
  // Moving on writes them; only looking around keeps the cards as they are.
  useAct(setAct, { go: () => make(ai), empty: !fresh.length && !cast.some((c) => c.id), wait: 'Bringing them in', label: fresh.length ? `Create ${fresh.length > 1 ? `these ${fresh.length}` : text(fresh[0].name).split(' ')[0] || 'character'}` : undefined }, [fresh.length, cast.length, text(fresh[0]?.name), ai]);
  const others = () => run('Finding people', async () => { await st.saved(); const old = cast.filter((c) => c.auto).map((c) => c.name); const { pitch } = await ask('pitch', { only: 'cast', avoid: old }); note((n) => ({ cast: [...n.cast.filter((c) => c.id || (!c.auto && (text(c.name) || text(c.concept)))), ...pitch.cast.map((c) => ({ ...c, key: rand(), auto: true }))].slice(0, MAX_CAST) })); });
  const cost = price.each ? `About $${(price.each * Math.max(1, fresh.length)).toFixed(2)}` : '';
  return <div className="wz-cast">
    <div className="wz-cards">{cast.map((c, i) => {
      const e = c.id && ents[c.id], art = e && cutout(e), job = e && jobs.find('profile', e.id);
      return <section key={c.key} className={'wz-card' + (e ? ' made' : '')} style={{ '--t': TINT[e?.data.role || c.role] || '#8f9a9a', '--i': i }}>
        <div className="wz-card-a">{art ? <img src={assetUrl(art)} alt="" /> : <Bust />}<button className="btn icon sm wz-x" aria-label={`Remove ${c.name || 'character'}`} onClick={async () => { if (e) await remove(e.id); note((n) => ({ cast: n.cast.filter((x) => x.key !== c.key) })); }}><X size={14} /></button></div>
        {e ? <div className="wz-card-b"><span className="wz-role">{e.data.role}</span><h3>{e.name}</h3><p>{e.data.summary || e.data.concept}</p>{job && <div className="wz-job"><div className="gen-bar"><i style={{ width: `${progressOf(job) * 100}%` }} /></div><small>{job.note === 'Character sheet' ? 'Drawing' : 'Writing'}</small></div>}</div>
          : <div className="wz-card-b">
            <select className="wz-role" value={c.role} aria-label="Role" onChange={(ev) => set(c.key, { role: ev.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
            <input className="wz-name" value={c.name} placeholder={ai ? 'Name, or let AI find one' : 'Name'} aria-label="Name" onChange={(ev) => set(c.key, { name: ev.target.value })} />
            <div className="wz-facts"><select value={c.gender} aria-label="Gender" onChange={(ev) => set(c.key, { gender: ev.target.value })}><option value="">Gender</option>{SEX.map((g) => <option key={g}>{g}</option>)}</select><input value={c.age} placeholder="Age" aria-label="Age" onChange={(ev) => set(c.key, { age: ev.target.value })} /></div>
            <AutoText className="ta" value={c.concept} placeholder="Who they are and what they want" aria-label="Who they are" onChange={(concept) => set(c.key, { concept })} />
          </div>}
      </section>;
    })}{cast.length < MAX_CAST && <button className="wz-add" onClick={() => note((n) => ({ cast: [...(n.cast || []), blank(FIRST_ROLES.find((r) => !cast.some((c) => c.role === r)) || 'Supporting')] }))}><Plus size={26} />Add someone</button>}</div>
    {ai && <div className="wz-opts">
      <label><input type="checkbox" checked={write} onChange={(e) => note({ write: e.target.checked })} />Write full profiles</label>
      {price.model && <label className={write ? '' : 'off'}><input type="checkbox" disabled={!write} checked={write && sheets} onChange={(e) => note({ sheets: e.target.checked })} />Draw them<span className="dim">{cost}</span></label>}
      <span className="sp" /><button className="btn" disabled={!!busy} onClick={others}>{busy === 'Finding people' ? <Spinner /> : <Sparkles size={15} />}Suggest people</button></div>}
  </div>;
}

// ---------- Story ----------
export function Story({ st, series, w, note, ask, ai, run, busy, setAct, tell }) {
  const b = w.beats || {}, d = series.data, arcs = arcsOf(series), has = !!beatsText(b), told = !!text(d.story) && arcs.length > 0;
  const set = (k, v) => note((n) => ({ beats: { ...n.beats, mine: true, [k]: v } }));
  // Without a written story, the three boxes are the story.
  const save = () => { if (has && (!text(d.story) || d.story === w.own)) { const own = beatsText(b); st.saveSeries({ data: { story: own } }); note({ own }); } };
  const write = () => run('Writing your story', async () => { await st.saved(); const r = await ask('story', { instruction: beatsText(b, true) }); st.saveSeries({ data: r.patch }); note({ own: undefined }); tell('story-made', arcs.length ? '' : r.patch.story.split(/(?<=[.!?])\s/).slice(0, 2).join(' ')); });
  useAct(setAct, { go: save, save, empty: !has && !told }, [has, told]);
  return <div className={'wz-story' + (told ? ' told' : '') + (busy === 'Writing your story' ? ' working' : '')}>
    <div className="wz-beats">{BEATS.map(([k, l], i) => <section key={k} style={{ '--i': i }}><label htmlFor={`wz-${k}`}>{l}</label><textarea id={`wz-${k}`} value={b[k] || ''} onChange={(e) => set(k, e.target.value)} placeholder={['An ordinary morning, and the one thing that is wrong with it', 'The secret that turns every ally into a question', 'What it cost, and who is still standing'][i]} /></section>)}</div>
    {ai && <div className="wz-write"><button className={'btn lg' + (told ? '' : ' dark')} disabled={!!busy} onClick={write}>{busy === 'Writing your story' ? <Spinner /> : <Wand2 size={17} />}{told ? 'Write it again' : 'Write the whole story'}</button></div>}
    {told && <><ol className="wz-arcs">{arcs.map((a, i) => <li key={a.id} style={{ '--i': i }}><i>{i + 1}</i><b>{a.name}</b><p>{a.summary}</p></li>)}</ol>
      <div className="wz-text">{d.story.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div></>}
  </div>;
}

// ---------- Ready ----------
export function Ready({ st, series, say, finish, run, busy }) {
  const { byType, nav } = st, newUnit = useNewUnit(), n = (t) => (byType[t] || []).length, arcs = arcsOf(series).length;
  const begin = (type) => run('Opening', async () => { const old = byType[type]?.[0]; if (old) { finish(); nav('story', old.id, 'summary'); } else { await newUnit(type); finish(); } });
  const made = [[n('character'), 'character'], [n('location'), 'place'], [arcs, 'arc']].filter(([k]) => k).map(([k, l]) => `${k} ${l}${k === 1 ? '' : 's'}`).join(', ');
  return <div className={`wz-ready c${hue(series.id)}`}>
    <div className="rays" />
    <div className="wz-ready-v"><Volume series={series} name={named(series)} line={(series.data.genre || []).slice(0, 2).join(' · ')} big={{ st }} /></div>
    <div className="wz-ready-t"><h2>{named(series) || 'Your series'}</h2>{series.data.logline && <p>{series.data.logline}</p>}{made && <small>{made}</small>}
      <div className="wz-ready-s">{say}</div>
      <div className="wz-doors"><button disabled={!!busy} onClick={() => begin('chapter')}><BookOpen size={26} /><b>Manga</b><span>Chapter 1</span></button><button disabled={!!busy} onClick={() => begin('episode')}><Clapperboard size={26} /><b>Anime</b><span>Episode 1</span></button></div>
      <button className="btn ghost wz-around" onClick={() => { finish(); nav('home'); }}>Look around first</button></div>
  </div>;
}
