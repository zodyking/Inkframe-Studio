import { Plus, Clapperboard } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { WorkRow } from '../ui/Flow.jsx';
import { AnimeScreen, BlankScreen } from '../ui/Showpiece.jsx';
import { UnitList } from '../ui/Filters.jsx';
import { PlanButton, unitMeta, useNewUnit } from './Story.jsx';
import { EpisodeWorkspace } from './Episode.jsx';

const len = (e) => (e.data.scenes || []).reduce((a, s) => a + s.shots.reduce((b, f) => b + (+f.duration || 0), 0), 0);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function Anime({ id }) {
  const { byType, series } = useStudio(), newUnit = useNewUnit();
  if (id) return <EpisodeEditor id={id} />;
  const eps = byType.episode || [], chs = byType.chapter || [];
  const adapted = new Set(eps.flatMap((e) => e.data.adapts || []));
  const add = async (adapts = []) => { const src = chs.find((c) => c.id === adapts[0]); newUnit('episode', src ? { adapts, synopsis: src.data.synopsis || '', moments: src.data.moments || [], hook: src.data.hook || '', cast: src.data.cast || [], ...(src.data.changes ? { changes: src.data.changes } : {}), ...(src.data.arc ? { arc: src.data.arc } : {}) } : {}, src?.name); };
  return (
    <div className="page">
      <div className="page-h"><h1>Anime</h1><span className="sp" />{eps.length > 0 && <><PlanButton type="episode" /><button className="btn pri" onClick={() => add()}><Plus size={16} />New episode</button></>}</div>
      {eps.length ? <AnimeScreen list={eps} /> : <BlankScreen title="Start your first episode"><button className="btn lg hi" onClick={() => add()}><Plus size={17} />New episode</button><PlanButton type="episode" /></BlankScreen>}
      {chs.some((c) => !adapted.has(c.id)) && <div className="adapt"><b>Adapt a chapter</b>{chs.filter((c) => !adapted.has(c.id)).map((c) => <button key={c.id} className="btn sm" title={c.name} onClick={() => add([c.id])}><Plus size={13} />Chapter {c.data.number}</button>)}</div>}
      {eps.length > 0 && <UnitList type="episode" list={eps} noun="episodes">{(e) => <WorkRow key={e.id} e={e} cover={<EpisodeCover e={e} />} meta={unitMeta(series, e, len(e) > 0 && fmt(len(e)), e.data.adapts?.length > 0 && 'adapts ' + e.data.adapts.map((a) => chs.find((c) => c.id === a)?.data.number).filter(Boolean).map((n) => `ch. ${n}`).join(', '))} />}</UnitList>}
    </div>
  );
}

export function EpisodeCover({ e }) {
  const cover = (e.data.scenes || []).flatMap((s) => s.shots).find((f) => f.image)?.image;
  return cover ? <img src={assetUrl(cover)} alt="" loading="lazy" /> : <Clapperboard size={22} />;
}

function EpisodeEditor({ id }) {
  const { ents } = useStudio();
  const e = ents[id];
  if (!e) return null;
  return <EpisodeWorkspace e={e} />;
}
