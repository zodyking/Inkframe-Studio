import { useState } from 'react';
import { Plus, BookOpen, Sparkles, Trash2, ArrowUp, ArrowDown, Printer, LayoutGrid, Wand2, Check } from 'lucide-react';
import { PAGE_LAYOUTS } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Modal, Spinner, useAsync, Confirm, Menu, useMenu } from '../ui/kit.jsx';
import { FrameInspector } from './Frame.jsx';
import { useStage, PipelineHeader, ScriptStage, ProductionStage, DeliveryStage, StaleBanner, AiDraft, mergeDraft } from './Pipeline.jsx';
import { approve, builtFrom, layoutFor, stageState, planJobs } from '@shared/director.js';
import { STAGES, formatOf } from '@shared/schema.js';

export const STATUSES = ['Idea', 'Script', 'Thumbnails', 'Pencils', 'Inks', 'Done'];
const uid = () => Math.random().toString(36).slice(2, 12);
const blankPanel = () => ({ id: uid(), cast: [], dialogue: [] });
const rects = (p) => PAGE_LAYOUTS[p.layout] || PAGE_LAYOUTS['4'];

export default function Manga({ id }) {
  const { byType, create, nav } = useStudio();
  if (id) return <ChapterEditor id={id} />;
  const chs = byType.chapter || [];
  const add = async () => { const n = (chs.at(-1)?.data.number || 0) + 1; const e = await create('chapter', `Chapter ${n}`, { number: n, status: 'Idea', pages: [] }); nav('manga', e.id); };
  return (
    <div className="page">
      <div className="page-h"><h1>Manga</h1><span className="chip">{chs.length} chapters · {chs.reduce((a, c) => a + (c.data.pages?.length || 0), 0)} pages</span><span className="sp" /><button className="btn pri" onClick={add}><Plus size={16} />New chapter</button></div>
      {!chs.length ? <div className="empty"><div className="ico"><BookOpen size={28} /></div><h3>Start your first chapter</h3><p>Script it, thumbnail it and draw it panel by panel.</p><button className="btn pri" onClick={add}><Plus size={16} />New chapter</button></div> : (
        <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
          {chs.map((c) => { const cover = c.data.pages?.[0]?.panels?.find((p) => p.image)?.image; return (
            <div key={c.id} className="ecard" onClick={() => nav('manga', c.id)}>
              <div className="art" style={{ background: '#e9e5dc' }}>{cover ? <img src={assetUrl(cover)} alt="" style={{ filter: 'grayscale(.2)' }} /> : <PageMini page={c.data.pages?.[0]} />}</div>
              <div className="meta"><span>Chapter {c.data.number}</span><b>{c.name.replace(/^Chapter \d+$/, 'Untitled')}</b><div className="row" style={{ marginTop: 6 }}><StageChip e={c} /><span className="small mute">{c.data.pages?.length || 0} pp</span></div></div>
            </div>); })}
          <div className="ecard new" onClick={add}><div className="col" style={{ alignItems: 'center' }}><Plus size={22} />New chapter</div></div>
        </div>
      )}
    </div>
  );
}

export function StageChip({ e }) {
  if (e.type === 'episode') { const jobs = planJobs(e); return <span className="chip">{!(e.data.scenes || []).length ? 'Script' : jobs.length && jobs.every((j) => j.done) ? 'Ready' : 'Editing'}</span>; }
  const st = stageState(e);
  const cur = STAGES.find((x) => st[x.id].status !== 'approved') || STAGES.at(-1);
  return <span className="chip">{cur.label}</span>;
}

function PageMini({ page }) {
  if (!page) return <BookOpen size={28} style={{ color: '#aaa' }} />;
  return <div style={{ position: 'absolute', inset: 10 }}>{rects(page).map((r, i) => <div key={i} style={{ position: 'absolute', left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%', border: '2px solid #222', background: page.panels?.[i]?.image ? `url(${assetUrl(page.panels[i].image)}) center/cover` : '#fff', boxSizing: 'border-box', margin: 1 }} />)}</div>;
}

function ChapterEditor({ id }) {
  const { ents, nav } = useStudio();
  const e = ents[id];
  if (!e) return null;
  return <ChapterStages e={e} back={() => nav('manga')} />;
}

function ChapterStages({ e, back }) {
  const [stage, setStage, state] = useStage(e);
  return (
    <div className="prod">
      <PipelineHeader e={e} medium="manga" stage={stage} setStage={setStage} state={state} back={back} />
      {stage === 'script' ? <ScriptStage e={e} medium="manga" state={state} onNext={() => setStage('board')} />
        : stage === 'production' ? <ProductionStage e={e} medium="manga" />
        : stage === 'delivery' ? <DeliveryStage e={e} medium="manga" onPrint={() => printChapter(e)} />
        : <Storyboard id={e.id} state={state} onNext={() => setStage('production')} />}
    </div>
  );
}

function Storyboard({ id, state, onNext }) {
  const { ents, update, nav, remove, toast, series } = useStudio();
  const drawn = series?.data?.lettering === 'art';
  const e = ents[id];
  const [pi, setPi] = useState(0);
  const [fi, setFi] = useState(0);
  const [aiOpen, setAiOpen] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const lay = useMenu();
  if (!e) return null;
  const fmt = formatOf('manga', e.data.format);
  const hasScript = (e.data.script?.scenes || []).length > 0;
  const st = state.board.status;
  const pages = e.data.pages || [];
  const page = pages[Math.min(pi, pages.length - 1)];
  const setData = (fn) => update(id, (cur) => ({ ...cur, data: fn(cur.data) }));
  const setPages = (fn) => setData((d) => ({ ...d, pages: fn(d.pages || []) }));
  const addPage = (layout = '4') => { setPages((p) => [...p, { id: uid(), layout, panels: rects({ layout }).map(blankPanel) }]); setPi(pages.length); setFi(0); };
  const setLayout = (layout) => setPages((ps) => ps.map((p, i) => { if (i !== pi) return p; const need = rects({ layout }).length; const panels = [...p.panels]; while (panels.length < need) panels.push(blankPanel()); return { ...p, layout, panels }; }));
  const frame = page?.panels?.[fi];
  const setFrame = (f) => setPages((ps) => ps.map((p, i) => (i === pi ? { ...p, panels: p.panels.map((x, j) => (j === fi ? f : x)) } : p)));
  const move = (d) => setPages((ps) => { const n = [...ps]; const j = pi + d; if (j < 0 || j >= n.length) return ps; [n[pi], n[j]] = [n[j], n[pi]]; setPi(j); return n; });

  return (
    <div className="split">
      <div className="side">
        <div className="row" style={{ marginBottom: 8 }}><b className="sp small">Pages</b><button className="btn sm icon" onClick={() => addPage()} title="Add page"><Plus size={14} /></button></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {pages.map((p, i) => <div key={p.id} className={'mthumb' + (i === pi ? ' on' : '')} onClick={() => { setPi(i); setFi(0); }}><PageMini page={p} /><span className="small" style={{ position: 'absolute', bottom: -18, left: 0, color: 'var(--mute)' }}>{i + 1}</span></div>)}
        </div>
        <div style={{ height: 20 }} />
        <button className="btn sm ghost danger" onClick={() => setConfirm(true)}><Trash2 size={13} />Delete chapter</button>
        {pages.length > 0 && <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => printChapter(e, drawn)}><Printer size={13} />Print</button>}
      </div>

      <div className="stage">
        {st === 'stale' && <StaleBanner e={e} medium="manga" onRebuild={() => setAiOpen({ revise: true, initial: 'Update the storyboard to match the current script.' })} />}
        <div className="row wrap" style={{ width: 'min(680px, 100%)' }}>
          <button className="btn sm ai-btn" onClick={() => setAiOpen(pages.length ? { revise: true } : {})}><Wand2 size={14} />{pages.length ? 'Revise with AI' : hasScript ? 'Storyboard from script' : 'Storyboard with AI'}</button>
          {page && <button className="btn sm ai-btn" onClick={() => setAiOpen({ scope: Math.min(pi, pages.length - 1) })}><Wand2 size={14} />Redo page</button>}
          {page && <><button className="btn sm" onClick={lay.open}><LayoutGrid size={14} />Layout</button>
            <button className="btn sm icon" onClick={() => move(-1)} title="Move page up"><ArrowUp size={14} /></button>
            <button className="btn sm icon" onClick={() => move(1)} title="Move page down"><ArrowDown size={14} /></button>
            <button className="btn sm icon ghost danger" title="Delete page" onClick={() => { setPages((ps) => ps.filter((_, i) => i !== pi)); setPi(Math.max(0, pi - 1)); }}><Trash2 size={14} /></button></>}
          <span className="sp" />
          {pages.length > 0 && <button className="btn sm pri" onClick={() => { setData((d) => ({ ...d, stages: approve({ ...e, data: d }, 'board') })); if (st === 'approved') onNext(); else toast('Storyboard approved'); }}><Check size={14} />{st === 'approved' ? 'Production' : 'Approve'}</button>}
        </div>
        {lay.anchor && <Menu anchor={lay.anchor} onClose={lay.close} width={300}><div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, padding: 6 }}>{Object.keys(PAGE_LAYOUTS).map((k) => <div key={k} className="mthumb" style={{ background: '#e9e5dc' }} onClick={() => { setLayout(k); lay.close(); }}><PageMini page={{ layout: k }} /></div>)}</div></Menu>}
        {!page ? (
          <div className="empty"><h3>No pages yet</h3><p>Add a page or let AI storyboard the synopsis.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => addPage()}><Plus size={15} />Add page</button><button className="btn pri" onClick={() => setAiOpen({})}><Sparkles size={15} />{hasScript ? 'Storyboard from script' : 'Storyboard with AI'}</button></div></div>
        ) : (
          <>
            <div className="mpage">
              {page.panels.slice(0, rects(page).length).map((p, i) => { const r = rects(page)[i]; return (
                <div key={p.id} className={'panel' + (i === fi ? ' on' : '')} onClick={() => setFi(i)} style={{ left: `calc(${r[0] * 100}% + 10px)`, top: `calc(${r[1] * 100}% + 10px)`, width: `calc(${r[2] * 100}% - 14px)`, height: `calc(${r[3] * 100}% - 14px)` }}>
                  {p.image ? <img src={assetUrl(p.image)} alt="" /> : <span>{p.action || `Panel ${i + 1}`}</span>}
                  {!(drawn && p.image) && (p.dialogue || []).slice(0, 3).map((d, k) => d.text && <span key={k} className={'bubble ' + (d.kind || 'speech')} style={{ [k % 2 ? 'right' : 'left']: 8, top: 8 + k * 34 }}>{d.text}</span>)}
                </div>); })}
            </div>
            {page.panels.length > rects(page).length && <p className="small mute">{page.panels.length - rects(page).length} extra panels hidden by this layout</p>}
            <div className="small mute">Page {pi + 1} of {pages.length}</div>
          </>
        )}
      </div>

      <div className="insp">
        {frame ? <><div className="row" style={{ marginBottom: 12 }}><b className="sp">Panel {fi + 1}</b><span className="small mute">Page {pi + 1}</span></div>
          <FrameInspector e={e} path={`p${pi}.f${fi}`} frame={frame} medium="manga" onChange={setFrame} /></> : <p className="dim">Select a panel.</p>}
      </div>
      {aiOpen && <AiDraft e={e} kind="pages" {...aiOpen} onClose={() => setAiOpen(null)} onApply={(res) => {
        const fit = fmt.autoLayout ? res.map((p) => ({ ...p, layout: layoutFor(p.panels.length) })) : res;
        setData((d) => { const next = { ...d, pages: mergeDraft(d.pages || [], fit, aiOpen.scope) }; return { ...next, stages: Number.isInteger(aiOpen.scope) ? next.stages : builtFrom({ ...e, data: next }) }; });
        if (!Number.isInteger(aiOpen.scope)) { setPi(0); setFi(0); }
      }} />}
      {confirm && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(id); nav('manga'); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}

function printChapter(e, drawn) {
  const w = open('', '_blank');
  const pages = (e.data.pages || []).map((p) => `<div class="pg"><div class="in">${rects(p).map((r, i) => { const f = p.panels[i] || {}; return `<div class="pn" style="left:calc(${r[0] * 100}% + 1.5mm);top:calc(${r[1] * 100}% + 1.5mm);width:calc(${r[2] * 100}% - 3mm);height:calc(${r[3] * 100}% - 3mm)">${f.image ? `<img src="${location.origin}${assetUrl(f.image)}">` : `<i>${(f.action || '').replace(/</g, '&lt;')}</i>`}${(drawn && f.image ? [] : f.dialogue || []).map((d, k) => `<b class="${d.kind || 'speech'}" style="top:${6 + k * 30}px;${k % 2 ? 'right' : 'left'}:6px">${(d.text || '').replace(/</g, '&lt;')}</b>`).join('')}</div>`; }).join('')}</div></div>`).join('');
  w.document.write(`<!doctype html><title>${e.name}</title><style>@page{size:B5;margin:0}body{margin:0;font:600 11px system-ui}.pg{position:relative;width:182mm;height:257mm;page-break-after:always}.in{position:absolute;inset:10mm}.pn{position:absolute;border:2.5px solid #000;overflow:hidden;box-sizing:border-box}.pn img{width:100%;height:100%;object-fit:cover}.pn i{display:block;padding:8px;color:#666}b{position:absolute;background:#fff;border:1.5px solid #000;border-radius:50%/40%;padding:5px 9px;max-width:60%}b.caption{border-radius:0}b.sfx{border:0;background:none;font-size:18px;font-weight:900}</style>${pages}<script>onload=()=>print()</script>`);
  w.document.close();
}
