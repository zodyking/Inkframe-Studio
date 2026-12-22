// The story, top down: series story script and arcs, then the plan of each chapter and episode.
import { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Wand2, Sparkles, Check, FileText, ArrowRight, X } from 'lucide-react';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { AutoText, Modal, Spinner, Confirm, useAsync } from '../ui/kit.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import { Tags, RefField } from '../ui/fields.jsx';
import { arcsOf, arcOf, hasStory, hasSummary, siblings, unitName, gist } from '@shared/story.js';
import { writtenFrom } from '@shared/director.js';
import { unitWord, viewOf } from '@shared/workflow.js';

const uid = () => Math.random().toString(36).slice(2, 12);
export const unitMeta = (series, e, ...rest) => [arcOf(series, e)?.name, ...rest].filter(Boolean).join(' · ');
const swap = (list, i, j) => { if (j < 0 || j >= list.length) return list; const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; return n; };

// Direction in, draft out, applied only once it has been read.
function Drafter({ title, ok = 'Draft', kind, args, placeholder, fields, show, onApply, onClose, start = '' }) {
  const jobs = useJobs(), on = useConnected('text');
  const [note, setNote] = useState(start);
  const [busy, run] = useAsync();
  const [res, setRes] = useState(null);
  const go = () => run(async () => setRes(await jobs.run(kind, { ...args, instruction: note })));
  return (
    <Modal wide title={title} icon={<Wand2 size={18} className="ai" />} onClose={onClose}
      footer={res ? <><button className="btn ghost" onClick={() => setRes(null)}>Back</button><button className="btn pri" disabled={busy} onClick={() => run(async () => { await onApply(res); onClose(); })}>{busy ? <Spinner /> : <Check size={15} />}Apply</button></>
        : <><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !on} onClick={go}>{busy ? <Spinner /> : <Sparkles size={15} />}{busy ? 'Writing' : ok}</button></>}>
      {!on && <p className="dim">Connect a text model in Settings.</p>}
      {res ? show(res) : <div className="col">{fields}<SmartText className="ta lg" value={note} onChange={setNote} autoFocus placeholder={placeholder + '  ·  / to insert'} /></div>}
    </Modal>
  );
}

const Prose = ({ text }) => String(text || '').split(/\n\s*\n/).map((p, i) => <p key={i} className="prose">{p}</p>);
const PlanView = ({ d }) => <>
  <p className="prose">{d.synopsis}</p>
  {d.moments?.length > 0 && <ol className="plan-m">{d.moments.map((m, i) => <li key={i}>{m}</li>)}</ol>}
  {d.hook && <p className="prose dim"><b>Ends on</b> {d.hook}</p>}
</>;

// ---------- Series ----------
export function Story() {
  const { series, saveSeries, byType } = useStudio();
  const [ai, setAi] = useState(null);
  const [plan, setPlan] = useState(null);
  if (!series) return null;
  const d = series.data, arcs = arcsOf(series), told = hasStory(series);
  const set = (k, v) => saveSeries({ data: { [k]: v } });
  const setArc = (i, p) => set('arcs', arcs.map((a, j) => (j === i ? { ...a, ...p } : a)));
  const units = [...(byType.chapter || []), ...(byType.episode || [])];
  const inArc = (a) => ['chapter', 'episode'].map((t) => [t, units.filter((e) => e.type === t && e.data.arc === a.id).length]).filter(([, n]) => n).map(([t, n]) => `${n} ${t}${n === 1 ? '' : 's'}`).join(', ');
  return (
    <div className="page narrow">
      <div className="page-h"><h1>Story</h1></div>
      <section className="form-sec"><h2>Premise</h2><div className="grid2 two">
        <div className="wide"><label className="f">Logline</label><AutoText className="ta big" value={d.logline} onChange={(v) => set('logline', v)} placeholder="A salvager girl finds a memory of the end of the world" /></div>
        <div><label className="f">Genre</label><Tags value={d.genre || []} onChange={(v) => set('genre', v)} /></div>
        <div><label className="f">Audience</label><input className="inp" value={d.audience || ''} onChange={(e) => set('audience', e.target.value)} placeholder="Shonen" /></div>
        <div className="wide"><label className="f">Tone</label><input className="inp" value={d.tone || ''} onChange={(e) => set('tone', e.target.value)} placeholder="Wistful, bright, with sudden dread" /></div>
      </div></section>
      <section className="form-sec"><h2>Story script</h2><div className="col">
        <SmartText className="ta story-ta" value={d.story} onChange={(v) => set('story', v)} placeholder="The whole story, from the opening to the ending" aria-label="Story script" />
        <div className="row"><button className={'btn' + (told ? '' : ' pri')} onClick={() => setAi({ revise: told })}><Wand2 size={15} />{told ? 'Revise with AI' : 'Write with AI'}</button></div>
      </div></section>
      <section className="form-sec"><h2>Arcs</h2><div className="col">
        {arcs.map((a, i) => (
          <div key={a.id} className="arc">
            <span className="arc-n">{i + 1}</span>
            <div className="sp">
              <input className="inp bare arc-t" value={a.name || ''} onChange={(e) => setArc(i, { name: e.target.value })} placeholder="Arc name" aria-label={`Arc ${i + 1} name`} />
              <SmartText className="ta bare" value={a.summary} onChange={(v) => setArc(i, { summary: v })} placeholder="What happens and how it ends" aria-label={`Arc ${i + 1} summary`} />
              {inArc(a) && <small className="mute">{inArc(a)}</small>}
            </div>
            <div className="arc-b">
              <button className="btn sm ghost icon" title="Move up" disabled={!i} onClick={() => set('arcs', swap(arcs, i, i - 1))}><ArrowUp size={14} /></button>
              <button className="btn sm ghost icon" title="Move down" disabled={i === arcs.length - 1} onClick={() => set('arcs', swap(arcs, i, i + 1))}><ArrowDown size={14} /></button>
              <button className="btn sm ghost icon danger" title="Delete arc" onClick={() => set('arcs', arcs.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </div>
          </div>))}
        <div className="row wrap">
          <button className="btn" onClick={() => set('arcs', [...arcs, { id: uid(), name: '', summary: '' }])}><Plus size={15} />Add arc</button>
          {told && <><button className="btn" onClick={() => setPlan('chapter')}><Wand2 size={15} />Plan chapters</button><button className="btn" onClick={() => setPlan('episode')}><Wand2 size={15} />Plan episodes</button></>}
        </div>
      </div></section>
      <section className="form-sec"><h2>Look</h2><div className="grid2 two">
        <div className="wide"><label className="f">Art style</label><AutoText value={d.artStyle} onChange={(v) => set('artStyle', v)} placeholder="Line weight, shading, proportions" /></div>
        <div className="wide"><label className="f">Color script</label><input className="inp" value={d.coloring || ''} onChange={(e) => set('coloring', e.target.value)} placeholder="Teal, coral and pearl" /></div>
        <div className="wide"><label className="f">Never draw</label><input className="inp" value={d.negative || ''} onChange={(e) => set('negative', e.target.value)} placeholder="text, watermark" /></div>
      </div></section>
      <section className="form-sec"><h2>Manga</h2><div className="grid2 two">
        <div className="wide"><label className="f">Finish</label><AutoText value={d.mangaStyle} onChange={(v) => set('mangaStyle', v)} placeholder="Black and white, screentones" /></div>
      </div></section>
      <section className="form-sec"><h2>Anime</h2><div className="grid2 two">
        <div className="wide"><label className="f">Finish</label><AutoText value={d.animeStyle} onChange={(v) => set('animeStyle', v)} placeholder="Cel shading, cinematic lighting" /></div>
      </div></section>
      {ai && <Drafter kind="story" args={{ revise: ai.revise }} title={ai.revise ? 'Revise story script' : 'Write story script'} ok={ai.revise ? 'Revise' : 'Draft'} placeholder={ai.revise ? 'What should change?' : 'Your idea, the ending you want, twists to include'}
        show={(r) => <><Prose text={r.patch.story} />{r.patch.arcs?.map((a, i) => <p key={a.id} className="prose"><b>{i + 1}. {a.name}</b> {a.summary}</p>)}</>}
        onApply={(r) => saveSeries({ data: r.patch })} onClose={() => setAi(null)} />}
      {plan && <PlanUnits type={plan} onClose={() => setPlan(null)} />}
    </div>
  );
}

// ---------- Plan several chapters or episodes at once ----------
export function PlanUnits({ type, onClose }) {
  const { series, create, update, toast, byType } = useStudio();
  const arcs = arcsOf(series), many = type === 'chapter' ? 'chapters' : 'episodes';
  const [count, setCount] = useState(5);
  const [arc, setArc] = useState('');
  const [off, setOff] = useState([]);
  const tag = (u) => `${u.number} ${u.name}`; // a new draft starts with everything kept
  const kept = (r) => r.units.filter((u) => !off.includes(tag(u)));
  const apply = async (r) => {
    const list = kept(r);
    let n = Math.max(0, ...(byType[type] || []).map((e) => +e.data.number || 0)); // leaving one out closes the gap
    for (const u of list) {
      if (u.id) update(u.id, (cur) => ({ ...cur, name: u.name, data: { ...cur.data, ...u.data } }));
      else await create(type, u.name, { number: ++n, status: 'Idea', ...(type === 'chapter' ? { pages: [] } : { scenes: [] }), ...u.data });
    }
    toast(`${list.length} ${list.length === 1 ? type : many} planned`, 'ok');
  };
  return <Drafter kind="plan" args={{ type, count, arc }} title={`Plan ${many}`} ok="Plan" placeholder="Direction: what these should cover" onApply={apply} onClose={onClose}
    fields={<div className="row wrap" style={{ gap: 16 }}>
      <div><label className="f">How many</label><input className="inp" type="number" min="1" max="24" style={{ width: 90 }} value={count} onChange={(e) => setCount(Math.max(1, Math.min(24, +e.target.value || 1)))} /></div>
      {arcs.length > 0 && <div><label className="f">Arc</label><select className="sel" value={arc} onChange={(e) => setArc(e.target.value)}><option value="">Follow the story</option>{arcs.map((a) => <option key={a.id} value={a.id}>{a.name || 'Untitled arc'}</option>)}</select></div>}
    </div>}
    show={(r) => <div className="col">{r.units.map((u) => { const out = off.includes(tag(u)); return <div key={u.number} className={'plan-u' + (out ? ' out' : '')}>
      <div className="row"><b className="sp">{u.number}. {u.name}</b>{u.data.arc && <span className="mute small">{arcs.find((a) => a.id === u.data.arc)?.name}</span>}<button className="btn sm ghost icon" title={out ? 'Keep' : 'Leave out'} onClick={() => setOff(out ? off.filter((n) => n !== tag(u)) : [...off, tag(u)])}>{out ? <Plus size={14} /> : <X size={14} />}</button></div>
      {!out && <PlanView d={u.data} />}</div>; })}</div>} />;
}

// ---------- Summary step of one chapter or episode ----------
export function SummaryStage({ e }) {
  const { series, byType, update, remove, nav } = useStudio();
  const [ai, setAi] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const d = e.data, word = unitWord(e).toLowerCase(), arcs = arcsOf(series), moments = d.moments || [];
  const set = (p) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, ...p } }));
  const written = (d.script?.scenes || []).length > 0 || (d.pages || []).length > 0 || (d.scenes || []).length > 0;
  const { before, after } = siblings(e, byType[e.type] || []);
  const near = [['Before', before.at(-1)], ['After', after[0]]].filter(([, x]) => x);
  const chapters = e.type === 'episode' ? byType.chapter || [] : [];
  const apply = (r) => update(e.id, (cur) => { const next = { ...cur, name: r.name || cur.name, data: { ...cur.data, ...r.patch } }; return r.recap ? { ...next, data: { ...next.data, stages: writtenFrom(next) } } : next; });
  return (
    <div className="prod-body"><div className="page narrow sum">
      <section className="form-sec"><h2>Summary</h2><div className="col">
        <SmartText className="ta story-ta short" value={d.synopsis} onChange={(v) => set({ synopsis: v })} placeholder={`What happens in this ${word}?`} aria-label="Summary" />
        <div className="row wrap">
          <button className={'btn' + (hasSummary(e) || written ? '' : ' pri')} onClick={() => setAi('story')}><Wand2 size={15} />{hasSummary(e) ? 'Improve with AI' : 'Write with AI'}</button>
          {written && <button className={'btn' + (hasSummary(e) ? '' : ' pri')} onClick={() => setAi('script')}><FileText size={15} />{(d.script?.scenes || []).length ? 'Summarize the script' : 'Summarize the storyboard'}</button>}
        </div>
      </div></section>
      <section className="form-sec"><h2>Key moments</h2><div className="col">
        {moments.map((m, i) => <div key={i} className="moment"><span className="arc-n">{i + 1}</span><SmartText className="ta" value={m} onChange={(v) => set({ moments: moments.map((x, j) => (j === i ? v : x)) })} aria-label={`Moment ${i + 1}`} />
          <button className="btn sm ghost icon" title="Move up" disabled={!i} onClick={() => set({ moments: swap(moments, i, i - 1) })}><ArrowUp size={14} /></button>
          <button className="btn sm ghost icon danger" title="Delete" onClick={() => set({ moments: moments.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></div>)}
        <div className="row"><button className="btn sm" onClick={() => set({ moments: [...moments, ''] })}><Plus size={14} />Add moment</button></div>
        <div><label className="f">Ends on</label><SmartText value={d.hook} onChange={(v) => set({ hook: v })} placeholder="The last image or line" /></div>
      </div></section>
      <section className="form-sec"><h2>Details</h2><div className="grid2 two">
        <div><label className="f">Number</label><input className="inp" type="number" min="0" value={d.number ?? ''} onChange={(ev) => set({ number: ev.target.value === '' ? '' : +ev.target.value })} /></div>
        <div><label className="f">Arc</label><select className="sel" value={arcOf(series, e)?.id || ''} onChange={(ev) => set({ arc: ev.target.value })}><option value="">None</option>{arcs.map((a) => <option key={a.id} value={a.id}>{a.name || 'Untitled arc'}</option>)}</select></div>
        <div className="wide"><label className="f">Characters</label><RefField type="character" multi value={d.cast || []} onChange={(v) => set({ cast: v })} /></div>
        {chapters.length > 0 && <div className="wide"><label className="f">Adapts</label><div className="row wrap">{chapters.map((c) => { const on = (d.adapts || []).includes(c.id); return <button key={c.id} className={'chip click' + (on ? ' acc' : '')} aria-pressed={on} title={c.name} onClick={() => set({ adapts: on ? d.adapts.filter((x) => x !== c.id) : [...(d.adapts || []), c.id] })}>Chapter {c.data.number}</button>; })}</div></div>}
      </div></section>
      {near.length > 0 && <section className="form-sec"><h2>Around it</h2><div className="near">{near.map(([l, x]) => <button key={x.id} onClick={() => nav(viewOf(x), x.id, 'summary')}><small>{l}</small><b>{x.name === unitName(x) ? x.name : `${x.data.number}. ${x.name}`}<ArrowRight size={14} /></b><span>{gist(x, 220) || 'No summary yet'}</span></button>)}</div></section>}
      <div className="row"><button className="btn sm ghost danger" onClick={() => setConfirm(true)}><Trash2 size={13} />Delete {word}</button></div>
    </div>
      {ai && <Drafter kind="summary" args={{ id: e.id, from: ai }} title={ai === 'script' ? 'Summarize what is written' : hasSummary(e) ? 'Improve summary' : 'Write summary'} ok={ai === 'script' ? 'Summarize' : 'Draft'}
        placeholder={ai === 'script' ? 'What to focus on' : `What this ${word} should do`} show={(r) => <>{r.name && <h3>{r.name}</h3>}<PlanView d={r.patch} /></>} onApply={apply} onClose={() => setAi(null)} />}
      {confirm && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(e.id); nav(viewOf(e)); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}
