import { Plus, Clapperboard, BookOpen, Check } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { StageChip } from './Manga.jsx';
import { EpisodeWorkspace } from './Editor.jsx';

const len = (e) => (e.data.scenes || []).reduce((a, s) => a + s.shots.reduce((b, f) => b + (+f.duration || 0), 0), 0);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function Anime({ id }) {
  const { byType, create, nav } = useStudio();
  if (id) return <EpisodeEditor id={id} />;
  const eps = byType.episode || [], chs = byType.chapter || [];
  const adapted = new Set(eps.flatMap((e) => e.data.adapts || []));
  const add = async (adapts = []) => { const n = (eps.at(-1)?.data.number || 0) + 1; const src = chs.find((c) => c.id === adapts[0]); const e = await create('episode', src ? src.name : `Episode ${n}`, { number: n, status: 'Idea', adapts, scenes: [], synopsis: src?.data.synopsis || '' }); nav('anime', e.id); };
  return (
    <div className="page">
      <div className="page-h"><h1>Anime</h1><span className="chip">{eps.length} episodes · {fmt(eps.reduce((a, e) => a + len(e), 0))}</span><span className="sp" /><button className="btn pri" onClick={() => add()}><Plus size={16} />New episode</button></div>
      {chs.length > 0 && <div className="card pad" style={{ marginBottom: 20 }}>
        <div className="row" style={{ marginBottom: 10 }}><BookOpen size={15} className="ai" /><b className="sp">Adaptation</b><span className="small dim">{adapted.size} of {chs.length} chapters adapted</span></div>
        <div style={{ height: 6, background: 'var(--bg2)', borderRadius: 9, overflow: 'hidden', marginBottom: 12 }}><div style={{ width: `${(adapted.size / chs.length) * 100}%`, height: '100%', background: 'var(--grad)' }} /></div>
        <div className="row wrap">{chs.map((c) => adapted.has(c.id) ? <span key={c.id} className="chip vi"><Check size={11} />Ch {c.data.number}</span> : <span key={c.id} className="chip click" title="Create an episode from this chapter" onClick={() => add([c.id])}><Plus size={11} />Ch {c.data.number}</span>)}</div>
      </div>}
      {!eps.length ? <div className="empty"><div className="ico"><Clapperboard size={28} /></div><h3>No episodes yet</h3><p>Write anime-original episodes or adapt manga chapters at your own pace.</p><button className="btn pri" onClick={() => add()}><Plus size={16} />New episode</button></div> : (
        <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {eps.map((e) => { const cover = (e.data.scenes || []).flatMap((s) => s.shots).find((f) => f.image)?.image; return (
            <div key={e.id} className="ecard" onClick={() => nav('anime', e.id)}>
              <div className="art wide">{cover ? <img src={assetUrl(cover)} alt="" /> : <Clapperboard size={30} />}</div>
              <div className="meta"><span>Episode {e.data.number}</span><b>{e.name}</b><div className="row" style={{ marginTop: 6 }}><StageChip e={e} /><span className="small mute">{(e.data.scenes || []).length} scenes · {fmt(len(e))}</span>{e.data.adapts?.length > 0 && <span className="chip vi">Ch {e.data.adapts.map((a) => chs.find((c) => c.id === a)?.data.number).filter(Boolean).join(', ')}</span>}</div></div>
            </div>); })}
        </div>
      )}
    </div>
  );
}

function EpisodeEditor({ id }) {
  const { ents, nav } = useStudio();
  const e = ents[id];
  if (!e) return null;
  return <EpisodeWorkspace e={e} back={() => nav('anime')} />;
}
