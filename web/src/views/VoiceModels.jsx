import { useState } from 'react';
import { Lock, SlidersHorizontal, Zap } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { useNarrator } from '../lib/narrator.js';
import { ENGINES, narratorVoice } from '@shared/voices.js';
import { INSTANT, VOICE_KINDS, VOICE_USES, cleanUses, enginesFor, kindOf } from '@shared/voiceuse.js';
import { MODELS } from '@shared/narrator.js';
import Engines from './voice/Engines.jsx';
import { gb } from './voice/Takes.jsx';

const SPEED = { 5: 'Instant', 4: 'Fast', 3: 'Medium', 2: 'Slow', 1: 'Very slow' };
const Instant = () => <span className="vm-fix"><Zap size={13} />Instant<Lock size={11} /></span>;

// Which voice model speaks where: a row for each use, a column for each kind of voice.
export default function VoiceModels({ settings, reload }) {
  const { series, toast } = useStudio(), state = useNarrator(), [uses, setUses] = useState(() => cleanUses(settings.voices)), [open, setOpen] = useState(false);
  const voice = series && narratorVoice(series), now = voice ? kindOf(voice) : null, here = (m) => !state || state.models?.includes(m);
  const set = async (use, kind, m) => {
    const old = uses, next = cleanUses({ ...uses, [use]: { ...uses[use], [kind]: m } }); setUses(next);
    try { await api.put('/settings', { voices: next }); reload(); } catch (e) { setUses(old); toast(e.message, 'error'); }
  };
  const label = (m) => (m === INSTANT ? 'Instant · Kokoro' : [ENGINES[m].name, SPEED[ENGINES[m].speed], ENGINES[m].personal && 'not for commercial work', !here(m) && gb(MODELS[m])].filter(Boolean).join(' · '));
  const cell = (use, kind) => {
    if (use === 'draft' && kind && kind !== 'design') return <span className="vm-fix">–</span>; // only a description has a draft
    if (!kind || VOICE_USES[use].fixed) return <Instant />;
    const list = enginesFor(use, kind); if (list.length < 2) return <span className="vm-fix">{label(list[0])}</span>;
    return <select className="sel" aria-label={`${VOICE_USES[use].label}, ${VOICE_KINDS[kind]}`} value={uses[use]?.[kind] || ''} onChange={(e) => set(use, kind, e.target.value)}><option value="">As set on the voice</option>{list.map((m) => <option key={m} value={m}>{label(m)}</option>)}</select>;
  };
  const kinds = [['', 'Ready-made voices'], ...Object.entries(VOICE_KINDS)];
  return (
    <div className="sec">
      <div className="sec-h"><h3 className="sp">Voice models</h3><button className="btn sm" onClick={() => setOpen(true)}><SlidersHorizontal size={14} />Manage engines</button></div>
      <div className="card vm-w"><table className="vm">
        <thead><tr><th>Used for</th>{kinds.map(([k, l]) => <th key={k} className={k === now ? 'on' : ''}>{l}{k === now && <span className="chip" title={voice.name}>Your narrator</span>}</th>)}</tr></thead>
        <tbody>{Object.entries(VOICE_USES).map(([u, x]) => <tr key={u}><th>{x.label}</th>{kinds.map(([k]) => <td key={k} className={k === now ? 'on' : ''}>{cell(u, k)}</td>)}</tr>)}</tbody>
      </table></div>
      {open && <Engines onClose={() => setOpen(false)} />}
    </div>
  );
}
