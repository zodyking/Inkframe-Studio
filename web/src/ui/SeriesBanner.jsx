// The series at the top of its Story pages: its logo, its cast, and the place to draw the logo.
import { useState } from 'react';
import { Pencil, Wand2, X } from 'lucide-react';
import { titleOf } from '@shared/title.js';
import { assetUrl } from '../lib/api.js';
import { useJobs } from '../lib/jobs.jsx';
import { useConnected, useStudio } from '../lib/store.jsx';
import { Mark, Troupe, hue } from '../views/Library.jsx';
import { castArt } from './Flow.jsx';
import { JobBar } from './Tasks.jsx';
import { TitleModal, useTitleArt, useTitlePrice } from './TitleArt.jsx';

export default function SeriesBanner() {
  const { series, byType } = useStudio(), { cancel } = useJobs(), can = useConnected('image'), { busy, draw } = useTitleArt(), [open, setOpen] = useState(false);
  const art = titleOf(series), cast = castArt(byType.character, 5), price = useTitlePrice(can && !art);
  return <section className={`sbn c${hue(series.id)}`} aria-label={series.name}>
    <div className="rays" />
    <div className="sbn-art">{cast.length ? <Troupe ids={cast} /> : <Mark />}</div>
    <div className="sbn-t">
      {art ? <button className="sbn-logo" title="Edit logo" onClick={() => setOpen(true)}><img key={art} src={assetUrl(art)} alt={series.name} draggable={false} /></button> : <b className={series.name.length > 22 ? 'long' : ''}>{series.name}</b>}
      {busy ? <div className="sbn-busy" role="status"><b>{busy.state === 'queued' ? 'Waiting' : 'Drawing your logo'}</b><JobBar job={busy} /><button className="btn sm icon" aria-label="Stop" title="Stop" onClick={() => cancel(busy.id)}><X size={14} /></button></div>
        : !art && <div className="row wrap">{can ? <button className="btn dark" onClick={draw}><Wand2 size={15} />Draw title logo{price && <small>{price}</small>}</button> : null}<button className={'btn' + (can ? ' sbn-more' : ' dark')} onClick={() => setOpen(true)}>{can ? 'Options' : 'Add title logo'}</button></div>}
    </div>
    {art && !busy && <button className="btn sm sbn-edit" onClick={() => setOpen(true)}><Pencil size={14} />Edit logo</button>}
    {open && <TitleModal onClose={() => setOpen(false)} />}
  </section>;
}
