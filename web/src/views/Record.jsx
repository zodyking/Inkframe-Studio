import { useEffect, useMemo, useState } from 'react';
import { BookOpenText, PencilLine, Sparkles, History, Trash2, MoreHorizontal, Wand2, Check, Eye } from 'lucide-react';
import { TYPES, fieldsOf, isEmpty, revealed } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { Field } from '../ui/fields.jsx';
import { Modal, Menu, useMenu, useAsync, Spinner, Confirm, AutoText } from '../ui/kit.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { viewFor } from '../ui/fields.jsx';

export function portraitOf(e) {
  const d = e?.data || {};
  const views = (d.views || []).filter((x) => x.slot !== 'Sheet');
  const v = views.find((x) => x.slot === 'Close-up' || x.slot === 'Face') || views.find((x) => x.slot === 'Front') || views[0] || d.images?.[0];
  return v?.asset;
}

export default function Record({ id }) {
  const { ents, update, setField, remove, nav } = useStudio();
  const e = ents[id];
  const [mode, setMode] = useState(() => localStorage.getItem('ink.mode') || 'wiki');
  const [tab, setTab] = useState('core');
  const [draft, setDraft] = useState(null);
  const [hist, setHist] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const more = useMenu();
  if (!e) return <div className="empty"><h3>Not found</h3><p>This record was deleted.</p></div>;
  const T = TYPES[e.type];
  const setMode2 = (m) => { setMode(m); localStorage.setItem('ink.mode', m); };
  const sec = T.sections.find((s) => s.id === tab) || T.sections[0];
  const pic = portraitOf(e);

  return (
    <div className="page">
      <div className="rec-h">
        {mode !== 'wiki' && <div className="portrait" onClick={() => { setMode2('edit'); setTab(T.sections.find((s) => s.fields.some((f) => f.t === 'images'))?.id || 'core'); }}>
          {pic ? <img src={assetUrl(pic)} alt="" /> : <TypeIcon type={e.type} size={36} className="mute" />}
        </div>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="epi">{[e.data.epithet, e.data.kind || e.data.role || T.label].filter(Boolean).join(' · ')}</div>
          <input className="name" value={e.name} onChange={(ev) => update(id, { name: ev.target.value })} aria-label="Name" />
        </div>
        <div className="seg">
          <button className={mode === 'wiki' ? 'on' : ''} onClick={() => setMode2('wiki')}><BookOpenText size={15} />Wiki</button>
          <button className={mode === 'edit' ? 'on' : ''} onClick={() => setMode2('edit')}><PencilLine size={15} />Edit</button>
        </div>
        <button className="btn icon ghost" onClick={more.open} aria-label="More"><MoreHorizontal size={18} /></button>
        {more.anchor && <Menu anchor={more.anchor} onClose={more.close}>
          <button onClick={() => { more.close(); setHist(true); }}><History size={15} />Version history</button>
          <button onClick={() => { more.close(); setConfirm(true); }}><Trash2 size={15} />Delete</button>
        </Menu>}
      </div>

      {mode === 'wiki' ? <Wiki e={e} onEdit={(t) => { setMode2('edit'); setTab(t); }} /> : (
        <>
          <div className="tabs">{T.sections.map((s) => <button key={s.id} className={s.id === sec.id ? 'on' : ''} onClick={() => setTab(s.id)}>{s.label}{countOf(e, s)}</button>)}</div>
          <div className="sec">
            <div className="sec-h"><h3>{sec.label}</h3><span className="sp" /><AiFill e={e} sec={sec} onDraft={setDraft} /></div>
            <div className={sec.fields.length === 1 ? '' : 'grid2'}>
              {sec.fields.map((f) => (
                <div key={f.k} style={f.t === 'long' || f.t === 'list' || f.t === 'images' || f.t === 'colors' ? { gridColumn: '1/-1' } : null}>
                  <Field f={f} value={e.data[f.k]} onChange={(v) => setField(id, f.k, v)} entity={e} />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {draft && <DraftReview e={e} sec={sec} draft={draft} onClose={() => setDraft(null)} />}
      {hist && <HistoryModal e={e} onClose={() => setHist(false)} />}
      {confirm && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(id); nav(viewFor(e.type)); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}

const countOf = (e, s) => { const f = s.fields.length === 1 && s.fields[0].t === 'list' ? (e.data[s.fields[0].k] || []).length : 0; return f ? <span className="mute" style={{ marginLeft: 6 }}>{f}</span> : null; };

function AiFill({ e, sec, onDraft }) {
  const { sid } = useStudio();
  const on = useConnected('text');
  const [busy, run] = useAsync();
  const [ask, setAsk] = useState(false);
  const [note, setNote] = useState('');
  if (!on || sec.fields.every((f) => f.t === 'images')) return null;
  const go = () => run(async () => { const r = await api.post(`/series/${sid}/draft`, { id: e.id, kind: 'section', section: sec.id, instruction: note }); setAsk(false); onDraft(r.patch); });
  return (
    <>
      <button className="btn sm ai-btn" disabled={busy} onClick={() => setAsk(true)}>{busy ? <Spinner /> : <Sparkles size={14} />}Write with AI</button>
      {ask && <Modal title={`Write ${sec.label.toLowerCase()}`} icon={<Sparkles size={18} className="ai" />} onClose={() => setAsk(false)}
        footer={<><button className="btn ghost" onClick={() => setAsk(false)}>Cancel</button><button className="btn pri" disabled={busy} onClick={go}>{busy ? <Spinner /> : <Wand2 size={15} />}Draft</button></>}>
        <AutoText value={note} onChange={setNote} placeholder="Direction (optional) — e.g. three water-based abilities, one forbidden" autoFocus onKeyDown={(ev) => ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey) && go()} />
      </Modal>}
    </>
  );
}

function DraftReview({ e, sec, draft, onClose }) {
  const { update, ents } = useStudio();
  const keys = sec.fields.map((f) => f.k).filter((k) => draft[k] !== undefined && JSON.stringify(draft[k]) !== JSON.stringify(e.data[k]));
  const [pick, setPick] = useState(() => new Set(keys));
  const show = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? x.name || x.hex || (x.target && ents[x.target]?.name) || x.rule || x.fact || '' : ents[x]?.name || x)).join(' · ') : ents[v]?.name || String(v ?? ''));
  const apply = () => { update(e.id, (cur) => ({ ...cur, data: { ...cur.data, ...Object.fromEntries([...pick].map((k) => [k, draft[k]])) } })); onClose(); };
  return (
    <Modal wide title="Review draft" icon={<Sparkles size={18} className="ai" />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Discard</button><button className="btn pri" disabled={!pick.size} onClick={apply}><Check size={15} />Apply {pick.size} change{pick.size === 1 ? '' : 's'}</button></>}>
      {!keys.length && <p className="dim">No changes suggested.</p>}
      <div className="diff">
        {keys.map((k) => {
          const f = sec.fields.find((x) => x.k === k);
          return [
            <label key={k + 'k'} className="k row"><input type="checkbox" checked={pick.has(k)} onChange={() => setPick((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })} />{f.label}</label>,
            <div key={k + 'v'} className="v">{f.t === 'list' ? (draft[k] || []).map((it, i) => <div key={i} style={{ marginBottom: 6 }}><b>{it.name || it.rule || it.fact || ents[it.target]?.name}</b>{(it.description || it.detail || it.appearance) ? ' — ' + (it.description || it.detail || it.appearance) : ''}</div>) : show(draft[k])}</div>,
          ];
        })}
      </div>
    </Modal>
  );
}

export function HistoryModal({ e, onClose }) {
  const { refresh } = useStudio();
  const [list, setList] = useState(null);
  const [busy, run] = useAsync();
  useEffect(() => { api.get(`/entities/${e.id}/history`).then(setList); }, [e.id]);
  const label = { user: 'Your edit', ai: 'Assistant edit', restore: 'Restored', import: 'Imported', delete: 'Deleted' };
  return (
    <Modal title="Version history" icon={<History size={18} />} onClose={onClose}>
      {!list ? <Spinner /> : !list.length ? <p className="dim">No earlier versions yet.</p> : list.map((h) => (
        <div key={h.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <div className="sp"><b>{label[h.source] || h.source}</b><div className="small mute">{new Date(h.at).toLocaleString()}</div></div>
          <button className="btn sm" disabled={busy} onClick={() => run(async () => { await api.post(`/entities/${e.id}/restore/${h.id}`); await refresh(); onClose(); }, 'Restored')}>Restore</button>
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

function Ref({ id }) { const { ents, nav } = useStudio(); const x = ents[id]; return x ? <a className="wl" onClick={() => nav(viewFor(x.type), x.id)}>{x.name}</a> : null; }
const Refs = ({ ids }) => (ids || []).map((id, i) => <span key={id}>{i ? ', ' : ''}<Ref id={id} /></span>);

function useAppearances(id) {
  const { byType, ents } = useStudio();
  return useMemo(() => {
    const has = (f) => (f.cast || []).some((c) => c.id === id) || (f.dialogue || []).some((d) => d.speaker === id) || f.location === id;
    const ch = (byType.chapter || []).filter((c) => (c.data.pages || []).some((p) => p.panels.some(has)));
    const ep = (byType.episode || []).filter((c) => (c.data.scenes || []).some((s) => s.location === id || s.shots.some(has)));
    return { ch, ep };
  }, [byType, ents, id]);
}

function Wiki({ e, onEdit }) {
  const [point, setPoint] = useState('');
  const pt = point ? { track: point[0] === 'm' ? 'manga' : 'anime', at: +point.slice(1) } : null;
  const { byType } = useStudio();
  const d = e.data, T = TYPES[e.type];
  const app = useAppearances(e.id);
  const shown = (list) => (list || []).filter((x) => revealed(x.unlock, pt));
  const order = fieldsOf(e.type).find((f) => f.k === 'views')?.slots || [];
  const views = (d.views || []).filter((v) => v.slot !== 'Sheet').sort((a, b) => (order.indexOf(a.slot) + 1 || 99) - (order.indexOf(b.slot) + 1 || 99));
  const gallery = [...views, ...(d.images || []), ...shown(d.outfits).flatMap((o) => o.image || []), ...shown(d.forms).flatMap((o) => o.image || [])].map((v) => v.asset).filter(Boolean);
  const [pic, setPic] = useState(0);
  const val = (f) => {
    const v = d[f.k];
    if (isEmpty(v)) return null;
    if (f.t === 'ref') return <Ref id={v} />;
    if (f.t === 'refs') return <Refs ids={v} />;
    if (f.t === 'tags') return v.join(', ');
    if (f.t === 'colors') return <span className="swatches">{v.map((c, i) => <span key={i} title={c.name} className="sw" style={{ background: c.hex, width: 18, height: 18, borderRadius: 5 }} />)}</span>;
    return <Linked text={v} />;
  };
  const CHAR_INFO = ['aliases', 'role', 'species', 'gender', 'age', 'birthday', 'status', 'origin', 'affiliation', 'occupation', 'height', 'palette'];
  const infoFields = fieldsOf(e.type).filter((f) => ['text', 'select', 'ref', 'refs', 'tags', 'colors'].includes(f.t) && !isEmpty(d[f.k]) && f.k !== 'epithet' && (e.type === 'character' ? CHAR_INFO.includes(f.k) : true));
  const debutM = app.ch[0], debutA = app.ep[0];
  const isChar = e.type === 'character';
  const H = ({ children, t }) => <h2 className="row">{children}<span className="sp" /><button className="btn ghost sm" onClick={() => onEdit(t)}><PencilLine size={13} />Edit</button></h2>;
  const text = (k) => d[k] && <p><Linked text={d[k]} /></p>;
  const longFields = T.sections.flatMap((s) => s.fields.filter((f) => f.t === 'long' && f.k !== 'summary' && !isEmpty(d[f.k])).map((f) => ({ f, s })));
  const noContent = !d.summary && !longFields.length && !T.sections.some((s) => s.fields.some((f) => f.t === 'list' && d[f.k]?.length));
  const chs = byType.chapter || [], eps = byType.episode || [];

  return (
    <div className="wiki">
      <article>
        <div className="row" style={{ marginBottom: 12 }}>
          <Eye size={14} className="mute" />
          <select className="sel" style={{ width: 'auto', height: 30, padding: '2px 28px 2px 10px', fontSize: 12 }} value={point} onChange={(ev) => setPoint(ev.target.value)}>
            <option value="">All canon</option>
            {chs.map((c) => <option key={c.id} value={'m' + c.data.number}>Up to manga ch. {c.data.number}</option>)}
            {eps.map((c) => <option key={c.id} value={'a' + c.data.number}>Up to anime ep. {c.data.number}</option>)}
          </select>
        </div>
        {noContent && <div className="empty" style={{ padding: 30 }}><p>This page is empty.</p><button className="btn pri" onClick={() => onEdit('core')}><PencilLine size={15} />Start writing</button></div>}
        {d.summary && <p className="lead"><b>{e.name}</b>{d.epithet ? <> (“{d.epithet}”)</> : null} — <Linked text={d.summary} /></p>}
        {isChar ? (
          <>
            {(d.build || d.hair || d.eyes || d.marks || shown(d.outfits).length > 0) && <><H t="look">Appearance</H>
              <dl>{[['Height', d.height], ['Build', d.build], ['Face', d.face], ['Hair', d.hair], ['Eyes', d.eyes], ['Skin', d.skin]].filter(([, v]) => v).flatMap(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={k + 'v'}>{v}</dd>])}</dl>
              {d.marks && <p>{d.marks}</p>}
              {shown(d.outfits).map((o) => <div key={o.id}><h4>{o.name}</h4><p><Linked text={o.description} /></p></div>)}</>}
            {(d.traits?.length || d.goals || d.speech) && <><H t="mind">Personality</H>
              {d.traits?.length > 0 && <p>{e.name} is {d.traits.map((t) => t.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')}.</p>}
              {text('goals')}{d.fears && <p>Fears: {d.fears}</p>}{d.speech && <p>Speech: {d.speech}</p>}
              {d.likes?.length > 0 && <p>Likes: {d.likes.join(', ')}{d.dislikes?.length ? `. Dislikes: ${d.dislikes.join(', ')}` : ''}</p>}
              {(d.catchphrases || []).map((c) => <div key={c} className="quote">“{c}”</div>)}</>}
            {shown(d.abilities).length > 0 && <><H t="abilities">Abilities</H>{shown(d.abilities).map((a) => (
              <div key={a.id} className="ability"><div className="top"><b>{a.name}</b>{a.type && <span className="chip">{a.type}</span>}{a.rank && <span className="chip acc">Rank {a.rank}</span>}</div>
                {a.description && <div><Linked text={a.description} /></div>}{a.visual && <div className="dim small" style={{ marginTop: 4 }}>{a.visual}</div>}
                {a.limits && <div className="small" style={{ marginTop: 4, color: 'var(--warn)' }}>{a.limits}</div>}{a.chant && <div className="quote">“{a.chant}”</div>}</div>))}</>}
            {shown(d.forms).length > 0 && <><H t="forms">Transformations</H>{shown(d.forms).map((f) => (
              <div key={f.id} className="ability"><div className="top"><b>{f.name}</b>{f.trigger && <span className="chip vi">{f.trigger}</span>}</div>
                {f.appearance && <div>{f.appearance}</div>}{f.effects && <div className="dim" style={{ marginTop: 4 }}>{f.effects}</div>}{f.cost && <div className="small" style={{ color: 'var(--warn)', marginTop: 4 }}>{f.cost}</div>}</div>))}</>}
            {shown(d.relations).length > 0 && <><H t="bonds">Relationships</H>{shown(d.relations).map((r) => <div key={r.id} style={{ marginBottom: 8 }}><h4><Ref id={r.target} /> <span className="chip">{r.kind}</span></h4>{r.detail && <p><Linked text={r.detail} /></p>}</div>)}</>}
            {(d.backstory || shown(d.arcs).length > 0) && <><H t="story">History</H>{text('backstory')}{shown(d.arcs).map((a) => <div key={a.id}><h4>{a.name}</h4><p><Linked text={a.detail} /></p></div>)}</>}
            {d.trivia?.length > 0 && <><h2>Trivia</h2><ul>{d.trivia.map((t) => <li key={t.id}><Linked text={t.fact} /></li>)}</ul></>}
          </>
        ) : (
          <>
            {longFields.map(({ f, s }) => <div key={f.k}><H t={s.id}>{f.label}</H><p><Linked text={d[f.k]} /></p></div>)}
            {T.sections.flatMap((s) => s.fields.filter((f) => f.t === 'list' && shown(d[f.k]).length).map((f) => (
              <div key={f.k}><H t={s.id}>{f.label}</H>{shown(d[f.k]).map((it) => <div key={it.id} className="ability"><b>{it.name || it.rule}</b>{it.detail && <div><Linked text={it.detail} /></div>}</div>)}</div>)))}
            {e.type === 'location' && <Children id={e.id} />}
          </>
        )}
        {(app.ch.length > 0 || app.ep.length > 0) && <><h2>Appearances</h2>
          {app.ch.length > 0 && <p><b>Manga:</b> {app.ch.map((c, i) => <span key={c.id}>{i ? ', ' : ''}<Ref id={c.id} /> (ch. {c.data.number})</span>)}</p>}
          {app.ep.length > 0 && <p><b>Anime:</b> {app.ep.map((c, i) => <span key={c.id}>{i ? ', ' : ''}<Ref id={c.id} /> (ep. {c.data.number})</span>)}</p>}</>}
      </article>
      <aside className={'infobox' + (isChar ? ' char' : '')}>
        <div className="ttl"><small>{d.epithet || T.label}</small>{e.name}</div>
        {gallery.length > 0 && <><div className={'pic' + (isChar ? ' tall' : '')}><img src={assetUrl(gallery[Math.min(pic, gallery.length - 1)])} alt="" /></div>
          {gallery.length > 1 && <div className="thumbs">{gallery.map((g, i) => <img key={g + i} src={assetUrl(g)} className={i === pic ? 'on' : ''} onClick={() => setPic(i)} alt="" />)}</div>}</>}
        <table><tbody>
          {infoFields.map((f) => <tr key={f.k}><th>{f.label}</th><td>{val(f)}</td></tr>)}
          {(debutM || debutA) && <><tr><td colSpan={2} className="grp">Debut</td></tr>
            {debutM && <tr><th>Manga</th><td>Chapter {debutM.data.number}: <Ref id={debutM.id} /></td></tr>}
            {debutA && <tr><th>Anime</th><td>Episode {debutA.data.number}: <Ref id={debutA.id} /></td></tr>}</>}
          {isChar && d.voiceDesc && <><tr><td colSpan={2} className="grp">Voice</td></tr><tr><td colSpan={2} style={{ padding: '8px 14px' }} className="dim">{d.voiceDesc}</td></tr></>}
        </tbody></table>
      </aside>
    </div>
  );
}

function Children({ id }) {
  const { byType } = useStudio();
  const kids = (byType.location || []).filter((l) => l.data.parent === id);
  const people = (byType.character || []).filter((c) => c.data.origin === id);
  return <>
    {kids.length > 0 && <><h2>Places</h2><p><Refs ids={kids.map((k) => k.id)} /></p></>}
    {people.length > 0 && <><h2>Notable people</h2><p><Refs ids={people.map((k) => k.id)} /></p></>}
  </>;
}
