// The PDF edition of a wiki page. This is only the material; lib/book.js puts it on pages.
import { useEffect, useRef } from 'react';
import { TYPES, isEmpty } from '@shared/schema.js';
import { crestOf } from '@shared/emblem.js';
import { awake } from '@shared/gifts.js';
import { rated, scaleOf, shown as onScale, statsAt } from '@shared/stats.js';
import { paramText } from '@shared/params.js';
import { ON_DUTY, givenTo, rankName, ranksOf, uniformPic, uniformsOfGroup, wearersOf } from '@shared/uniforms.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { buildBook, closeBook } from '../lib/book.js';
import { Say } from '../ui/names.jsx';
import { relationsOf, relationLabel } from '../ui/Relations.jsx';
import { gearOf, picOf, sorted, wieldersOf } from './Gear.jsx';
import { lookRows, LookColor, membersOf, portraitOf, Linked, Ref, Value, ParamValue, unlockText, Holders } from './Record.jsx';
import { giftParams, holdersOf, WikiGifts } from './Gifts.jsx';
import { StatChart } from './Stats.jsx';
import './printsheet.css';

// The color a page is printed in: the first strong, fairly dark one in its clothes or its own colors.
function inkOf(d) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const strong = (c) => { if (!/^#[\da-f]{6}$/i.test(c?.hex || '') || c.part === 'Skin') return false; const [r, g, b] = rgb(c.hex); return Math.max(r, g, b) - Math.min(r, g, b) > 34 && r * .3 + g * .59 + b * .11 < 150; };
  return [...(d.outfits || []).flatMap((o) => o.colors || []), ...(d.palette || [])].find(strong)?.hex || '#2c5068';
}

const LINE = ['text', 'select', 'ref', 'refs', 'num', 'stats', 'tags'];
const rows = (list, n = 2) => list.reduce((out, x, i) => { if (i % n) out[out.length - 1].push(x); else out.push([x]); return out; }, []);
const lengthOf = (v) => String(Array.isArray(v) ? v.join(', ') : v ?? '').length;

export function PrintSheet({ e, views, sheet, infoFields, params, groups, shown, skip, app, dates = [], kin = [], auto, point }) {
  const { series, ents, byType } = useStudio(), root = useRef();
  const T = TYPES[e.type], isChar = e.type === 'character';
  const d = isChar ? { ...e.data, relations: relationsOf(e, ents).filter((r) => r.target) } : e.data;
  const gallery = (d.images || []).filter((x) => x?.asset);
  const art = isChar ? views.find((v) => v.slot === 'Front')?.asset || views.find((v) => v.asset && v.slot !== 'Expressions')?.asset || gallery[0]?.asset || sheet?.asset
    : crestOf(e) || views.find((v) => v.asset)?.asset || gallery[0]?.asset;
  const drawn = new Set([art, ...T.sections.flatMap((s) => s.fields).filter((f) => f.t === 'list').flatMap((f) => shown(d[f.k])).flatMap((x) => (x.image || x.images || []).map((i) => i?.asset))]), spare = gallery.filter((x) => !drawn.has(x.asset));
  const poster = isChar && art, marks = isChar ? rated(statsAt(e, ents, point)) : [], chart = marks.length > 0, scale = scaleOf(series);

  // Printing from the keyboard gets the same pages as the button.
  useEffect(() => {
    const before = () => root.current && buildBook(root.current);
    addEventListener('beforeprint', before); addEventListener('afterprint', closeBook);
    return () => { removeEventListener('beforeprint', before); removeEventListener('afterprint', closeBook); };
  }, []);

  const facts = [
    { rows: [
      ...infoFields.filter((f) => f.t !== 'colors').map((f) => ({ k: f.k, label: f.label, v: <Value f={f} v={d[f.k]} />, n: f.t === 'refs' ? 40 : lengthOf(d[f.k]) })),
      ...(isChar ? ranksOf(e, ents).filter((r) => r.group).map((r) => ({ k: r.key, label: 'Rank', v: r.name, n: lengthOf(r.name) })) : []),
      ...(isChar ? lookRows(d).filter((r) => !r.loose).map((r) => ({ k: r.label, label: r.label, v: <LookColor r={r} />, n: lengthOf(r.text) })) : []),
      ...kin.filter((t) => t.detail).map((t) => ({ k: t.id, label: t.part, v: t.detail, n: lengthOf(t.detail) })),
    ] },
    ...groups.map((g) => ({ title: g || 'Parameters', rows: params.filter((x) => x.p.data.group === g).map(({ p, value }) => ({ k: p.id, label: p.name, v: <ParamValue p={p} value={value} />, n: lengthOf(value) })) })),
    ...(e.type === 'power' ? [{ title: 'Parameters', rows: giftParams(e, ents).map(([p, v]) => ({ k: p.id, label: p.name, v: paramText(v), n: lengthOf(paramText(v)) })) }] : []),
    { title: 'Timeline', rows: dates.map((r) => ({ k: r.k, label: r.label, v: r.value, n: 40 })) },
  ].filter((g) => g.rows.length);
  const group = (g) => <div key={g.title || 'Profile'} className="pb-group"><h4>{g.title || 'Profile'}</h4>{g.rows.map((r) => <Row key={r.k} {...r} />)}</div>;
  const say = isChar && <Say e={e} />;

  const secs = T.sections.flatMap((s) => [
    <PSection key={s.id} s={s} d={d} skip={skip} shown={shown} ents={ents}
      after={(s.id === 'bonds' && auto && <div className="pb-u pb-auto">{auto}</div>) || (isChar && s.id === 'abilities' && awake(e, ents, point).length > 0 && <div className="pb-u" data-each=""><WikiGifts e={e} point={point} /></div>)} />,
    isChar && s.id === 'look' && <Model key="model" views={views} sheet={sheet} art={art} />,
    isChar && s.id === 'gear' && <Gear key="gear" list={gearOf(e, ents)} />,
  ]);
  const uniforms = isChar ? givenTo(e, ents) : ['faction', 'location'].includes(e.type) ? uniformsOfGroup(e.id, ents) : [];
  const chars = byType.character || [];

  return (
    <div className="psheet" ref={root} data-name={e.name} data-series={series?.name || ''} style={{ '--ink': inkOf(d) }}>
      {poster ? (
        <div className="pb-cover">
          <div className="pb-stage">
            <div className="pb-panel"><Dots /></div><img className="pb-art" src={assetUrl(art)} alt="" />
            <div className="pb-top"><h1>{e.name}</h1>{say}{d.epithet && <div className="pb-epi">{d.epithet}</div>}{d.summary && <p className="pb-sum"><Linked text={d.summary} /></p>}</div>
            {chart && marks.length <= 8 && <div className="pb-chart"><StatChart e={e} point={point} /></div>}
          </div>
          <div className="pb-sheet">
            <div className="pb-facts">
              {facts.slice(0, 1).map(group)}
              {chart && <div className="pb-group pb-marks"><h4>Stats</h4>{marks.map((m) => <Mark key={m.p.id} {...m} scale={scale} />)}</div>}
              {facts.slice(1).map(group)}
            </div>
          </div>
        </div>
      ) : (
        <Sec bare>
          <div className={'pb-u pb-banner' + (art ? ' has-art' : '')} data-grow="">
            {art && <img className="pb-pic" src={assetUrl(art)} alt="" />}
            <div className="pb-top"><h1>{e.name}</h1>{say}<div className="pb-epi">{d.epithet || d.topic || d.kind || T.label}</div></div>
          </div>
          {d.summary && <p className="pb-u pb-lead" data-split=""><Linked text={d.summary} /></p>}
        </Sec>
      )}
      {!poster && facts.map((g, i) => <Sec key={i} title={g.title || 'Profile'}><Facts rows={g.rows} /></Sec>)}
      {!poster && chart && <Sec title="Stats">{marks.length <= 8 ? <div className="pb-u pb-chart"><StatChart e={e} point={point} /></div> : rows(marks).map((r) => <div key={r[0].p.id} className="pb-u pb-rows two">{r.map((m) => <Mark key={m.p.id} {...m} scale={scale} />)}</div>)}</Sec>}
      {secs}
      {uniforms.length > 0 && <Sec title="Uniforms"><Tiles list={uniforms.map((u) => ({ id: u.id, name: u.name, pic: uniformPic(u), note: [u.data.occasion || ON_DUTY, (u.data.ranks || []).map((r) => rankName(r, ents)).join(', ')].filter(Boolean).join(', ') }))} /></Sec>}
      {e.type === 'location' && <>
        <Folk title="Places" list={(byType.location || []).filter((l) => l.data.parent === e.id).map((l) => ({ e: l, note: l.data.kind }))} />
        <Folk title="Notable people" list={chars.filter((c) => c.data.origin === e.id).map((c) => ({ e: c, note: c.data.occupation }))} />
      </>}
      {e.type === 'uniform' && <Folk title="Worn by" list={wearersOf(e, ents).map((c) => ({ e: c, note: ranksOf(c, ents).map((r) => r.name).join(', ') }))} />}
      {e.type === 'faction' && <Folk title="Members" list={membersOf(e.id, ents).map(({ c, note }) => ({ e: c, note }))} />}
      {e.type === 'item' && <Folk title="Wielders" list={wieldersOf(e.id, ents).map((c) => ({ e: c, note: c.data.epithet }))} />}
      {e.type === 'power' && <Folk title="Awakened in" list={holdersOf(e, ents).map(({ c, x }) => ({ e: c, note: [x.stage, unlockText(x.since?.unlock)].filter(Boolean).join(', ') }))} />}
      {e.type === 'lore' && d.param && <Sec title="Characters"><div className="pb-u pb-raw"><Holders e={e} /></div></Sec>}
      {!isChar && spare.length > 0 && <Sec title="Gallery"><Tiles list={spare.map((x) => ({ id: x.asset, pic: x.asset, name: x.caption || x.slot }))} /></Sec>}
      {(app.ch.length > 0 || app.ep.length > 0) && <Sec title="Appearances">
        {rows([...app.ch.map((c) => ['Chapter', c]), ...app.ep.map((c) => ['Episode', c])]).map((r) => <div key={r[0][1].id} className="pb-u pb-rows two">{r.map(([w, c]) => <Row key={c.id} label={`${w} ${c.data.number ?? ''}`} v={c.name} />)}</div>)}
      </Sec>}
      {d.sources?.length > 0 && <Sec title="Sources">{d.sources.map((x) => <div key={x.url} className="pb-u pb-src">{x.title || x.url}</div>)}</Sec>}
    </div>
  );
}

const Sec = ({ title, wide, bare, children }) => <section className={'pb-sec' + (wide ? ' wide' : '') + (bare ? ' bare' : '')}>{title && <h2 className="pb-h">{title}</h2>}<div className="pb-c">{children}</div></section>;
const Row = ({ label, v }) => <div className="pb-row"><small>{label}</small><div>{v}</div></div>;
const Mark = ({ p, value, scale }) => <div className="pb-row pb-mark"><small>{p.name}</small><i><b style={{ width: `${value}%` }} /></i><div>{onScale(value, scale)}</div></div>;

// Short facts go two to a line, long ones get a line of their own.
function Facts({ rows: list }) {
  const lines = [];
  for (const r of list) { const last = lines[lines.length - 1]; if (r.n > 26) lines.push([r]); else if (last?.length === 1 && last[0].n <= 26) last.push(r); else lines.push([r]); }
  return lines.map((l) => <div key={l[0].k} className={'pb-u pb-rows' + (l[0].n > 26 ? '' : ' two')}>{l.map((r) => <Row key={r.k} {...r} />)}</div>);
}

// Screentone behind the figure: rows of dots that grow toward the ground.
function Dots() {
  const out = [];
  for (let y = 0; y < 22; y++) for (let x = 0; x < 34; x++) out.push(<circle key={`${x}-${y}`} cx={x * 4 + (y % 2) * 2} cy={y * 4} r={(.25 + y * .068).toFixed(2)} />);
  return <svg className="pb-dots" viewBox="0 0 134 86">{out}</svg>;
}

function PSection({ s, d, skip, shown, ents, after }) {
  const fields = s.fields.filter((f) => !skip.has(f.k) && !['images', 'unlock', 'colors'].includes(f.t) && !isEmpty(f.t === 'list' ? shown(d[f.k]) : d[f.k]));
  const colors = s.fields.filter((f) => f.t === 'colors' && f.k === 'palette' && s.id !== 'look').flatMap((f) => d[f.k] || []).filter((c) => c?.hex);
  if (!fields.length && !after && !colors.length) return null;
  const solo = fields.length === 1, lines = fields.filter((f) => LINE.includes(f.t) && !f.quote), quotes = fields.filter((f) => f.quote), first = lines[0];
  const title = (f) => !solo && f.label !== s.label && <h3 className="pb-u" data-keep="">{f.label}</h3>;
  return (
    <Sec title={s.label}>
      {quotes.flatMap((f) => [].concat(d[f.k])).filter(Boolean).slice(0, 1).map((q) => <blockquote key={q} className="pb-u">“{q}”</blockquote>)}
      {fields.map((f) => {
        if (f === first) return <Facts key="lines" rows={lines.map((x) => ({ k: x.k, label: x.label, v: <Value f={x} v={d[x.k]} />, n: x.t === 'refs' ? 40 : lengthOf(d[x.k]) }))} />;
        if (f.quote) { const more = [].concat(d[f.k]).filter(Boolean).slice(1); return more.length > 0 && <div key={f.k} className="pb-u pb-rows"><Row label="Also says" v={more.map((q) => <div key={q}>“{q}”</div>)} /></div>; }
        if (f.t === 'long') return lengthOf(d[f.k]) < 160 && !solo && f.label !== s.label ? <div key={f.k} className="pb-u pb-rows"><Row label={f.label} v={<Linked text={d[f.k]} />} /></div> : [title(f), ...String(d[f.k]).split(/\n+/).filter((t) => t.trim()).map((t, i) => <p key={f.k + i} className="pb-u" data-split=""><Linked text={t} /></p>)];
        if (f.k === 'relations') return <Bonds key={f.k} items={shown(d[f.k])} ents={ents} />;
        if (f.t === 'list') return [title(f), <Entries key={f.k} f={f} items={shown(d[f.k])} />];
        return null;
      })}
      {colors.length > 0 && <div className="pb-u"><Swatches list={colors} /></div>}
      {after}
    </Sec>
  );
}

const Swatches = ({ list }) => <div className="pb-sw">{list.map((c, i) => <span key={i}><i style={{ background: c.hex }} />{c.name || c.hex}</span>)}</div>;

function Entries({ f, items }) {
  const text = f.of.filter((s) => s.t !== 'unlock');
  if (text.length === 1) return items.map((it) => <div key={it.id} className="pb-u pb-li"><Linked text={it[text[0].k]} /></div>);
  const titleKey = ['name', 'rule', 'target'].find((k) => f.of.some((s) => s.k === k)), img = f.of.find((s) => s.t === 'images'), colors = f.of.find((s) => s.t === 'colors');
  const tags = f.of.filter((s) => s.t === 'select' || s.k === 'rank');
  const body = f.of.filter((s) => s.k !== titleKey && !tags.includes(s) && !['images', 'unlock', 'colors', 'stats'].includes(s.t));
  const picOfIt = (it) => img && (it[img.k] || []).find((x) => x?.asset)?.asset, pics = items.some(picOfIt);
  const card = (it) => {
    const rest = body.filter((s) => !isEmpty(it[s.k])), lead = rest.find((s) => s.t === 'long' && ['description', 'detail'].includes(s.k)) || (rest.length === 1 && rest[0]);
    const note = [...tags.filter((s) => it[s.k] && !(s.k === 'rank' && it[s.k] === 'None')).map((s) => (s.k === 'rank' ? `Rank ${it[s.k]}` : it[s.k])), unlockText(it.unlock) && `From ${unlockText(it.unlock)}`].filter(Boolean).join(', ');
    return <>
      <div className="pb-eh"><b>{(titleKey === 'target' ? <Ref id={it.target} /> : it[titleKey]) || 'Untitled'}</b>{note && <small>{note}</small>}</div>
      {rest.filter((s) => s.quote).map((s) => <div key={s.k} className="pb-say">“{it[s.k]}”</div>)}
      {lead && <p><Linked text={it[lead.k]} /></p>}
      {rest.some((s) => s !== lead && !s.quote) && <div className="pb-rows">{rest.filter((s) => s !== lead && !s.quote).map((s) => <Row key={s.k} label={s.label} v={s.t === 'ref' ? <Ref id={it[s.k]} /> : <Linked text={String(it[s.k])} />} />)}</div>}
      {colors && it[colors.k]?.length > 0 && <Swatches list={it[colors.k]} />}
    </>;
  };
  if (!pics) return items.map((it) => <div key={it.id} className="pb-u pb-entry">{card(it)}</div>);
  // One picture stands beside its text, several stand side by side.
  const one = items.length === 1, across = one ? 1 : items.length === 3 || items.length > 4 ? 3 : 2;
  return rows(items, across).map((r) => <div key={r[0].id} className={'pb-u pb-look' + (one ? ' one' : across === 3 ? ' three' : '')} data-grow="">{r.map((it) => <div key={it.id}>{picOfIt(it) && <div className="pb-frame"><img src={assetUrl(picOfIt(it))} alt="" /></div>}<div>{card(it)}</div></div>)}</div>);
}

const Face = ({ x }) => { const p = x && portraitOf(x); return <span className={'pb-face' + (x?.type === 'character' ? '' : ' sq')}>{p ? <img src={assetUrl(p)} alt="" className={isBust(x, p) ? 'bust' : ''} /> : (x?.name || '?').slice(0, 1)}</span>; };
const isBust = (x, p) => (x.data.views || []).some((v) => v.asset === p && ['Close-up', 'Face'].includes(v.slot));

const Bonds = ({ items, ents }) => rows(items).map((r) => <div key={r[0].id} className="pb-u pb-folk">{r.map((it) => (
  <div key={it.id}><Face x={ents[it.target]} /><div>{relationLabel(it) && <small>{relationLabel(it)}</small>}<b><Ref id={it.target} /></b>{it.detail && <p><Linked text={it.detail} /></p>}{unlockText(it.unlock) && <small>From {unlockText(it.unlock)}</small>}</div></div>
))}</div>);

const Folk = ({ title, list }) => list.length > 0 && <Sec title={title}>{rows(list).map((r) => <div key={r[0].e.id} className="pb-u pb-folk">{r.map(({ e, note }) => <div key={e.id}><Face x={e} /><div><b>{e.name}</b>{note && <p>{note}</p>}</div></div>)}</div>)}</Sec>;

const Tiles = ({ list }) => rows(list, 3).map((r) => <div key={r[0].id} className="pb-u pb-tiles" data-grow="">{r.map((x) => <div key={x.id}>{x.pic && <div className="pb-frame"><img src={assetUrl(x.pic)} alt="" /></div>}{x.name && <b>{x.name}</b>}{x.note && <p>{x.note}</p>}</div>)}</div>);

function Model({ views, sheet, art }) {
  const at = (slot) => views.find((v) => v.asset && v.slot === slot), faces = at('Expressions'), close = at('Close-up') || at('Face');
  const all = views.filter((v) => v.asset && v !== faces), apart = faces && close && all.length > 1, stand = apart ? all.filter((v) => v !== close) : all;
  // One picture is already on the first page.
  if (!faces && (all.length ? all.length === 1 && all[0].asset === art : !sheet || sheet.asset === art)) return null;
  return (
    <Sec title="Model sheet" wide>
      {stand.length > 0 && <div className="pb-u pb-stand" data-grow="">{stand.map((v) => <figure key={v.asset}><img src={assetUrl(v.asset)} alt="" /><figcaption>{v.slot}</figcaption></figure>)}</div>}
      {!all.length && sheet && <div className="pb-u pb-big" data-grow=""><img src={assetUrl(sheet.asset)} alt="" /></div>}
      {faces && <div className={'pb-u pb-big' + (apart ? ' pair' : '')} data-grow="">{apart && <div className="pb-frame"><img src={assetUrl(close.asset)} alt="" /></div>}<img src={assetUrl(faces.asset)} alt="" /></div>}
    </Sec>
  );
}

const Gear = ({ list }) => sorted(list).map((s) => <Sec key={s.label} title={s.label === 'Belongings' ? s.label : 'Tools and weapons'}>
  {rows(s.list).map((r) => <div key={r[0].id} className="pb-u pb-folk gear">{r.map((it) => { const pic = picOf(it), abil = (it.data.abilities || []).map((a) => a.name).filter(Boolean); return (
    <div key={it.id}>{pic && <span className="pb-face sq"><img src={assetUrl(pic)} alt="" /></span>}<div><small>{it.data.kind || 'Item'}</small><b>{it.name}</b>{it.data.summary && <p>{it.data.summary}</p>}{abil.length > 0 && <p className="dim">{abil.join(', ')}</p>}</div></div>); })}</div>)}
</Sec>);
