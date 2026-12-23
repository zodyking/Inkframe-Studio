import { useEffect, useState } from 'react';
import { Plus, BookOpen, Sparkles, Trash2, ArrowUp, ArrowDown, Printer, LayoutGrid, Wand2, Check } from 'lucide-react';
import { PAGE_LAYOUTS } from '@shared/schema.js';
import { WRITING } from '@shared/workflow.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Confirm, Menu, useMenu } from '../ui/kit.jsx';
import { FrameInspector } from './Frame.jsx';
import { StepBar, WorkRow } from '../ui/Flow.jsx';
import { MangaBook, BlankBook } from '../ui/Showpiece.jsx';
import { UnitList } from '../ui/Filters.jsx';
import { ToStory, PlanButton, unitMeta, useNewUnit } from './Story.jsx';
import { useStage, ProductionStage, DeliveryStage, StaleBanner } from './Pipeline.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { DraftSlot } from '../ui/Draft.jsx';

export const STATUSES = ['Idea', 'Script', 'Thumbnails', 'Pencils', 'Inks', 'Done'];
const uid = () => Math.random().toString(36).slice(2, 12);
const blankPanel = () => ({ id: uid(), cast: [], dialogue: [] });
const rects = (p) => PAGE_LAYOUTS[p.layout] || PAGE_LAYOUTS['4'];

export default function Manga({ id }) {
  const { byType, series } = useStudio(), newUnit = useNewUnit();
  if (id) return <ChapterEditor id={id} />;
  const chs = byType.chapter || [];
  const add = () => newUnit('chapter');
  return (
    <div className="page">
      <div className="page-h"><h1>Manga</h1><span className="sp" />{chs.length > 0 && <><PlanButton type="chapter" /><button className="btn pri" onClick={add}><Plus size={16} />New chapter</button></>}</div>
      {!chs.length ? <BlankBook title="Start your first chapter"><button className="btn lg hi" onClick={add}><Plus size={17} />New chapter</button><PlanButton type="chapter" /></BlankBook> : <>
        <MangaBook list={chs} />
        <UnitList type="chapter" list={chs} noun="chapters">{(c) => <WorkRow key={c.id} e={c} cover={<ChapterCover e={c} />} meta={unitMeta(series, c, c.data.pages?.length ? `${c.data.pages.length} pages` : '')} />}</UnitList></>}
    </div>
  );
}

export function ChapterCover({ e }) {
  const cover = e.data.pages?.[0]?.panels?.find((p) => p.image)?.image;
  return cover ? <img src={assetUrl(cover)} alt="" loading="lazy" /> : <PageMini page={e.data.pages?.[0]} />;
}

function PageMini({ page }) {
  if (!page) return <BookOpen size={28} style={{ color: '#aaa' }} />;
  return <div style={{ position: 'absolute', inset: 10 }}>{rects(page).map((r, i) => <div key={i} style={{ position: 'absolute', left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%', border: '2px solid #222', background: page.panels?.[i]?.image ? `url(${assetUrl(page.panels[i].image)}) center/cover` : '#fff', boxSizing: 'border-box', margin: 1 }} />)}</div>;
}

function ChapterEditor({ id }) {
  const { ents, nav } = useStudio();
  const e = ents[id];
  if (!e) return null;
  return <ChapterStages e={e} />;
}

function ChapterStages({ e }) {
  const [stage, state] = useStage(e), { nav } = useStudio();
  if (WRITING.includes(stage)) return <ToStory id={e.id} sub={stage} />;
  return (
    <div className="prod">
      <StepBar e={e} stage={stage} go={(s) => nav(s.view, e.id, s.sub)} />
      {stage === 'production' ? <ProductionStage e={e} medium="manga" />
        : stage === 'delivery' ? <DeliveryStage e={e} medium="manga" onPrint={() => printChapter(e)} />
        : <Storyboard id={e.id} state={state} />}
    </div>
  );
}

function Storyboard({ id, state }) {
  const { ents, update, nav, remove, discard } = useStudio();
  const e = ents[id];
  const [pi, setPi] = useState(0);
  const [fi, setFi] = useState(0);
  const { ask } = useJobs();
  const setAiOpen = (x) => ask({ kind: 'draft', args: { id, kind: 'pages', ...x } });
  const [confirm, setConfirm] = useState(false);
  const lay = useMenu();
  // A draft applied from anywhere can leave fewer pages than the one open here.
  const count = e?.data.pages?.length || 0;
  useEffect(() => { if (pi && pi >= count) { setPi(Math.max(0, count - 1)); setFi(0); } }, [count]);
  if (!e) return null;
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
        {pages.length > 0 && <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => printChapter(e)}><Printer size={13} />Print</button>}
      </div>

      <div className="stage">
        {st === 'stale' && <StaleBanner e={e} medium="manga" onRebuild={() => setAiOpen({ revise: true, instruction: 'Update the storyboard to match the current script.' })} />}
        <div className="row wrap" style={{ width: 'min(680px, 100%)' }}>
          {pages.length > 0 && <DraftSlot sm slot={`doc:${id}:pages`}><button className="btn sm ai-btn" onClick={() => setAiOpen({ revise: true })}><Wand2 size={14} />Revise with AI</button></DraftSlot>}
          {page && <DraftSlot sm slot={`doc:${id}:pages:${page.id}`}><button className="btn sm ai-btn" onClick={() => setAiOpen({ part: page.id })}><Wand2 size={14} />Redo page</button></DraftSlot>}
          {page && <><button className="btn sm" onClick={lay.open}><LayoutGrid size={14} />Layout</button>
            <button className="btn sm icon" onClick={() => move(-1)} title="Move page up"><ArrowUp size={14} /></button>
            <button className="btn sm icon" onClick={() => move(1)} title="Move page down"><ArrowDown size={14} /></button>
            <button className="btn sm icon ghost danger" title="Delete page" onClick={() => discard(page, `page ${pi + 1}`, () => { setPages((ps) => ps.filter((x) => x.id !== page.id)); setPi(Math.max(0, pi - 1)); })}><Trash2 size={14} /></button></>}
        </div>
        {lay.anchor && <Menu anchor={lay.anchor} onClose={lay.close} width={300}><div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, padding: 6 }}>{Object.keys(PAGE_LAYOUTS).map((k) => <div key={k} className="mthumb" style={{ background: '#e9e5dc' }} onClick={() => { setLayout(k); lay.close(); }}><PageMini page={{ layout: k }} /></div>)}</div></Menu>}
        {!page ? (
          <div className="empty"><h3>No pages yet</h3><p>Add a page or let AI storyboard the summary.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => addPage()}><Plus size={15} />Add page</button><DraftSlot slot={`doc:${id}:pages`}><button className="btn pri" onClick={() => setAiOpen({})}><Sparkles size={15} />{hasScript ? 'Storyboard from script' : 'Storyboard with AI'}</button></DraftSlot></div></div>
        ) : (
          <>
            <div className="mpage">
              {page.panels.slice(0, rects(page).length).map((p, i) => { const r = rects(page)[i]; return (
                <div key={p.id} className={'panel' + (i === fi ? ' on' : '')} onClick={() => setFi(i)} style={{ left: `calc(${r[0] * 100}% + 10px)`, top: `calc(${r[1] * 100}% + 10px)`, width: `calc(${r[2] * 100}% - 14px)`, height: `calc(${r[3] * 100}% - 14px)` }}>
                  {p.image ? <img src={assetUrl(p.image)} alt="" /> : <span>{p.action || `Panel ${i + 1}`}</span>}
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
      {confirm && <Confirm title={`Delete ${e.name}?`} body="Its pages and pictures go too. This can't be undone." onOk={async () => { if (await remove(id, 'sure')) nav('manga'); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}

function printChapter(e) {
  const w = open('', '_blank');
  const pages = (e.data.pages || []).map((p) => `<div class="pg"><div class="in">${rects(p).map((r, i) => { const f = p.panels[i] || {}; return `<div class="pn" style="left:calc(${r[0] * 100}% + 1.5mm);top:calc(${r[1] * 100}% + 1.5mm);width:calc(${r[2] * 100}% - 3mm);height:calc(${r[3] * 100}% - 3mm)">${f.image ? `<img src="${location.origin}${assetUrl(f.image)}">` : `<i>${(f.action || '').replace(/</g, '&lt;')}</i>`}</div>`; }).join('')}</div></div>`).join('');
  w.document.write(`<!doctype html><title>${e.name}</title><style>@page{size:B5;margin:0}body{margin:0;font:600 11px system-ui}.pg{position:relative;width:182mm;height:257mm;page-break-after:always}.in{position:absolute;inset:10mm}.pn{position:absolute;border:2.5px solid #000;overflow:hidden;box-sizing:border-box}.pn img{width:100%;height:100%;object-fit:cover}.pn i{display:block;padding:8px;color:#666}</style>${pages}<script>onload=()=>print()</script>`);
  w.document.close();
}
