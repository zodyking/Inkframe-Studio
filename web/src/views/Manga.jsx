import { useEffect, useRef, useState } from 'react';
import { Plus, BookOpen, Sparkles, Trash2, ArrowUp, ArrowDown, Printer, LayoutGrid, Wand2, Shuffle, BookOpenText, Box, ArrowLeft, Undo2, Redo2 } from 'lucide-react';
import { MAX_PANELS, PAGE, layPages, layoutOf, layoutsFor, orderOf, panelsOf, pathOf, pickLayout, spreads } from '@shared/pages.js';
import { WRITING } from '@shared/workflow.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Confirm, Menu, useMenu } from '../ui/kit.jsx';
import { FrameInspector } from './Frame.jsx';
import { MangaPage, OrderPicker } from '../ui/MangaPage.jsx';
import MangaReader from './Reader.jsx';
import { StepBar, WorkRow } from '../ui/Flow.jsx';
import { MangaBook, BlankBook } from '../ui/Showpiece.jsx';
import { UnitList } from '../ui/Filters.jsx';
import { ToStory, PlanButton, unitMeta, useNewUnit } from './Story.jsx';
import Publish from './Publish.jsx';
import { useStage, ProductionStage, StaleBanner } from './Pipeline.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { DraftSlot } from '../ui/Draft.jsx';
import { typing, useHistory } from '../lib/cut.js';
import Scene, { saveScene } from './Scene.jsx';

export const STATUSES = ['Idea', 'Script', 'Thumbnails', 'Pencils', 'Inks', 'Done'];
const uid = () => Math.random().toString(36).slice(2, 12);
const blankPanel = () => ({ id: uid(), cast: [], dialogue: [] });

export default function Manga({ id }) {
  const { byType, series } = useStudio(), newUnit = useNewUnit();
  if (id) return <ChapterEditor id={id} />;
  const chs = byType.chapter || [];
  const add = () => newUnit('chapter');
  return (
    <div className="page">
      <div className="page-h"><h1>Manga</h1><span className="sp" /><OrderPicker />{chs.length > 0 && <><PlanButton type="chapter" /><button className="btn pri" onClick={add}><Plus size={16} />New chapter</button></>}</div>
      {!chs.length ? <BlankBook title="Start your first chapter"><button className="btn lg hi" onClick={add}><Plus size={17} />New chapter</button><PlanButton type="chapter" /></BlankBook> : <>
        <MangaBook list={chs} />
        <UnitList type="chapter" list={chs} noun="chapters">{(c) => <WorkRow key={c.id} e={c} cover={<ChapterCover e={c} />} meta={unitMeta(series, c, c.data.pages?.length ? `${c.data.pages.length} pages` : '')} />}</UnitList></>}
    </div>
  );
}

export function ChapterCover({ e }) {
  const { series } = useStudio(), cover = e.data.pages?.[0]?.panels?.find((p) => p.image)?.image;
  return cover ? <img src={assetUrl(cover)} alt="" loading="lazy" /> : e.data.pages?.[0] ? <div className="mcover"><MangaPage page={e.data.pages[0]} order={orderOf(series, e)} /></div> : <BookOpen size={28} style={{ color: '#aaa' }} />;
}

function ChapterEditor({ id }) {
  const { ents, route } = useStudio();
  const e = ents[id];
  if (!e) return null;
  return route.sub === 'read' && e.data.pages?.length ? <MangaReader key={id} e={e} /> : <ChapterStages e={e} />;
}

function ChapterStages({ e }) {
  const [stage, state] = useStage(e), { nav, series } = useStudio();
  if (WRITING.includes(stage)) return <ToStory id={e.id} sub={stage} />;
  return (
    <div className="prod">
      <StepBar e={e} stage={stage} go={(s) => nav(s.view, e.id, s.sub)} />
      {stage === 'production' ? <ProductionStage e={e} medium="manga" />
        : stage === 'delivery' ? <Publish e={e} onPrint={(two) => printChapter(e, orderOf(series, e), two)} onRead={() => nav('manga', e.id, 'read')} />
        : <Storyboard id={e.id} state={state} />}
    </div>
  );
}

function Storyboard({ id, state }) {
  const { ents, series, update, nav, remove, discard, toast } = useStudio();
  const e = ents[id];
  const [pi, setPi] = useState(0);
  const [fi, setFi] = useState(0);
  const [size, setSize] = useState(0); // panel count shown in the layout menu, 0 for the page's own
  const { ask } = useJobs();
  const setAiOpen = (x) => ask({ kind: 'draft', args: { id, kind: 'pages', ...x } });
  const [confirm, setConfirm] = useState(false), [staging, setStaging] = useState(false);
  const lay = useMenu();
  // A draft applied from anywhere can leave fewer pages than the one open here.
  const count = e?.data.pages?.length || 0;
  useEffect(() => { if (pi && pi >= count) { setPi(Math.max(0, count - 1)); setFi(0); } }, [count]);
  if (!e) return null;
  const hasScript = (e.data.script?.scenes || []).length > 0;
  const st = state.board.status;
  const pages = e.data.pages || [];
  const page = pages[Math.min(pi, pages.length - 1)];
  const order = orderOf(series, e), vertical = order === 'scroll', here = page ? layoutOf(page) : null;
  const setData = (fn) => update(id, (cur) => ({ ...cur, data: fn(cur.data) }));
  const setPages = (fn) => setData((d) => ({ ...d, pages: fn(d.pages || []) }));
  const addPage = () => { const p = { id: uid(), panels: [1, 2, 3, 4].map(blankPanel) }; setPages((ps) => [...ps, { ...p, layout: pickLayout(p, { recent: ps.map((x) => x.layout), vertical }) }]); setPi(pages.length); setFi(0); };
  // Panels past the layout's count stay on the page, hidden, so going back brings them out again.
  const setLayout = (layout) => { const need = layoutOf({ layout }).n; setPages((ps) => ps.map((p, i) => { if (i !== pi) return p; const panels = [...p.panels]; while (panels.length < need) panels.push(blankPanel()); return { ...p, layout, panels }; })); setFi((f) => Math.min(f, need - 1)); };
  const shuffle = () => setLayout(pickLayout({ ...page, id: uid(), panels: page.panels.slice(0, here.n) }, { recent: pages.filter((p) => p !== page).map((p) => p.layout), vertical, not: page.layout }));
  const relayAll = () => {
    const was = pages.map((p) => [p.id, p.layout]);
    setPages((ps) => { const kept = ps.map((p) => ({ ...p, panels: p.panels.slice(0, layoutOf(p).n) })), laid = layPages(kept, { vertical, fresh: true }); return ps.map((p, i) => ({ ...p, layout: laid[i].layout })); });
    setSize(0); lay.close();
    toast('New layouts on every page', 'ok', { label: 'Undo', run: () => setPages((ps) => ps.map((p) => ({ ...p, layout: was.find(([x]) => x === p.id)?.[1] || p.layout }))) });
  };
  const frame = page?.panels?.[fi];
  const setFrame = (f) => setPages((ps) => ps.map((p, i) => (i === pi ? { ...p, panels: p.panels.map((x, j) => (j === fi ? f : x)) } : p)));
  const move = (d) => setPages((ps) => { const n = [...ps]; const j = pi + d; if (j < 0 || j >= n.length) return ps; [n[pi], n[j]] = [n[j], n[pi]]; setPi(j); return n; });

  if (staging && page) return <ChapterScene e={e} pick={frame?.id} setPages={setPages} onPick={(x) => { const i = pages.findIndex((p) => p.panels.some((y) => y.id === x)); if (i >= 0) { setPi(i); setFi(pages[i].panels.findIndex((y) => y.id === x)); } }} close={() => setStaging(false)} />;
  return (
    <div className="split">
      <div className="side">
        <div className="row" style={{ marginBottom: 8 }}><b className="sp small">Pages</b><button className="btn sm icon" onClick={() => addPage()} title="Add page"><Plus size={14} /></button></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {pages.map((p, i) => <div key={p.id} className={'mthumb' + (i === pi ? ' on' : '')} onClick={() => { setPi(i); setFi(0); }}><MangaPage page={p} order={order} /><span className="small" style={{ position: 'absolute', bottom: -18, left: 0, color: 'var(--mute)' }}>{i + 1}</span></div>)}
        </div>
        <div style={{ height: 20 }} />
        <button className="btn sm ghost danger" onClick={() => setConfirm(true)}><Trash2 size={13} />Delete chapter</button>
        {pages.length > 0 && <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => printChapter(e, order)}><Printer size={13} />Print</button>}
      </div>

      <div className="stage">
        {st === 'stale' && <StaleBanner e={e} medium="manga" onRebuild={() => setAiOpen({ revise: true, instruction: 'Update the storyboard to match the current script.' })} />}
        <div className="row wrap" style={{ width: 'min(680px, 100%)' }}>
          {pages.length > 0 && <DraftSlot sm slot={`doc:${id}:pages`}><button className="btn sm ai-btn" onClick={() => setAiOpen({ revise: true })}><Wand2 size={14} />Revise with AI</button></DraftSlot>}
          {page && <DraftSlot sm slot={`doc:${id}:pages:${page.id}`}><button className="btn sm ai-btn" onClick={() => setAiOpen({ part: page.id })}><Wand2 size={14} />Redo page</button></DraftSlot>}
          {page && <><button className="btn sm" onClick={(ev) => { setSize(0); lay.open(ev); }}><LayoutGrid size={14} />Layout</button>
            <button className="btn sm icon" onClick={shuffle} title="Try another layout" aria-label="Try another layout" disabled={vertical || here.n > MAX_PANELS}><Shuffle size={14} /></button>
            <button className="btn sm icon" onClick={() => move(-1)} title="Move page up"><ArrowUp size={14} /></button>
            <button className="btn sm icon" onClick={() => move(1)} title="Move page down"><ArrowDown size={14} /></button>
            <button className="btn sm icon ghost danger" title="Delete page" onClick={() => discard(page, `page ${pi + 1}`, () => { setPages((ps) => ps.filter((x) => x.id !== page.id)); setPi(Math.max(0, pi - 1)); })}><Trash2 size={14} /></button></>}
          <span className="sp" />{page && <button className="btn sm" onClick={() => setStaging(true)}><Box size={14} />Scene</button>}{page && <button className="btn sm pri" onClick={() => nav('manga', id, 'read')}><BookOpenText size={14} />Read</button>}
        </div>
        {lay.anchor && page && <Menu anchor={lay.anchor} onClose={lay.close} width={392}>
          <div className="lay-tabs" role="group" aria-label="Panels">{Array.from({ length: MAX_PANELS }, (_, i) => i + 1).map((n) => <button key={n} className={(size || here.n) === n ? 'on' : ''} aria-label={`${n} panel${n > 1 ? 's' : ''}`} onClick={() => setSize(n)}>{n}</button>)}</div>
          <div className="lay-grid">{layoutsFor(size || here.n, vertical).map((l) => <button key={l.id} className={l.id === here.id ? 'on' : ''} aria-label={`Layout ${l.id}`} onClick={() => { setLayout(l.id); lay.close(); }}><MangaPage page={{ layout: l.id }} order={order} /></button>)}</div>
          {pages.length > 1 && !vertical && <><div className="menu-sep" /><button onClick={relayAll}><Shuffle size={15} />New layouts on every page</button></>}</Menu>}
        {!page ? (
          <div className="empty"><h3>No pages yet</h3><p>Add a page or let AI storyboard the summary.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => addPage()}><Plus size={15} />Add page</button><DraftSlot slot={`doc:${id}:pages`}><button className="btn pri" onClick={() => setAiOpen({})}><Sparkles size={15} />{hasScript ? 'Storyboard from script' : 'Storyboard with AI'}</button></DraftSlot></div></div>
        ) : (
          <>
            <div className="mpage"><MangaPage page={page} order={order} on={fi} onPick={setFi} words /></div>
            {page.panels.length > here.n && <p className="small mute">{page.panels.length - here.n} extra panels hidden by this layout</p>}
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

// The chapter's scenes as code, with undo of its own.
function ChapterScene({ e, pick, onPick, setPages, close }) {
  const { update } = useStudio(), hist = useHistory(e, update), [canUndo, canRedo] = hist.can(), h = useRef(); h.current = hist;
  useEffect(() => { const k = (ev) => { const key = ev.key.toLowerCase(); if (typing(document.activeElement) || !(ev.ctrlKey || ev.metaKey) || !['z', 'y'].includes(key)) return; ev.preventDefault(); (key === 'y' || ev.shiftKey ? h.current.redo : h.current.undo)(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return (
    <div className="sx-chapter">
      <div className="row sx-back"><button className="btn sm ghost" onClick={close}><ArrowLeft size={15} />Pages</button><span className="sp" />
        <button className="btn sm ghost icon" onClick={hist.undo} disabled={!canUndo} title="Undo (Ctrl Z)" aria-label="Undo"><Undo2 size={15} /></button><button className="btn sm ghost icon" onClick={hist.redo} disabled={!canRedo} title="Redo (Ctrl Shift Z)" aria-label="Redo"><Redo2 size={15} /></button></div>
      <Scene e={e} pick={pick} onPick={onPick} hist={hist} setFrame={(id, patch) => setPages((ps) => ps.map((p) => ({ ...p, panels: p.panels.map((x) => (x.id === id ? { ...x, ...patch } : x)) })))} save={(key, b) => { hist.brk(); update(e.id, (c) => ({ ...c, data: saveScene(c, key, b) })); }} />
    </div>);
}

// B5 pages, or open spreads side by side the way the book reads.
async function printChapter(e, order, two) {
  const w = open('', '_blank'); if (!w) return;
  const esc = (x) => String(x || '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), pages = e.data.pages || [];
  const draw = (p, n) => { const paper = layoutOf(p).night ? '#141617' : '#fff', list = panelsOf(p, order).map((x, i) => ({ x, i })).sort((a, b) => !!a.x.top - !!b.x.top);
    return `<svg viewBox="0 0 ${PAGE.w} ${PAGE.h}"><rect width="100%" height="100%" fill="${paper}"/>${list.map(({ x, i }) => { const f = p.panels[i] || {}, d = pathOf(x), b = x.box, box = `x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"`; return `<clipPath id="c${n}-${i}"><path d="${d}"/></clipPath>${x.top ? `<path d="${d}" fill="${paper}" stroke="${paper}" stroke-width="3.4" stroke-linejoin="round"/>` : ''}<path d="${d}" fill="#fff"/>${f.image ? `<image ${box} href="${new URL(assetUrl(f.image), location.href)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#c${n}-${i})"/>` : `<foreignObject ${box}><div class="t">${esc(f.action)}</div></foreignObject>`}<path d="${d}" fill="none" stroke="#111" stroke-width=".55" stroke-linejoin="round"/>`; }).join('')}</svg>`; };
  const sheets = two ? spreads(pages.length).map((s) => (order === 'rtl' ? [...s].reverse() : s)) : pages.map((_, i) => [i]);
  w.document.write(`<!doctype html><title>${esc(e.name)}</title><style>@page{size:${two ? '364mm 257mm' : '182mm 257mm'};margin:0}body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.s{display:flex;height:257mm;overflow:hidden;break-after:page}.s:last-child{break-after:auto}.s>*{width:182mm;height:257mm;flex:none}.t{display:grid;place-items:center;height:100%;padding:3px;box-sizing:border-box;font:500 2.2px/1.4 system-ui;color:#666;text-align:center;overflow:hidden}</style>${sheets.map((s) => `<div class="s">${s.map((i) => (i == null ? '<i></i>' : draw(pages[i], i))).join('')}</div>`).join('')}`);
  w.document.close();
  await Promise.all(pages.flatMap((p) => p.panels.filter((f) => f.image).map((f) => { const im = new w.Image(); im.src = new URL(assetUrl(f.image), location.href); return im.decode().catch(() => {}); })));
  if (!w.closed) w.print();
}
