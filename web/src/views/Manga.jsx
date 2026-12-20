import { useState } from 'react';
import { Plus, BookOpen, Sparkles, Trash2, ArrowUp, ArrowDown, Printer, ChevronLeft, LayoutGrid, Wand2 } from 'lucide-react';
import { PAGE_LAYOUTS } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Modal, Spinner, useAsync, Confirm, Menu, useMenu } from '../ui/kit.jsx';
import { FrameInspector } from './Frame.jsx';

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
              <div className="meta"><span>Chapter {c.data.number}</span><b>{c.name.replace(/^Chapter \d+$/, 'Untitled')}</b><div className="row" style={{ marginTop: 6 }}><span className="chip">{c.data.status || 'Idea'}</span><span className="small mute">{c.data.pages?.length || 0} pp</span></div></div>
            </div>); })}
          <div className="ecard new" onClick={add}><div className="col" style={{ alignItems: 'center' }}><Plus size={22} />New chapter</div></div>
        </div>
      )}
    </div>
  );
}

function PageMini({ page }) {
  if (!page) return <BookOpen size={28} style={{ color: '#aaa' }} />;
  return <div style={{ position: 'absolute', inset: 10 }}>{rects(page).map((r, i) => <div key={i} style={{ position: 'absolute', left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%', border: '2px solid #222', background: page.panels?.[i]?.image ? `url(${assetUrl(page.panels[i].image)}) center/cover` : '#fff', boxSizing: 'border-box', margin: 1 }} />)}</div>;
}

function ChapterEditor({ id }) {
  const { ents, update, nav, remove, sid } = useStudio();
  const e = ents[id];
  const [pi, setPi] = useState(0);
  const [fi, setFi] = useState(0);
  const [aiOpen, setAiOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const lay = useMenu();
  if (!e) return null;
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
    <div className="split" style={{ height: '100%' }}>
      <div className="side">
        <button className="btn ghost sm" onClick={() => nav('manga')}><ChevronLeft size={14} />Chapters</button>
        <div style={{ margin: '12px 0' }}>
          <div className="small mute">Chapter {e.data.number}</div>
          <input className="inp bare" style={{ fontWeight: 650, fontSize: 16 }} value={e.name} onChange={(ev) => update(id, { name: ev.target.value })} />
          <select className="sel" style={{ marginTop: 6 }} value={e.data.status || 'Idea'} onChange={(ev) => setData((d) => ({ ...d, status: ev.target.value }))}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </div>
        <div className="row" style={{ marginBottom: 8 }}><b className="sp small">Pages</b><button className="btn sm icon" onClick={() => addPage()} title="Add page"><Plus size={14} /></button></div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {pages.map((p, i) => <div key={p.id} className={'mthumb' + (i === pi ? ' on' : '')} onClick={() => { setPi(i); setFi(0); }}><PageMini page={p} /><span className="small" style={{ position: 'absolute', bottom: -18, left: 0, color: 'var(--mute)' }}>{i + 1}</span></div>)}
        </div>
        <div style={{ height: 20 }} />
        <button className="btn sm ghost danger" onClick={() => setConfirm(true)}><Trash2 size={13} />Delete chapter</button>
      </div>

      <div className="stage">
        <div className="row" style={{ width: 'min(560px, 100%)' }}>
          <AutoText className="ta" value={e.data.synopsis} onChange={(v) => setData((d) => ({ ...d, synopsis: v }))} placeholder="Chapter synopsis — what happens?" />
        </div>
        <div className="row" style={{ width: 'min(560px, 100%)' }}>
          <button className="btn sm ai-btn" onClick={() => setAiOpen(true)}><Wand2 size={14} />Storyboard with AI</button>
          {page && <><button className="btn sm" onClick={lay.open}><LayoutGrid size={14} />Layout</button>
            <button className="btn sm icon" onClick={() => move(-1)} title="Move page up"><ArrowUp size={14} /></button>
            <button className="btn sm icon" onClick={() => move(1)} title="Move page down"><ArrowDown size={14} /></button>
            <button className="btn sm icon ghost danger" title="Delete page" onClick={() => { setPages((ps) => ps.filter((_, i) => i !== pi)); setPi(Math.max(0, pi - 1)); }}><Trash2 size={14} /></button></>}
          <span className="sp" />
          {pages.length > 0 && <button className="btn sm" onClick={() => printChapter(e)}><Printer size={14} />Export</button>}
        </div>
        {lay.anchor && <Menu anchor={lay.anchor} onClose={lay.close} width={300}><div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, padding: 6 }}>{Object.keys(PAGE_LAYOUTS).map((k) => <div key={k} className="mthumb" style={{ background: '#e9e5dc' }} onClick={() => { setLayout(k); lay.close(); }}><PageMini page={{ layout: k }} /></div>)}</div></Menu>}
        {!page ? (
          <div className="empty"><h3>No pages yet</h3><p>Add a page or let AI storyboard the synopsis.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => addPage()}><Plus size={15} />Add page</button><button className="btn pri" onClick={() => setAiOpen(true)}><Sparkles size={15} />Storyboard with AI</button></div></div>
        ) : (
          <>
            <div className="mpage">
              {page.panels.slice(0, rects(page).length).map((p, i) => { const r = rects(page)[i]; return (
                <div key={p.id} className={'panel' + (i === fi ? ' on' : '')} onClick={() => setFi(i)} style={{ left: `calc(${r[0] * 100}% + 10px)`, top: `calc(${r[1] * 100}% + 10px)`, width: `calc(${r[2] * 100}% - 14px)`, height: `calc(${r[3] * 100}% - 14px)` }}>
                  {p.image ? <img src={assetUrl(p.image)} alt="" /> : <span>{p.action || `Panel ${i + 1}`}</span>}
                  {(p.dialogue || []).slice(0, 3).map((d, k) => d.text && <span key={k} className={'bubble ' + (d.kind || 'speech')} style={{ [k % 2 ? 'right' : 'left']: 8, top: 8 + k * 34 }}>{d.text}</span>)}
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
      {aiOpen && <StoryboardAI e={e} onClose={() => setAiOpen(false)} onApply={(newPages, mode) => { setPages((ps) => (mode === 'replace' ? newPages : [...ps, ...newPages])); setPi(mode === 'replace' ? 0 : pages.length); setFi(0); }} />}
      {confirm && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(id); nav('manga'); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}

function StoryboardAI({ e, onClose, onApply }) {
  const { sid, ents } = useStudio();
  const on = useConnected('text');
  const [note, setNote] = useState('');
  const [busy, run] = useAsync();
  const [res, setRes] = useState(null);
  const pages = e.data.pages || [];
  return (
    <Modal wide title="Storyboard with AI" icon={<Wand2 size={18} className="ai" />} onClose={onClose}
      footer={res ? <><button className="btn ghost" onClick={() => setRes(null)}>Back</button>{pages.length > 0 && <button className="btn" onClick={() => { onApply(res, 'append'); onClose(); }}>Add after page {pages.length}</button>}<button className="btn pri" onClick={() => { onApply(res, 'replace'); onClose(); }}>{pages.length ? 'Replace pages' : 'Use storyboard'}</button></>
        : <><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !on} onClick={() => run(async () => setRes((await api.post(`/series/${sid}/draft`, { id: e.id, kind: 'pages', instruction: note })).patch.pages))}>{busy ? <Spinner /> : <Sparkles size={15} />}Storyboard</button></>}>
      {!on && <p className="dim">Connect a text model in Settings to storyboard with AI.</p>}
      {!res ? <div className="col">
        <div className="dim small">Uses the synopsis plus only the characters, places and rules this chapter needs.</div>
        <AutoText value={note} onChange={setNote} placeholder="Direction — e.g. 18 pages, end on a cliffhanger reveal of the leviathan's eye" autoFocus />
      </div> : <div className="col">
        {res.map((p, i) => <div key={p.id} className="item" style={{ padding: 12 }}><b>Page {i + 1}</b> <span className="chip">{p.layout}</span>
          {p.panels.map((f, j) => <div key={f.id} className="small" style={{ marginTop: 6 }}><span className="mute">{j + 1}. {f.shot}</span> {f.action} {(f.dialogue || []).map((d) => <span key={d.id} className="dim"> — {ents[d.speaker]?.name || d.kind}: “{d.text}”</span>)}</div>)}</div>)}
      </div>}
    </Modal>
  );
}

function printChapter(e) {
  const w = open('', '_blank');
  const pages = (e.data.pages || []).map((p) => `<div class="pg"><div class="in">${rects(p).map((r, i) => { const f = p.panels[i] || {}; return `<div class="pn" style="left:calc(${r[0] * 100}% + 1.5mm);top:calc(${r[1] * 100}% + 1.5mm);width:calc(${r[2] * 100}% - 3mm);height:calc(${r[3] * 100}% - 3mm)">${f.image ? `<img src="${location.origin}${assetUrl(f.image)}">` : `<i>${(f.action || '').replace(/</g, '&lt;')}</i>`}${(f.dialogue || []).map((d, k) => `<b class="${d.kind || 'speech'}" style="top:${6 + k * 30}px;${k % 2 ? 'right' : 'left'}:6px">${(d.text || '').replace(/</g, '&lt;')}</b>`).join('')}</div>`; }).join('')}</div></div>`).join('');
  w.document.write(`<!doctype html><title>${e.name}</title><style>@page{size:B5;margin:0}body{margin:0;font:600 11px system-ui}.pg{position:relative;width:182mm;height:257mm;page-break-after:always}.in{position:absolute;inset:10mm}.pn{position:absolute;border:2.5px solid #000;overflow:hidden;box-sizing:border-box}.pn img{width:100%;height:100%;object-fit:cover}.pn i{display:block;padding:8px;color:#666}b{position:absolute;background:#fff;border:1.5px solid #000;border-radius:50%/40%;padding:5px 9px;max-width:60%}b.caption{border-radius:0}b.sfx{border:0;background:none;font-size:18px;font-weight:900}</style>${pages}<script>onload=()=>print()</script>`);
  w.document.close();
}
