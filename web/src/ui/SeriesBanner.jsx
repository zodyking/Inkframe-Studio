// The series at the top of its Story pages: its cover and logo, and the place to draw them.
import { useState } from 'react';
import { Pencil, Wand2, X } from 'lucide-react';
import { coverOf } from '@shared/cover.js';
import { titleOf } from '@shared/title.js';
import { assetUrl } from '../lib/api.js';
import { useJobs } from '../lib/jobs.jsx';
import { useConnected, useStudio } from '../lib/store.jsx';
import { Mark, Troupe, hue } from '../views/Library.jsx';
import { castArt } from './Flow.jsx';
import { JobBar } from './Tasks.jsx';
import { CoverScene, SeriesArt, useCover, useTitleArt, useTitlePrice } from './TitleArt.jsx';

export default function SeriesBanner() {
  const { series, byType } = useStudio(), { cancel } = useJobs(), can = useConnected('image'), title = useTitleArt(), cover = useCover(), [open, setOpen] = useState('');
  const art = titleOf(series), pic = coverOf(series), cast = castArt(byType.character, 5), busy = cover.busy || title.busy, price = useTitlePrice(can && !pic, 'cover');
  const stand = (n) => (cast.length ? <Troupe ids={cast.slice(0, n)} /> : <Mark />);
  return <section className={`sbn c${hue(series.id)}${pic ? ' drawn' : ''}`} aria-label={series.name}>
    {pic ? <CoverScene id={pic.asset} /> : <><div className="rays" /><div className="sbn-art">{stand(5)}</div></>}
    <div className="sbn-t">
      {art ? <button className="sbn-logo" title="Edit logo" onClick={() => setOpen('logo')}><img key={art} src={assetUrl(art)} alt={series.name} draggable={false} /></button> : <b className={series.name.length > 22 ? 'long' : ''}>{series.name}</b>}
      {busy ? <div className="sbn-busy" role="status"><b>{busy.state === 'queued' ? 'Waiting' : busy.kind === 'cover' ? 'Drawing your cover' : 'Drawing your logo'}</b><JobBar job={busy} /><button className="btn sm icon" aria-label="Stop" title="Stop" onClick={() => cancel(busy.id)}><X size={14} /></button></div>
        : !pic && <div className="row wrap">{can ? <button className="btn dark" onClick={() => cover.draw(true)}><Wand2 size={15} />{art ? 'Draw cover' : 'Draw cover and logo'}{art && price && <small>{price}</small>}</button> : null}<button className={'btn' + (can ? ' sbn-more' : ' dark')} onClick={() => setOpen('cover')}>{can ? 'Options' : 'Add cover'}</button></div>}
    </div>
    {pic && !busy && <button className="btn sm sbn-edit" onClick={() => setOpen('cover')}><Pencil size={14} />Edit cover</button>}
    {open && <SeriesArt tab={open} color={hue(series.id)} art={stand(3)} onClose={() => setOpen('')} />}
  </section>;
}
