// Asking the user what someone wears: a picture list of the outfits their clan, nation or rank already has.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Shirt, User, X } from 'lucide-react';
import { offersFor, outfitGroups, givenTo, undecided, uniformPic, dressAs, passOffers, rankName, ON_DUTY } from '@shared/uniforms.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { api, assetUrl } from '../lib/api.js';
import { Modal } from '../ui/kit.jsx';
import { portraitOf } from './Record.jsx';

const tones = (u) => (u.data.palette || []).map((c) => c.hex).filter(Boolean).slice(0, 5);

function Tile({ on, badge, pic, colors, icon, name, note, onClick }) {
  return (
    <button type="button" className={'fit' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>
      <span className="fit-pic checker">{pic ? <img src={assetUrl(pic)} alt="" loading="lazy" /> : colors?.length ? <span className="fit-tones">{colors.map((h, i) => <i key={i} style={{ background: h }} />)}</span> : icon}{on && <span className="fit-on"><Check size={13} /></span>}</span>
      <b>{name}</b><small>{badge || note}</small>
    </button>
  );
}

// value: uniform ids in the order picked, the first is worn by default. [] is their own outfit; null is no answer yet.
export function OutfitPick({ groups, value, onChange, people = [] }) {
  const { ents } = useStudio();
  const flip = (id) => { const v = value || []; onChange(v.includes(id) ? v.filter((x) => x !== id) : [...v, id]); };
  const mine = people.length === 1 && people[0].data.outfits?.find((o) => o.name);
  return (
    <div className="fits">
      {(groups.length ? groups : [{ key: 'own', items: [] }]).map((x, i) => <div key={x.key}>{x.name && <div className="fit-h">{x.name}</div>}<div className="fit-row">{!i && <Tile on={value?.length === 0} pic={mine && mine.image?.find((x) => x?.asset)?.asset} icon={<User size={30} className="mute" />} name="Own outfit" note={mine ? mine.name : 'Made for them'} onClick={() => onChange([])} />}{x.items.map((u) => (
        <Tile key={u.id} on={value?.includes(u.id)} badge={value?.length > 1 && value[0] === u.id ? 'By default' : ''} pic={uniformPic(u)} colors={tones(u)} icon={<Shirt size={30} className="mute" />} name={u.name}
          note={[(u.data.ranks || []).map((r) => rankName(r, ents)).join(', '), u.data.occasion || ON_DUTY].filter(Boolean).join(' · ')} onClick={() => flip(u.id)} />))}</div></div>)}
    </div>
  );
}

// One question for one person or a whole group.
export function DressModal({ people, onClose }) {
  const { ents, sid, update, saved, toast } = useStudio();
  const jobs = useJobs();
  const [who, setWho] = useState(() => new Set(people.map((c) => c.id)));
  const [value, setValue] = useState(() => { if (people.length > 1) return null; const c = people[0], has = givenTo(c, ents).map((u) => u.id); return c.data.dress === 'own' ? [] : has.length ? has : null; });
  const list = people.filter((c) => who.has(c.id));
  const groups = useMemo(() => outfitGroups(people, ents), [people, ents]);
  const go = async () => {
    const shown = groups.flatMap((x) => x.items.map((u) => u.id));
    for (const c of list) update(c.id, (cur) => ({ ...cur, data: dressAs(cur, value, ents, shown) }));
    onClose();
    // The AI left these people undressed and undrawn until now.
    const held = list.filter((c) => c.data.outfitAsk).map((c) => c.id);
    if (!held.length) return;
    try { for (const id of held) await saved(id); await api.post(`/series/${sid}/jobs`, { kind: 'dress', args: { ids: held, uniforms: value } }); } catch (e) { toast(e.message, 'error'); }
  };
  const flip = (id) => setWho((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Modal wide title={people.length > 1 ? 'Choose their outfit' : `What does ${people[0].name} wear?`} icon={<Shirt size={18} />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Not now</button><button className="btn pri" disabled={!value || !list.length} onClick={go}><Check size={15} />{value?.length === 0 ? 'Own outfit' : 'Wear'}</button></>}>
      {people.length > 1 && <div className="fit-who">{people.map((c) => { const p = portraitOf(c); return <button key={c.id} type="button" className={'chip click' + (who.has(c.id) ? ' acc' : '')} aria-pressed={who.has(c.id)} onClick={() => flip(c.id)}>{p && <img src={assetUrl(p)} alt="" />}{c.name}</button>; })}</div>}
      <OutfitPick groups={groups} value={value} onChange={setValue} people={people} />
    </Modal>
  );
}

const Thumbs = ({ list }) => <span className="offer-pics">{list.slice(0, 5).map((u) => { const p = uniformPic(u); return <span key={u.id} className="checker" title={u.name}>{p ? <img src={assetUrl(p)} alt="" /> : <Shirt size={18} className="mute" />}</span>; })}</span>;

// On a character: outfits of their groups nobody has answered for yet. Opens by itself when they join a group while the page is open.
export function OutfitOffer({ e }) {
  const { ents, update } = useStudio();
  const offers = offersFor(e, ents), ids = offers.map((u) => u.id).join();
  const [open, setOpen] = useState(false);
  const seen = useRef(ids);
  useEffect(() => {
    const before = new Set(seen.current.split(',')), fresh = ids.split(',').some((x) => x && !before.has(x));
    seen.current = ids;
    // An affiliation menu may still be open: a press outside closes it.
    if (fresh) { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); setOpen(true); }
  }, [ids]);
  if (open) return <DressModal people={[e]} onClose={() => setOpen(false)} />;
  if (!offers.length) return null;
  return (
    <div className="todo-bar offer"><Thumbs list={offers} /><span className="small sp">{offers.length === 1 ? `${e.name} can wear ${offers[0].name}` : `${e.name} can wear ${offers.length} uniforms`}</span>
      <button className="btn sm pri" onClick={() => setOpen(true)}>Choose outfit</button>
      {!undecided(e, ents) && <button className="btn ghost sm icon" aria-label="Dismiss" onClick={() => update(e.id, (cur) => ({ ...cur, data: passOffers(cur, ents) }))}><X size={14} /></button>}</div>
  );
}

// On the Characters page: people made together get one question together.
export function WaitingBars({ chars }) {
  const { ents, sid } = useStudio();
  const jobs = useJobs();
  const [open, setOpen] = useState(null);
  const by = {};
  for (const c of chars) if (c.data.outfitAsk && undecided(c, ents)) (by[c.data.outfitAsk.batch] ||= []).push(c);
  const busy = Object.values(jobs.jobs).some((j) => j.kind === 'cast' && j.sid === sid && LIVE(j));
  if (busy) return null;
  return <>{Object.entries(by).map(([k, list]) => (
    <div key={k} className="todo-bar offer"><Thumbs list={outfitGroups(list, ents).flatMap((x) => x.items)} /><span className="small sp">{list.length === 1 ? `${list[0].name} needs an outfit` : `${list.length} new characters need an outfit`}</span><button className="btn sm pri" onClick={() => setOpen(list)}>Choose outfit</button></div>
  ))}{open && <DressModal people={open} onClose={() => setOpen(null)} />}</>;
}
