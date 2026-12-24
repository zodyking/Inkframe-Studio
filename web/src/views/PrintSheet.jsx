// The PDF edition of a wiki page: a designed profile, printed instead of the screen wiki.
import { TYPES, isEmpty } from '@shared/schema.js';
import { crestOf } from '@shared/emblem.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Say } from '../ui/names.jsx';
import { gearOf, picOf, sorted } from './Gear.jsx';
import { lookRows, LookColor, portraitOf, Linked, Ref, Value, ParamValue, unlockText, Members, Children, Holders } from './Record.jsx';
import { Wielders } from './Gear.jsx';
import { UniformsWiki, Wearers } from './Uniforms.jsx';
import { awake } from '@shared/gifts.js';
import { GiftHolders, WikiGifts } from './Gifts.jsx';
import { StatChart, hasStats } from './Stats.jsx';
import { relationsOf, relationLabel } from '../ui/Relations.jsx';

const SHORT = ['text', 'select', 'ref', 'refs', 'num', 'stats'];

export function PrintSheet({ e, views, sheet, infoFields, params, groups, shown, skip, app, dates = [], auto, point }) {
  const { series, ents } = useStudio();
  const T = TYPES[e.type], isChar = e.type === 'character';
  const d = isChar ? { ...e.data, relations: relationsOf(e, ents).filter((r) => r.target) } : e.data;
  const art = views.find((v) => v.slot === 'Front')?.asset || views[0]?.asset || crestOf(e) || d.images?.find((x) => x.asset)?.asset || sheet?.asset;
  const tags = [d.role, d.gender, d.status, d.species, d.kind, d.category, d.topic].filter((x) => x && typeof x === 'string');
  const palette = (d.palette || []).filter((c) => c?.hex);
  const H = ({ children }) => <h2 className="ps-h">{children}</h2>;
  const blocks = T.sections.flatMap((s) => [
    <PSection key={s.id} s={s} d={d} skip={skip} shown={shown} H={H} ents={ents} after={(s.id === 'bonds' && auto) || (isChar && s.id === 'abilities' && awake(e, ents, point).length > 0 && <div className="ps-extra"><WikiGifts e={e} point={point} /></div>)} />,
    isChar && s.id === 'look' && <PModelSheet key="ms" views={views} sheet={sheet} H={H} />,
    isChar && s.id === 'gear' && <PGear key="gear" e={e} ents={ents} H={H} />,
  ]);

  return (
    <div className="psheet">
      <header className={'ps-hero' + (art ? ' has-art' : '')}>
        <div className="ps-glow" />
        <div className="ps-mark">{e.name.slice(0, 1)}</div>
        <div className="ps-hero-t">
          <div className="ps-kicker"><span>{series?.name}</span><i />{d.topic || T.label} profile</div>
          <h1>{e.name}</h1>
          {isChar && <Say e={e} />}
          {d.epithet && <div className="ps-epithet">“{d.epithet}”</div>}
          {tags.length > 0 && <div className="ps-tags">{tags.map((t) => <span key={t}>{t}</span>)}</div>}
          {palette.length > 0 && <div className="ps-pal">{palette.map((c, i) => <span key={i} style={{ background: c.hex }} />)}</div>}
        </div>
        {art && <img className="ps-art" src={assetUrl(art)} alt="" />}
      </header>

      <div className="ps-body">
        <aside className="ps-card">
          <div className="ps-card-h">Profile</div>
          <div className="ps-facts">
            {infoFields.filter((f) => f.t !== 'colors').map((f) => <div key={f.k} className={'ps-fact' + (wide(f, d[f.k]) ? ' w' : '')}><small>{f.label}</small><b><Value f={f} v={d[f.k]} /></b></div>)}
            {isChar && lookRows(d).filter((r) => !r.loose).map((r) => <div key={r.label} className={'ps-fact' + (r.text?.length > 24 ? ' w' : '')}><small>{r.label}</small><b><LookColor r={r} /></b></div>)}
          </div>
          {groups.map((g) => (
            <div key={g || '_'}>
              <div className="ps-card-h sub">{g || 'Parameters'}</div>
              <div className="ps-facts">
                {params.filter((x) => x.p.data.group === g).map(({ p, value }) => <div key={p.id} className="ps-fact"><small>{p.name}</small><b><ParamValue p={p} value={value} /></b></div>)}
              </div>
            </div>
          ))}
          {isChar && hasStats(e, ents, point) && <><div className="ps-card-h sub">Stats</div><StatChart e={e} point={point} /></>}
          {dates.length > 0 && <>
            <div className="ps-card-h sub">Timeline</div>
            <div className="ps-facts">{dates.map((r) => <div key={r.k} className="ps-fact w"><small>{r.label}</small><b>{r.value}</b></div>)}</div>
          </>}
          {!isChar && (app.ch[0] || app.ep[0]) && <>
            <div className="ps-card-h sub">Debut</div>
            <div className="ps-facts">
              {app.ch[0] && <div className="ps-fact w"><small>Manga · Ch. {app.ch[0].data.number}</small><b>{app.ch[0].name}</b></div>}
              {app.ep[0] && <div className="ps-fact w"><small>Anime · Ep. {app.ep[0].data.number}</small><b>{app.ep[0].name}</b></div>}
            </div>
          </>}
        </aside>

        {d.summary && <p className="ps-lead"><Linked text={d.summary} /></p>}
        {blocks}
        {e.type === 'location' && <div className="ps-extra"><Children id={e.id} /></div>}
        {(isChar || e.type === 'faction' || e.type === 'location') && <div className="ps-extra"><UniformsWiki e={e} /></div>}
        {e.type === 'uniform' && <div className="ps-extra"><Wearers e={e} wiki /></div>}
        {e.type === 'faction' && <div className="ps-extra"><Members id={e.id} /></div>}
        {e.type === 'item' && <div className="ps-extra"><Wielders id={e.id} /></div>}
        {e.type === 'power' && <div className="ps-extra"><GiftHolders p={e} /></div>}
        {e.type === 'lore' && d.param && <div className="ps-extra"><Holders e={e} /></div>}
        {(app.ch.length > 0 || app.ep.length > 0) && <section className="ps-sec">
          <H>Appearances</H>
          <div className="ps-apps">
            {app.ch.map((c) => <span key={c.id}><small>Ch. {c.data.number}</small>{c.name}</span>)}
            {app.ep.map((c) => <span key={c.id}><small>Ep. {c.data.number}</small>{c.name}</span>)}
          </div>
        </section>}
      </div>
    </div>
  );
}

const wide = (f, v) => f.t === 'refs' || String(Array.isArray(v) ? v.join(', ') : v ?? '').length > 22;

function PSection({ s, d, skip, shown, H, ents, after }) {
  const fields = s.fields.filter((f) => !skip.has(f.k) && f.t !== 'images' && f.t !== 'unlock' && !isEmpty(f.t === 'list' ? shown(d[f.k]) : d[f.k]));
  if (!fields.length && !after) return null;
  const solo = fields.length === 1;
  const short = fields.filter((f) => SHORT.includes(f.t) && !f.quote);
  const out = [];
  let tiles = false;
  for (const f of fields) {
    const label = !solo && f.label !== s.label;
    if (short.includes(f)) {
      if (!tiles) { tiles = true; out.push(<div key="tiles" className="ps-tiles">{short.map((x) => <div key={x.k} className="ps-tile"><small>{x.label}</small><div><Value f={x} v={d[x.k]} /></div></div>)}</div>); }
    } else if (f.t === 'long') out.push(<div key={f.k} className="ps-long">{label && <h3>{f.label}</h3>}<p><Linked text={d[f.k]} /></p></div>);
    else if (f.quote) out.push(<div key={f.k}>{label && <h3>{f.label}</h3>}{[].concat(d[f.k]).map((q, i) => <blockquote key={i} className="ps-q">{q}</blockquote>)}</div>);
    else if (f.t === 'tags') out.push(<div key={f.k} className="ps-tagrow">{label && <h3>{f.label}</h3>}<div className="ps-chips">{d[f.k].map((t) => <span key={t}>{t}</span>)}</div></div>);
    else if (f.t === 'colors') out.push(<div key={f.k}>{label && <h3>{f.label}</h3>}<Colors list={d[f.k]} /></div>);
    else if (f.t === 'list') out.push(<div key={f.k}>{label && <h3>{f.label}</h3>}<Cards f={f} items={shown(d[f.k])} ents={ents} /></div>);
  }
  return <section className={'ps-sec s-' + s.id}><H>{s.label}</H>{out}{after}</section>;
}

const Colors = ({ list }) => <div className="ps-colors">{list.map((c, i) => <span key={i}><i style={{ background: c.hex }} />{c.name || c.hex}</span>)}</div>;

function Cards({ f, items, ents }) {
  const solo = f.of.filter((s) => s.t !== 'unlock');
  if (solo.length === 1) return <ul className="ps-bul">{items.map((it) => <li key={it.id}><Linked text={it[solo[0].k]} /></li>)}</ul>;
  const titleKey = ['name', 'rule', 'target'].find((k) => f.of.some((s) => s.k === k));
  const chips = f.of.filter((s) => (s.t === 'select' && s.k !== 'is') || s.k === 'rank');
  const img = f.of.find((s) => s.t === 'images'), colors = f.of.find((s) => s.t === 'colors');
  const body = f.of.filter((s) => s.k !== titleKey && !['is', 'they'].includes(s.k) && !chips.includes(s) && !['images', 'unlock', 'colors', 'stats'].includes(s.t));
  const pics = img && items.some((it) => (it[img.k] || []).some((x) => x?.asset));
  const who = titleKey === 'target';
  return (
    <div className={'ps-cards' + (pics ? ' pics' : '') + (who ? ' who' : '')}>
      {items.map((it) => {
        const pic = img && (it[img.k] || []).find((x) => x?.asset)?.asset;
        const face = who && ents[it.target] && portraitOf(ents[it.target]);
        const rest = body.filter((s) => !isEmpty(it[s.k]));
        return (
          <div key={it.id} className="ps-cardi">
            {pic && <div className="ps-ci-pic"><img src={assetUrl(pic)} alt="" /></div>}
            {who && <div className="ps-face">{face ? <img src={assetUrl(face)} alt="" /> : <span>{(ents[it.target]?.name || '?').slice(0, 1)}</span>}</div>}
            <div className="ps-ci-t">
              <div className="ps-ci-h">{who && relationLabel(it) && <small className="ps-rel">{relationLabel(it)}</small>}<b>{who ? <Ref id={it.target} /> : it[titleKey] || 'Untitled'}</b>
                {chips.map((s) => it[s.k] && <span key={s.k} className="ps-badge">{s.k === 'rank' ? `Rank ${it[s.k]}` : it[s.k]}</span>)}
                {unlockText(it.unlock) && <span className="ps-badge vi">{unlockText(it.unlock)}</span>}</div>
              {rest.map((s) => s.quote ? <blockquote key={s.k} className="ps-q sm">{it[s.k]}</blockquote>
                : rest.length === 1 || s.t === 'long' && s.k === 'description' || s.k === 'detail' ? <p key={s.k}><Linked text={it[s.k]} /></p>
                : <p key={s.k}><em>{s.label}</em> {s.t === 'ref' ? <Ref id={it[s.k]} /> : <Linked text={it[s.k]} />}</p>)}
              {colors && it[colors.k]?.length > 0 && <Colors list={it[colors.k]} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PModelSheet({ views, sheet, H }) {
  const shots = views.filter((v) => v.asset && v.slot !== 'Expressions');
  const faces = views.find((v) => v.asset && v.slot === 'Expressions');
  const wide = [!shots.length && sheet && { ...sheet, slot: 'Reference sheet' }, faces].filter(Boolean);
  if (!shots.length && !wide.length) return null;
  return (
    <section className="ps-sec ps-ms">
      <H>Model sheet</H>
      {shots.length > 0 && <div className="ps-views" style={{ '--n': Math.max(4, shots.length) }}>
        {shots.map((v) => <figure key={v.asset}><img src={assetUrl(v.asset)} alt="" /><figcaption>{v.slot}</figcaption></figure>)}
      </div>}
      {wide.map((v) => <figure key={v.asset} className="ps-wide"><img src={assetUrl(v.asset)} alt="" /><figcaption>{v.slot}</figcaption></figure>)}
    </section>
  );
}

function PGear({ e, ents, H }) {
  const list = gearOf(e, ents);
  return sorted(list).map((s) => (
    <section key={s.label} className="ps-sec">
      <H>{s.label === 'Belongings' ? s.label : 'Tools and weapons'}</H>
      <div className="ps-gear">{s.list.map((it) => {
        const pic = picOf(it), abil = (it.data.abilities || []).map((a) => a.name).filter(Boolean);
        return (
          <div key={it.id} className="ps-gi">
            <div className="ps-gi-pic">{pic && <img src={assetUrl(pic)} alt="" />}</div>
            <div><small>{it.data.kind || 'Item'}</small><b>{it.name}</b>{it.data.summary && <p>{it.data.summary}</p>}{abil.length > 0 && <p className="mute">{abil.join(' · ')}</p>}</div>
          </div>
        );
      })}</div>
    </section>
  ));
}
