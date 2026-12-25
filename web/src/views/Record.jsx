import { useEffect, useMemo, useRef, useState } from 'react';
import { ResearchButton } from '../ui/Research.jsx';
import { crestOf } from '@shared/emblem.js';
import { BookOpenText, PencilLine, Sparkles, History, Trash2, MoreHorizontal, Eye, FileDown, Lock } from 'lucide-react';
import { CORE_PARTS, lockedOf, missingParts, partLabel } from '@shared/palette.js';
import { TYPES, fieldsOf, isEmpty, revealed, isId } from '@shared/schema.js';
import { awake, paramsWith } from '@shared/gifts.js';
import { relationText } from '@shared/relations.js';
import { ParamsTab } from './Params.jsx';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { guarded, useEditLock } from '../lib/guard.jsx';
import { Field } from '../ui/fields.jsx';
import { DraftSlot } from '../ui/Draft.jsx';
import { Modal, Menu, useMenu, useAsync, Spinner, Confirm, Lightbox } from '../ui/kit.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { viewFor } from '../ui/fields.jsx';
import { NameGen, Say } from '../ui/names.jsx';
import { GroupUniforms, Roster, Standing, Wardrobe, Wearers, UniformsWiki } from './Uniforms.jsx';
import { OutfitOffer } from './Dress.jsx';
import { GroupTraits, MemberTraits } from './Traits.jsx';
import { traitsFor, traitState } from '@shared/kin.js';
import { dutyUniform, undecided, ranksOf, rankName, uniformsOfGroup } from '@shared/uniforms.js';
import { GearTab, GearWiki, Wielders, gearOf } from './Gear.jsx';
import { PrintSheet } from './PrintSheet.jsx';
import { printBook } from '../lib/book.js';
import { LifeTab, lifeRows, useLife } from './Life.jsx';
import { StatChart, StatRanking, StatsTab, hasStats } from './Stats.jsx';
import { scaleOf, shown as onScale, statList, statsFor } from '@shared/stats.js';
import { GiftHolders, GiftParams, GroupGifts, MemberGifts, WikiGifts } from './Gifts.jsx';
import { peopleOf } from '@shared/casting.js';
import { useJobs } from '../lib/jobs.jsx';
import { useReadable } from '../lib/readable.js';
import { JobBar } from '../ui/Tasks.jsx';
import { autoRelations } from '@shared/bonds.js';
import { WikiAuto, WikiRelations, relationsOf } from '../ui/Relations.jsx';
import { gist, inOrder } from '@shared/story.js';
import { missingSections, nameTaken } from '@shared/profile.js';
import { RecordChecks } from './Checks.jsx';
import { hasArt } from '@shared/charprompt.js';

export function portraitOf(e) {
  const d = e?.data || {};
  const views = (d.views || []).filter((x) => x.slot !== 'Sheet');
  if (crestOf(e)) return crestOf(e);
  const v = views.find((x) => x.slot === 'Close-up' || x.slot === 'Face') || views.find((x) => x.slot === 'Front') || views[0] || d.images?.[0];
  return v?.asset;
}

const PLACES = ['', 'Continent', 'Nation', 'Region', 'Province', 'City', 'Town', 'Village', 'Realm'];

export default function Record({ id }) {
  const { ents, update, rename, setField, remove, nav, route } = useStudio();
  const e = ents[id];
  const lock = useEditLock();
  const [mode, setMode] = useState(() => (lock.now() ? 'wiki' : route.sub ? 'edit' : localStorage.getItem('ink.mode') || 'wiki'));
  const [tab, setTab] = useState(route.sub || 'core');
  // A link to a tab of the page already open.
  useEffect(() => { if (route.sub) lock.open(e?.name).then((ok) => { if (ok) { setMode('edit'); setTab(route.sub); } }); }, [route.sub]);
  useEffect(() => { if (lock.known && !lock.on && localStorage.getItem('ink.mode') === 'edit') setMode('edit'); }, [lock.known]);
  // Left alone long enough, the page goes back to reading.
  useEffect(() => (mode === 'edit' ? lock.watch(() => setMode('wiki')) : undefined), [mode, lock.on]);
  const [hist, setHist] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState(null); // character name being typed
  const more = useMenu(), form = useReadable(e?.name);
  if (!e) return <div className="empty"><h3>Not found</h3><p>This record was deleted.</p></div>;
  const T = TYPES[e.type];
  const setMode2 = (m) => { setMode(m); localStorage.setItem('ink.mode', m); };
  const edit = async (t) => { if (mode !== 'edit' && !await lock.open(e.name)) return; setMode2('edit'); if (t) setTab(t); };
  const shut = lock.on && mode === 'wiki'; // nothing on the page can be changed until Edit is unlocked
  // Places big enough to have a people of their own get tabs for their traits and uniforms.
  const big = PLACES.includes(e.data.kind || '');
  const tabs = e.type !== 'location' ? T.sections : [...T.sections.filter((s) => s.id !== 'traits' || big || e.data.sharedTraits?.length || e.data.gifts?.length), ...(big || uniformsOfGroup(id, ents).length ? [{ id: 'uniforms', label: 'Uniforms', fields: [] }] : [])];
  const sec = tabs.find((s) => s.id === tab) || T.sections[0];
  const pic = portraitOf(e);

  return (
    <div className="page">
      <div className="rec-h">
        {mode !== 'wiki' && <div className={'portrait' + (crestOf(e) ? ' crested' : '')} onClick={() => edit(T.sections.find((s) => s.fields.some((f) => f.t === 'images'))?.id || 'core')}>
          {pic ? <img src={assetUrl(pic)} alt="" /> : <TypeIcon type={e.type} size={36} className="mute" />}
        </div>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="epi">{[e.data.epithet, e.data.topic || e.data.kind || e.data.role || T.label].filter(Boolean).join(' · ')}</div>
          <div className="name-wrap">
            {shut ? <h1 className="name">{e.name}</h1> : e.type === 'character' ? <CharacterName key={id} e={e} onDraft={setDraft} /> : <input className="name" value={e.name} onChange={(ev) => update(id, { name: ev.target.value })} aria-label="Name" />}
            {!shut && e.type === 'character' && <NameGen id={id} onPick={(n) => rename(id, n)} />}
          </div>
          {e.type === 'character' && nameTaken(draft ?? e.name, Object.values(ents).filter((x) => x.type === 'character'), id) && <div className="small warn-t">Another character has this name</div>}
          {e.type === 'character' && mode === 'wiki' && <Say e={e} />}
        </div>
        {!shut && <ResearchButton list={[e]} one />}
        <div className="seg">
          <button className={mode === 'wiki' ? 'on' : ''} onClick={() => setMode2('wiki')}><BookOpenText size={15} />Wiki</button>
          <button className={mode === 'edit' ? 'on' : ''} onClick={() => edit()}>{shut ? <Lock size={15} /> : <PencilLine size={15} />}Edit</button>
        </div>
        <button className="btn icon ghost" onClick={more.open} aria-label="More"><MoreHorizontal size={18} /></button>
        {more.anchor && <Menu anchor={more.anchor} onClose={more.close}>
          <button onClick={() => { more.close(); setHist(true); }}><History size={15} />Version history</button>
          <button onClick={() => { more.close(); setConfirm(true); }}><Trash2 size={15} />Delete</button>
        </Menu>}
      </div>

      {!shut && e.type === 'character' && <OutfitOffer key={id} e={e} />}
      {!shut && <RecordChecks e={e} />}
      {mode === 'wiki' ? <Wiki e={e} onEdit={edit} /> : (
        <>
          {e.type === 'character' && <StillBlank e={e} onOpen={setTab} />}
          <div className="tabs">{tabs.map((s) => <button key={s.id} className={s.id === sec.id ? 'on' : ''} onClick={() => setTab(s.id)}>{s.tab || s.label}{countOf(e, s, ents)}</button>)}</div>
          {sec.id !== 'uniforms' && <div className="sec" data-form="" ref={form}>
            <div className="sec-h"><h3>{sec.id === 'traits' ? 'Special abilities' : sec.label}</h3><span className="sp" /><AiFill e={e} sec={sec} /></div>
            {e.type === 'character' && sec.id === 'gear' ? <GearTab e={e} /> : sec.id === 'life' ? <LifeTab key={id} e={e} /> : sec.id === 'stats' ? <StatsTab key={id} e={e} /> : sec.id === 'traits' ? <><GroupGifts e={e} /><div className="sec-h" style={{ marginTop: 28 }}><h3>Looks they share</h3></div><GroupTraits e={e} /></> : <div className={sec.fields.length === 1 || sec.id === 'outfits' ? '' : 'grid2'}>
              {sec.id === 'outfits' && <Wardrobe e={e} />}
              {e.type === 'character' && sec.id === 'look' && <MemberTraits e={e} />}
              {e.type === 'character' && sec.id === 'abilities' && <MemberGifts e={e} />}
              {sec.fields.filter((f) => f.k !== 'wearStyle' && !(f.k === 'gifts' && e.type === 'character')).map((f) => (
                <div key={f.k} style={f.t === 'long' || f.t === 'list' || f.t === 'images' || f.t === 'colors' ? { gridColumn: '1/-1' } : null}>
                  <Field f={f} value={e.data[f.k]} onChange={(v) => setField(id, f.k, v)} entity={e} />
                </div>
              ))}
              {e.type === 'power' && sec.id === 'rules' && <GiftParams p={e} />}
            </div>}
          </div>}
          {(sec.id === 'uniforms' || (e.type === 'faction' && sec.id === 'ranks')) && <GroupUniforms e={e} />}
          {e.type === 'faction' && sec.id === 'ranks' && <Roster e={e} />}
          {e.type === 'uniform' && sec.id === 'core' && <Wearers e={e} />}
          {e.type === 'character' && sec.id === 'core' && <Standing e={e} />}
          {e.type === 'character' && sec.id === 'core' && <ParamsTab e={e} />}
        </>
      )}
      {hist && <HistoryModal e={e} onClose={() => setHist(false)} />}
      {confirm && <Confirm title={`Delete ${e.name}?`} body="Its pictures and old versions go too. This can't be undone." onOk={async () => { if (await remove(id, 'sure')) nav(viewFor(e.type)); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}

// The name is applied once it is finished, not letter by letter, so every mention changes in one go.
function CharacterName({ e, onDraft }) {
  const { rename } = useStudio();
  const [v, setV] = useState(null);
  const now = useRef(); now.current = { v, name: e.name };
  const set = (x) => { now.current.v = x; setV(x); onDraft(x); };
  const commit = () => { const { v, name } = now.current; if (v == null) return; set(null); if (v.trim() && v.trim() !== name) rename(e.id, v.trim()); };
  const leave = useRef(); leave.current = commit;
  useEffect(() => {
    const f = () => leave.current();
    addEventListener('pagehide', f);
    return () => { removeEventListener('pagehide', f); f(); };
  }, []);
  return <input className="name" value={v ?? e.name} onChange={(ev) => set(ev.target.value)} onBlur={commit} aria-label="Name"
    onKeyDown={(ev) => { if (ev.nativeEvent.isComposing) return; if (ev.key === 'Enter') ev.currentTarget.blur(); if (ev.key === 'Escape') { set(null); ev.currentTarget.blur(); } }} />;
}

const countOf = (e, s, ents) => {
  const n = s.id === 'bonds' ? relationsOf(e, ents).length : s.id === 'gear' && e.type === 'character' ? gearOf(e, ents).length : s.id === 'traits' ? (e.data.gifts || []).length + (e.data.sharedTraits || []).length : s.fields.filter((f) => !f.manual).length === 1 && s.fields[0]?.t === 'list' ? (e.data[s.fields[0].k] || []).length : 0;
  return n ? <span className="mute" style={{ marginLeft: 6 }}>{n}</span> : null;
};

// What this character still lacks, each a shortcut to its tab, with one button to have it written.
function StillBlank({ e, onOpen }) {
  const { byType, ents } = useStudio();
  const jobs = useJobs();
  const ai = useConnected('text');
  const [, run] = useAsync();
  const live = jobs.find('profile', e.id);
  const missing = missingSections(e, { alone: (byType.character || []).length < 2, dressed: !!dutyUniform(e, ents) || undecided(e, ents) });
  if (live) return <div className="todo-bar"><Spinner /><span className="dim small">{live.note === 'Character sheet' ? 'Drawing the character sheet' : `Writing ${(live.note || 'profile').toLowerCase()}`}</span><JobBar job={live} /><button className="btn ghost sm" onClick={() => jobs.cancel(live.id)}>Stop</button></div>;
  const undrawn = !hasArt(e);
  // Why the automatic sheet isn't finished, until its views are in place.
  const note = !(e.data.views || []).some((v) => v.slot === 'Back' && v.asset) && jobs.sheetNotes[e.id];
  if (!missing.length && !undrawn && !note) return null;
  return (
    <div className="todo-bar"><span className="dim small">Unfinished</span>
      {missing.map((id) => <button key={id} className="chip click" onClick={() => onOpen(id)}>{TYPES.character.sections.find((s) => s.id === id).label}</button>)}
      {undrawn && <button className="chip click" onClick={() => onOpen('look')}>Character sheet</button>}
      {note && <button className="small warn-t link-t" onClick={() => onOpen('look')}>Character sheet: {note}</button>}
      {ai && missing.length > 0 && <button className="btn sm ai-btn" onClick={() => run(() => api.post(`/series/${e.seriesId}/jobs`, { kind: 'profile', args: { id: e.id, concept: e.data.concept || '' } }))}><Sparkles size={14} />Fill blanks</button>}
    </div>
  );
}

function AiFill({ e, sec }) {
  const { byType, ents } = useStudio();
  const { drafts, ask } = useJobs();
  const on = useConnected('text');
  // The timeline is read from the story, so there has to be one.
  const told = sec.id !== 'life' || [...(byType.chapter || []), ...(byType.episode || [])].some((u) => gist(u));
  if (!on || !told || (sec.id === 'stats' && !statsFor(e, ents).length) || sec.fields.every((f) => f.t === 'images')) return null;
  const job = drafts.findLast((j) => j.kind === 'draft' && j.args.id === e.id && j.args.kind === 'section' && !j.args.only && j.args.section.split('+').includes(sec.id));
  return <DraftSlot sm job={job} slot={`sec:${e.id}:${sec.id}`}><button className="btn sm ai-btn" onClick={() => ask({ kind: 'draft', args: { id: e.id, kind: 'section', section: sec.id } })}><Sparkles size={14} />{sec.id === 'life' ? 'Find in the story' : sec.id === 'stats' ? 'Rate with AI' : 'Write with AI'}</button></DraftSlot>;
}

export function HistoryModal({ e, onClose }) {
  const { refresh } = useStudio();
  const [list, setList] = useState(null);
  const [busy, run] = useAsync();
  useEffect(() => { api.get(`/entities/${e.id}/history`).then(setList); }, [e.id]);
  const label = { user: 'Your edit', ai: 'Assistant edit', restore: 'Restored', rename: 'Character renamed', link: 'Relationship linked', import: 'Imported', delete: 'Deleted' };
  return (
    <Modal title="Version history" icon={<History size={18} />} onClose={onClose}>
      {!list ? <Spinner /> : !list.length ? <p className="dim">No earlier versions yet.</p> : list.map((h) => (
        <div key={h.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <div className="sp"><b>{label[h.source] || h.source}</b><div className="small mute">{new Date(h.at).toLocaleString()}</div></div>
          <button className="btn sm" disabled={busy} onClick={() => run(async () => { await guarded('restore', e.name || 'an earlier version', (way) => api.post(`/entities/${e.id}/restore/${h.id}`, {}, way)); await refresh(); onClose(); }, 'Restored')}>Restore</button>
        </div>
      ))}
    </Modal>
  );
}

// Shown when a record page fails to render: roll back to a saved version.
export function RecoverRecord({ id }) {
  const [open, setOpen] = useState(false);
  return <><button className="btn pri" onClick={() => setOpen(true)}><History size={14} />Restore a version</button>{open && <HistoryModal e={{ id }} onClose={() => setOpen(false)} />}</>;
}

// ---------------- Wiki ----------------
export function Linked({ text }) {
  const { ents, nav } = useStudio();
  const re = useMemo(() => {
    const names = Object.values(ents).filter((x) => x.name.length > 2 && TYPES[x.type]).flatMap((x) => [x.name, ...(x.data.aliases || [])]).sort((a, b) => b.length - a.length);
    return names.length ? new RegExp(`\\b(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'g') : null;
  }, [ents]);
  const lookup = useMemo(() => { const m = {}; for (const x of Object.values(ents)) { m[x.name] = x; for (const a of x.data.aliases || []) m[a] = x; } return m; }, [ents]);
  if (!text) return null;
  if (!re) return text;
  return String(text).split(re).map((part, i) => (i % 2 && lookup[part] ? <a key={i} className="wl" onClick={() => nav(viewFor(lookup[part].type), lookup[part].id)}>{part}</a> : part));
}

export function Ref({ id }) { const { ents, nav } = useStudio(); const x = ents[id]; return x ? <a className="wl" onClick={() => nav(viewFor(x.type), x.id)}>{x.name}</a> : !isId(id) && id ? <span>{id}</span> : null; }
export const Refs = ({ ids }) => (ids || []).map((id, i) => <span key={id}>{i ? ', ' : ''}<Ref id={id} /></span>);

function useAppearances(id, pt) {
  const { byType, ents } = useStudio();
  return useMemo(() => {
    const upto = (track, list) => inOrder(list).filter((c) => !pt || (pt.track === track && +c.data.number <= pt.at));
    if (ents[id]?.type === 'character') return { ch: upto('manga', (byType.chapter || []).filter((c) => peopleOf(c).has(id))), ep: upto('anime', (byType.episode || []).filter((c) => peopleOf(c).has(id))) };
    const has = (f) => (f.cast || []).some((c) => c.id === id) || (f.dialogue || []).some((d) => d.speaker === id) || f.location === id;
    const ch = (byType.chapter || []).filter((c) => (c.data.pages || []).some((p) => p.panels.some(has)));
    const ep = (byType.episode || []).filter((c) => (c.data.scenes || []).some((s) => s.location === id || s.shots.some(has)));
    return { ch: upto('manga', ch), ep: upto('anime', ep) };
  }, [byType, ents, id, pt?.track, pt?.at]);
}

// Short fields that sit in the side panel instead of the article.
const CHAR_INFO = ['aliases', 'role', 'species', 'gender', 'age', 'birthday', 'status', 'origin', 'affiliation', 'occupation', 'height'];
const SHORT = ['text', 'select', 'ref', 'refs', 'tags', 'num', 'stats'];
const infoKeys = (type) => new Set(fieldsOf(type).filter((f) => (type === 'character' ? CHAR_INFO.includes(f.k) : [...SHORT, 'colors'].includes(f.t) && !f.quote)).map((f) => f.k));

export function Value({ f, v }) {
  const { ents, series } = useStudio();
  if (isEmpty(v)) return null;
  if (f.ranks) return v.map((r) => rankName(r, ents)).join(', ');
  if (f.t === 'ref') return <Ref id={v} />;
  if (f.t === 'refs') return <Refs ids={v} />;
  if (f.t === 'tags') return v.join(', ');
  if (f.t === 'colors') return <Swatches list={v} />;
  if (f.t === 'stats') return statList(ents).filter((p) => v[p.id]).map((p) => `${p.name} +${onScale(v[p.id], scaleOf(series))}`).join(', ');
  if (f.t === 'select') return v;
  return <Linked text={f.measure ? f.measure(v) : String(v)} />;
}

const Swatches = ({ list, named }) => <span className="swatches">{list.map((c, i) => named && c.name
  ? <span key={i} className="chip sw-chip"><span className="swatch" style={{ background: c.hex }} />{c.name}</span>
  : <span key={i} title={c.name} className="sw" style={{ background: c.hex, width: 18, height: 18, borderRadius: 5 }} />)}</span>;

// Side panel rows for hair, eyes, skin and any other body color. A part with no locked color shows what is written.
export function lookRows(d) {
  const locked = lockedOf(d), loose = (d.palette || []).filter((c) => !c.part), open = missingParts(d);
  return [
    ...CORE_PARTS.map((p) => { const c = locked.find((x) => x.part === p); return c ? { label: partLabel(p), c } : open.includes(p) && d[p.toLowerCase()] ? { label: partLabel(p), text: d[p.toLowerCase()] } : null; }),
    ...locked.filter((c) => !CORE_PARTS.includes(c.part)).map((c) => ({ label: partLabel(c.part), c })),
    loose.length && { label: partLabel(''), loose },
  ].filter(Boolean);
}
export const LookColor = ({ r }) => (r.loose ? <Swatches list={r.loose} /> : r.c ? <span className="look-c"><i style={{ background: r.c.hex }} title={r.c.hex} />{r.c.name || r.c.hex}</span> : <Linked text={r.text} />);

const Quotes = ({ list }) => [].concat(list).filter(Boolean).map((c, i) => <div key={i} className="quote">“{c}”</div>);

export const unlockText = (u) => [u?.manga && `Ch. ${u.manga}`, u?.anime && `Ep. ${u.anime}`].filter(Boolean).join(' · ');

function Entries({ f, items, onPic }) {
  const solo = f.of.filter((s) => s.t !== 'unlock');
  if (solo.length === 1) return <ul className="bul cols">{items.map((it) => <li key={it.id}><Linked text={it[solo[0].k]} /></li>)}</ul>;
  const titleKey = ['name', 'rule', 'target'].find((k) => f.of.some((s) => s.k === k));
  const chips = f.of.filter((s) => s.t === 'select');
  const img = f.of.find((s) => s.t === 'images'), colors = f.of.find((s) => s.t === 'colors');
  const body = f.of.filter((s) => s.k !== titleKey && !['select', 'images', 'unlock', 'colors'].includes(s.t));
  const para = body.length === 1;
  return <div className={'entries' + (img && items.some((it) => (it[img.k] || []).some((x) => x?.asset)) ? ' pics' : '')}>{items.map((it) => {
    const pics = img ? (it[img.k] || []).filter((x) => x?.asset) : [];
    const rest = body.filter((s) => !isEmpty(it[s.k]));
    return (
      <div key={it.id} className={'entry' + (pics.length ? ' has-pic' : '')}>
        {pics.length > 0 && <figure className="entry-pic">{pics.map((x, i) => <img key={x.asset + i} src={assetUrl(x.asset)} alt="" onClick={() => onPic(assetUrl(x.asset))} />)}</figure>}
        <h3 className="entry-t">{titleKey === 'target' ? <Ref id={it.target} /> : it[titleKey] || 'Untitled'}
          {chips.map((s) => it[s.k] && <span key={s.k} className="chip">{it[s.k]}</span>)}
          {unlockText(it.unlock) && <span className="chip vi">{unlockText(it.unlock)}</span>}</h3>
        {para ? rest.map((s) => (s.quote ? <Quotes key={s.k} list={it[s.k]} /> : <p key={s.k}>{s.t === 'ref' ? <Ref id={it[s.k]} /> : <Linked text={it[s.k]} />}</p>))
          : rest.length > 0 && <ul className="bul">{rest.map((s) => <li key={s.k}><b>{s.label}:</b> {s.quote ? <i>“{it[s.k]}”</i> : <Value f={s} v={it[s.k]} />}</li>)}</ul>}
        {colors && it[colors.k]?.length > 0 && <Swatches list={it[colors.k]} named />}
      </div>
    );
  })}</div>;
}

function Section({ s, d, skip, shown, H, onPic, after: tail }) {
  const has = (f) => !skip.has(f.k) && f.t !== 'images' && f.t !== 'unlock' && !isEmpty(f.t === 'list' ? shown(d[f.k]) : d[f.k]);
  const fields = s.fields.filter(has);
  if (!fields.length && !tail) return null;
  const short = fields.filter((f) => SHORT.includes(f.t) && !f.quote);
  const firstShort = fields.indexOf(short[0]);
  const longs = fields.filter((f) => f.t === 'long');
  const label = (f) => fields.length > 1 && !(f.t === 'long' && longs.length === 1 && fields.indexOf(f) < firstShort) && f.label !== s.label;
  const block = (f) => {
    if (f.t === 'long') return <div key={f.k}>{label(f) && <h3>{f.label}</h3>}<p><Linked text={d[f.k]} /></p></div>;
    if (f.t === 'colors') return <div key={f.k}>{label(f) && <h3>{f.label}</h3>}<Swatches list={d[f.k]} named /></div>;
    if (f.quote) return <div key={f.k}>{label(f) && <h3>{f.label}</h3>}<Quotes list={d[f.k]} /></div>;
    if (f.k === 'relations') return <WikiRelations key={f.k} items={shown(d[f.k])} chip={unlockText} />;
    if (f.t === 'list') return <div key={f.k}>{label(f) && <h3>{f.label}</h3>}<Entries f={f} items={shown(d[f.k])} onPic={onPic} /></div>;
    return null;
  };
  const before = firstShort < 0 ? fields : fields.slice(0, firstShort);
  const after = firstShort < 0 ? [] : fields.slice(firstShort);
  return (
    <section className={'wsec s-' + s.id}>
      <H t={s.id}>{s.label}</H>
      {before.map(block)}
      {short.length > 0 && <dl>{short.map((f) => <div key={f.k}><dt>{f.label}</dt><dd><Value f={f} v={d[f.k]} /></dd></div>)}</dl>}
      {after.map(block)}
      {tail}
    </section>
  );
}

function Wiki({ e, onEdit }) {
  const [point, setPoint] = useState('');
  const [zoom, setZoom] = useState(null), page = useReadable(e.name), wiki = useRef(), [busy, run] = useAsync();
  const pt = point ? { track: point[0] === 'm' ? 'manga' : 'anime', at: +point.slice(1) } : null;
  const { byType, ents, series } = useStudio();
  const T = TYPES[e.type];
  const life = useLife(e, pt);
  const d = e.type === 'character' ? { ...e.data, status: life.status, affiliation: life.groups, relations: relationsOf(e, ents).filter((r) => r.target) } : e.data;
  const app = useAppearances(e.id, pt);
  const shown = (list) => (list || []).filter((x) => revealed(x.unlock, pt));
  const order = fieldsOf(e.type).find((f) => f.k === 'views')?.slots || [];
  const views = (d.views || []).filter((v) => v.slot !== 'Sheet').sort((a, b) => (order.indexOf(a.slot) + 1 || 99) - (order.indexOf(b.slot) + 1 || 99));
  const gallery = [...views, ...(d.crest || []), ...(d.images || [])].map((v) => v.asset).filter(Boolean);
  const [pic, setPic] = useState(0);
  const isChar = e.type === 'character';
  const info = infoKeys(e.type);
  const infoFields = fieldsOf(e.type).filter((f) => info.has(f.k) && !isEmpty(d[f.k]));
  const skip = new Set([...info, 'summary', 'epithet', 'pronunciation', 'gear', ...(isChar ? ['palette', 'life', 'entrance', 'stats', 'growth', 'gifts'] : [])]);
  const params = paramsWith(e, ents, pt || undefined), gifts = isChar ? awake(e, ents, pt || undefined) : [];
  const kin = isChar ? traitsFor(e, ents).filter((t) => t.detail || traitState(d, t) === 'open') : [];
  const ranks = isChar ? ranksOf(e, ents).filter((r) => r.group) : [];
  const groups = [...new Set(params.map((x) => x.p.data.group))].sort((a, b) => (a ? 1 : 0) - (b ? 1 : 0));
  const dates = isChar ? lifeRows(life, e) : [], debutM = !isChar && app.ch[0], debutA = !isChar && app.ep[0];
  const auto = isChar && autoRelations(e, ents, pt || undefined).length > 0 && <WikiAuto e={e} point={pt || undefined} chip={unlockText} />;
  const H = ({ children, t }) => <h2 className="row">{children}<span className="sp" /><button className="btn ghost sm" onClick={() => onEdit(t)}><PencilLine size={13} />Edit</button></h2>;
  const sections = T.sections.flatMap((s) => [<Section key={s.id} s={s} d={d} skip={skip} shown={shown} H={H} onPic={setZoom} after={(s.id === 'bonds' && auto) || (s.id === 'abilities' && gifts.length > 0 && <WikiGifts e={e} point={pt || undefined} />)} />,
    isChar && s.id === 'look' && <ModelSheet key="sheet" views={views} sheet={(d.views || []).find((v) => v.slot === 'Sheet' && v.asset)} H={H} onPic={setZoom} />]);
  const noContent = !d.summary && T.sections.every((s) => s.fields.every((f) => skip.has(f.k) || f.t === 'images' || f.t === 'unlock' || isEmpty(d[f.k])));
  const chs = byType.chapter || [], eps = byType.episode || [];

  return (
    <div className="wiki" ref={wiki}>
      <PrintSheet e={isChar ? { ...e, data: { ...e.data, status: life.status, affiliation: life.groups } } : e} views={views} sheet={(d.views || []).find((v) => v.slot === 'Sheet' && v.asset)} infoFields={infoFields} params={params} groups={groups} shown={shown} skip={skip} app={app} dates={dates} kin={kin} auto={auto} point={pt || undefined} />
      <aside className={'infobox' + (isChar ? ' char' : '')}>
        <div className="ttl"><small>{d.epithet || T.label}</small>{e.name}</div>
        {gallery.length > 0 && <><div className={'pic' + (isChar ? ' tall' : crestOf(e) && gallery[pic] === crestOf(e) ? ' crested' : '')}><img src={assetUrl(gallery[Math.min(pic, gallery.length - 1)])} alt="" onClick={() => setZoom(assetUrl(gallery[Math.min(pic, gallery.length - 1)]))} /></div>
          {gallery.length > 1 && <div className="thumbs">{gallery.map((g, i) => <img key={g + i} src={assetUrl(g)} className={i === pic ? 'on' : ''} onClick={() => setPic(i)} alt="" />)}</div>}</>}
        <table><tbody>
          {infoFields.map((f) => <tr key={f.k}><th>{f.label}</th><td><Value f={f} v={d[f.k]} /></td></tr>)}
          {isChar && lookRows(d).map((r) => <tr key={r.label}><th>{r.label}</th><td><LookColor r={r} /></td></tr>)}
          {[...new Set(kin.map((t) => t.from.id))].map((gid) => [<tr key={'k' + gid}><td colSpan={2} className="grp"><Ref id={gid} /> traits</td></tr>,
            ...kin.filter((t) => t.from.id === gid).map((t) => <tr key={t.id}><th>{t.part}</th><td>{traitState(d, t) === 'open' && t.colors.length > 0 && <div>{t.colors.map((c) => <LookColor key={c.hex} r={{ c }} />)}</div>}{t.detail}</td></tr>)])}
          {ranks.length > 0 && <><tr><td colSpan={2} className="grp">Rank</td></tr>{ranks.map((r) => <tr key={r.key}><th><Ref id={r.group.id} /></th><td>{r.name}</td></tr>)}</>}
          {groups.map((gname) => [
            gname && <tr key={'g' + gname}><td colSpan={2} className="grp">{gname}</td></tr>,
            ...params.filter((x) => x.p.data.group === gname).map(({ p, value }) => <tr key={p.id}><th>{p.name}</th><td><ParamValue p={p} value={value} /></td></tr>),
          ])}
          {gifts.length > 0 && <><tr><td colSpan={2} className="grp">Special ability</td></tr>{gifts.map((x) => <tr key={x.p.id}><th><Ref id={x.p.id} /></th><td>{[x.stage || 'Awakened', unlockText(x.since?.unlock)].filter(Boolean).join(' · ')}</td></tr>)}</>}
          {isChar && hasStats(e, ents, pt || undefined) && <><tr><td colSpan={2} className="grp">Stats</td></tr><tr><td colSpan={2} className="stat-wiki"><StatChart e={e} point={pt || undefined} /></td></tr></>}
          {dates.length > 0 && <><tr><td colSpan={2} className="grp">Timeline</td></tr>{dates.map((r) => <tr key={r.k}><th>{r.label}</th><td>{r.value}</td></tr>)}</>}
          {(debutM || debutA) && <><tr><td colSpan={2} className="grp">Debut</td></tr>
            {debutM && <tr><th>Manga</th><td>Chapter {debutM.data.number}: <Ref id={debutM.id} /></td></tr>}
            {debutA && <tr><th>Anime</th><td>Episode {debutA.data.number}: <Ref id={debutA.id} /></td></tr>}</>}
        </tbody></table>
      </aside>
      <article ref={page}>
        <div className="row wiki-tools" style={{ marginBottom: 12 }}>
          <Eye size={14} className="mute" />
          <select className="sel" style={{ width: 'auto', height: 30, padding: '2px 28px 2px 10px', fontSize: 12 }} value={point} onChange={(ev) => setPoint(ev.target.value)}>
            <option value="">All canon</option>
            {chs.map((c) => <option key={c.id} value={'m' + c.data.number}>Up to manga ch. {c.data.number}</option>)}
            {eps.map((c) => <option key={c.id} value={'a' + c.data.number}>Up to anime ep. {c.data.number}</option>)}
          </select>
          <span className="sp" />
          <button className="btn sm" disabled={busy} onClick={() => run(() => printBook(wiki.current.querySelector('.psheet'), `${e.name}${series?.name ? ' — ' + series.name : ''}`))}>{busy ? <Spinner /> : <FileDown size={14} />}Export PDF</button>
        </div>
        {noContent && <div className="empty" style={{ padding: 30 }}><p>This page is empty.</p><button className="btn pri" onClick={() => onEdit('core')}><PencilLine size={15} />Start writing</button></div>}
        {d.summary && <p className="lead"><b>{e.name}</b>{d.epithet ? <> (“{d.epithet}”)</> : null} — <Linked text={d.summary} /></p>}
        {sections}
        {e.type === 'location' && <Children id={e.id} />}
        {(isChar || e.type === 'faction' || e.type === 'location') && <UniformsWiki e={e} />}
        {e.type === 'uniform' && <Wearers e={e} wiki />}
        {e.type === 'faction' && <Members id={e.id} />}
        {isChar && <GearWiki e={e} />}
        {e.type === 'item' && <Wielders id={e.id} />}
        {e.type === 'power' && <GiftHolders p={e} />}
        {e.type === 'lore' && d.param && <Holders e={e} />}
        {(app.ch.length > 0 || app.ep.length > 0) && <section className="wsec"><h2>Appearances</h2>
          {app.ch.length > 0 && <p><b>Manga:</b> {app.ch.map((c, i) => <span key={c.id}>{i ? ', ' : ''}<Ref id={c.id} /> (ch. {c.data.number})</span>)}</p>}
          {app.ep.length > 0 && <p><b>Anime:</b> {app.ep.map((c, i) => <span key={c.id}>{i ? ', ' : ''}<Ref id={c.id} /> (ep. {c.data.number})</span>)}</p>}</section>}
        {d.sources?.length > 0 && <section className="wsec"><h2>Sources</h2><ul className="bul">{d.sources.map((x) => <li key={x.url}><a className="wl" href={x.url} target="_blank" rel="noreferrer">{x.title || x.url}</a> <span className="mute small">{hostOf(x.url)}</span></li>)}</ul></section>}
      </article>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// Every drawn view side by side, then the expressions sheet full width.
function ModelSheet({ views, sheet, H, onPic }) {
  const [shape, setShape] = useState({}); // width over height, once a picture is in
  const shots = views.filter((v) => v.asset && v.slot !== 'Expressions');
  const faces = views.find((v) => v.asset && v.slot === 'Expressions');
  const wide = [!shots.length && sheet && { ...sheet, slot: 'Reference sheet' }, faces].filter(Boolean);
  if (!shots.length && !wide.length) return null;
  return (
    <section className="wsec model-sheet">
      <H t="look">Model sheet</H>
      {shots.length > 0 && <div className="ms-views checker" style={{ '--sum': shots.reduce((n, v) => n + (shape[v.asset] || .4), 0), '--n': shots.length }}>{shots.map((v) => (
        <figure key={v.asset} onClick={() => onPic(assetUrl(v.asset))}><img src={assetUrl(v.asset)} alt="" onLoad={({ target: t }) => setShape((s) => ({ ...s, [v.asset]: t.naturalWidth / t.naturalHeight }))} /><figcaption>{v.slot}</figcaption></figure>
      ))}</div>}
      {wide.map((v) => <figure key={v.asset} className="ms-wide checker" onClick={() => onPic(assetUrl(v.asset))}><img src={assetUrl(v.asset)} alt="" /><figcaption>{v.slot}</figcaption></figure>)}
    </section>
  );
}

// Each parameter value links to its own wiki page, made on first click so it can be written by hand or AI.
const valuePage = (ents, p, v) => Object.values(ents).find((x) => x.type === 'lore' && x.data.param === p.id && x.name.toLowerCase() === String(v).toLowerCase());
export function ParamValue({ p, value }) {
  const { ents, create, nav } = useStudio();
  const open = async (v) => { const hit = valuePage(ents, p, v); nav('codex', hit ? hit.id : (await create('lore', String(v), { category: 'Parameter', topic: p.name, param: p.id })).id); };
  return [].concat(value).map((v) => { const hit = valuePage(ents, p, v); return <div key={v}><a className={'wl' + (hit ? '' : ' new')} onClick={() => open(v)}>{String(v)}</a></div>; });
}

export function Holders({ e }) {
  const { byType, ents } = useStudio();
  const p = ents[e.data.param];
  if (!p) return null;
  if (p.data.kind === 'stat') return <StatRanking p={p} />;
  const who = (byType.character || []).filter((c) => paramsWith(c, ents).some((x) => x.p.id === p.id && [].concat(x.value).some((v) => String(v).toLowerCase() === e.name.toLowerCase())));
  return who.length > 0 && <section className="wsec"><h2>Characters</h2><ul className="bul">{who.map((c) => <li key={c.id}><Ref id={c.id} /></li>)}</ul></section>;
}

// Highest rank first, each with their rank or else their job.
export function membersOf(id, ents) {
  const ladder = ents[id]?.data.ranks || [], at = (c) => { const i = ladder.findIndex((r) => r.id === c.data.standing?.[id]); return i < 0 ? ladder.length : i; };
  return Object.values(ents).filter((c) => c.type === 'character' && (c.data.affiliation || []).includes(id)).sort((a, b) => at(a) - at(b)).map((c) => ({ c, note: ladder[at(c)]?.name || c.data.occupation }));
}
export function Members({ id }) {
  const { ents } = useStudio(), people = membersOf(id, ents);
  return people.length > 0 && <section className="wsec"><h2>Members</h2><ul className="bul">{people.map(({ c, note }) => <li key={c.id}><Ref id={c.id} />{note ? <span className="dim"> · {note}</span> : null}</li>)}</ul></section>;
}

export function Children({ id }) {
  const { byType } = useStudio();
  const kids = (byType.location || []).filter((l) => l.data.parent === id);
  const people = (byType.character || []).filter((c) => c.data.origin === id);
  return <>
    {kids.length > 0 && <><h2>Places</h2><p><Refs ids={kids.map((k) => k.id)} /></p></>}
    {people.length > 0 && <><h2>Notable people</h2><p><Refs ids={people.map((k) => k.id)} /></p></>}
  </>;
}
