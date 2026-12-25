// The PDF edition of a wiki page, laid out like a manga: slanted panels, figures standing in front of them, lists set like
// the wiki's side panel, and effects along the page edges that suit who or what it is about.
// This is only the material; lib/book.js puts it on pages.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { TYPES, isEmpty } from '@shared/schema.js';
import { crestOf } from '@shared/emblem.js';
import { awake, stagesOf } from '@shared/gifts.js';
import { rated, scaleOf, shown as onScale, statsAt } from '@shared/stats.js';
import { paramText } from '@shared/params.js';
import { ON_DUTY, givenTo, rankName, ranksOf, uniformPic, uniformsOfGroup, wearersOf } from '@shared/uniforms.js';
import { titleOf } from '@shared/title.js';
import { artOf } from '@shared/world.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { buildBook, closeBook } from '../lib/book.js';
import { signsOf } from '../lib/pagefx.js';
import { Say } from '../ui/names.jsx';
import { relationsOf, relationLabel } from '../ui/Relations.jsx';
import { gearOf, picOf, wieldersOf } from './Gear.jsx';
import { lookRows, LookColor, membersOf, portraitOf, Linked, Ref, Value, ParamValue, unlockText, Holders } from './Record.jsx';
import { boostText, holdersOf, giftParams } from './Gifts.jsx';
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
const list = (v) => [].concat(v ?? []).filter(Boolean);
const nameOf = (c) => (c.name ? c.name[0].toUpperCase() + c.name.slice(1) : c.hex);
const Pic = ({ id, cls = '' }) => (id ? <img src={assetUrl(id)} alt="" className={cls} /> : null);

// Finished pictures of someone or somewhere, anime stills first. A manga panel with words in it is kept apart: it can't be cropped.
function scenesWith(ok, app) {
  const has = (f) => f?.image && ok(f), few = (a, b) => (a.cast || []).length - (b.cast || []).length;
  const shots = app.ep.flatMap((x) => (x.data.scenes || []).flatMap((s) => (s.shots || []).map((f) => ({ ...f, location: f.location || s.location })))).filter(has).sort(few);
  const panels = app.ch.flatMap((x) => (x.data.pages || []).flatMap((s) => s.panels || [])).filter(has).sort(few), said = (f) => f.dialogue?.length > 0 || f.sfx?.length > 0;
  const once = (l) => [...new Set(l.map((f) => f.image))];
  return { clean: once([...shots, ...panels.filter((f) => !said(f))]), panels: once(panels.filter(said)) };
}

export function PrintSheet({ e, views, sheet, infoFields, params, groups, shown, skip, app, dates = [], kin = [], auto, point }) {
  const { series, ents, byType } = useStudio(), root = useRef();
  const T = TYPES[e.type], isChar = e.type === 'character';
  const d = isChar ? { ...e.data, relations: relationsOf(e, ents).filter((r) => r.target) } : e.data;

  // Printing from the keyboard gets the same pages as the button.
  useEffect(() => {
    const before = () => root.current && buildBook(root.current);
    addEventListener('beforeprint', before); addEventListener('afterprint', closeBook);
    return () => { removeEventListener('beforeprint', before); removeEventListener('afterprint', closeBook); };
  }, []);

  const facts = [
    ...infoFields.filter((f) => f.t !== 'colors').map((f) => ({ k: f.k, label: f.label, v: <Value f={f} v={d[f.k]} />, n: f.t === 'refs' ? 20 : lengthOf(d[f.k]) })),
    ...(isChar ? ranksOf(e, ents).filter((r) => r.group).map((r) => ({ k: r.key, label: 'Rank', v: r.name })) : []),
  ];
  const traits = kin.filter((t) => t.detail).map((t) => ({ k: t.id, label: t.part, v: t.detail }));
  const files = [
    { title: 'Timeline', rows: dates.map((r) => ({ k: r.k, label: r.label, v: r.value })) },
    ...groups.map((g) => ({ title: g || 'Parameters', rows: params.filter((x) => x.p.data.group === g).map(({ p, value }) => ({ k: p.id, label: p.name, v: <ParamValue p={p} value={value} />, n: lengthOf(value) })) })),
    ...(e.type === 'power' ? [{ title: 'Parameters', rows: giftParams(e, ents).map(([p, v]) => ({ k: p.id, label: p.name, v: paramText(v), n: lengthOf(paramText(v)) })) }] : []),
  ].filter((g) => g.rows.length);
  const p = { e, d, T, ents, byType, series, point, views, sheet, facts, traits, files, shown, skip, app, auto, say: isChar && <Say e={e} /> };
  const powers = isChar ? [...awake(e, ents, point).map((x) => x.p), ...shown(d.abilities)].map((x) => `${x.name} ${x.data?.effect || x.description || ''} ${x.visual || ''}`).join(' ') : '';
  const fits = signsOf([[4, powers], [3, `${e.name} ${d.epithet || ''} ${d.occupation || ''} ${d.kind || ''} ${d.topic || ''}`], [2, list(d.affiliation).map((id) => ents[id]?.name).join(' ')], [1, `${d.summary || ''} ${d.backstory || ''}`]]), signs = isChar ? fits : [fits[1], fits[0], fits[2]]; // a page with one effect gets the one that fits best

  return <div className="psheet" ref={root} data-name={e.name} data-series={series?.name || ''} style={{ '--ink': inkOf(d) }}><Signs.Provider value={signs}>{isChar ? <CharacterBook {...p} /> : <EntryBook {...p} />}</Signs.Provider></div>;
}

// ---------- Manga pieces ----------
const Signs = createContext(['shadow', 'wind', 'light']);
const Fx = ({ n, cls = '', ...o }) => <div className={'pb-fx ' + cls} data-fx={n} data-o={JSON.stringify(o)} />;

// Slanted panels filling a box: layout says how many stand in each row, ratio is the box's height over its width.
function panels(layout, ratio, { lean = 4, gap = 1.1, tall = [], first = 50, wide } = {}) {
  const H = 100 * ratio, sum = layout.reduce((n, _, i) => n + (tall[i] || 1), 0), ys = [0];
  layout.forEach((_, i) => ys.push(ys[i] + H * (tall[i] || 1) / sum));
  const y = (i, x) => ys[i] + (i === 0 || i === layout.length ? 0 : (i % 2 ? 1 : -1) * lean * (1 - x / 50));
  return layout.flatMap((n, i) => Array.from({ length: n }, (_, j) => {
    const x = (q, t) => (q === 0 ? 0 : q === n ? 100 : (wide ? 100 * wide.slice(0, q).reduce((a, b) => a + b, 0) : n === 2 ? (i % 2 ? first : 100 - first) : q / n * 100) + ((i + q) % 2 ? 1 : -1) * lean * (1 - 2 * t));
    const l = j ? gap / 2 : 0, r = j < n - 1 ? gap / 2 : 0, t = i ? gap / 2 : 0, b = i < layout.length - 1 ? gap / 2 : 0;
    const at = [[x(j, 0) + l, i, 0], [x(j + 1, 0) - r, i, 0], [x(j + 1, 1) - r, i + 1, 1], [x(j, 1) + l, i + 1, 1]].map(([px, row, low]) => [px, y(row, px) + (low ? -b : t)]);
    const X = at.map((p) => p[0]), Y = at.map((p) => p[1]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0, h = Math.max(...Y) - y0;
    return { left: `${x0}%`, top: `${y0 / ratio}%`, width: `${w}%`, height: `${h / ratio}%`, '--poly': `polygon(${at.map(([a, c]) => `${(a - x0) / w * 100}% ${(c - y0) / h * 100}%`).join(',')})` };
  }));
}
// Room for each picture by its shape, so a horse seen from the side stands as tall as the same horse from the front.
function useRoom(ids) {
  const [shape, setShape] = useState({}), key = ids.join();
  useEffect(() => {
    let live = true;
    Promise.all(ids.map((id) => { const im = new Image(); im.src = assetUrl(id); return im.decode().then(() => [id, im.naturalWidth / im.naturalHeight], () => [id, .4]); })).then((all) => live && setShape(Object.fromEntries(all)));
    return () => { live = false; };
  }, [key]);
  const w = ids.map((id) => shape[id] || .4), sum = w.reduce((a, b) => a + b, 0), room = w.map((x) => Math.max(x, sum * .13)), all = room.reduce((a, b) => a + b, 0);
  return { shares: room.map((x) => x / all), all };
}
const Panel = ({ at, tone = 'glow', children }) => <div className="pb-panel" style={at}><div className={'pb-in t-' + tone}>{children}</div></div>;
// Backdrops take turns, so no two panels side by side look the same.
const Back = ({ i }) => [<Fx key="f" n="focus" cls="all" line="white" r={.5} y={.45} />, <Fx key="d" n="dots" cls="all" line="glow" />, <Fx key="s" n="speed" cls="all" line="mid" />][i % 3];
const TONES = ['glow', 'soft', 'type'];
const Burst = () => { const n = 34, pts = Array.from({ length: n * 2 }, (_, i) => { const a = i / n * Math.PI, q = i % 2 ? 40 + (i * 7 % 5) * .5 : 47 + (i * 13 % 7) * .5; return `${50 + Math.cos(a) * q},${50 + Math.sin(a) * q}`; }); return <svg className="pb-burst" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points={pts.join(' ')} /></svg>; };

// Rows set like the wiki's side panel, under the headings of their groups.
const Group = ({ title, rows: all, children }) => <>{title && <div className="pb-u pb-grp" data-keep="">{title}</div>}{children}{all.map((r) => <div key={r.k} className={'pb-u pb-kv' + (r.bar != null ? ' pb-bar' : '')}><span>{r.label}</span><div>{r.v}</div>{r.bar != null && <i><u style={{ width: `${r.bar}%` }} /></i>}</div>)}</>;

// ---------- A character ----------
function CharacterBook({ e, d, T, ents, series, point, views, sheet, facts, traits, files, shown, skip, app, auto, say }) {
  const at = (...slots) => slots.map((s) => views.find((v) => v.slot === s && v.asset)?.asset).find(Boolean), turn = views.filter((v) => v.asset && !['Expressions', 'Close-up', 'Face'].includes(v.slot));
  const room = useRoom(turn.map((v) => v.asset));
  const front = at('Front', 'Three-quarter') || turn[0]?.asset || list(d.images)[0]?.asset || at('Close-up', 'Face') || sheet?.asset, close = at('Close-up', 'Face'), faces = at('Expressions');
  const place = ents[d.origin] && artOf(ents[d.origin]), crest = (d.affiliation || []).map((id) => crestOf(ents[id])).find(Boolean), isIn = (f, id) => (f.cast || []).some((c) => c.id === id), { clean: scenes, panels: lettered } = scenesWith((f) => isIn(f, e.id), app);
  const marks = rated(statsAt(e, ents, point)), scale = scaleOf(series), sec = (id) => T.sections.find((s) => s.id === id), quotes = list(d.catchphrases);
  const outfits = shown(d.outfits), same = outfits.length === 1 && turn.some((v) => v.asset === list(outfits[0].image)[0]?.asset), worn = same || (outfits.length === 1 && !list(outfits[0].image).length) ? outfits[0] : null;
  const look = lines(sec('look'), d, skip), colors = lookRows(d).filter((r) => r.c || r.loose).flatMap((r) => r.loose || [r.c]), palette = [...colors, ...list(worn?.colors)];
  const gifts = awake(e, ents, point), gear = gearOf(e, ents), relations = shown(d.relations), uniforms = givenTo(e, ents), mind = lines(sec('mind'), d, skip);
  const friends = relations.map((r) => r.target), pair = relations.length > 0 && relations.length <= 3 && scenesWith((f) => isIn(f, e.id) && friends.some((id) => isIn(f, id)), app).clean.find((x) => x !== scenes[0]);
  const alone = scenes.filter((x) => x !== pair), forms = shown(d.forms), drawnForms = forms.some((x) => list(x.image).some((i) => i.asset));
  const voice = lines(sec('voice'), d, skip), skills = shown(d.abilities).filter((a) => !gifts.some((x) => x.p.name === a.name)), told = [d.backstory, ...shown(d.arcs).map((a) => a.detail), ...shown(d.trivia).map((t) => t.fact)].join(' ').length;
  const who = [...facts, voice.length && { k: 'voice', label: 'Voice', v: ['voiceAge', 'voiceGender', 'voicePitch', 'voicePace', 'voiceAccent', 'voiceLang', 'voiceTone'].flatMap((k) => list(d[k])).join(', ') }, d.voiceDesc && { k: 'manner', label: 'How they speak', v: <Linked text={d.voiceDesc} />, n: lengthOf(d.voiceDesc) }].filter(Boolean);
  const shownIn = alone.length > 1 || lettered.length > 0;
  const wears = uniforms.map((u) => ({ id: u.id, name: u.name, pic: uniformPic(u), note: ['Uniform', (u.data.ranks || []).map((r) => rankName(r, ents)).join(', ')].filter(Boolean).join(', ') }));
  const [fa, fb, fc] = useContext(Signs), glimpse = alone[6] || (alone.length ? place : null) || null, corner = [crest, glimpse || place].filter(Boolean);
  const own = files.filter((g) => g.title !== 'Timeline'), dates = files.find((g) => g.title === 'Timeline')?.rows || [];
  const size = marks.length * 1.2 + (marks.length > 8 ? 0 : 12) + own.reduce((n, g) => n + 1.6 + g.rows.length, 0) + (d.fighting ? 4 : 0), side = at('Three-quarter', 'Right', 'Left') || front;
  const wide = !side ? 2 : size <= 40 ? 1 : size <= 84 ? 2 : 3, listed = marks.length > 0 || own.length > 0;
  const mosaic = { 1: [1], 2: [1, 1], 3: [1, 2], 4: [1, 2, 1], 5: [1, 2, 2] }, stills = alone.slice(1, 6);
  const brief = !front && who.length <= 6 && lengthOf(d.summary) < 320;
  const known = new Set(['core', 'life', 'look', 'outfits', 'stats', 'abilities', 'gear', 'forms', 'mind', 'bonds', 'story', 'voice']);

  return <>
    <Page kind={front ? 'cover' : 'cover plain'}>
      <div className="pb-decor">
        {front ? <>{place ? <Pic id={place} cls="pb-place" /> : <Fx n="focus" cls="all" line="deep" r={.55} />}<Pic id={front} cls="pb-hero" /></> : <div className="pb-letter">{e.name.slice(0, 1)}</div>}
      </div>
      <div className="pb-u pb-title">
        <SeriesMark series={series} />
        <div className="pb-plate">{d.epithet && <div className="pb-epi">{d.epithet}</div>}<h1>{e.name}</h1>{say}{brief && <Brief text={d.summary} facts={who} />}</div>
      </div>
    </Page>

    {!brief && <Page kind={'who' + (close || front ? '' : ' bare')}>
      {(close || front) && <div className="pb-decor">
        <div className="pb-art">{panels(corner.length ? [1, corner.length] : [1], 200 / 136, { tall: [1.9, 1], lean: 7, gap: 1.6, first: 62 }).map((at, i) => (i === 0
          ? <Panel key={i} at={at}><Fx n="focus" cls="all" line="white" r={.55} y={.5} /><Pic id={close || front} cls={close ? 'pb-bust' : 'pb-bust far'} /></Panel>
          : <Panel key={i} at={at} tone="deep">{corner[i - 1] === crest ? <><Fx n="dots" cls="all" line="type" /><Pic id={crest} cls="pb-crest" /></> : <Pic id={corner[i - 1]} cls="pb-place" />}</Panel>))}</div>
        <Fx n={fb} cls="low" />
        {d.summary && <div className="pb-say" data-fit=""><p><Linked text={d.summary} /></p></div>}
      </div>}
      {!(close || front) && d.summary && <p className="pb-u pb-lead" data-split=""><Linked text={d.summary} /></p>}
      <Group title={close || front ? e.name : 'Profile'} rows={facts} />
      {traits.length > 0 && <Group title="Traits" rows={traits} />}
      {who.length > facts.length && <Group title="Voice" rows={who.slice(facts.length)} />}
      {dates.length > 0 && <Group title="Timeline" rows={dates} />}
    </Page>}

    {listed && <Page kind={`stats w${wide}`} title={marks.length ? 'Stats' : 'Files'}>
      <div className="pb-decor">{wide < 3 && <Fx n="speed" cls="all" line="type" />}<Fx n={fa} cls="tall" />{wide < 3 && <Pic id={side} cls="pb-side" />}</div>
      {marks.length > 0 && <Group title={marks.length > 8 || own.length ? 'Stats' : null} rows={marks.map((m) => ({ k: m.p.id, label: m.p.name, v: onScale(m.value, scale), bar: m.value }))}>{marks.length <= 8 && <div className="pb-u pb-chart"><StatChart e={e} point={point} /></div>}</Group>}
      {d.fighting && marks.length > 0 && <><div className="pb-u pb-grp" data-keep="">Fighting style</div><p className="pb-u pb-note"><Linked text={d.fighting} /></p></>}
      {own.map((g) => <Group key={g.title} title={g.title} rows={g.rows} />)}
    </Page>}

    {(turn.length > 0 || look.length > 0 || palette.length > 0) && <Page kind="design" title="Design">
      {turn.length > 1 && <div className="pb-u pb-stand" data-grow="" style={{ '--tall': `${Math.min(140, Math.round(205 / room.all + 20))}mm` }}>{panels([turn.length], .7, { lean: 2.6, gap: .9, wide: room.shares }).map((at, i) => <Panel key={i} at={at} tone={TONES[i % 2]}><Back i={i} /></Panel>)}{turn.map((v, i) => <figure key={v.asset} style={{ flexGrow: room.shares[i] }}><Pic id={v.asset} /><figcaption>{v.slot}</figcaption></figure>)}</div>}
      {palette.length > 0 && <Palette list={palette} />}
      {worn && <div className="pb-u pb-worn"><h3>{worn.name || 'Outfit'}</h3><p><Linked text={worn.description} /></p></div>}
      <Pairs rows={look} />
    </Page>}

    {outfits.length > 0 && !worn && <Page kind="outfits" title="Outfits"><Looks f={sec('outfits').fields.find((f) => f.k === 'outfits')} items={outfits} /></Page>}

    {(faces || quotes.length > 0 || mind.length > 0 || d.goals) && <Page kind="mind tint" title={quotes.length ? null : 'Personality'}>
      <div className="pb-decor"><Fx n="focus" cls="all" line="mid" y={.2} r={.62} /><Fx n={fb} cls="low" /></div>
      {quotes[0] && <blockquote className="pb-u"><Burst /><span>{quotes[0]}</span></blockquote>}
      {faces && <div className="pb-u pb-faces" data-grow=""><Pic id={faces} /></div>}
      {list(d.traits).length > 0 && <div className="pb-u pb-traits">{d.traits.map((t) => <span key={t}>{t}</span>)}</div>}
      <Pairs rows={[d.goals && { k: 'goals', label: 'Goals', v: <Linked text={d.goals} />, n: lengthOf(d.goals) }, ...mind.filter((r) => r.k !== 'traits')].filter(Boolean)} />
      {quotes.length > 1 && <div className="pb-u pb-more">{quotes.slice(1).map((q) => <p key={q}>“{q}”</p>)}</div>}
    </Page>}

    {(shown(d.abilities).length > 0 || gifts.length > 0 || (d.fighting && !marks.length) || (forms.length > 0 && !drawnForms)) && <Page kind={'skills dark' + (skills.length + gifts.length + forms.length <= 2 ? ' few' : '') + (front ? '' : ' bare')} title="Abilities">
      <div className="pb-decor">{front && <div className="pb-slab"><Panel at={{ inset: 0, '--poly': 'polygon(30% 0, 100% 0, 100% 100%, 0 100%)' }}><Fx n="focus" cls="all" line="white" x={.6} y={.45} r={.7} /></Panel></div>}<Fx n={fa} cls="tall" /><Pic id={at('Left', 'Right', 'Back', 'Three-quarter') || front} cls="pb-side" /></div>
      {d.fighting && !marks.length && <p className="pb-u pb-lead"><Linked text={d.fighting} /></p>}
      {gifts.map((x) => { const st = stagesOf(x.p).find((s) => s.name === x.stage), g = x.p.data, up = boostText(x, ents, scale); return (
        <Skill key={x.p.id} name={x.p.name} note={[x.stage, unlockText(x.since?.unlock) && `From ${unlockText(x.since.unlock)}`].filter(Boolean).join(', ')} text={[g.effect || g.summary, st?.description].filter(Boolean).join(' ')} small={[['Awakened by', x.since?.detail], ['Cost and limits', g.limits], ['In use', up]]} />); })}
      {skills.map((a) => <Skill key={a.id} name={a.name} call={a.chant} note={[a.type, a.rank && a.rank !== 'None' && `Rank ${a.rank}`, unlockText(a.unlock) && `From ${unlockText(a.unlock)}`].filter(Boolean).join(', ')} text={a.description} small={[['Looks like', a.visual], ['Cost and limits', a.limits]]} />)}
      {!drawnForms && forms.map((f) => <Skill key={f.id} name={f.name} note={['Transformation', unlockText(f.unlock) && `From ${unlockText(f.unlock)}`].filter(Boolean).join(', ')} text={f.appearance} small={[['Trigger', f.trigger], ['Power', f.effects], ['Duration and cost', f.cost]]} />)}
    </Page>}

    {drawnForms && <Page kind="outfits" title="Transformations"><Looks f={sec('forms').fields.find((f) => f.k === 'forms')} items={forms} /></Page>}
    {(gear.length > 0 || wears.length > 0) && <Page kind="gear" title={gear.length ? 'Gear' : 'Uniforms'} foot={fc}><Mosaic list={[...gear.map((it) => ({ id: it.id, name: it.name, pic: picOf(it), note: it.data.summary || it.data.kind })), ...wears]} /></Page>}

    {(relations.length > 0 || auto) && <Page kind={'bonds' + (pair ? ' paired' : '')} title="Bonds" foot={pair ? null : fb}>
      {pair && <div className="pb-decor"><div className="pb-under"><Panel at={{ inset: 0, '--poly': 'polygon(0 12%, 100% 0, 100% 100%, 0 100%)' }}><Pic id={pair} cls="pb-place" /></Panel></div></div>}
      <Cast list={relations.map((it) => ({ id: it.id, x: ents[it.target], label: relationLabel(it), name: <Ref id={it.target} />, note: it.detail && <Linked text={it.detail} /> }))} low={!!pair} />
      {auto && <div className="pb-u pb-auto">{auto}</div>}
    </Page>}

    {(d.backstory || shown(d.arcs).length > 0 || shown(d.trivia).length > 0) && <Page kind={'story' + (scenes[0] || place ? (told < 420 ? ' brief' : '') : ' bare') + (told > 1500 ? ' long' : '')} title="History">
      {(scenes[0] || place) && <div className="pb-decor"><div className="pb-over"><Panel at={{ inset: 0, '--poly': 'polygon(0 0, 100% 0, 100% 86%, 0 100%)' }}><Pic id={scenes[0] || place} cls="pb-place" /></Panel></div><Fx n={fc} cls="low" /></div>}
      <Prose text={d.backstory} />
      {shown(d.arcs).map((a) => <div key={a.id} className="pb-u pb-arc" data-split=""><h3>{a.name || 'Untitled'}</h3>{unlockText(a.unlock) && <small>{unlockText(a.unlock)}</small>}<p><Linked text={a.detail} /></p></div>)}
      {shown(d.trivia).length > 0 && <h3 className="pb-u" data-keep="">Trivia</h3>}
      {shown(d.trivia).map((t) => <div key={t.id} className="pb-u pb-li"><Linked text={t.fact} /></div>)}
    </Page>}

    {shownIn && <Page kind={'scenes' + (stills.length ? '' : ' lettered')} title="In the story">
      {stills.length > 0 ? <div className="pb-decor"><div className="pb-full">{panels(mosaic[stills.length], 259 / 210, { lean: 5, gap: 1.3, first: 56 }).map((at, i) => <Panel key={i} at={at}><Pic id={stills[i]} cls="pb-place" /></Panel>)}</div></div>
        : <div className="pb-decor"><Fx n="dots" cls="all" line="mid" /></div>}
      {stills.length > 0 ? <div className="pb-u" /> : lettered.slice(0, 2).map((id) => <div key={id} className="pb-u pb-whole" data-grow=""><Pic id={id} /></div>)}
    </Page>}

    {T.sections.filter((s) => !known.has(s.id)).map((s) => <Generic key={s.id} s={s} d={d} skip={skip} shown={shown} />)}
    {brief && dates.length > 0 && <Page kind="file" title="Timeline" flow><Pairs rows={dates} /></Page>}
    {(app.ch.length + app.ep.length > 2 || !dates.length) && (app.ch.length > 0 || app.ep.length > 0) && <Page kind="file" title="Appearances" flow><Appears app={app} /></Page>}
    <Sources list={d.sources} />
  </>;
}

// ---------- A place, clan, item, power, creature, uniform or piece of lore ----------
function EntryBook({ e, d, T, ents, byType, series, views, facts, files, shown, skip, app }) {
  const gallery = list(d.images).filter((x) => x.asset), crest = crestOf(e), art = crest || views.find((v) => v.asset)?.asset || gallery[0]?.asset || (e.type === 'location' && artOf(e));
  const drawn = new Set([art, ...T.sections.flatMap((s) => s.fields).filter((f) => f.t === 'list').flatMap((f) => shown(d[f.k])).flatMap((x) => list(x.image || x.images).map((i) => i.asset))]), spare = gallery.filter((x) => !drawn.has(x.asset));
  const chars = byType.character || [], uniforms = ['faction', 'location'].includes(e.type) ? uniformsOfGroup(e.id, ents) : [], palette = T.sections.flatMap((s) => s.fields).filter((f) => f.t === 'colors').flatMap((f) => list(d[f.k])).filter((c) => c.hex);
  const near = e.type === 'faction' ? membersOf(e.id, ents).map((x) => x.c.id) : e.type === 'item' ? wieldersOf(e.id, ents).map((c) => c.id) : e.type === 'power' ? holdersOf(e, ents).map((x) => x.c.id) : [];
  const [scene] = (near.length || e.type === 'location' ? scenesWith((f) => (f.location === e.id && f.cast?.length > 0) || (f.cast || []).some((c) => near.includes(c.id)), e.type === 'location' ? app : { ch: byType.chapter || [], ep: byType.episode || [] }) : { clean: [] }).clean;
  const brief = !art && facts.length <= 6 && lengthOf(d.summary) < 320;
  const [, fb] = useContext(Signs), sided = facts.length + palette.length > 0, beside = sided && facts.length + files.reduce((n, g) => n + 1 + g.rows.length, 0) <= 34;
  return <>
    <Page kind={art ? 'cover thing' : 'cover plain'}>
      <div className="pb-decor">{art ? <Pic id={art} cls="pb-hero" /> : <div className="pb-letter">{e.name.slice(0, 1)}</div>}</div>
      <div className="pb-u pb-title"><SeriesMark series={series} /><div className="pb-plate"><div className="pb-epi">{d.topic || d.kind || T.label}</div><h1>{e.name}</h1>{brief && <Brief text={d.summary} facts={facts} />}</div></div>
    </Page>
    {!brief && <Page kind={'file' + (sided ? ' side' : '') + (scene ? ' banded' : '')}>
      {(scene || sided) && <div className="pb-decor">
        {scene && <div className="pb-over"><Panel at={{ inset: 0, '--poly': 'polygon(0 0, 100% 0, 100% 100%, 0 82%)' }}><Pic id={scene} cls="pb-place" /></Panel></div>}
        <Fx n={fb} cls="low" />
        {sided && <div className="pb-aside" data-fit=""><Group title={e.name} rows={facts} />{beside && files.map((g) => <Group key={g.title} title={g.title} rows={g.rows} />)}{palette.length > 0 && <div className="pb-tints">{palette.map((c, i) => <span key={i}><i style={{ background: c.hex }} />{nameOf(c)}</span>)}</div>}</div>}
      </div>}
      {d.summary ? <p className="pb-u pb-lead" data-split=""><Linked text={d.summary} /></p> : <div className="pb-u" />}
    </Page>}
    {T.sections.map((s) => <Generic key={s.id} s={s} d={d} skip={skip} shown={shown} />)}
    {uniforms.length > 0 && <Page kind="file" title="Uniforms" flow><Tiles list={uniforms.map((u) => ({ id: u.id, name: u.name, pic: uniformPic(u), note: u.data.occasion || ON_DUTY }))} /></Page>}
    {e.type === 'location' && <>
      <Folk title="Places" list={(byType.location || []).filter((l) => l.data.parent === e.id).map((l) => ({ e: l, note: l.data.kind }))} />
      <Folk title="Notable people" list={chars.filter((c) => c.data.origin === e.id).map((c) => ({ e: c, note: c.data.occupation }))} />
    </>}
    {e.type === 'uniform' && <Folk title="Worn by" list={wearersOf(e, ents).map((c) => ({ e: c, note: ranksOf(c, ents).map((r) => r.name).join(', ') }))} />}
    {e.type === 'faction' && <Folk title="Members" list={membersOf(e.id, ents).map(({ c, note }) => ({ e: c, note }))} />}
    {e.type === 'item' && <Folk title="Wielders" list={wieldersOf(e.id, ents).map((c) => ({ e: c, note: c.data.epithet }))} />}
    {e.type === 'power' && <Folk title="Awakened in" list={holdersOf(e, ents).map(({ c, x }) => ({ e: c, note: [x.stage, unlockText(x.since?.unlock)].filter(Boolean).join(', ') }))} />}
    {e.type === 'lore' && d.param && <Page kind="file" title="Characters" flow><div className="pb-u pb-raw"><Holders e={e} /></div></Page>}
    {spare.length > 0 && <Page kind="file" title="Gallery" flow><Mosaic list={spare.map((x) => ({ id: x.asset, pic: x.asset, name: x.caption || x.slot }))} /></Page>}
    {(brief || !beside) && files.map((g) => <Page key={g.title} kind="file" title={g.title} flow><Pairs rows={g.rows} /></Page>)}
    {(app.ch.length > 0 || app.ep.length > 0) && <Page kind="file" title="Appearances" flow><Appears app={app} /></Page>}
    <Sources list={d.sources} />
  </>;
}

// ---------- Pieces ----------
// kind names the look of the page; flow lets it share a page of the same kind with what came before.
// foot is the effect along its lower edge, and along that of every page it runs on to.
function Page({ kind, title, flow, foot, children }) {
  const signs = useContext(Signs), low = foot === undefined ? signs[1] : foot;
  return <section className="pb-sec" data-page={kind} data-flow={flow ? '' : undefined}>{low && <div className="pb-tail"><Fx n={low} cls="low" /></div>}{title && <h2 className="pb-h"><Fx n="brush" cls="stroke" ink={/dark|stats/.test(kind) ? '#16181c' : 'deep'} /><span>{title}</span></h2>}<div className="pb-c">{children}</div></section>;
}
const SeriesMark = ({ series }) => { const logo = titleOf(series); return logo ? <Pic id={logo} cls="pb-logo" /> : <div className="pb-series">{series?.name}</div>; };

// Where there is little to say, the cover says it.
const Brief = ({ text, facts }) => <div className="pb-brief">{text && <p className="pb-lead"><Linked text={text} /></p>}<Pairs rows={facts} /></div>;

const lines = (s, d, skip) => (s?.fields || []).filter((f) => !skip.has(f.k) && LINE.includes(f.t) && !f.quote && !isEmpty(d[f.k])).map((f) => ({ k: f.k, label: f.label, v: <Value f={f} v={d[f.k]} />, n: lengthOf(d[f.k]) }));

// Short facts in two columns of the same small rows; a long one gets the whole width.
function Pairs({ rows: all }) {
  const out = [];
  for (const r of all) { const last = out[out.length - 1]; if (r.n > 60) out.push([r]); else if (last?.length === 1 && !(last[0].n > 60)) last.push(r); else out.push([r]); }
  return out.map((l) => <div key={l[0].k} className={'pb-u pb-pair' + (l[0].n > 60 ? ' long' : '')}>{l.map((r) => <div key={r.k} className="pb-kv"><span>{r.label}</span><div>{r.v}</div></div>)}</div>);
}
const Palette = ({ list: all }) => <div className="pb-u pb-palette">{all.map((c, i) => <span key={i}><i style={{ background: c.hex }} />{nameOf(c)}</span>)}</div>;

// Things in slanted panels, their names below. One alone gets the whole width.
// Each name stands under its own panel.
const under = (n, first) => (n === 2 ? { gridTemplateColumns: `${100 - first}fr ${first}fr` } : undefined);
const Mosaic = ({ list: all }) => rows(all).map((r, n) => <div key={r[0].id} className="pb-u pb-mosaic">
  <div className={'pb-strip' + (all.length <= 2 ? ' big' : '')} data-grow="">{panels([r.length], .5, { lean: n % 2 ? -4 : 4, gap: 1.4, first: n % 2 ? 42 : 58 }).map((at, i) => <Panel key={i} at={at} tone={TONES[(n + i) % 3]}><Back i={n + i} />{r[i].pic && <Pic id={r[i].pic} cls="pb-obj" />}</Panel>)}</div>
  <div className={'pb-names n' + r.length} style={under(r.length, n % 2 ? 42 : 58)}>{r.map((x) => <div key={x.id}><h3>{x.name}</h3>{x.note && <p>{x.note}</p>}</div>)}</div></div>);

// The people in someone's life, face by face across the page.
const Cast = ({ list: all, low }) => rows(all, all.length === 4 ? 2 : 3).map((r, n) => <div key={r[0].id} className="pb-u pb-mosaic">
  <div className={'pb-strip' + (all.length <= 3 && !low ? ' big' : '')} data-grow="">{panels([r.length], .5, { lean: n % 2 ? -3 : 3, gap: 1.4, first: 50 }).map((at, i) => { const { face, bust } = faceOf(r[i].x); return <Panel key={i} at={at} tone={TONES[(n + i) % 3]}><Back i={n + i} />{face ? <Pic id={face} cls={bust ? 'pb-head' : 'pb-head far'} /> : <b className="pb-init">{(r[i].x?.name || '?').slice(0, 1)}</b>}</Panel>; })}</div>
  <div className={'pb-names n' + r.length} style={under(r.length, 50)}>{r.map((x) => <div key={x.id}>{x.label && <small>{x.label}</small>}<h3>{x.name}</h3>{x.note && <p>{x.note}</p>}</div>)}</div></div>);
const faceOf = (x) => { const face = x && portraitOf(x); return { face, bust: face && (x.data.views || []).some((v) => v.asset === face && ['Close-up', 'Face'].includes(v.slot)) }; };

const Prose = ({ text }) => String(text || '').split(/\n+/).filter((t) => t.trim()).map((t, i) => <p key={i} className="pb-u pb-prose" data-split=""><Linked text={t} /></p>);
const Skill = ({ name, note, call, text, small }) => <div className="pb-u pb-skill"><div><h3>{name || 'Untitled'}</h3>{note && <small>{note}</small>}</div>{call && <div className="pb-call">“{call}”</div>}{text && <p><Linked text={text} /></p>}{small.some(([, v]) => v) && <div className="pb-rows n2">{small.filter(([, v]) => v).map(([label, v]) => <div key={label} className="pb-row"><small>{label}</small><div><Linked text={String(v)} /></div></div>)}</div>}</div>;

// Outfits, transformations, scenes of a place: the picture large, the words under or beside it.
function Looks({ f, items }) {
  const img = f.of.find((s) => s.t === 'images'), colors = f.of.find((s) => s.t === 'colors'), text = f.of.filter((s) => ['long', 'text'].includes(s.t) && s.k !== 'name');
  const pic = (it) => img && list(it[img.k]).find((x) => x.asset)?.asset, one = items.length === 1, across = items.length === 3 ? 3 : 2;
  return rows(items, one ? 1 : across).map((r) => <div key={r[0].id} className={'pb-u pb-looks' + (one ? ' one' : across === 3 ? ' three' : '') + (r.some(pic) ? '' : ' words')} data-grow="">{r.map((it) => <div key={it.id}>
    {pic(it) && <div className="pb-frame"><Pic id={pic(it)} /></div>}
    <div><h3>{it.name || 'Untitled'}</h3>{unlockText(it.unlock) && <small>From {unlockText(it.unlock)}</small>}
      {text.filter((s) => !isEmpty(it[s.k])).map((s) => <p key={s.k}>{text.length > 2 && <small>{s.label}</small>}<Linked text={it[s.k]} /></p>)}
      {colors && list(it[colors.k]).length > 0 && <div className="pb-palette sm">{it[colors.k].map((c, i) => <span key={i}><i style={{ background: c.hex }} />{nameOf(c)}</span>)}</div>}</div>
  </div>)}</div>);
}

const Tiles = ({ list: all }) => rows(all, 3).map((r) => <div key={r[0].id} className="pb-u pb-tiles" data-grow="">{r.map((x) => <div key={x.id}>{x.pic && <div className="pb-frame"><Pic id={x.pic} /></div>}{x.name && <h3>{x.name}</h3>}{x.note && <p>{x.note}</p>}</div>)}</div>);

function Person({ x, name, note }) {
  const { face, bust } = faceOf(x);
  return <div className="pb-person"><span className={'pb-face' + (x?.type === 'character' ? '' : ' sq')}>{face ? <Pic id={face} cls={bust ? 'bust' : ''} /> : (x?.name || '?').slice(0, 1)}</span><b>{name}</b>{note && <p>{note}</p>}</div>;
}
const Folk = ({ title, list: all }) => all.length > 0 && <Page kind="file" title={title} flow>{all.length <= 6 && all.every((x) => x.e.type === 'character') ? <Cast low list={all.map(({ e, note }) => ({ id: e.id, x: e, name: e.name, note }))} />
  : rows(all, 3).map((r) => <div key={r[0].e.id} className="pb-u pb-people">{r.map(({ e, note }) => <Person key={e.id} x={e} name={e.name} note={note} />)}</div>)}</Page>;
const Appears = ({ app }) => <Pairs rows={[...app.ch.map((c) => ({ k: c.id, label: `Chapter ${c.data.number ?? ''}`, v: c.name })), ...app.ep.map((c) => ({ k: c.id, label: `Episode ${c.data.number ?? ''}`, v: c.name }))]} />;
const Sources = ({ list: all }) => all?.length > 0 && <Page kind="file" title="Sources" flow>{all.map((x) => <div key={x.url} className="pb-u pb-src">{x.title || x.url}</div>)}</Page>;

// Any other section, from its fields alone, so a field added to the schema shows up here too.
function Generic({ s, d, skip, shown }) {
  const fields = s.fields.filter((f) => !skip.has(f.k) && !['images', 'unlock', 'colors'].includes(f.t) && !isEmpty(f.t === 'list' ? shown(d[f.k]) : d[f.k]));
  if (!fields.length) return null;
  const solo = fields.length === 1, short = lines(s, d, skip), named = (f) => !solo && f.label !== s.label;
  return <Page kind="file" title={s.label} flow>
    {fields.filter((f) => f.quote).flatMap((f) => list(d[f.k])).map((q) => <blockquote key={q} className="pb-u sm">“{q}”</blockquote>)}
    <Pairs rows={[...short, ...(solo ? [] : fields.filter((f) => f.t === 'long' && lengthOf(d[f.k]) < 160).map((f) => ({ k: f.k, label: f.label, v: <Linked text={d[f.k]} />, n: 99 })))]} />
    {fields.map((f) => {
      if (f.t === 'long' && (solo || lengthOf(d[f.k]) >= 160)) return [named(f) && <h3 key={f.k} className="pb-u" data-keep="">{f.label}</h3>, <Prose key={f.k + 't'} text={d[f.k]} />];
      if (f.t !== 'list') return null;
      const items = shown(d[f.k]), text = f.of.filter((x) => x.t !== 'unlock'), head = ['name', 'rule'].find((k) => text.some((x) => x.k === k)), pics = f.of.find((x) => x.t === 'images');
      return [named(f) && <h3 key={f.k} className="pb-u pb-sub" data-keep="">{f.label}</h3>,
        !head ? items.map((it) => <div key={it.id} className="pb-u pb-li"><Linked text={text.map((x) => it[x.k]).filter((v) => typeof v === 'string').join(', ')} /></div>)
          : pics && items.some((it) => list(it[pics.k]).some((x) => x.asset)) ? <Looks key={f.k + 'l'} f={f} items={items} />
            : items.map((it) => <Skill key={it.id} name={it[head]} note={unlockText(it.unlock) && `From ${unlockText(it.unlock)}`} text={it.description || it.detail} small={text.filter((x) => ![head, 'description', 'detail'].includes(x.k) && typeof it[x.k] === 'string').map((x) => [x.label, it[x.k]])} />)];
    })}
  </Page>;
}
