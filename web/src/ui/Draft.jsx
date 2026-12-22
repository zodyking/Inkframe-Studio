// The page's side of AI writing: a button that turns into progress, then into "Review", and the small
// per-field button that writes a blank field or expands what is there. Nothing here holds the page.
import { Sparkles, Square, Undo2, FileCheck2 } from 'lucide-react';
import { canWrite, readText, sameValue, sectionOf } from '@shared/expand.js';
import { TYPES, isEmpty } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs, slotOf, LIVE } from '../lib/jobs.jsx';
import { JobBar } from './Tasks.jsx';
import { Spinner } from './kit.jsx';

// children: the button that asks for the draft, shown while there is none.
export function DraftSlot({ slot, job, sm, children }) {
  const { draftAt, cancel, review } = useJobs();
  const j = job || draftAt(slot), size = sm ? ' sm' : '';
  if (!j) return children;
  if (!LIVE(j)) return <button className={'btn pri' + size} onClick={() => review(j.id)}><FileCheck2 size={sm ? 14 : 15} />Review draft</button>;
  return <span className="draft-live" role="status"><Spinner /><span>{j.state === 'queued' ? 'Waiting' : j.note || (j.total > 1 ? `Part ${Math.min(j.done + 1, j.total)} of ${j.total}` : 'Writing')}</span><JobBar job={j} style={{ width: 80 }} /><button className="btn ghost sm icon" title="Stop" onClick={() => cancel(j.id)}><Square size={12} /></button></span>;
}

function FieldButton({ kind, args, value, label }) {
  const { draftAt, start, cancel, review, undos, setUndos } = useJobs();
  const slot = slotOf(kind, args), j = draftAt(slot), undo = undos[slot];
  if (j && LIVE(j)) return <button type="button" className="fai live" title="Writing. Click to stop." aria-label={`Stop writing ${label}`} onClick={() => cancel(j.id)}><Spinner /></button>;
  if (j) return <button type="button" className="fai on" title="You edited this while it was being written" onClick={() => review(j.id)}><FileCheck2 size={13} />Review</button>;
  if (undo && sameValue(undo.next, value)) return <button type="button" className="fai on" title="Bring back your text" aria-label={`Undo ${label}`} onClick={() => { undo.run(); setUndos(({ [slot]: _, ...rest }) => rest); }}><Undo2 size={13} />Undo</button>;
  return <button type="button" className="fai" title={isEmpty(value) ? 'Write with AI' : 'Expand with AI'} aria-label={`${isEmpty(value) ? 'Write' : 'Expand'} ${label} with AI`} onClick={() => start(kind, { ...args, auto: true })}><Sparkles size={13} /></button>;
}

// One field of a record.
export function FieldAi({ f, entity, value }) {
  const on = useConnected('text');
  const sec = entity && TYPES[entity.type] && sectionOf(TYPES[entity.type].sections, f.k);
  if (!on || !sec) return null;
  const args = { id: entity.id, kind: 'section', section: sec.id, only: [f.k] };
  return <FieldGate f={f} value={value} args={args} />;
}
function FieldGate({ f, value, args }) {
  const { draftAt, undos } = useJobs(), slot = slotOf('draft', args);
  return canWrite(f, value) || draftAt(slot) || undos[slot] ? <FieldButton kind="draft" args={args} value={value} label={f.label} /> : null;
}

// Text outside the record sections. text: see shared/expand.js.
export function TextAi({ text, label }) {
  const on = useConnected('text'), { series, ents } = useStudio();
  return on ? <FieldButton kind="text" args={{ where: text }} value={readText(text, series, ents)} label={label} /> : null;
}
export const Label = ({ text, children }) => <div className="f-h"><label className="f">{children}</label><TextAi text={text} label={children} /></div>;
