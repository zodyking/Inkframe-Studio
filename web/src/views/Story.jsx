// The Story page: everything written for the series as folders and files, one open at a time.
// Files are windows on the records that hold the text (shared/files.js); the manga and anime steps use the same ones.
import './story.css';
import { EVENTS } from '@shared/life.js';
import './life.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Wand2, FileText, ChevronRight, Folder, FolderOpen, FolderPlus, FilePlus2, BookOpen, Clapperboard, Feather, Lightbulb, Palette as Brush, Milestone, StickyNote, AlignLeft, ScrollText, Search, X, MoreHorizontal, Pencil, FolderInput, AlertTriangle, Sparkles, Copy, Check, LibraryBig } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { useReadable } from '../lib/readable.js';
import { AutoText, Confirm, Menu, Picker, useMenu } from '../ui/kit.jsx';
import { DraftSlot, Label, TextAi } from '../ui/Draft.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import { RichText, ScriptText, SCENE_ICONS } from '../ui/RichText.jsx';
import { Tags, RefField } from '../ui/fields.jsx';
import { StepBar } from '../ui/Flow.jsx';
import { StylePicker } from '../ui/Style.jsx';
import { InText, NameLayer } from '../ui/Mentions.jsx';
import { castOrder } from '@shared/casting.js';
import { arcsOf, arcOf, hasStory, hasSummary, siblings, unitName, gist, castFor } from '@shared/story.js';
import { unitWord, unitSteps, viewOf } from '@shared/workflow.js';
import { stageState, writtenFrom, scriptText } from '@shared/director.js';
import { storyTree, pathOf, searchFiles, under, unitLabel, arcName, UNIT_ROOT } from '@shared/files.js';
import { plain, plainLine, toDoc } from '@shared/rich.js';

const uid = () => Math.random().toString(36).slice(2, 12);
export const unitMeta = (series, e, ...rest) => [arcOf(series, e)?.name, ...rest].filter(Boolean).join(' · ');
const swap = (list, i, j) => { if (j < 0 || j >= list.length) return list; const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; return n; };
const wordsIn = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const TYPE = { chapter: 'chapter', episode: 'episode' };

// Opens the planner; the plan is written in the background.
export function PlanButton({ type, pri, sm, many = type === 'chapter' ? 'chapters' : 'episodes' }) {
  const { ask } = useJobs();
  return <DraftSlot sm={sm} slot={`plan:${type}`}><button className={'btn' + (pri ? ' pri' : '') + (sm ? ' sm' : '')} onClick={() => ask({ kind: 'plan', args: { type } })}><Wand2 size={15} />Plan {many}</button></DraftSlot>;
}

// Adds an empty chapter or episode after the last one and opens its first file.
export function useNewUnit() {
  const { byType, create, nav } = useStudio();
  return async (type, data = {}, name) => {
    const n = Math.max(0, ...(byType[type] || []).map((e) => +e.data.number || 0)) + 1;
    const e = await create(type, name || unitName({ type, data: { number: n } }), { number: n, status: 'Idea', ...(type === 'chapter' ? { pages: [] } : { scenes: [] }), ...data });
    nav('story', e.id, 'summary');
    return e;
  };
}

// Sends the old addresses of the writing steps to the Story page.
export function ToStory({ id, sub }) {
  const { nav } = useStudio();
  useEffect(() => nav('story', id, sub, true), [id, sub]);
  return null;
}

function useTree() { const { series, ents } = useStudio(); return useMemo(() => (series ? storyTree(series, ents) : []), [series, ents]); }
const keyOf = (route) => (route.sub ? `${route.id}/${route.sub}` : route.id);

export function StoryCrumbs() {
  const { route, nav } = useStudio(), tree = useTree(), path = pathOf(tree, keyOf(route));
  if (!path.length) return null;
  return <div className="crumbs"><button onClick={() => nav('story')}>Story</button>{path.map((n, i) => <span key={n.key} className="row" style={{ gap: 6, minWidth: 0 }}><ChevronRight size={14} className="mute" />{i === path.length - 1 ? <b>{n.name}</b> : <span className="ell">{n.name}</span>}</span>)}</div>;
}

export function Story() {
  const { series, ents, route, sid, nav } = useStudio();
  const tree = useTree(), here = keyOf(route), found = pathOf(tree, here).at(-1), memo = `ink.story.${sid}`;
  const e = ents[route.id], unit = e && TYPE[e.type] && e;
  const ok = found && !found.folder;
  useEffect(() => {
    if (ok) { localStorage.setItem(memo, here); return; }
    // A chapter on its own opens at the file to work on; anything unknown opens the last file used.
    if (unit) return nav('story', unit.id, hasSummary(unit) || unit.data.script?.scenes?.length ? 'script' : 'summary', true);
    const last = localStorage.getItem(memo), f = last && !route.id && pathOf(tree, last).at(-1);
    nav('story', ...(f?.at ? [f.at[0], f.at[1]] : ['script', undefined]), true);
  }, [here, ok, series?.id]);
  if (!series) return null;
  const arc = found?.arc && arcsOf(series).find((a) => a.id === found.arc);
  return (
    <div className="st">
      <Files tree={tree} here={here} />
      <div className="st-main" key={here}>
        {!ok ? null : unit ? (found.note ? null : route.sub === 'script' ? <ScriptDoc e={unit} /> : <SummaryDoc e={unit} />)
          : arc ? <ArcDoc a={arc} /> : found.note ? <NoteDoc e={ents[found.note]} />
          : here === 'premise' ? <PremiseDoc /> : here === 'look' ? <LookDoc /> : <SeriesScript />}
      </div>
    </div>
  );
}

// ---------- Files ----------
const ICONS = { series: LibraryBig, script: ScrollText, premise: Lightbulb, look: Brush, arc: Milestone, arcfile: FileText, chapter: BookOpen, episode: Clapperboard, summary: AlignLeft, note: StickyNote, notes: Folder, folder: Folder };

// Everything that can be done to the files: used by the row menus, the New button and dragging.
function useFileOps(tree, setNaming, reveal) {
  const st = useStudio(), { series, ents, create, update, saveSeries, nav } = st, { ask } = useJobs(), newUnit = useNewUnit();
  const setArcs = (arcs) => saveSeries({ data: { arcs } }), arcs = arcsOf(series);
  const add = async (folder, parent) => { reveal(parent); const e = await create('note', folder ? 'New folder' : 'Untitled', { folder, parent, text: '' }); if (folder) setNaming(e.id); else nav('story', e.id); };
  const newArc = () => { const a = { id: uid(), name: '', summary: '' }; setArcs([...arcs, a]); reveal('arcs'); nav('story', a.id); };
  const file = (p) => ({ label: 'New file', icon: FilePlus2, run: () => add(false, p) }), folder = (p) => ({ label: 'New folder', icon: FolderPlus, run: () => add(true, p) });
  const unit = (type, arc) => ({ label: `New ${type}`, icon: ICONS[type], run: () => newUnit(type, arc ? { arc } : {}) });
  const plan = (type, arc) => ({ label: `Plan ${type}s with AI`, icon: Wand2, run: () => ask({ kind: 'plan', args: { type, ...(arc ? { arc } : {}) } }) });
  const adds = (n) => {
    if (n.key === 'arcs') return [{ label: 'New arc', icon: Milestone, run: newArc }];
    if (n.group) return [unit(n.type, n.group), plan(n.type, n.group), file(n.key), folder(n.key)];
    if (n.type) return [unit(n.type), plan(n.type), file(n.key), folder(n.key)];
    return n.folder ? [file(n.key), folder(n.key)] : [];
  };
  const rename = (n, name) => {
    const t = name.trim(); if (!t) return;
    if (n.arc) setArcs(arcs.map((a) => (a.id === n.arc ? { ...a, name: t } : a))); else update(n.note || n.unit, { name: t });
  };
  const nameOf = (n) => (n.arc ? arcs.find((a) => a.id === n.arc)?.name || '' : ents[n.note || n.unit]?.name || '');
  // Where a file may go: any folder that isn't itself or inside it.
  const fits = (n, to) => (n.note ? to.folder && to.key !== 'arcs' && !under(n, to.key) && to.key !== ents[n.note].data.parent : !!n.folder && !!n.unit && to.type === ents[n.unit].type && (to.group || to.key === UNIT_ROOT[to.type]) && (to.group || '') !== (arcOf(series, ents[n.unit])?.id || ''));
  const move = (n, to) => { const id = n.note || n.unit; update(id, (c) => ({ ...c, data: { ...c.data, ...(n.note ? { parent: to.key } : { arc: to.group || '' }) } })); reveal(to.key); };
  return { st, adds, rename, nameOf, fits, move, arcs, setArcs, newArc, unit, plan, file, folder };
}

function Files({ tree, here }) {
  const { series, ents, sid, nav, remove, toast, update } = useStudio();
  const memo = `ink.folders.${sid}`;
  const [open, setOpen] = useState(() => { try { return JSON.parse(localStorage.getItem(memo)) || {}; } catch { return {}; } });
  const [q, setQ] = useState(''), [naming, setNaming] = useState(null), [menu, setMenu] = useState(null), [drop, setDrop] = useState(null), [gone, setGone] = useState(null);
  const drag = useRef(null), box = useRef(), top = useMenu();
  const path = pathOf(tree, here), up = path.map((n) => n.key);
  // Folders start closed, apart from the ones around the open file. What someone opens or closes is remembered.
  const isOpen = (n) => open[n.key] ?? up.slice(0, -1).includes(n.key);
  const set = (k, v) => setOpen((o) => { const n = { ...o, [k]: v }; localStorage.setItem(memo, JSON.stringify(n)); return n; });
  // Opening a file from anywhere shows where it lives.
  useEffect(() => { for (const k of up.slice(0, -1)) if (open[k] === false) set(k, true); requestAnimationFrame(() => box.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })); }, [here, up.length]);
  const ops = useFileOps(tree, setNaming, (k) => pathOf(tree, k).forEach((n) => set(n.key, true)));
  const hits = useMemo(() => (q.trim() ? searchFiles(tree, series, ents, q) : null), [q, tree]);
  const go = (n) => nav('story', n.at[0], n.at[1]);
  const click = (n) => (n.folder ? set(n.key, !isOpen(n)) : go(n));

  const more = (n) => {
    const e = ents[n.note || (n.folder && n.unit)], i = ops.arcs.findIndex((a) => a.id === n.arc);
    if (!e && i < 0) return n.group ? [{ label: 'Open arc story', icon: FileText, run: () => nav('story', n.group) }] : [];
    return [
      { label: 'Rename', icon: Pencil, run: () => setNaming(n.key) },
      ...(e ? [{ label: 'Move to…', icon: FolderInput, move: true }] : []),
      ...(n.arc ? [i > 0 && { label: 'Move up', icon: ArrowUp, run: () => ops.setArcs(swap(ops.arcs, i, i - 1)) }, i < ops.arcs.length - 1 && { label: 'Move down', icon: ArrowDown, run: () => ops.setArcs(swap(ops.arcs, i, i + 1)) }, ops.unit('chapter', n.arc), ops.unit('episode', n.arc)].filter(Boolean) : []),
      ...(n.unit ? [{ label: `Open in ${n.icon === 'chapter' ? 'Manga' : 'Anime'}`, icon: ICONS[n.icon], run: () => { const s = unitSteps(e).slice(2).find((x) => x.status !== 'approved') || unitSteps(e).at(-1); nav(viewOf(e), e.id, s.open ? s.sub : 'board'); } }] : []),
      { label: 'Delete', icon: Trash2, run: () => setGone(n) },
    ];
  };
  const del = async (n) => {
    const away = () => under(n, here) && nav('story', 'script', undefined, true);
    if (n.arc) { away(); const was = ops.arcs; ops.setArcs(was.filter((a) => a.id !== n.arc)); return toast(`Deleted ${n.name}`, 'info', { label: 'Undo', run: () => ops.setArcs(was) }); }
    if (!(await remove(n.note || n.unit, 'sure'))) return;
    away();
    // What is inside a deleted folder moves up, so writing is never lost with it.
    if (n.note && n.folder) for (const c of n.children) update(c.note, (x) => ({ ...x, data: { ...x.data, parent: ents[n.note].data.parent } }));
  };

  const rows = [];
  const walk = (list, depth) => { for (const n of list) { rows.push([n, depth]); if (n.folder && isOpen(n)) { walk(n.children, depth + 1); if (!n.children.length) rows.push([{ key: n.key + '+', empty: n }, depth + 1]); } } };
  walk(tree, 0);
  const keys = (e) => {
    if (e.target.tagName === 'INPUT') return;
    const list = [...box.current.querySelectorAll('.fl-r')], i = list.indexOf(e.target.closest('.fl-r')), n = rows.filter(([x]) => !x.empty)[i]?.[0]; if (!n) return;
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); list[to]?.focus(); }
    else if (e.key === 'ArrowRight' && n.folder) { e.preventDefault(); if (isOpen(n)) list[i + 1]?.focus(); else set(n.key, true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (n.folder && isOpen(n)) set(n.key, false); else { const p = pathOf(tree, n.key).at(-2); if (p) box.current.querySelector(`[data-key="${CSS.escape(p.key)}"]`)?.focus(); } }
    else if (e.key === 'F2' && more(n).some((x) => x.label === 'Rename')) { e.preventDefault(); setNaming(n.key); }
    else if (e.key === 'Delete' && more(n).some((x) => x.label === 'Delete')) { e.preventDefault(); setGone(n); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(n); }
  };
  const openMenu = (ev, n, items, at) => { ev.preventDefault(); ev.stopPropagation(); if (items.length) setMenu({ el: at || ev.currentTarget, n, items }); };

  return (
    <aside className="files">
      <div className="files-h">
        <div className="files-q"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && hits?.[0]) go(hits[0].f); }} placeholder="Search files" aria-label="Search files" />{q && <button onClick={() => setQ('')} aria-label="Clear"><X size={14} /></button>}</div>
        <button className="btn sm icon pri" title="New" aria-label="New" onClick={top.open}><Plus size={16} /></button>
        {top.anchor && <Menu anchor={top.anchor} onClose={top.close} width={220}>
          {[ops.unit('chapter'), ops.unit('episode'), { label: 'New arc', icon: Milestone, run: ops.newArc }, ops.file('notes'), ops.folder('notes'), null, ops.plan('chapter'), ops.plan('episode')].map((x, i) => (x ? <button key={i} onClick={() => { top.close(); x.run(); }}><x.icon size={15} />{x.label}</button> : <div key={i} className="menu-sep" />))}
        </Menu>}
      </div>
      <PlanWaiting />
      <div className="fl" ref={box} role="tree" aria-label="Story files" onKeyDown={keys}>
        {hits ? <>{hits.map(({ f, path: p, hit }) => { const I = ICONS[f.icon]; return <button key={f.key} className={'fl-hit' + (f.key === here ? ' on' : '')} onClick={() => go(f)}><I size={15} /><span><b>{f.name}</b><small>{p}</small>{hit && <em>{hit}</em>}</span></button>; })}{!hits.length && <p className="fl-none">No matches</p>}</>
          : rows.map(([n, depth]) => {
            const pad = { paddingLeft: 8 + depth * 14 };
            if (n.empty) { const a = ops.adds(n.empty)[0]; return a && <button key={n.key} className="fl-add" style={pad} onClick={a.run}><Plus size={14} />{a.label}</button>; }
            const o = n.folder && isOpen(n), I = n.folder && ICONS[n.icon] === Folder && o ? FolderOpen : ICONS[n.icon], a = ops.adds(n), m = more(n), can = !!(n.note || (n.unit && n.folder));
            return (
              <div key={n.key} data-key={n.key} role="treeitem" tabIndex={n.key === here || (!path.length && n === tree[0]) ? 0 : -1} aria-expanded={n.folder ? o : undefined} aria-selected={n.key === here}
                className={'fl-r' + (n.key === here ? ' on' : '') + (n.folder ? ' dir' : '') + (depth ? '' : ' top') + (up.includes(n.key) && !o && n.key !== here ? ' has' : '') + (drop === n.key ? ' drop' : '')} style={pad} title={n.name}
                onClick={() => click(n)} onDoubleClick={() => m[0]?.label === 'Rename' && setNaming(n.key)} onContextMenu={(ev) => openMenu(ev, n, [...a, ...(a.length && m.length ? [null] : []), ...m])}
                draggable={can && naming !== n.key} onDragStart={(ev) => { drag.current = n; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', n.name); }} onDragEnd={() => { drag.current = null; setDrop(null); }}
                onDragOver={(ev) => { if (drag.current && ops.fits(drag.current, n)) { ev.preventDefault(); setDrop(n.key); } }} onDragLeave={() => setDrop((d) => (d === n.key ? null : d))} onDrop={(ev) => { ev.preventDefault(); if (drag.current && ops.fits(drag.current, n)) ops.move(drag.current, n); setDrop(null); }}>
                {n.folder ? <ChevronRight size={14} className={'fl-c' + (o ? ' o' : '')} /> : <span className="fl-c" />}
                <I size={16} />
                {naming === n.key ? <input autoFocus className="fl-name" defaultValue={ops.nameOf(n)} aria-label="Name" onClick={(ev) => ev.stopPropagation()} onFocus={(ev) => ev.target.select()}
                  onBlur={(ev) => { if (naming === n.key) ops.rename(n, ev.target.value); setNaming(null); }} onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Enter') ev.target.blur(); if (ev.key === 'Escape') setNaming(null); }} />
                  : <span className="fl-t">{n.name}</span>}
                <Mark n={n} />
                <span className="fl-b">
                  {a.length > 0 && <button tabIndex={-1} title="New" aria-label={`New in ${n.name}`} onClick={(ev) => openMenu(ev, n, a)}><Plus size={15} /></button>}
                  {m.length > 0 && <button tabIndex={-1} title="More" aria-label={`More for ${n.name}`} onClick={(ev) => openMenu(ev, n, m)}><MoreHorizontal size={15} /></button>}
                </span>
              </div>);
          })}
      </div>
      {menu && !menu.move && <Menu anchor={menu.el} onClose={() => setMenu(null)} width={210}>{menu.items.map((x, i) => (x ? <button key={x.label} onClick={() => { if (x.move) setMenu({ ...menu, move: true }); else { setMenu(null); x.run(); } }}><x.icon size={15} />{x.label}</button> : <div key={i} className="menu-sep" />))}</Menu>}
      {menu?.move && <MoveTo {...menu} tree={tree} ops={ops} onClose={() => setMenu(null)} />}
      {gone && <Confirm title={`Delete ${gone.name}?`} body={gone.unit ? `This deletes the ${gone.icon} with its script and its ${gone.icon === 'chapter' ? 'pages' : 'shots'}. This can't be undone.` : gone.folder && gone.children.length ? 'The files inside move up one folder.' : gone.arc ? 'You can undo this right after.' : "This can't be undone."} onOk={() => del(gone)} onClose={() => setGone(null)} />}
    </aside>
  );
}

function MoveTo({ el, n, tree, ops, onClose }) {
  const items = [];
  const walk = (list, trail) => { for (const x of list) if (x.folder) { if (ops.fits(n, x)) items.push({ id: x.key, label: [...trail, x.name].join(' / '), x }); walk(x.children, [...trail, x.name]); } };
  walk(tree, []);
  // Arcs that hold nothing yet have no folder in the tree.
  if (n.unit) ops.arcs.forEach((a, i) => { const x = { key: `${UNIT_ROOT[n.icon]}:${a.id}`, group: a.id, type: n.icon, folder: true, children: [] }; if (!items.some((y) => y.id === x.key) && ops.fits(n, x)) items.push({ id: x.key, label: `${n.icon === 'chapter' ? 'Manga' : 'Anime'} / ${arcName(a, i)}`, x }); });
  return <Picker anchor={el} onClose={onClose} width={280} placeholder="Move to…" items={items} onPick={(p) => ops.move(n, p.x)} />;
}

// How far a file is: written, signed off, or behind the summary it came from.
function Mark({ n }) {
  const { ents, series } = useStudio(), e = n.unit && !n.folder && ents[n.unit];
  if (n.key === 'script') return hasStory(series) ? <i className="fl-m ok" title="Written"><Check size={11} strokeWidth={3.5} /></i> : null;
  if (!e) return null;
  if (n.icon === 'summary') return hasSummary(e) ? <i className="fl-m ok" title="Written"><Check size={11} strokeWidth={3.5} /></i> : null;
  const s = stageState(e).script.status;
  return s === 'approved' ? <i className="fl-m ok" title="Approved"><Check size={11} strokeWidth={3.5} /></i> : s === 'todo' ? null : <i className={'fl-m ' + (s === 'draft' ? 'mid' : 'warn')} title={{ draft: 'In progress', edited: 'Changed since approval', stale: 'Summary changed since this was written' }[s]} />;
}
function PlanWaiting() {
  const { draftAt } = useJobs(), on = ['chapter', 'episode'].filter((t) => draftAt(`plan:${t}`));
  return on.length ? <div className="files-plan">{on.map((t) => <div key={t} className="row"><span className="sp">{t === 'chapter' ? 'Chapter plan' : 'Episode plan'}</span><PlanButton type={t} sm /></div>)}</div> : null;
}

// ---------- Pages ----------
// title: heading text, or { value, set, ph } when it can be renamed. side: details column. top: who and what is in the text.
function Page({ over, title, side, top, children }) {
  const page = useReadable(typeof title === 'string' ? title : title.value || title.ph);
  return (
    <NameLayer className="st-scroll">{top}<div className="st-page">
      <div className="st-doc" ref={page}>
        {over && <div className="st-over">{over}</div>}
        {typeof title === 'string' ? <h1 className="st-title">{title}</h1> : <input className="st-title" value={title.value} onChange={(e) => title.set(e.target.value)} placeholder={title.ph} aria-label="Title" autoFocus={title.focus} onFocus={(e) => title.focus && e.target.select()} />}
        {children}
      </div>
      {side && <aside className="st-side">{side}</aside>}
    </div></NameLayer>
  );
}
const paras = (...texts) => texts.flat().filter(Boolean).flatMap((t) => plain(t).split('\n')).map((text) => ({ text }));
const Part = ({ title, children }) => <section className="st-part"><h2>{title}</h2>{children}</section>;
const Link = ({ over, children, onClick, sub }) => <button className="st-link" onClick={onClick}>{over && <small>{over}</small>}<b>{children}</b>{sub && <span>{sub}</span>}</button>;
const headings = (text) => toDoc(text).content.filter((b) => b.type === 'heading').map((b) => ({ level: b.attrs.level, text: b.content.map((n) => n.text || '').join('') }));
function Outline({ text, api }) {
  const list = headings(text); if (!list.length) return null;
  return <Part title="Outline"><ol className="st-toc">{list.map((h, i) => <li key={i} style={{ paddingLeft: (h.level - 1) * 12 }}><button onClick={() => api.current?.goto(i)}><span className="ell">{h.text}</span></button></li>)}</ol></Part>;
}
const Count = ({ text }) => <p className="st-count">{plural(wordsIn(plain(text)), 'word')}</p>;

const LEADS = ['Protagonist', 'Deuteragonist', 'Antagonist', 'Rival'];
function SeriesScript() {
  const { series, byType, saveSeries, nav } = useStudio(), { ask } = useJobs(), api = useRef();
  const d = series.data, told = hasStory(series), arcs = arcsOf(series);
  const segs = useMemo(() => paras(d.story), [d.story]), leads = useMemo(() => castOrder((byType.character || []).filter((c) => LEADS.includes(c.data.role))).slice(0, 6).map((c) => c.id), [byType.character]);
  return <Page title="Story script" top={<InText label="In the story" segs={segs} expected={leads} api={api} />} side={<>
    <Outline text={d.story} api={api} />
    {arcs.length > 0 && <Part title="Arcs"><ol className="st-toc num">{arcs.map((a, i) => <li key={a.id}><button onClick={() => nav('story', a.id)}><span className="ell">{arcName(a, i)}</span></button></li>)}</ol></Part>}
    {(told || arcs.length > 0) && <Part title="Next"><PlanButton sm type="chapter" /><PlanButton sm type="episode" /></Part>}
    <Count text={d.story} /></>}>
    <RichText api={api} value={d.story} onChange={(v) => saveSeries({ data: { story: v } })} label="Story script" placeholder="The whole story, from the opening to the ending. Press / to insert">
      <DraftSlot sm slot="story"><button className={'btn sm' + (told ? '' : ' pri')} onClick={() => ask({ kind: 'story', args: {} })}><Wand2 size={14} />{told ? 'Revise with AI' : 'Write with AI'}</button></DraftSlot>
    </RichText>
  </Page>;
}

function useSeriesField() {
  const { series, saveSeries } = useStudio(), d = series.data;
  const set = (k, v) => saveSeries({ data: { [k]: v } }), at = (k) => ({ at: 'series', k });
  return { d, set, line: (k, label, ph) => <div className="wide"><Label text={at(k)}>{label}</Label><AutoText className="ta" value={d[k]} onChange={(v) => set(k, v)} placeholder={ph} aria-label={label} /></div>, at };
}
function PremiseDoc() {
  const { d, set, line, at } = useSeriesField();
  return <Page title="Premise"><div className="grid2 two st-form">
    <div className="wide"><Label text={at('logline')}>Logline</Label><AutoText className="ta big" value={d.logline} onChange={(v) => set('logline', v)} placeholder="A salvager girl finds a memory of the end of the world" aria-label="Logline" /></div>
    <div className="wide"><Label text={at('genre')}>Genre</Label><Tags value={d.genre || []} onChange={(v) => set('genre', v)} /></div>
    {line('audience', 'Audience', 'Shonen')}{line('tone', 'Tone', 'Wistful, bright, with sudden dread')}
  </div></Page>;
}
const LookDoc = () => <div className="st-scroll"><div className="st-look"><h1 className="st-title">Art style</h1><StylePicker /></div></div>;

function ArcDoc({ a }) {
  const { series, saveSeries, byType, nav } = useStudio(), newUnit = useNewUnit(), arcs = arcsOf(series), i = arcs.indexOf(a), api = useRef(), segs = useMemo(() => paras(a.summary), [a.summary]);
  const set = (p) => saveSeries({ data: { arcs: arcs.map((x) => (x.id === a.id ? { ...x, ...p } : x)) } });
  const list = (type) => (byType[type] || []).filter((e) => arcOf(series, e) === a);
  return <Page top={<InText label="In this arc" segs={segs} expected={a.cast} api={api} />} over={`Arc ${i + 1} of ${arcs.length}`} title={{ value: a.name || '', set: (name) => set({ name }), ph: 'Arc name', focus: !a.name && !a.summary }} side={<>
    <Part title="Characters"><RefField type="character" multi value={a.cast || []} onChange={(cast) => set({ cast })} /></Part>
    {['chapter', 'episode'].map((t) => <Part key={t} title={t === 'chapter' ? 'Chapters' : 'Episodes'}>{list(t).map((e) => <Link key={e.id} onClick={() => nav('story', e.id, 'summary')} sub={gist(e, 90)}>{unitLabel(e)}</Link>)}<button className="btn sm" onClick={() => newUnit(t, { arc: a.id })}><Plus size={14} />New {t}</button></Part>)}
    <Count text={a.summary} /></>}>
    <RichText api={api} value={a.summary} onChange={(v) => set({ summary: v })} label="Arc story" placeholder="What happens in this arc and how it ends"><TextAi text={{ at: 'arc', arc: a.id, k: 'summary' }} label="Arc" /></RichText>
  </Page>;
}

function NoteDoc({ e }) {
  const { update } = useStudio(), api = useRef(), segs = useMemo(() => paras(e.data.text), [e.data.text]);
  return <Page top={<InText label="In this file" segs={segs} api={api} />} title={{ value: e.name, set: (name) => update(e.id, { name }), ph: 'Untitled', focus: e.name === 'Untitled' && !e.data.text }} side={<><Outline text={e.data.text} api={api} /><Count text={e.data.text} /></>}>
    <RichText api={api} value={e.data.text} onChange={(text) => update(e.id, (c) => ({ ...c, data: { ...c.data, text } }))} label={e.name}><TextAi text={{ at: 'note', id: e.id, k: 'text' }} label={e.name} /></RichText>
  </Page>;
}

// ---------- One chapter or episode ----------
function UnitFrame({ e, stage, side, top, children }) {
  const { series, update, nav } = useStudio();
  return <>
    <StepBar e={e} stage={stage} plain go={(s) => nav(s.view, e.id, s.sub)} />
    <Page top={top} over={[unitName(e), arcOf(series, e)?.name].filter(Boolean).join(' · ')} title={{ value: e.name, set: (name) => update(e.id, { name }), ph: unitName(e) }} side={side}>{children}</Page>
  </>;
}
const Near = ({ e, sub }) => {
  const { byType, nav } = useStudio(), { before, after } = siblings(e, byType[e.type] || []), list = [['Before', before.at(-1)], ['After', after[0]]].filter(([, x]) => x);
  return list.length ? <Part title="Around it">{list.map(([l, x]) => <Link key={x.id} over={l} onClick={() => nav('story', x.id, sub)} sub={gist(x, 120) || 'No summary yet'}>{unitLabel(x)}</Link>)}</Part> : null;
};

function SummaryDoc({ e }) {
  const { series, byType, update } = useStudio(), { ask } = useJobs(), api = useRef();
  const d = e.data, word = unitWord(e).toLowerCase(), arcs = arcsOf(series), moments = d.moments || [], script = (d.script?.scenes || []).length > 0;
  const set = (p) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, ...p } }));
  const changes = d.changes || [], setChange = (i, p) => set({ changes: changes.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const inIt = new Set(d.cast || []), people = [...(byType.character || [])].sort((a, b) => inIt.has(b.id) - inIt.has(a.id));
  const written = script || (d.pages || []).length > 0 || (d.scenes || []).length > 0, chapters = e.type === 'episode' ? byType.chapter || [] : [];
  const segs = useMemo(() => [...paras(d.synopsis, d.moments, d.hook), ...(d.changes || []).map((c) => ({ text: c.text || '', ids: c.text && c.who ? [c.who] : [] }))], [d.synopsis, d.moments, d.hook, d.changes]);
  return (
    <UnitFrame e={e} stage="summary" top={<InText label="In this summary" segs={segs} expected={d.cast} api={api} />} side={<>
      <Part title="Details">
        <div><label className="f">Number</label><input className="inp" type="number" min="0" aria-label="Number" value={d.number ?? ''} onChange={(ev) => set({ number: ev.target.value === '' ? '' : +ev.target.value })} /></div>
        <div><label className="f">Arc</label><select className="sel" aria-label="Arc" value={arcOf(series, e)?.id || ''} onChange={(ev) => set({ arc: ev.target.value })}><option value="">None</option>{arcs.map((a, i) => <option key={a.id} value={a.id}>{arcName(a, i)}</option>)}</select></div>
        <div><label className="f">Characters</label><RefField type="character" multi value={d.cast || []} onChange={(v) => set({ cast: v })} /></div>
        {chapters.length > 0 && <div><label className="f">Adapts</label><div className="row wrap">{chapters.map((c) => { const on = (d.adapts || []).includes(c.id); return <button key={c.id} className={'chip click' + (on ? ' acc' : '')} aria-pressed={on} title={c.name} onClick={() => set({ adapts: on ? d.adapts.filter((x) => x !== c.id) : [...(d.adapts || []), c.id] })}>Chapter {c.data.number}</button>; })}</div></div>}
      </Part>
      <Near e={e} sub="summary" /></>}>
      <RichText api={api} short value={d.synopsis} onChange={(v) => set({ synopsis: v })} label="Summary" placeholder={`What happens in this ${word}? Press / to insert`}>
        <DraftSlot sm slot={`sum:${e.id}`}>
          {written && <button className={'btn sm' + (hasSummary(e) ? '' : ' pri')} onClick={() => ask({ kind: 'summary', args: { id: e.id, from: 'script' } })}><FileText size={14} />{hasSummary(e) ? `From ${script ? 'script' : 'storyboard'}` : script ? 'Summarize the script' : 'Summarize the storyboard'}</button>}
          <button className={'btn sm' + (hasSummary(e) || written ? '' : ' pri')} onClick={() => ask({ kind: 'summary', args: { id: e.id, from: 'story' } })}><Wand2 size={14} />{hasSummary(e) ? 'Improve with AI' : 'Write with AI'}</button>
        </DraftSlot>
      </RichText>
      <section className="st-sec">
        <div className="f-h"><h2>Key moments</h2><TextAi text={{ at: 'unit', id: e.id, k: 'moments' }} label="Key moments" /></div>
        {moments.map((m, i) => <div key={i} className="moment"><span className="arc-n">{i + 1}</span><SmartText names className="ta bare" value={m} onChange={(v) => set({ moments: moments.map((x, j) => (j === i ? v : x)) })} aria-label={`Moment ${i + 1}`} />
          <button className="btn sm ghost icon" title="Move up" disabled={!i} onClick={() => set({ moments: swap(moments, i, i - 1) })}><ArrowUp size={14} /></button>
          <button className="btn sm ghost icon danger" title="Delete" onClick={() => set({ moments: moments.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></div>)}
        <button className="btn sm" onClick={() => set({ moments: [...moments, ''] })}><Plus size={14} />Add moment</button>
      </section>
      <section className="st-sec">
        <div className="f-h"><h2>Ends on</h2><TextAi text={{ at: 'unit', id: e.id, k: 'hook' }} label="Ends on" /></div>
        <SmartText names value={d.hook} onChange={(v) => set({ hook: v })} placeholder="The last image or line" aria-label="Ends on" />
      </section>
      <section className="st-sec">
        <h2>Afterwards</h2>
        {changes.map((c, i) => <div key={c.id} className="moment"><select className="sel after-who" aria-label={`Character ${i + 1}`} value={c.who || ''} onChange={(ev) => setChange(i, { who: ev.target.value })}><option value="">Character</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className="sel after-ev" aria-label={`Life event ${i + 1}`} value={c.event || ''} onChange={(ev) => setChange(i, { event: ev.target.value })}><option value="">No life event</option>{EVENTS.map((x) => <option key={x}>{x}</option>)}</select>
          <SmartText names className="ta bare" value={c.text} onChange={(v) => setChange(i, { text: v })} placeholder="What is different for them now" aria-label={`Change ${i + 1}`} />
          <button className="btn sm ghost icon danger" title="Delete" onClick={() => set({ changes: changes.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></div>)}
        <button className="btn sm" onClick={() => set({ changes: [...changes, { id: uid(), who: '', text: '' }] })}><Plus size={14} />Add change</button>
      </section>
    </UnitFrame>
  );
}

function ScriptDoc({ e }) {
  const { update, ents, toast, nav } = useStudio(), { ask, start, draftAt } = useJobs(), api = useRef();
  const setData = (fn) => update(e.id, (cur) => ({ ...cur, data: fn(cur.data) }));
  const setAi = (x) => ask({ kind: 'draft', args: { id: e.id, kind: 'script', ...x } });
  const scenes = e.data.script?.scenes || [], stale = stageState(e).script.status === 'stale';
  const cast = useMemo(() => castFor(e, ents), [e.data.cast, e.data.synopsis]);
  const words = scenes.reduce((a, s) => a + (s.beats || []).reduce((b, x) => b + wordsIn(plainLine(x.text)), 0), 0);
  const target = e.type === 'chapter' ? ['targetPages', 'pages', 18] : ['targetMinutes', 'minutes', 22];
  const save = (list) => setData((d) => ({ ...d, script: { ...(d.script || {}), scenes: list } }));
  const label = (s) => s.heading || ents[s.location]?.name || plain(s.summary) || 'Scene';
  const waiting = scenes.map((s, i) => [s, i]).filter(([s]) => draftAt(`doc:${e.id}:script:${s.id}`));
  const list = e.data.script?.scenes, segs = useMemo(() => (list || []).flatMap((s) => [{ text: s.heading || '', ids: [s.location] }, ...paras(s.summary), ...(s.beats || []).map((b) => ({ text: plain(b.text), ids: [b.speaker] }))]), [list]);
  return (
    <UnitFrame e={e} stage="script" top={scenes.length > 0 && <InText label="In this script" segs={segs} expected={cast} api={api} />} side={<>
      {scenes.length > 0 && <Part title="Scenes"><ol className="st-toc num">{scenes.map((s) => <li key={s.id}><button onClick={() => api.current?.goto(s.id)}><span className="ell">{label(s)}</span></button></li>)}</ol></Part>}
      <Part title="Length"><label className="row small dim"><input className="inp" type="number" min="1" style={{ width: 76 }} aria-label="Length" value={e.data[target[0]] ?? target[2]} onChange={(ev) => setData((d) => ({ ...d, [target[0]]: +ev.target.value }))} />{target[1]}</label></Part>
      <Part title="Summary"><button className="st-link" onClick={() => nav('story', e.id, 'summary')}><span className="long">{gistOf(e) || 'No summary yet'}</span></button></Part>
      <Near e={e} sub="script" />
      {scenes.length > 0 && <p className="st-count">{plural(scenes.length, 'scene')} · {plural(words, 'word')}</p>}</>}>
      {stale && <div className="banner warn"><AlertTriangle size={15} /><span className="sp">Summary changed since this script was written.</span>
        <button className="btn sm" onClick={() => setData((d) => ({ ...d, stages: writtenFrom({ ...e, data: d }) }))}>Keep as is</button>
        <button className="btn sm ai-btn" onClick={() => setAi({ revise: true, instruction: 'Update the script to match the current summary.' })}><Wand2 size={13} />Update from summary</button></div>}
      {waiting.map(([s, i]) => <div key={s.id} className="banner st-wait"><span className="sp">Scene {i + 1}: {label(s)}</span><DraftSlot sm slot={`doc:${e.id}:script:${s.id}`} /></div>)}
      {!scenes.length ? <div className="empty st-empty"><div className="ico"><Feather size={28} /></div><h3>No script yet</h3><div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn" onClick={() => save([{ id: uid(), heading: 'Scene 1', summary: '', beats: [{ id: uid(), kind: 'action', text: '' }] }])}><Plus size={15} />Start writing</button>
        <DraftSlot slot={`doc:${e.id}:script`}><button className="btn pri" onClick={() => setAi({})}><Sparkles size={15} />Write with AI</button></DraftSlot></div></div>
        : <ScriptText api={api} scenes={scenes} onChange={save} cast={cast} label={`Script of ${e.name}`} sceneItems={(id) => [
          { label: 'Redo with AI', icon: SCENE_ICONS.redo, run: () => setAi({ part: id }) },
          { label: scenes.find((s) => s.id === id)?.summary ? 'Expand summary' : 'Write summary', icon: SCENE_ICONS.summary, run: () => start('text', { where: { at: 'scene', id: e.id, scene: id, k: 'summary' }, auto: true }) },
        ]}>
          <button className="btn sm icon ghost" title="Copy script" aria-label="Copy script" onClick={() => { navigator.clipboard.writeText(scriptText(e.data.script, (x) => ents[x]?.name)); toast('Script copied'); }}><Copy size={14} /></button>
          <DraftSlot sm slot={`doc:${e.id}:script`}><button className="btn sm ghost" onClick={() => setAi({})}>Rewrite</button><button className="btn sm" onClick={() => setAi({ revise: true })}><Wand2 size={14} />Revise with AI</button></DraftSlot>
        </ScriptText>}
    </UnitFrame>
  );
}
const gistOf = (e) => plain(e.data.synopsis).trim();
