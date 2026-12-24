// Everything AI writing shows on top of the page, wherever the user is by then: the direction box that
// starts a draft, and the review that applies it. Between the two the page is free.
import { scaleOf, shown, statList, statsFor } from '@shared/stats.js';
import { useEffect, useRef, useState } from 'react';
import { Plus, Wand2, Sparkles, Check, X, AlertTriangle, RefreshCw } from 'lucide-react';
import { orderOf } from '@shared/pages.js';
import { PageShape } from '../ui/MangaPage.jsx';
import { TYPES, isEmpty, normalizeData } from '@shared/schema.js';
import { readText, placeText, textSpec, sameValue, stampOf } from '@shared/expand.js';
import { arcsOf, hasStory, hasSummary, isBlank, unitName } from '@shared/story.js';
import { builtFrom, writtenFrom, fitDurations } from '@shared/director.js';
import { keepAnchors } from '@shared/editor.js';
import { keepBoard } from '@shared/board.js';
import { unitWord } from '@shared/workflow.js';
import { rankName } from '@shared/uniforms.js';
import { relationText } from '@shared/relations.js';
import { faceData } from '@shared/showrunner.js';
import { placeholder as noName } from '@shared/profile.js';
import { speakerName } from '@shared/filler.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { api } from '../lib/api.js';
import { ReadButton } from '../ui/Reader.jsx';
import { Modal, Spinner, useAsync } from '../ui/kit.jsx';
import { Rich } from '../ui/RichText.jsx';
import { plain, plainLine } from '@shared/rich.js';
import { SmartText } from '../ui/SmartText.jsx';
import { unlockText } from './Record.jsx';
import { createMissingRefs } from '../ui/fields.jsx';
import { GenerateWorld } from './WorldGenerate.jsx';
import { MapReview } from './WorldImport.jsx';

const isScoped = (a) => !!a.part || Number.isInteger(a.scope);
const listOf = (e, kind) => (kind === 'script' ? e.data.script?.scenes : e.data[kind]) || [];
const at = (list, job) => { const { scopeId, scope } = job.result; return scopeId ? list.findIndex((x) => x.id === scopeId) : scope; };

export default function DraftHost() {
  const { drafts, asking, ask, reviewing, review } = useJobs();
  const { series, ents } = useStudio();
  useAutoApply();
  const job = drafts.find((j) => j.id === reviewing && j.state === 'done');
  if (!series) return null;
  if (asking) {
    if (asking.kind === 'worldplan') return ents[asking.args.world] ? <GenerateWorld key="ask" world={ents[asking.args.world]} args={asking.args} onClose={() => ask(null)} /> : null;
    return <Ask key={JSON.stringify(asking)} {...asking} onClose={() => ask(null)} />;
  }
  if (job) {
    if (job.kind === 'worldplan') return ents[job.args.world] ? <GenerateWorld key={job.id} world={ents[job.args.world]} args={job.args} job={job} onClose={() => review(null)} /> : null;
    if (job.kind === 'mapread') return ents[job.args.world] ? <MapReview key={job.id} world={ents[job.args.world]} args={job.args} plan={job.result} job={job} onClose={() => review(null)} /> : null;
    return <Review key={job.id} job={job} onClose={() => review(null)} />;
  }
  return null;
}

// ---------- Direction ----------
function wording(kind, a, { series, ents }) {
  const e = ents[a.id];
  if (kind === 'story') { const told = hasStory(series); return [told ? 'Revise story script' : 'Write story script', told ? 'Revise' : 'Write', told ? 'What should change? Leave empty to expand it' : 'Your idea, the ending you want, twists to include']; }
  if (kind === 'plan') return [a.type === 'chapter' ? 'Plan chapters' : 'Plan episodes', 'Plan', 'Direction: what these should cover'];
  if (kind === 'summary') return a.from === 'script' ? ['Summarize what is written', 'Summarize', 'What to focus on'] : [hasSummary(e) ? 'Improve summary' : 'Write summary', 'Write', `What this ${unitWord(e).toLowerCase()} should do`];
  if (a.kind === 'section') { const s = TYPES[e.type].sections.find((x) => x.id === a.section); return [`Write ${(s?.label || e.name).toLowerCase()}`, 'Write', 'Direction (optional), e.g. three water-based abilities, one forbidden']; }
  const unit = a.kind === 'pages' ? 'page' : 'scene', i = a.part ? listOf(e, a.kind).findIndex((x) => x.id === a.part) : a.scope;
  return [isScoped(a) ? `Redo ${unit} ${i + 1}` : a.revise ? 'Revise with AI' : a.kind === 'script' ? 'Write script' : 'Storyboard from script', isScoped(a) || a.revise ? 'Revise' : 'Write',
    a.revise ? 'What should change? Leave empty to expand it' : a.kind === 'script' ? 'Direction: length, structure, the ending you want' : 'Direction: pacing, page turns, shots to linger on'];
}

function Ask({ kind, args, onClose }) {
  const st = useStudio(), { start } = useJobs(), on = useConnected('text');
  const [note, setNote] = useState(args.instruction || '');
  const [count, setCount] = useState(args.count || 5);
  const [arc, setArc] = useState(args.arc || '');
  if (args.id && !st.ents[args.id]) return null;
  const [title, ok, hint] = wording(kind, args, st), arcs = arcsOf(st.series);
  const go = () => { if (!on) return; start(kind, { ...args, ...(kind === 'plan' ? { count, arc } : {}), instruction: note }); onClose(); };
  return (
    <Modal wide title={title} icon={<Wand2 size={18} className="ai" />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!on} onClick={go}><Sparkles size={15} />{ok}</button></>}>
      {!on && <p className="dim">Connect a text model in Settings.</p>}
      <div className="col">
        {kind === 'plan' && <div className="row wrap" style={{ gap: 16 }}>
          <div><label className="f">How many</label><input className="inp" type="number" min="1" max="24" style={{ width: 90 }} value={count} onChange={(e) => setCount(Math.max(1, Math.min(24, +e.target.value || 1)))} /></div>
          {arcs.length > 0 && <div><label className="f">Arc</label><select className="sel" value={arc} onChange={(e) => setArc(e.target.value)}><option value="">Follow the story</option>{arcs.map((a) => <option key={a.id} value={a.id}>{a.name || 'Untitled arc'}</option>)}</select></div>}
        </div>}
        <SmartText className="ta lg" value={note} onChange={setNote} autoFocus placeholder={hint + '  ·  / to insert'} onKeyDown={(ev) => ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey) && go()} />
      </div>
    </Modal>
  );
}

// ---------- Applying ----------
// Did the user change this while it was being written?
export function editedSince(job, { series, ents }) {
  const { kind, args, result: r } = job, e = ents[args.id];
  if (kind === 'text') return !sameValue(readText(args.where, series, ents), r.base);
  if (kind === 'story') return !sameValue(series.data.story, r.base.story) || !sameValue(series.data.arcs, r.base.arcs);
  if (kind === 'summary') return Object.keys(r.base).some((k) => !sameValue(e.data[k], r.base[k]));
  if (kind === 'draft' && args.kind === 'section') return changedKeys(job, e).length > 0;
  if (kind === 'draft') { const l = listOf(e, args.kind); return stampOf(isScoped(args) ? l[at(l, job)] : l) !== r.base; }
  return false;
}
const clean = (type, k, v) => normalizeData(type, { [k]: v })[k];
const changedKeys = (job, e) => Object.keys(job.result.patch).filter((k) => k !== 'name' && !sameValue(clean(e.type, k, e.data[k]), clean(e.type, k, job.result.base?.[k])));

function useApply() {
  const st = useStudio(), { close } = useJobs();
  const live = useRef(st); live.current = st;
  // Change one record; returns the way back, touching only what this changed.
  const change = (id, fn) => {
    const was = live.current.ents[id], next = fn(was);
    live.current.update(id, fn);
    const keys = Object.keys(next.data).filter((k) => next.data[k] !== was.data[k]);
    return () => live.current.update(id, (cur) => { const data = { ...cur.data }; for (const k of keys) if (k in was.data) data[k] = was.data[k]; else delete data[k]; return { ...cur, name: next.name !== was.name ? was.name : cur.name, data }; });
  };
  const changeSeries = (patch) => { const was = Object.fromEntries(Object.keys(patch).map((k) => [k, live.current.series.data[k]])); live.current.saveSeries({ data: patch }); return () => live.current.saveSeries({ data: was }); };

  // only: field keys or plan entries the user kept. Returns undo, when there is one.
  const apply = async (job, only) => {
    const { kind, args, result: r } = job, { sid, series, ents, create, byType } = live.current;
    let undo;
    if (kind === 'text') {
      const w = args.where;
      if (w.at === 'series' || w.at === 'arc') { const d = placeText(w, series.data, r.value), k = w.at === 'arc' ? 'arcs' : w.k; undo = changeSeries({ [k]: d[k] }); }
      else undo = change(w.id, (cur) => ({ ...cur, data: placeText(w, cur.data, r.value) }));
    } else if (kind === 'story') undo = changeSeries(r.patch);
    else if (kind === 'summary') undo = change(args.id, (cur) => { const next = { ...cur, name: r.name || cur.name, data: { ...cur.data, ...r.patch } }; return r.recap ? { ...next, data: { ...next.data, stages: writtenFrom(next) } } : next; });
    else if (kind === 'plan') {
      let n = Math.max(0, ...(byType[r.type] || []).map((e) => +e.data.number || 0)); // leaving one out closes the gap
      const met = new Map(), track = r.type === 'episode' ? 'anime' : 'manga';
      for (const { faces, ...u } of only) {
        // New people come in with the first one that is kept, and return in the others.
        const at = u.id && ents[u.id] && isBlank(ents[u.id]) ? u.number : n + 1;
        for (const f of faces || []) if (!met.has(f.name)) met.set(f.name, (await create('character', f.name, normalizeData('character', faceData(f, track, at)))).id);
        if (faces) u.data = { ...u.data, cast: [...new Set([...u.data.cast, ...faces.map((f) => met.get(f.name))])] };
        if (u.id && ents[u.id] && isBlank(ents[u.id])) change(u.id, (cur) => ({ ...cur, name: u.name, data: { ...cur.data, ...u.data } }));
        else await create(r.type, u.id ? u.name : /^(chapter|episode) \d+$/i.test(u.name) ? unitName({ type: r.type, data: { number: n + 1 } }) : u.name, { number: ++n, status: 'Idea', ...(r.type === 'chapter' ? { pages: [] } : { scenes: [] }), ...u.data });
      }
      if (met.size) api.post(`/series/${sid}/jobs`, { kind: 'faces', args: { ids: [...met.values()] } }).catch(() => {});
    } else if (args.kind === 'section') {
      const e = ents[args.id];
      const patch = await createMissingRefs(e.type, Object.fromEntries(only.map((k) => [k, r.patch[k]])), ents, create);
      undo = change(args.id, (cur) => ({ ...cur, name: r.patch.name && noName(cur.name) ? r.patch.name : cur.name, data: { ...cur.data, ...patch } }));
    } else {
      const k = args.kind, whole = !isScoped(args);
      const made = k === 'script' ? r.patch.script.scenes : r.patch[k];
      const merge = (list) => { const i = whole ? -1 : at(list, job); const keep = (was, now) => (k === 'scenes' ? keepBoard(was, now) : now); return whole ? keep(list, made) : list.map((x, j) => (j === i ? keep([x], made.slice(0, 1))[0] || x : x)); };
      undo = change(args.id, (cur) => {
        const d = cur.data;
        if (k === 'script') { const next = { ...d, script: { ...(d.script || {}), scenes: merge(d.script?.scenes || []) } }; return { ...cur, data: whole ? { ...next, stages: writtenFrom({ ...cur, data: next }) } : next }; }
        const next = k === 'pages' ? { ...d, pages: merge(d.pages || []) } : keepAnchors(d, { ...d, scenes: fitDurations(merge(d.scenes || [])) });
        return { ...cur, data: whole ? { ...next, stages: builtFrom({ ...cur, data: next }) } : next };
      });
    }
    close(job.id);
    return undo;
  };
  return apply;
}

const goneFrom = (job, { series, ents }) => {
  const { kind, args } = job;
  if (kind === 'text') return readText(args.where, series, ents) === undefined;
  if (args.id && !ents[args.id]) return true;
  return kind === 'draft' && args.kind !== 'section' && isScoped(args) && !listOf(ents[args.id], args.kind)[at(listOf(ents[args.id], args.kind), job)];
};

// Single fields and brand-new records take the text as soon as it is there, unless the user got to them first.
function useAutoApply() {
  const st = useStudio(), { drafts, close, setUndos, review } = useJobs(), apply = useApply(), seen = useRef(new Set());
  const { series, sid, ents, toast } = st;
  useEffect(() => {
    if (series?.id !== sid) return;
    for (const job of drafts) {
      if (!job.args.auto || job.state !== 'done' || seen.current.has(job.id)) continue;
      seen.current.add(job.id);
      if (goneFrom(job, st)) { close(job.id); continue; }
      const { args, result: r } = job, field = job.kind === 'text' || args.only;
      const e = ents[args.id], edited = editedSince(job, st);
      let only;
      if (job.kind === 'draft') {
        only = Object.keys(r.patch).filter((k) => k !== 'name' && !isEmpty(r.patch[k]) && !sameValue(r.patch[k], e.data[k]));
        if (!field) { const mine = changedKeys(job, e); only = only.filter((k) => !mine.includes(k)); }
        if (!only.length && !(r.patch.name && !field)) { close(job.id); toast(`${job.label}: nothing to add`); continue; }
      }
      if (field && edited) { toast(`${job.label} is ready. You edited it meanwhile.`, 'warn', { label: 'Review', run: () => review(job.id) }); continue; }
      const next = job.kind === 'text' ? r.value : r.patch[args.only?.[0]];
      apply(job, only).then((undo) => {
        if (field) setUndos((s) => ({ ...s, [job.slot]: { next, run: undo } }));
        toast(`${job.label} written`, 'ok', { label: 'Undo', run: () => { undo(); if (field) setUndos(({ [job.slot]: _, ...rest }) => rest); } });
      }).catch((err) => toast(err.message, 'error'));
    }
  }, [drafts, series, ents]);
}

// ---------- Review ----------
const PlanView = ({ d, faces }) => { const { ents } = useStudio(), names = (d.cast || []).map((x) => ents[x]?.name).filter(Boolean), after = (d.changes || []).filter((c) => ents[c.who]); return <>
  <Rich text={d.synopsis} />
  {d.moments?.length > 0 && <ol className="plan-m">{d.moments.map((m, i) => <li key={i}>{m}</li>)}</ol>}
  {d.hook && <p className="prose dim"><b>Ends on</b> {d.hook}</p>}
  {names.length > 0 && <p className="prose dim"><b>With</b> {names.join(', ')}</p>}
  {faces?.length > 0 && <p className="prose dim"><b>New</b> {faces.map((f) => `${f.name}: ${f.concept}`).join(' · ')}</p>}
  {after.length > 0 && <p className="prose dim"><b>Afterwards</b> {after.map((c) => `${ents[c.who].name}: ${[c.event, c.text].filter(Boolean).join(', ')}`).join(' · ')}</p>}
</>; };

function Review({ job, onClose }) {
  const st = useStudio(), { series, ents, toast } = st, { close, ask } = useJobs(), apply = useApply();
  const [busy, run] = useAsync(), doc = useRef();
  const { kind, args, result: r } = job, e = ents[args.id];
  const gone = goneFrom(job, st), section = kind === 'draft' && args.kind === 'section';
  const mine = !gone && section ? changedKeys(job, e) : [];
  const keys = !gone && section ? TYPES[e.type].sections.flatMap((s) => s.fields).filter((f) => r.patch[f.k] !== undefined && !sameValue(r.patch[f.k], e.data[f.k])).map((f) => f.k) : [];
  const [pick, setPick] = useState(() => new Set(kind === 'plan' ? r.units.map((u) => u.number) : keys.filter((k) => args.only || !mine.includes(k))));
  const flip = (k) => setPick((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const picks = kind === 'plan' || section, some = !picks || pick.size > 0;
  const discard = () => { close(job.id); onClose(); };
  const again = () => { onClose(); ask({ kind, args: { ...args, auto: undefined } }); };
  const go = () => run(async () => {
    const undo = await apply(job, kind === 'plan' ? r.units.filter((u) => pick.has(u.number)) : [...pick]);
    onClose();
    toast(kind === 'plan' ? `${pick.size} ${args.type}${pick.size === 1 ? '' : 's'} planned` : `${job.label} applied`, 'ok', undo && { label: 'Undo', run: undo });
  });
  if (gone) return <Modal title={job.label} onClose={onClose} footer={<button className="btn pri" onClick={discard}>Discard draft</button>}><p className="dim" style={{ margin: 0 }}>The place this was written for has been deleted.</p></Modal>;
  return (
    <Modal wide title={job.label} icon={<Sparkles size={18} className="ai" />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={discard}>Discard</button><ReadButton of={doc} id={job.id} title={job.label} label="Read aloud" className="btn ghost" /><span className="sp" />{kind !== 'text' && !args.auto && <button className="btn" onClick={again}><RefreshCw size={15} />Try again</button>}
        <button className="btn pri" disabled={busy || !some} onClick={go}>{busy ? <Spinner /> : <Check size={15} />}{section && !args.only ? `Apply ${pick.size} change${pick.size === 1 ? '' : 's'}` : 'Apply'}</button></>}>
      <div ref={doc}>
      {!section && kind !== 'plan' && editedSince(job, st) && <div className="banner warn" data-quiet="" style={{ marginBottom: 12 }}><AlertTriangle size={15} /><span className="sp">You edited this while it was being written. Applying replaces your edits.</span></div>}
      {kind === 'text' ? <Compare label={textSpec(args.where).label} before={[].concat(readText(args.where, series, ents)).join('\n')} after={[].concat(r.value).join('\n')} />
        : kind === 'story' ? <><Rich text={r.patch.story} />{r.patch.arcs?.map((a, i) => <p key={a.id} className="prose"><b>{i + 1}. {a.name}</b> {a.summary}{a.cast?.some((x) => ents[x]) && <span className="dim"> With {a.cast.map((x) => ents[x]?.name).filter(Boolean).join(', ')}.</span>}</p>)}</>
        : kind === 'summary' ? <>{r.name && <h3>{r.name}</h3>}<PlanView d={r.patch} /></>
        : kind === 'plan' ? <PlanList units={r.units} pick={pick} flip={flip} arcs={arcsOf(series)} />
        : section ? <SectionDiff e={e} patch={r.patch} keys={keys} mine={mine} pick={pick} flip={flip} />
        : <DocView kind={args.kind} e={ents[args.id]} list={args.kind === 'script' ? r.patch.script.scenes : r.patch[args.kind]} first={isScoped(args) ? at(listOf(e, args.kind), job) : 0} />}
      </div>
    </Modal>
  );
}

function PlanList({ units, pick, flip, arcs }) {
  return <div className="col">{units.map((u) => { const out = !pick.has(u.number); return <div key={u.number} className={'plan-u' + (out ? ' out' : '')}>
    <div className="row"><b className="sp">{u.number}. {u.name}</b>{u.data.arc && <span className="mute small">{arcs.find((a) => a.id === u.data.arc)?.name}</span>}<button className="btn sm ghost icon" title={out ? 'Keep' : 'Leave out'} onClick={() => flip(u.number)}>{out ? <Plus size={14} /> : <X size={14} />}</button></div>
    {!out && <PlanView d={u.data} faces={u.faces} />}</div>; })}</div>;
}

const Compare = ({ label, before, after }) => <div className="diff"><div className="k">{label}</div><div>{before && <div className="v was"><Rich text={before} /></div>}<div className="v"><Rich text={after} /></div></div></div>;

function SectionDiff({ e, patch, keys, mine, pick, flip }) {
  const { ents, series } = useStudio();
  const fields = TYPES[e.type].sections.flatMap((s) => s.fields);
  const name = (x) => ents[x]?.name || x;
  const item = (it, i, k) => (k === 'life' ? <div key={i}><b>{[unlockText(it.unlock), it.event].filter(Boolean).join(' ')}</b>{it.detail ? `: ${it.detail}` : ''}</div> : k === 'relations' ? <div key={i}>{relationText(it, e.name, name(it.target))}</div>
    : <div key={i}><b>{it.name || it.rule || it.fact || name(it.target)}</b>{(it.description || it.detail || it.appearance) ? `: ${it.description || it.detail || it.appearance}` : ''}</div>);
  const show = (f, v) => (f.k === 'boosts' ? statList(ents).filter((p) => v[p.id]).map((p) => `${p.name} +${shown(v[p.id], scaleOf(series))}`).join(' · ') : f.t === 'stats' ? statsFor(e, ents).filter((p) => v[p.id] != null).map((p) => `${p.name} ${shown(v[p.id], scaleOf(series))}`).join(' · ') : f.t === 'list' ? (v || []).map((it, i) => item(it, i, f.k)) : f.ranks ? v.map((r) => rankName(r, ents)).join(' · ') : Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? (f.parts ? [x.part, x.name || x.hex].filter(Boolean).join(': ') : x.name || x.hex) : name(x))).join(' · ') : String(name(v) ?? ''));
  if (!keys.length) return <p className="dim">No changes suggested.</p>;
  return <div className="diff">{keys.map((k) => { const f = fields.find((x) => x.k === k); return [
    <label key={k + 'k'} className="k row"><input type="checkbox" checked={pick.has(k)} onChange={() => flip(k)} />{f.label}</label>,
    <div key={k + 'v'}>{mine.includes(k) && <div className="small warn-t">You edited this meanwhile</div>}{!isEmpty(e.data[k]) && <div className="v was">{show(f, e.data[k])}</div>}<div className="v">{show(f, patch[k])}</div></div>,
  ]; })}</div>;
}

function DocView({ kind, e, list, first }) {
  const { ents, series } = useStudio(), name = (id) => ents[id]?.name;
  const lines = (f) => (f.dialogue || []).map((d) => <span key={d.id} className="dim"> {speakerName(ents, d.speaker) || d.kind || ''}: “{d.text}”</span>);
  return <div className="col">{list.map((x, i) => <div key={x.id} className="item" style={{ padding: 12 }}>
    {kind === 'script' ? <><b>{first + i + 1}. {x.heading || name(x.location) || 'Scene'}</b> <span className="mute small">{x.time}</span><div className="small dim">{plain(x.summary)}</div>
      {x.beats.slice(0, 40).map((b) => <div key={b.id} className="small" style={{ marginTop: 4 }}>{b.kind === 'line' || b.kind === 'thought' ? <><b>{speakerName(ents, b.speaker) || '?'}</b>{b.direction && <span className="mute"> ({b.direction})</span>}: {plainLine(b.text)}</> : <><span className="mute">[{b.kind}]</span> {plainLine(b.text)}</>}</div>)}</>
      : kind === 'pages' ? <><b>Page {first + i + 1}</b> <PageShape page={x} order={orderOf(series, e)} />{x.panels.map((f, j) => <div key={f.id} className="small" style={{ marginTop: 5 }}><span className="mute">{j + 1}. {f.shot}</span> {f.action}{lines(f)}</div>)}</>
      : <><b>{first + i + 1}. {x.summary}</b> <span className="mute small">{name(x.location)} {x.time}</span>{x.shots.map((f) => <div key={f.id} className="small" style={{ marginTop: 5 }}><span className="mute">{f.shot} · {f.move} · {f.duration}s{f.key ? ' · key' : ''}</span> {f.action}{lines(f)}</div>)}</>}
  </div>)}</div>;
}
