// The PDF edition of a wiki page, made like an art book: one idea to a page, the pictures first.
// This is only the material; lib/book.js puts it on pages.
import { useEffect, useRef } from 'react';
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
    ...kin.filter((t) => t.detail).map((t) => ({ k: t.id, label: t.part, v: t.detail, n: lengthOf(t.detail) })),
  ];
  const files = [
    { title: 'Timeline', rows: dates.map((r) => ({ k: r.k, label: r.label, v: r.value })) },
    ...groups.map((g) => ({ title: g || 'Parameters', rows: params.filter((x) => x.p.data.group === g).map(({ p, value }) => ({ k: p.id, label: p.name, v: <ParamValue p={p} value={value} />, n: lengthOf(value) })) })),
    ...(e.type === 'power' ? [{ title: 'Parameters', rows: giftParams(e, ents).map(([p, v]) => ({ k: p.id, label: p.name, v: paramText(v), n: lengthOf(paramText(v)) })) }] : []),
  ].filter((g) => g.rows.length);
  const p = { e, d, T, ents, byType, series, point, views, sheet, facts, files, shown, skip, app, auto, say: isChar && <Say e={e} /> };

  return <div className="psheet" ref={root} data-name={e.name} data-series={series?.name || ''} style={{ '--ink': inkOf(d) }}>{isChar ? <CharacterBook {...p} /> : <EntryBook {...p} />}</div>;
}

// ---------- A character ----------
function CharacterBook({ e, d, T, ents, series, point, views, sheet, facts, files, shown, skip, app, auto, say }) {
  const at = (...slots) => slots.map((s) => views.find((v) => v.slot === s && v.asset)?.asset).find(Boolean), turn = views.filter((v) => v.asset && !['Expressions', 'Close-up', 'Face'].includes(v.slot));
  const front = at('Front', 'Three-quarter') || turn[0]?.asset || list(d.images)[0]?.asset || at('Close-up', 'Face') || sheet?.asset, close = at('Close-up', 'Face'), faces = at('Expressions');
  const place = ents[d.origin] && artOf(ents[d.origin]), crest = (d.affiliation || []).map((id) => crestOf(ents[id])).find(Boolean), isIn = (f, id) => (f.cast || []).some((c) => c.id === id), { clean: scenes, panels } = scenesWith((f) => isIn(f, e.id), app);
  const marks = rated(statsAt(e, ents, point)), scale = scaleOf(series), sec = (id) => T.sections.find((s) => s.id === id), quotes = list(d.catchphrases);
  const outfits = shown(d.outfits), same = outfits.length === 1 && turn.some((v) => v.asset === list(outfits[0].image)[0]?.asset), worn = same || (outfits.length === 1 && !list(outfits[0].image).length) ? outfits[0] : null;
  const look = lines(sec('look'), d, skip), colors = lookRows(d).filter((r) => r.c || r.loose).flatMap((r) => r.loose || [r.c]), palette = [...colors, ...list(worn?.colors)];
  const gifts = awake(e, ents, point), gear = gearOf(e, ents), relations = shown(d.relations), uniforms = givenTo(e, ents), mind = lines(sec('mind'), d, skip);
  const friends = relations.map((r) => r.target), pair = relations.length > 0 && relations.length <= 3 && scenesWith((f) => isIn(f, e.id) && friends.some((id) => isIn(f, id)), app).clean.find((x) => x !== scenes[0]);
  const alone = scenes.filter((x) => x !== pair), forms = shown(d.forms), drawnForms = forms.some((x) => list(x.image).some((i) => i.asset)), stand = marks.length > 0 && marks.length <= 8;
  const voice = lines(sec('voice'), d, skip), skills = shown(d.abilities).filter((a) => !gifts.some((x) => x.p.name === a.name)), told = [d.backstory, ...shown(d.arcs).map((a) => a.detail), ...shown(d.trivia).map((t) => t.fact)].join(' ').length;
  const who = [...facts, voice.length && { k: 'voice', label: 'Voice', v: ['voiceAge', 'voiceGender', 'voicePitch', 'voicePace', 'voiceAccent', 'voiceLang', 'voiceTone'].flatMap((k) => list(d[k])).join(', ') }, d.voiceDesc && { k: 'manner', label: 'How they speak', v: <Linked text={d.voiceDesc} />, n: lengthOf(d.voiceDesc) }].filter(Boolean);
  const shownIn = alone.length > 1 || panels.length > 0;
  const wears = uniforms.map((u) => ({ id: u.id, name: u.name, pic: uniformPic(u), note: ['Uniform', (u.data.ranks || []).map((r) => rankName(r, ents)).join(', ')].filter(Boolean).join(', ') }));
  const brief = !front && who.length <= 6 && lengthOf(d.summary) < 320;
  const known = new Set(['core', 'life', 'look', 'outfits', 'stats', 'abilities', 'gear', 'forms', 'mind', 'bonds', 'story', 'voice']);

  return <>
    <Page kind={front ? 'cover' : 'cover plain'}>
      <div className="pb-decor">
        {front ? <>{place ? <Pic id={place} cls="pb-place" /> : <Pic id={at('Three-quarter', 'Close-up') || front} cls="pb-ghost" />}<div className="pb-veil" /><Pic id={front} cls="pb-hero" /><div className="pb-veil low" /></> : <div className="pb-letter">{e.name.slice(0, 1)}</div>}
      </div>
      <div className="pb-u pb-title">
        <SeriesMark series={series} />
        <div>{d.epithet && <div className="pb-epi">{d.epithet}</div>}<h1>{e.name}</h1>{say}{brief && <Brief text={d.summary} facts={who} />}</div>
      </div>
    </Page>

    {!brief && <Page kind={'who' + (close || front ? '' : ' bare')}>
      {(close || front) && <div className="pb-decor pb-band">{crest && <Pic id={crest} cls="pb-crest" />}<Pic id={close || front} cls={close ? 'pb-bust' : 'pb-bust far'} /></div>}
      {d.summary && <p className="pb-u pb-lead" data-split=""><Linked text={d.summary} /></p>}
      <Facts rows={who} n={3} />
    </Page>}

    {marks.length > 0 && <Page kind={'stats dark' + (marks.length > 16 || !front ? ' many' : '')} title="Stats">
      {marks.length <= 16 && <div className="pb-decor"><Pic id={at('Three-quarter', 'Right', 'Left') || front} cls="pb-side" /></div>}
      {marks.length <= 8 ? <div className="pb-u pb-chart"><StatChart e={e} point={point} /></div> : rows(marks, marks.length > 16 || !front ? 2 : 1).map((r) => <div key={r[0].p.id} className="pb-u pb-marks">{r.map((m) => <div key={m.p.id}><span>{m.p.name}</span><b>{onScale(m.value, scale)}</b><i><u style={{ width: `${m.value}%` }} /></i></div>)}</div>)}
      {d.fighting && stand && <div className="pb-u pb-fight"><h3>Fighting style</h3><p><Linked text={d.fighting} /></p></div>}
    </Page>}

    {(turn.length > 0 || look.length > 0 || palette.length > 0) && <Page kind="design" title="Design">
      {turn.length > 1 && <div className="pb-u pb-stand" data-grow="">{turn.map((v) => <figure key={v.asset}><Pic id={v.asset} /><figcaption>{v.slot}</figcaption></figure>)}</div>}
      {palette.length > 0 && <div className="pb-u pb-palette">{palette.map((c, i) => <span key={i}><i style={{ background: c.hex }} />{c.name || c.hex}</span>)}</div>}
      {worn && <div className="pb-u pb-worn"><h3>{worn.name || 'Outfit'}</h3><p><Linked text={worn.description} /></p></div>}
      <Facts rows={look} />
    </Page>}

    {outfits.length > 0 && !worn && <Page kind="outfits" title="Outfits"><Looks f={sec('outfits').fields.find((f) => f.k === 'outfits')} items={outfits} /></Page>}

    {(faces || quotes.length > 0 || mind.length > 0 || d.goals) && <Page kind="mind tint" title={quotes.length ? null : 'Personality'}>
      {quotes[0] && <blockquote className="pb-u">“{quotes[0]}”</blockquote>}
      {faces && <div className="pb-u pb-faces" data-grow=""><Pic id={faces} /></div>}
      {list(d.traits).length > 0 && <div className="pb-u pb-traits">{d.traits.map((t) => <span key={t}>{t}</span>)}</div>}
      <Facts rows={[d.goals && { k: 'goals', label: 'Goals', v: <Linked text={d.goals} />, n: lengthOf(d.goals) }, ...mind.filter((r) => r.k !== 'traits')].filter(Boolean)} />
      {quotes.length > 1 && <div className="pb-u pb-more">{quotes.slice(1).map((q) => <p key={q}>“{q}”</p>)}</div>}
    </Page>}

    {(shown(d.abilities).length > 0 || gifts.length > 0 || (d.fighting && !stand) || (forms.length > 0 && !drawnForms)) && <Page kind={'skills dark' + (skills.length + gifts.length + forms.length <= 2 ? ' few' : '')} title="Abilities">
      <div className="pb-decor"><Pic id={at('Left', 'Right', 'Back', 'Three-quarter')} cls="pb-ghost" /></div>
      {d.fighting && !stand && <p className="pb-u pb-lead"><Linked text={d.fighting} /></p>}
      {gifts.map((x) => { const st = stagesOf(x.p).find((s) => s.name === x.stage), g = x.p.data, up = boostText(x, ents, scale); return (
        <Skill key={x.p.id} name={x.p.name} note={[x.stage, unlockText(x.since?.unlock) && `From ${unlockText(x.since.unlock)}`].filter(Boolean).join(', ')} text={[g.effect || g.summary, st?.description].filter(Boolean).join(' ')} small={[['Awakened by', x.since?.detail], ['Cost and limits', g.limits], ['In use', up]]} />); })}
      {skills.map((a) => <Skill key={a.id} name={a.name} call={a.chant} note={[a.type, a.rank && a.rank !== 'None' && `Rank ${a.rank}`, unlockText(a.unlock) && `From ${unlockText(a.unlock)}`].filter(Boolean).join(', ')} text={a.description} small={[['Looks like', a.visual], ['Cost and limits', a.limits]]} />)}
      {!drawnForms && forms.map((f) => <Skill key={f.id} name={f.name} note={['Transformation', unlockText(f.unlock) && `From ${unlockText(f.unlock)}`].filter(Boolean).join(', ')} text={f.appearance} small={[['Trigger', f.trigger], ['Power', f.effects], ['Duration and cost', f.cost]]} />)}
    </Page>}

    {drawnForms && <Page kind="outfits" title="Transformations"><Looks f={sec('forms').fields.find((f) => f.k === 'forms')} items={forms} /></Page>}
    {(gear.length > 0 || wears.length > 0) && <Page kind="gear" title={gear.length ? 'Gear' : 'Uniforms'}><Tiles big list={[...gear.map((it) => ({ id: it.id, name: it.name, pic: picOf(it), note: it.data.summary || it.data.kind })), ...wears]} /></Page>}

    {(relations.length > 0 || auto) && <Page kind={'bonds' + (pair ? ' paired' : relations.length && relations.length <= 3 ? ' duo' : '')} title="Bonds">
      {pair && <div className="pb-decor pb-band"><Pic id={pair} cls="pb-place" /></div>}
      {rows(relations, relations.length <= 2 && !pair ? 2 : 3).map((r) => <div key={r[0].id} className="pb-u pb-people">{r.map((it) => <Person key={it.id} x={ents[it.target]} label={relationLabel(it)} name={<Ref id={it.target} />} note={it.detail && <Linked text={it.detail} />} />)}</div>)}
      {auto && <div className="pb-u pb-auto">{auto}</div>}
    </Page>}

    {(d.backstory || shown(d.arcs).length > 0 || shown(d.trivia).length > 0) && <Page kind={'story' + (scenes[0] || place ? (told < 420 ? ' brief' : '') : ' bare')} title="History">
      {(scenes[0] || place) && <div className="pb-decor pb-band"><Pic id={scenes[0] || place} cls="pb-place" /></div>}
      <Prose text={d.backstory} />
      {shown(d.arcs).map((a) => <div key={a.id} className="pb-u pb-arc" data-split=""><h3>{a.name || 'Untitled'}</h3>{unlockText(a.unlock) && <small>{unlockText(a.unlock)}</small>}<p><Linked text={a.detail} /></p></div>)}
      {shown(d.trivia).length > 0 && <h3 className="pb-u" data-keep="">Trivia</h3>}
      {shown(d.trivia).map((t) => <div key={t.id} className="pb-u pb-li"><Linked text={t.fact} /></div>)}
    </Page>}

    {shownIn && <Page kind="scenes dark" title="In the story">
      {alone.length > 1 ? <div className="pb-u pb-shot" data-grow=""><Pic id={alone[1]} /></div> : panels.slice(0, 2).map((id) => <div key={id} className="pb-u pb-whole" data-grow=""><Pic id={id} /></div>)}
      {rows(alone.slice(2, 6)).filter((r) => r.length === 2).map((r) => <div key={r[0]} className="pb-u pb-shots" data-grow="">{r.map((id) => <Pic key={id} id={id} />)}</div>)}
      <Facts rows={files.find((g) => g.title === 'Timeline')?.rows || []} />
      {app.ch.length + app.ep.length > 2 && <Appears app={app} />}
    </Page>}

    {T.sections.filter((s) => !known.has(s.id)).map((s) => <Generic key={s.id} s={s} d={d} skip={skip} shown={shown} />)}
    {files.filter((g) => g.title !== 'Timeline' || !shownIn).map((g) => <Page key={g.title} kind="file" title={g.title} flow><Facts rows={g.rows} n={3} /></Page>)}
    {!shownIn && !files.some((g) => g.title === 'Timeline') && (app.ch.length > 0 || app.ep.length > 0) && <Page kind="file" title="Appearances" flow><Appears app={app} /></Page>}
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
  const back = crest && [gallery[0]?.asset, artOf(ents[d.base]), artOf(ents[d.territory])].find(Boolean);
  return <>
    <Page kind={art ? 'cover thing' : 'cover plain'}>
      <div className="pb-decor">{art ? <>{back && <><Pic id={back} cls="pb-place" /><div className="pb-veil" /></>}<Pic id={art} cls="pb-hero" /><div className="pb-veil low" /></> : <div className="pb-letter">{e.name.slice(0, 1)}</div>}</div>
      <div className="pb-u pb-title"><SeriesMark series={series} /><div><div className="pb-epi">{d.topic || d.kind || T.label}</div><h1>{e.name}</h1>{brief && <Brief text={d.summary} facts={facts} />}</div></div>
    </Page>
    {!brief && <Page kind={'file' + (scene ? ' banded' : '')}>
      {scene && <div className="pb-decor pb-band"><Pic id={scene} cls="pb-place" /></div>}
      {d.summary && <p className="pb-u pb-lead" data-split=""><Linked text={d.summary} /></p>}
      <Facts rows={facts} n={3} />
      {palette.length > 0 && <div className="pb-u pb-palette">{palette.map((c, i) => <span key={i}><i style={{ background: c.hex }} />{c.name || c.hex}</span>)}</div>}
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
    {spare.length > 0 && <Page kind="file" title="Gallery" flow><Tiles big list={spare.map((x) => ({ id: x.asset, pic: x.asset, name: x.caption || x.slot }))} /></Page>}
    {files.map((g) => <Page key={g.title} kind="file" title={g.title} flow><Facts rows={g.rows} n={3} /></Page>)}
    {(app.ch.length > 0 || app.ep.length > 0) && <Page kind="file" title="Appearances" flow><Appears app={app} /></Page>}
    <Sources list={d.sources} />
  </>;
}

// ---------- Pieces ----------
// kind names the look of the page; flow lets it share a page of the same kind with what came before.
const Page = ({ kind, title, flow, children }) => <section className="pb-sec" data-page={kind} data-flow={flow ? '' : undefined}>{title && <h2 className="pb-h">{title}</h2>}<div className="pb-c">{children}</div></section>;
const SeriesMark = ({ series }) => { const logo = titleOf(series); return logo ? <Pic id={logo} cls="pb-logo" /> : <div className="pb-series">{series?.name}</div>; };

// Where there is little to say, the cover says it.
const Brief = ({ text, facts }) => <div className="pb-brief">{text && <p className="pb-lead"><Linked text={text} /></p>}<Facts rows={facts} n={3} /></div>;

const lines = (s, d, skip) => (s?.fields || []).filter((f) => !skip.has(f.k) && LINE.includes(f.t) && !f.quote && !isEmpty(d[f.k])).map((f) => ({ k: f.k, label: f.label, v: <Value f={f} v={d[f.k]} />, n: lengthOf(d[f.k]) }));

// Facts with their label above; a long one gets the whole width.
function Facts({ rows: all, n = 2 }) {
  const out = [];
  for (const r of all) { const last = out[out.length - 1], long = r.n > (n === 3 ? 44 : 70); if (long) out.push([r]); else if (last && last.length < n && !last.long) last.push(r); else out.push([r]); if (long) out[out.length - 1].long = true; }
  return out.map((l) => <div key={l[0].k} className={'pb-u pb-rows' + (l.long ? '' : ' n' + n)}>{l.map((r) => <div key={r.k} className="pb-row"><small>{r.label}</small><div>{r.v}</div></div>)}</div>);
}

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
      {colors && list(it[colors.k]).length > 0 && <div className="pb-palette sm">{it[colors.k].map((c, i) => <span key={i}><i style={{ background: c.hex }} />{c.name || c.hex}</span>)}</div>}</div>
  </div>)}</div>);
}

const Tiles = ({ list: all, big }) => rows(all, big ? 2 : 3).map((r) => <div key={r[0].id} className={'pb-u pb-tiles' + (big ? ' big' : '')} data-grow="">{r.map((x) => <div key={x.id}>{x.pic && <div className="pb-frame"><Pic id={x.pic} /></div>}{x.name && <h3>{x.name}</h3>}{x.note && <p>{x.note}</p>}</div>)}</div>);

function Person({ x, label, name, note }) {
  const face = x && portraitOf(x), bust = face && (x.data.views || []).some((v) => v.asset === face && ['Close-up', 'Face'].includes(v.slot));
  return <div className="pb-person"><span className={'pb-face' + (x?.type === 'character' ? '' : ' sq')}>{face ? <Pic id={face} cls={bust ? 'bust' : ''} /> : (x?.name || '?').slice(0, 1)}</span>{label && <small>{label}</small>}<b>{name}</b>{note && <p>{note}</p>}</div>;
}
const Folk = ({ title, list: all }) => all.length > 0 && <Page kind="file" title={title} flow>{rows(all, 3).map((r) => <div key={r[0].e.id} className={'pb-u pb-people' + (all.length === 1 ? ' solo' : '')}>{r.map(({ e, note }) => <Person key={e.id} x={e} name={e.name} note={note} />)}</div>)}</Page>;
const Appears = ({ app }) => <Facts rows={[...app.ch.map((c) => ({ k: c.id, label: `Chapter ${c.data.number ?? ''}`, v: c.name })), ...app.ep.map((c) => ({ k: c.id, label: `Episode ${c.data.number ?? ''}`, v: c.name }))]} />;
const Sources = ({ list: all }) => all?.length > 0 && <Page kind="file" title="Sources" flow>{all.map((x) => <div key={x.url} className="pb-u pb-src">{x.title || x.url}</div>)}</Page>;

// Any other section, from its fields alone, so a field added to the schema shows up here too.
function Generic({ s, d, skip, shown }) {
  const fields = s.fields.filter((f) => !skip.has(f.k) && !['images', 'unlock', 'colors'].includes(f.t) && !isEmpty(f.t === 'list' ? shown(d[f.k]) : d[f.k]));
  if (!fields.length) return null;
  const solo = fields.length === 1, short = lines(s, d, skip), named = (f) => !solo && f.label !== s.label;
  return <Page kind="file" title={s.label} flow>
    {fields.filter((f) => f.quote).flatMap((f) => list(d[f.k])).map((q) => <blockquote key={q} className="pb-u sm">“{q}”</blockquote>)}
    <Facts rows={[...short, ...(solo ? [] : fields.filter((f) => f.t === 'long' && lengthOf(d[f.k]) < 160).map((f) => ({ k: f.k, label: f.label, v: <Linked text={d[f.k]} />, n: 99 })))]} />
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
