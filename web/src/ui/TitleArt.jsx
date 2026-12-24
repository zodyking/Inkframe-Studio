// The cover and title logo of a series: on its book, and the place to draw or add them.
import './titleart.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Download, Trash2, Upload, Wand2, X } from 'lucide-react';
import { addCover, coverJob, coverOf, coverTakes, dropCover, pickCover } from '@shared/cover.js';
import { addTitle, dropTitle, pickTitle, shortTitle, titleJob, titleOf, titleTakes } from '@shared/title.js';
import { api, assetUrl } from '../lib/api.js';
import { titleFile } from '../lib/sheet.js';
import { useConnected, useStudio } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { AutoText, Modal, useAsync } from './kit.jsx';
import { JobBar } from './Tasks.jsx';

const READS = ['image/png', 'image/jpeg', 'image/webp'];

// What a book has on its cover: the drawn title, or the name in type.
export function BookTitle({ series, name = series.name }) {
  const art = titleOf(series), low = coverOf(series)?.logo === 'bottom' ? ' low' : '';
  return art ? <img key={art} className={'tart-on' + low} src={assetUrl(art)} alt={name} draggable={false} /> : <b className={(name.length > 16 ? 'long' : '') + low}>{name}</b>;
}

// The front of a book: its cover picture, or the children in place of one, with the title on it.
export function BookFace({ series, name, children }) {
  const c = coverOf(series);
  return <span className={'book-f' + (c ? ` drawn${titleOf(series) ? '' : ` typed${c.logo === 'bottom' ? ' low' : ''}`}` : '')}>{c ? <img key={c.asset} className="cover-on" src={assetUrl(c.asset)} alt="" draggable={false} /> : children}<BookTitle series={series} name={name} /></span>;
}

// A cover in a wide place: the picture on the right, melting into its own colors.
export const CoverScene = ({ id }) => <div className="cover-sc" aria-hidden="true"><img className="cover-far" src={assetUrl(id)} alt="" /><img className="cover-near" src={assetUrl(id)} alt="" draggable={false} /></div>;

export function useTitleArt() {
  const { series, sid, saved, saveSeries } = useStudio(), { jobs, run } = useJobs(), [, go] = useAsync();
  const busy = Object.values(jobs).find((j) => LIVE(j) && j.kind === 'title' && j.sid === sid), { notes = '', words = '' } = series?.data.titleArt || {};
  // The task list merges the finished title into the open series.
  const draw = useCallback(() => go(async () => { await saved(); await run('title', { notes, words }).catch((e) => { if (!e.cancelled) throw e; }); }), [go, saved, run, notes, words]);
  const add = (file) => go(async () => {
    if (!READS.includes(file.type)) throw new Error('Use a PNG, JPEG or WebP picture');
    const a = await api.upload(sid, await titleFile(file, `${series.name} title`));
    saveSeries((s) => (s.id === sid ? { data: { titleArt: addTitle(s.data.titleArt, { asset: a.id, of: s.name }) } } : {}));
  });
  return { busy, draw, add, art: series && titleOf(series) };
}
export function useTitlePrice(on, what = 'title') {
  const [each, set] = useState(null);
  useEffect(() => { if (on) api.get(`/${what}-price`).then((r) => set(r.each ?? null)).catch(() => {}); }, [on, what]);
  return each ? `$${each.toFixed(each < 0.1 ? 3 : 2)}` : '';
}

export function useCover() {
  const { series, sid, saved, saveSeries } = useStudio(), { jobs, run } = useJobs(), [, go] = useAsync(), notes = series?.data.coverArt?.notes || '';
  const busy = Object.values(jobs).find((j) => LIVE(j) && j.kind === 'cover' && j.sid === sid);
  // logo: draw the title logo as well when there is none.
  const draw = useCallback((logo) => go(async () => { await saved(); await run('cover', { notes, logo: logo === true }).catch((e) => { if (!e.cancelled) throw e; }); }), [go, saved, run, notes]);
  const add = (file) => go(async () => {
    if (!READS.includes(file.type)) throw new Error('Use a PNG, JPEG or WebP picture');
    const a = await api.upload(sid, file);
    saveSeries((s) => (s.id === sid ? { data: { coverArt: addCover(s.data.coverArt, { asset: a.id, logo: 'top' }) } } : {}));
  });
  return { busy, draw, add, cover: series && coverOf(series) };
}

const Pick = ({ label, onFile, children }) => { const file = useRef(); return <><button className="btn" onClick={() => file.current.click()}><Upload size={15} />{children}</button><input ref={file} type="file" aria-label={label} hidden accept={READS.join()} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onFile(f); }} /></>; };
const Takes = ({ name, takes, on, pick, drop, tall }) => takes.length > 0 && <div className={`tart-takes${tall ? ' tall' : ''}`} role="group" aria-label={`${name}s`}>{takes.map((x, i) => <span key={x.asset} className={x.asset === on ? 'on' : ''}>
  <button title={x.idea} aria-label={`${name} ${takes.length - i}`} aria-pressed={x.asset === on} onClick={() => pick(x)}><img src={assetUrl(x.asset)} alt="" draggable={false} /></button>
  <button className="tart-x" title="Remove" aria-label={`Remove ${name.toLowerCase()} ${takes.length - i}`} onClick={() => drop(x)}><Trash2 size={12} /></button></span>)}</div>;
const Draw = ({ has, busy, draw, price, copy, what, can }) => <>
  {can && <button className={'btn' + (has ? '' : ' pri')} disabled={!!busy} onClick={draw}><Wand2 size={15} />{has ? 'Redraw' : `Draw ${what}`}{price && <small>{price}</small>}</button>}
  <button className={'btn' + (can || has ? '' : ' pri')} onClick={copy}><Copy size={15} />Copy prompt</button></>;

function LogoForm({ t, art, busy, draw, add, can, list, copy }) {
  const { series, saveSeries } = useStudio(), price = useTitlePrice(can), takes = titleTakes(series.data), set = (titleArt) => saveSeries({ data: { titleArt } });
  return <>
    <div><label className="f">Words on the logo</label><input className="inp" value={t.words || ''} maxLength={60} onChange={(e) => set({ ...t, words: e.target.value })} placeholder={can ? 'AI picks a short one' : shortTitle(series.name)} aria-label="Words on the logo" /></div>
    <div><label className="f">Lettering</label><AutoText className="ta" value={t.notes || ''} onChange={(notes) => set({ ...t, notes })} placeholder={can ? 'AI finds it in the story' : 'Stitched in red thread'} aria-label="Lettering" /></div>
    <div className="row wrap">
      <Draw what="logo" has={art} busy={busy} draw={draw} price={price} can={can} copy={() => copy(titleJob(series, { notes: t.notes, list }).prompt)} />
      <Pick label="Logo picture" onFile={add}>Add picture</Pick>
      {art && <a className="btn" href={assetUrl(art)} download={`${plain(series.name)} logo`}><Download size={15} />Download</a>}
    </div>
    <Takes name="Title" takes={takes} on={art} pick={(x) => set({ ...pickTitle(t, x.asset), takes: takes.map((y) => (y === x ? { ...y, of: series.name } : y)) })} drop={(x) => set(dropTitle(t, x.asset))} />
  </>;
}
function CoverForm({ c, cover, busy, draw, add, can, list, copy }) {
  const { series, saveSeries } = useStudio(), price = useTitlePrice(can, 'cover'), takes = coverTakes(series.data), set = (coverArt) => saveSeries({ data: { coverArt } });
  const place = (logo) => set({ ...c, takes: takes.map((x) => (x.asset === cover.asset ? { ...x, logo } : x)) });
  return <>
    <div><label className="f">Picture</label><AutoText className="ta" value={c.notes || ''} onChange={(notes) => set({ ...c, notes })} placeholder={can ? 'AI finds it in the story' : 'The drowned city from below'} aria-label="Picture" /></div>
    {cover && <div><label className="f">Title</label><div className="seg" role="group" aria-label="Title">{[['top', 'Top'], ['bottom', 'Bottom']].map(([k, l]) => <button key={k} className={(cover.logo || 'top') === k ? 'on' : ''} aria-pressed={(cover.logo || 'top') === k} onClick={() => place(k)}>{l}</button>)}</div></div>}
    <div className="row wrap">
      <Draw what="cover" has={cover} busy={busy} draw={() => draw()} price={price} can={can} copy={() => copy(coverJob(series, list, { notes: c.notes }).prompt)} />
      <Pick label="Cover picture" onFile={add}>Add picture</Pick>
      {cover && <a className="btn" href={assetUrl(cover.asset)} download={`${plain(series.name)} cover`}><Download size={15} />Download</a>}
    </div>
    <Takes tall name="Cover" takes={takes} on={cover?.asset} pick={(x) => set(pickCover(c, x.asset))} drop={(x) => set(dropCover(c, x.asset))} />
  </>;
}
const plain = (t) => t.replace(/[^\p{L}\p{N} ]/gu, '').trim();

// The book as it stands on the shelf, and everything that changes it. art: what it shows without a cover.
export function SeriesArt({ tab: first = 'cover', color, art, onClose }) {
  const { series, ents, toast } = useStudio(), { cancel } = useJobs(), can = useConnected('image'), logo = useTitleArt(), cover = useCover(), [, go] = useAsync(), [tab, setTab] = useState(first);
  const busy = cover.busy || logo.busy, copy = (text) => go(async () => { await navigator.clipboard.writeText(text); toast('Prompt copied', 'ok'); }), shared = { can, list: Object.values(ents), copy };
  return <Modal wide title="Cover and logo" onClose={onClose}><section className="tart"><div className="tart-in">
    <div className={`tart-book c${color}`}><span className="book"><BookFace series={series}>{art}</BookFace></span>
      {busy && <div className="tart-busy" role="status"><b>{busy.state === 'queued' ? 'Waiting' : busy.kind === 'cover' ? 'Drawing your cover' : 'Drawing your logo'}</b><JobBar job={busy} /><button className="btn sm" onClick={() => cancel(busy.id)}><X size={14} />Stop</button></div>}</div>
    <div className="tart-t">
      <div className="seg" role="group" aria-label="Show">{[['cover', 'Cover'], ['logo', 'Title logo']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'cover' ? <CoverForm {...cover} {...shared} c={series.data.coverArt || {}} /> : <LogoForm {...logo} {...shared} t={series.data.titleArt || {}} />}
    </div>
  </div></section></Modal>;
}
