// The story, top down: series story script and arcs, then the plan of each chapter and episode.
import { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Wand2, FileText, ArrowRight } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { AutoText, Confirm } from '../ui/kit.jsx';
import { DraftSlot, Label, TextAi } from '../ui/Draft.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import { Tags, RefField } from '../ui/fields.jsx';
import { arcsOf, arcOf, hasStory, hasSummary, siblings, unitName, gist } from '@shared/story.js';
import { unitWord, viewOf } from '@shared/workflow.js';

const uid = () => Math.random().toString(36).slice(2, 12);
export const unitMeta = (series, e, ...rest) => [arcOf(series, e)?.name, ...rest].filter(Boolean).join(' · ');
const swap = (list, i, j) => { if (j < 0 || j >= list.length) return list; const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; return n; };

// ---------- Series ----------
export function Story() {
  const { series, saveSeries, byType } = useStudio();
  const { ask } = useJobs();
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
        <div className="wide"><Label text={{ at: 'series', k: 'logline' }}>Logline</Label><AutoText className="ta big" value={d.logline} onChange={(v) => set('logline', v)} placeholder="A salvager girl finds a memory of the end of the world" /></div>
        <div><Label text={{ at: 'series', k: 'genre' }}>Genre</Label><Tags value={d.genre || []} onChange={(v) => set('genre', v)} /></div>
        <div><Label text={{ at: 'series', k: 'audience' }}>Audience</Label><input className="inp" value={d.audience || ''} onChange={(e) => set('audience', e.target.value)} placeholder="Shonen" /></div>
        <div className="wide"><Label text={{ at: 'series', k: 'tone' }}>Tone</Label><input className="inp" value={d.tone || ''} onChange={(e) => set('tone', e.target.value)} placeholder="Wistful, bright, with sudden dread" /></div>
      </div></section>
      <section className="form-sec"><h2>Story script</h2><div className="col">
        <SmartText className="ta story-ta" value={d.story} onChange={(v) => set('story', v)} placeholder="The whole story, from the opening to the ending" aria-label="Story script" />
        <div className="row"><DraftSlot slot="story"><button className={'btn' + (told ? '' : ' pri')} onClick={() => ask({ kind: 'story', args: {} })}><Wand2 size={15} />{told ? 'Revise with AI' : 'Write with AI'}</button></DraftSlot></div>
      </div></section>
      <section className="form-sec"><h2>Arcs</h2><div className="col">
        {arcs.map((a, i) => (
          <div key={a.id} className="arc fld">
            <span className="arc-n">{i + 1}</span>
            <div className="sp">
              <input className="inp bare arc-t" value={a.name || ''} onChange={(e) => setArc(i, { name: e.target.value })} placeholder="Arc name" aria-label={`Arc ${i + 1} name`} />
              <SmartText className="ta bare" value={a.summary} onChange={(v) => setArc(i, { summary: v })} placeholder="What happens and how it ends" aria-label={`Arc ${i + 1} summary`} />
              {inArc(a) && <small className="mute">{inArc(a)}</small>}
            </div>
            <div className="arc-b">
              <TextAi text={{ at: 'arc', arc: a.id, k: 'summary' }} label={`Arc ${i + 1}`} />
              <button className="btn sm ghost icon" title="Move up" disabled={!i} onClick={() => set('arcs', swap(arcs, i, i - 1))}><ArrowUp size={14} /></button>
              <button className="btn sm ghost icon" title="Move down" disabled={i === arcs.length - 1} onClick={() => set('arcs', swap(arcs, i, i + 1))}><ArrowDown size={14} /></button>
              <button className="btn sm ghost icon danger" title="Delete arc" onClick={() => set('arcs', arcs.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </div>
          </div>))}
        <div className="row wrap">
          <button className="btn" onClick={() => set('arcs', [...arcs, { id: uid(), name: '', summary: '' }])}><Plus size={15} />Add arc</button>
          {told && <><PlanButton type="chapter" /><PlanButton type="episode" /></>}
        </div>
      </div></section>
      <section className="form-sec"><h2>Look</h2><div className="grid2 two">
        <div className="wide"><Label text={{ at: 'series', k: 'artStyle' }}>Art style</Label><AutoText value={d.artStyle} onChange={(v) => set('artStyle', v)} placeholder="Line weight, shading, proportions" /></div>
        <div className="wide"><Label text={{ at: 'series', k: 'coloring' }}>Color script</Label><input className="inp" value={d.coloring || ''} onChange={(e) => set('coloring', e.target.value)} placeholder="Teal, coral and pearl" /></div>
        <div className="wide"><Label text={{ at: 'series', k: 'negative' }}>Never draw</Label><input className="inp" value={d.negative || ''} onChange={(e) => set('negative', e.target.value)} placeholder="text, watermark" /></div>
      </div></section>
      <section className="form-sec"><h2>Manga</h2><div className="grid2 two">
        <div className="wide"><Label text={{ at: 'series', k: 'mangaStyle' }}>Finish</Label><AutoText value={d.mangaStyle} onChange={(v) => set('mangaStyle', v)} placeholder="Black and white, screentones" /></div>
      </div></section>
      <section className="form-sec"><h2>Anime</h2><div className="grid2 two">
        <div className="wide"><Label text={{ at: 'series', k: 'animeStyle' }}>Finish</Label><AutoText value={d.animeStyle} onChange={(v) => set('animeStyle', v)} placeholder="Cel shading, cinematic lighting" /></div>
      </div></section>
    </div>
  );
}

// Opens the planner; the plan is written in the background.
export function PlanButton({ type, pri, many = type === 'chapter' ? 'chapters' : 'episodes' }) {
  const { ask } = useJobs();
  return <DraftSlot slot={`plan:${type}`}><button className={'btn' + (pri ? ' pri' : '')} onClick={() => ask({ kind: 'plan', args: { type } })}><Wand2 size={15} />Plan {many}</button></DraftSlot>;
}

// ---------- Summary step of one chapter or episode ----------
export function SummaryStage({ e }) {
  const { series, byType, update, remove, nav } = useStudio();
  const { ask } = useJobs();
  const [confirm, setConfirm] = useState(false);
  const d = e.data, word = unitWord(e).toLowerCase(), arcs = arcsOf(series), moments = d.moments || [];
  const set = (p) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, ...p } }));
  const written = (d.script?.scenes || []).length > 0 || (d.pages || []).length > 0 || (d.scenes || []).length > 0;
  const { before, after } = siblings(e, byType[e.type] || []);
  const near = [['Before', before.at(-1)], ['After', after[0]]].filter(([, x]) => x);
  const chapters = e.type === 'episode' ? byType.chapter || [] : [];
  return (
    <div className="prod-body"><div className="page narrow sum">
      <section className="form-sec"><h2>Summary</h2><div className="col">
        <SmartText className="ta story-ta short" value={d.synopsis} onChange={(v) => set({ synopsis: v })} placeholder={`What happens in this ${word}?`} aria-label="Summary" />
        <div className="row wrap">
          <DraftSlot slot={`sum:${e.id}`}>
            <button className={'btn' + (hasSummary(e) || written ? '' : ' pri')} onClick={() => ask({ kind: 'summary', args: { id: e.id, from: 'story' } })}><Wand2 size={15} />{hasSummary(e) ? 'Improve with AI' : 'Write with AI'}</button>
            {written && <button className={'btn' + (hasSummary(e) ? '' : ' pri')} onClick={() => ask({ kind: 'summary', args: { id: e.id, from: 'script' } })}><FileText size={15} />{(d.script?.scenes || []).length ? 'Summarize the script' : 'Summarize the storyboard'}</button>}
          </DraftSlot>
        </div>
      </div></section>
      <section className="form-sec"><h2>Key moments</h2><div className="col fld">
        {moments.map((m, i) => <div key={i} className="moment"><span className="arc-n">{i + 1}</span><SmartText className="ta" value={m} onChange={(v) => set({ moments: moments.map((x, j) => (j === i ? v : x)) })} aria-label={`Moment ${i + 1}`} />
          <button className="btn sm ghost icon" title="Move up" disabled={!i} onClick={() => set({ moments: swap(moments, i, i - 1) })}><ArrowUp size={14} /></button>
          <button className="btn sm ghost icon danger" title="Delete" onClick={() => set({ moments: moments.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></div>)}
        <div className="row"><button className="btn sm" onClick={() => set({ moments: [...moments, ''] })}><Plus size={14} />Add moment</button><TextAi text={{ at: 'unit', id: e.id, k: 'moments' }} label="Key moments" /></div>
        <div><Label text={{ at: 'unit', id: e.id, k: 'hook' }}>Ends on</Label><SmartText value={d.hook} onChange={(v) => set({ hook: v })} placeholder="The last image or line" /></div>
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
      {confirm && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(e.id); nav(viewOf(e)); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}
