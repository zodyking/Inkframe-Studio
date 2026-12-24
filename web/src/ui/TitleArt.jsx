// The title of a series drawn as a logo: on its book, and the place to draw or add one.
import './titleart.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Trash2, Upload, Wand2, X } from 'lucide-react';
import { addTitle, cutTitle, dropTitle, pickTitle, titleJob, titleOf, titleTakes } from '@shared/title.js';
import { api, assetUrl } from '../lib/api.js';
import { cutout } from '../lib/sheet.js';
import { useConnected, useStudio } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { AutoText, useAsync } from './kit.jsx';
import { JobBar } from './Tasks.jsx';

const READS = ['image/png', 'image/jpeg', 'image/webp'];

// What a book has on its cover: the drawn title, or the name in type.
export function BookTitle({ series, name = series.name }) {
  const art = titleOf(series);
  return art ? <img key={art} className="tart-on" src={assetUrl(art)} alt={name} draggable={false} /> : <b className={name.length > 16 ? 'long' : ''}>{name}</b>;
}

export function useTitleArt() {
  const { series, sid, saved, saveSeries } = useStudio(), { jobs, run } = useJobs(), [, go] = useAsync();
  const busy = Object.values(jobs).find((j) => LIVE(j) && j.kind === 'title' && j.sid === sid), notes = series?.data.titleArt?.notes || '';
  // The task list merges the finished title into the open series.
  const draw = useCallback(() => go(async () => { await saved(); await run('title', { notes }).catch((e) => { if (!e.cancelled) throw e; }); }), [go, saved, run, notes]);
  const add = (file) => go(async () => {
    if (!READS.includes(file.type)) throw new Error('Use a PNG, JPEG or WebP picture');
    // Lettering made elsewhere often comes on a plain backdrop.
    const url = URL.createObjectURL(file), cut = await cutout(url, cutTitle).catch(() => null); URL.revokeObjectURL(url);
    const a = await api.upload(sid, cut ? new File([cut], `${series.name} title.png`, { type: 'image/png' }) : file);
    saveSeries((s) => (s.id === sid ? { data: { titleArt: addTitle(s.data.titleArt, { asset: a.id, of: s.name }) } } : {}));
  });
  return { busy, draw, add, art: series && titleOf(series) };
}

export function TitleStudio() {
  const { series, saveSeries, toast } = useStudio(), { cancel } = useJobs(), can = useConnected('image'), { busy, draw, add, art } = useTitleArt(), [, go] = useAsync();
  const [price, setPrice] = useState(null), file = useRef(), t = series.data.titleArt || {}, takes = titleTakes(series.data), set = (titleArt) => saveSeries({ data: { titleArt } });
  useEffect(() => { if (can) api.get('/title-price').then((r) => setPrice(r.each ?? null)).catch(() => {}); }, [can]);
  const copy = () => go(async () => { await navigator.clipboard.writeText(titleJob(series, { notes: t.notes }).prompt); toast('Prompt copied', 'ok'); });
  return <section className="tart">
    <h2>Title art</h2>
    <div className="tart-in">
      <div className="tart-pic">{art ? <img src={assetUrl(art)} alt={series.name} draggable={false} /> : <b>{series.name}</b>}
        {busy && <div className="tart-busy" role="status"><b>{busy.state === 'queued' ? 'Waiting' : 'Drawing your title'}</b><JobBar job={busy} /><button className="btn sm" onClick={() => cancel(busy.id)}><X size={14} />Stop</button></div>}</div>
      <div className="tart-t">
        <div><label className="f">Lettering</label><AutoText className="ta" value={t.notes || ''} onChange={(notes) => set({ ...t, notes })} placeholder="Cracked glass, dripping ink" aria-label="Lettering" /></div>
        <div className="row wrap">
          {can && <button className={'btn' + (art ? '' : ' pri')} disabled={!!busy} onClick={draw}><Wand2 size={15} />{art ? 'Redraw' : 'Draw title'}{price ? <small>${price.toFixed(price < 0.1 ? 3 : 2)}</small> : null}</button>}
          <button className={'btn' + (can || art ? '' : ' pri')} onClick={copy}><Copy size={15} />Copy prompt</button>
          <button className="btn" onClick={() => file.current.click()}><Upload size={15} />Add picture</button>
          <input ref={file} type="file" hidden accept={READS.join()} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) add(f); }} />
        </div>
        {takes.length > 0 && <div className="tart-takes" role="group" aria-label="Titles">{takes.map((x, i) => <span key={x.asset} className={x.asset === art ? 'on' : ''}>
          <button aria-label={`Title ${takes.length - i}`} aria-pressed={x.asset === art} onClick={() => set({ ...pickTitle(t, x.asset), takes: takes.map((y) => (y === x ? { ...y, of: series.name } : y)) })}><img src={assetUrl(x.asset)} alt="" draggable={false} /></button>
          <button className="tart-x" title="Remove" aria-label={`Remove title ${takes.length - i}`} onClick={() => set(dropTitle(t, x.asset))}><Trash2 size={12} /></button></span>)}</div>}
      </div>
    </div>
  </section>;
}
