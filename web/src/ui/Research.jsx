// Filling records in from the web, and the emblem slot that can be drawn, uploaded or found online.
import { useRef, useState } from 'react';
import { Globe, Sparkles, Upload, X } from 'lucide-react';
import { TYPES, fieldsOf, isEmpty } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { api, assetUrl } from '../lib/api.js';
import { cutout } from '../lib/sheet.js';
import { copyPrompt } from '../lib/copyprompt.js';
import { Lightbox, Modal, Spinner, useAsync } from './kit.jsx';
import { JobBar } from './Tasks.jsx';

const hasEmblem = (type) => fieldsOf(type).some((f) => f.emblem);
// How much of a record is still blank, 0..1.
const blank = (e) => { const f = fieldsOf(e.type).filter((x) => !x.manual && !['images', 'unlock'].includes(x.t)); return f.filter((x) => isEmpty(e.data[x.k])).length / f.length; };
const thin = (e) => blank(e) > 0.4 || (hasEmblem(e.type) && isEmpty(e.data.crest));

export function ResearchDialog({ list, one, onClose }) {
  const { sid, saved } = useStudio();
  const [on, setOn] = useState(() => new Set((one ? list : list.filter(thin)).map((e) => e.id)));
  const emblems = hasEmblem(list[0].type);
  const [what, setWhat] = useState({ facts: true, emblem: emblems });
  const [replace, setReplace] = useState(false);
  const [where, setWhere] = useState(() => localStorage.getItem(`ink.where.${sid}`) || '');
  const [instruction, setInstruction] = useState('');
  const [busy, run] = useAsync();
  const flip = (id) => setOn((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const picked = Object.keys(what).filter((k) => what[k]);
  const go = () => run(async () => {
    localStorage.setItem(`ink.where.${sid}`, where.trim());
    const ids = list.filter((e) => on.has(e.id)).map((e) => e.id);
    for (const id of ids) await saved(id);
    await api.post(`/series/${sid}/jobs`, { kind: 'research', args: { ids, what: picked, replace, where: where.trim(), instruction: instruction.trim() } });
    onClose();
  });
  return (
    <Modal title={one ? `Research ${list[0].name}` : `Research ${TYPES[list[0].type].plural.toLowerCase()}`} icon={<Globe size={18} />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !on.size || !picked.length} onClick={go}>{busy ? <Spinner /> : <Globe size={15} />}{one ? 'Research' : `Research ${on.size}`}</button></>}>
      <div className="col">
        {!one && <div>
          <div className="row"><label className="f">Entries</label><span className="sp" /><button className="btn ghost sm" onClick={() => setOn(on.size === list.length ? new Set() : new Set(list.map((e) => e.id)))}>{on.size === list.length ? 'Clear' : 'Select all'}</button></div>
          <div className="row wrap rs-list">{list.map((e) => <button type="button" key={e.id} aria-pressed={on.has(e.id)} className={'chip click' + (on.has(e.id) ? ' acc' : '')} onClick={() => flip(e.id)}>{e.name}</button>)}</div>
        </div>}
        <div className="nc-row two">
          {emblems && <div><label className="f">Find</label><div className="row" style={{ gap: 16, minHeight: 36 }}>{[['facts', 'Facts and colors'], ['emblem', 'Emblem']].map(([k, l]) => <label key={k} className="row small" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={what[k]} onChange={(e) => setWhat({ ...what, [k]: e.target.checked })} />{l}</label>)}</div></div>}
          <div><label className="f">What's already there</label><div className="seg"><button className={replace ? '' : 'on'} onClick={() => setReplace(false)}>Keep</button><button className={replace ? 'on' : ''} onClick={() => setReplace(true)}>Correct</button></div></div>
        </div>
        <div><label className="f">Where to look</label><input className="inp" value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Anywhere, or naruto.fandom.com" /></div>
        <div><label className="f">Direction</label><input className="inp" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Optional" /></div>
      </div>
    </Modal>
  );
}

export function ResearchButton({ list, one, sm }) {
  const [open, setOpen] = useState(false);
  const jobs = useJobs(), { sid } = useStudio(), ai = useConnected('text');
  if (!ai || !list.length) return null;
  const live = one && jobs.find('research', list[0].id);
  if (live) return <span className="row"><JobBar job={live} /><button className="btn ghost sm" onClick={() => jobs.cancel(live.id)}>Stop</button></span>;
  return <><button className={'btn' + (sm ? ' sm' : '')} onClick={() => setOpen(true)}><Globe size={sm ? 14 : 16} />Research</button>{open && <ResearchDialog key={sid} list={list} one={one} onClose={() => setOpen(false)} />}</>;
}

// Research running over several records at once.
export function ResearchBars() {
  const jobs = useJobs(), { sid } = useStudio();
  return Object.values(jobs.jobs).filter((j) => j.kind === 'research' && j.sid === sid && !j.target && LIVE(j)).map((j) => (
    <div key={j.id} className="todo-bar"><Spinner /><span className="dim small">Researching{j.note ? ` · ${j.note}` : ''}</span><JobBar job={j} /><button className="btn ghost sm" onClick={() => jobs.cancel(j.id)}>Stop</button></div>
  ));
}

export function Crest({ value, onChange, entity }) {
  const { sid, toast, refresh, saved, discard } = useStudio();
  const jobs = useJobs(), canGen = useConnected('image'), canRead = useConnected('text');
  const [ask, setAsk] = useState(null), [zoom, setZoom] = useState(null), [drag, setDrag] = useState(false), [busy, setBusy] = useState(false);
  const file = useRef();
  const pic = value?.find((x) => x?.asset)?.asset;
  const live = jobs.find('image', entity.id, { slot: 'Emblem' }) || jobs.find('research', entity.id);
  const take = async (fl) => {
    if (!fl?.type.startsWith('image/')) return;
    const url = URL.createObjectURL(fl);
    try {
      const cut = await cutout(url).catch(() => null);
      onChange([{ asset: (await api.upload(sid, cut ? new File([cut], `${entity.name} emblem.png`, { type: 'image/png' }) : fl)).id }]);
    } catch (e) { toast(e.message, 'error'); } finally { URL.revokeObjectURL(url); }
  };
  const draw = async () => {
    const body = { id: entity.id, slot: 'Emblem', notes: ask.trim() || undefined };
    setAsk(null); setBusy(true);
    try {
      await saved(entity.id);
      if (!canGen) toast(await copyPrompt(sid, body, entity.data, []));
      else { await jobs.run('image', body); await refresh(entity.id); }
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const find = async () => { try { await saved(entity.id); await api.post(`/series/${sid}/jobs`, { kind: 'research', args: { ids: [entity.id], what: ['emblem'], replace: true, where: localStorage.getItem(`ink.where.${sid}`) || '' } }); } catch (e) { toast(e.message, 'error'); } };
  return (
    <div className={'crest-ed' + (drag ? ' drag' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]); }}>
      <div className="crest-pic checker">{pic ? <img src={assetUrl(pic)} alt={`${entity.name} emblem`} onClick={() => setZoom(assetUrl(pic))} /> : <span className="mute small">No emblem</span>}{(live || busy) && <div className="busy col"><Spinner />{live && <JobBar job={live} style={{ width: '70%' }} />}</div>}</div>
      <div className="col">
        <button type="button" className="btn sm" onClick={() => file.current.click()}><Upload size={14} />Upload</button>
        {canRead && <button type="button" className="btn sm" disabled={!!live || busy} onClick={find}><Globe size={14} />Find online</button>}
        <button type="button" className="btn sm ai-btn" disabled={!!live || busy} onClick={() => setAsk('')}><Sparkles size={14} />{pic ? 'Redraw' : 'Generate'}</button>
        {pic && <button type="button" className="btn sm ghost" onClick={() => discard(value, 'emblem', () => onChange([]))}><X size={14} />Remove</button>}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} />
      {ask !== null && <Modal title={`${entity.name} emblem`} icon={<Sparkles size={16} />} onClose={() => setAsk(null)} footer={<><button className="btn ghost" onClick={() => setAsk(null)}>Cancel</button><button className="btn pri" onClick={draw}><Sparkles size={14} />{canGen ? 'Generate' : 'Copy prompt'}</button></>}>
        <label className="dim small" style={{ display: 'block', marginBottom: 6 }}>Design instructions (optional)</label>
        <textarea className="ta" autoFocus rows={3} style={{ width: '100%' }} placeholder="Motif, shape, colors" value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) draw(); }} />
      </Modal>}
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </div>
  );
}
