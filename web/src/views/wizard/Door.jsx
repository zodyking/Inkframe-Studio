// New character: talk it through with the AI, or fill it in yourself. Asked every time, so neither way is in the way.
import './creator.css';
import { useEffect, useState } from 'react';
import { PencilLine, UserPlus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useConnected, useStudio } from '../../lib/store.jsx';
import { Modal, useAsync } from '../../ui/kit.jsx';
import { Brain } from '../../ui/Brain.jsx';

export function Door({ onClose, manual }) {
  const { sid, nav } = useStudio(), ai = useConnected('text'), [open, setOpen] = useState(null), [busy, run] = useAsync();
  useEffect(() => { api.get(`/series/${sid}/creator`).then((s) => setOpen(!s.made && s.turns.length > 1 ? s : null)).catch(() => {}); }, [sid]);
  const go = (fresh) => run(async () => { if (!ai) { onClose(); return nav('settings'); } if (fresh) await api.post(`/series/${sid}/creator`, { restart: true }); onClose(); nav('create'); });
  return <Modal wide title="New character" icon={<UserPlus size={18} />} onClose={onClose} footer={open && ai ? <button className="btn ghost" disabled={busy} onClick={() => go(true)}>Start over with someone new</button> : undefined}>
    <div className="cd">
      <button className="cd-guide" autoFocus disabled={busy} onClick={() => go(!open)}><Brain busy /><b>{open && ai ? 'Carry on' : 'Guide me'}</b><span>{!ai ? 'Connect an AI first' : open ? (open.sheet ? open.sheet.name : 'Pick up where you left off') : 'A few questions, then watch them come to life'}</span></button>
      <button className="cd-self" disabled={busy} onClick={manual}><PencilLine strokeWidth={1.7} aria-hidden="true" /><b>I'll do it myself</b><span>Fill in what you know</span></button>
    </div>
  </Modal>;
}
