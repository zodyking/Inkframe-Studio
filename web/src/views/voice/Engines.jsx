import { useEffect, useState } from 'react';
import { Download, Trash2, Square, Zap } from 'lucide-react';
import { useStudio } from '../../lib/store.jsx';
import { api } from '../../lib/api.js';
import { useJobs, LIVE, progressOf, useTick } from '../../lib/jobs.jsx';
import { loadNarrator } from '../../lib/narrator.js';
import { Confirm, Modal, Spinner } from '../../ui/kit.jsx';
import { ENGINES, LANGS } from '@shared/voices.js';
import { MODELS } from '@shared/narrator.js';
import { Speed } from './Sources.jsx';
import { gb } from './Takes.jsx';

const USE = { preset: 'Ready-made voices', design: 'Designed voices', own: 'Voices from a recording' };
export default function Engines({ onClose }) {
  const { toast } = useStudio(), jobs = useJobs(), [s, setS] = useState(null), [ask, setAsk] = useState(false), [busy, setBusy] = useState('');
  const load = () => api.get('/voicebox/engines').then(setS).catch((e) => toast(e.message, 'error'));
  useEffect(() => { load(); }, []);
  const live = Object.values(jobs.jobs).filter((j) => ['engine', 'card'].includes(j.kind) && LIVE(j)); useTick(live.length > 0);
  const of = (id) => live.find((j) => j.kind === (id === 'card' ? 'card' : 'engine') && (id === 'card' || j.label === ENGINES[id].name));
  const work = async (kind, args, label) => { try { setS(await jobs.run(kind, args, label)); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); load(); } loadNarrator(); };
  const drop = async (id, url) => { setBusy(id); try { setS(await api.del(url)); } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); loadNarrator(); } };
  const bar = (j) => <><span className="gen-bar"><i style={{ width: `${Math.max(3, progressOf(j) * 100)}%` }} /></span><small>{j.note || 'Waiting'}</small><button className="btn ghost icon sm" aria-label="Stop" onClick={() => jobs.cancel(j.id)}><Square size={13} /></button></>;
  return (
    <Modal title="Voice engines" wide onClose={onClose} footer={s && <><a className="wl small" href="https://github.com/jamiepine/voicebox" target="_blank" rel="noreferrer">Voicebox {s.version}</a><span className="sp" />{s.ready && <button className="btn ghost danger" onClick={() => setAsk(true)}>Remove all from this PC</button>}</>}>
      {!s ? <Spinner /> : <div className="engines">
        {s.pc && <div className="engine card-r"><Zap size={18} /><div className="sp"><b>{s.pc.name}</b><small>{s.card ? 'Speaking with the graphics card' : 'Much faster voices'}</small></div>
          {of('card') ? bar(of('card')) : s.card ? <button className="btn sm" disabled={!!busy} onClick={() => drop('card', '/voicebox/card')}>{busy === 'card' ? <Spinner /> : null}Use processor</button> : <button className="btn sm pri" disabled={!s.ready} onClick={() => work('card', { kind: s.pc.kind }, 'Graphics card')}><Download size={14} />Use it · about 3 GB</button>}</div>}
        {Object.entries(USE).map(([use, title]) => <div key={use}><h4>{title}</h4>{Object.entries(ENGINES).filter(([, e]) => e.use === use).map(([id, e]) => { const j = of(id), here = s.models.includes(id); return (
          <div key={id} className="engine"><div className="sp"><b>{e.name}</b><small>{e.note} · {e.langs.length > 1 ? `${e.langs.length} languages` : LANGS[e.langs[0]]}</small></div><Speed n={e.speed} />
            {j ? bar(j) : here ? <><small className="ok">{gb(Math.round((s.disk[id] || 0) / 1e6) || MODELS[id])}</small>{id !== 'kokoro' && <button className="btn ghost icon sm" aria-label={`Remove ${e.name}`} disabled={!!busy} onClick={() => drop(id, `/voicebox/engines/${id}`)}>{busy === id ? <Spinner /> : <Trash2 size={14} />}</button>}</> : <button className="btn sm" disabled={!s.ready} onClick={() => work('engine', { model: id }, e.name)}><Download size={14} />{gb(MODELS[id])}</button>}</div>); })}</div>)}
      </div>}
      {ask && <Confirm title="Remove voices from this PC?" body="Your voices, takes and recorded lines stay. You can set it up again." ok="Remove" onOk={async () => { try { await api.del('/voicebox'); } catch (e) { toast(e.message, 'error'); } await loadNarrator(); onClose(); }} onClose={() => setAsk(false)} />}
    </Modal>
  );
}
