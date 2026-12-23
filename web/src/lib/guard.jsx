// Opening a series and deleting wait for Windows to confirm who is here. The server does the asking; this shows
// what is going on, and other ways to confirm when the first one did not work.
import '../ui/guard.css';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, KeyRound, LogIn, RotateCw } from 'lucide-react';
import { Confirm } from '../ui/kit.jsx';

let show = () => {};
const stop = () => Object.assign(new Error('Cancelled'), { cancelled: true });

// kind: 'open' or 'remove'. send(way): makes the request. sure: the app already asked "Delete?".
export async function guarded(kind, name, send, sure) {
  for (let way = sure ? 'sure' : undefined; ;) {
    const t = setTimeout(() => show({ kind, name }), kind === 'open' ? 0 : 250);
    try { return await send(way); } catch (e) {
      const why = e.data?.code === 'guard' && e.data.why; if (!why) throw e;
      clearTimeout(t);
      if (why === 'busy' || (why === 'cancel' && kind !== 'open')) throw stop();
      way = await new Promise((pick) => show({ kind, name, why, pick }));
      if (!way) throw stop();
    } finally { clearTimeout(t); show(null); }
  }
}

const WHY = { wrong: 'That was not right', cancel: 'Locked', unable: 'Windows could not check' };
export function GuardHost() {
  const [s, set] = useState(null);
  useEffect(() => { show = set; return () => { show = () => {}; }; }, []);
  if (!s) return null;
  const { kind, name, why, pick } = s, open = kind === 'open';
  if (why === 'none') return <Confirm title={`Delete ${name}?`} body="This can't be undone." onOk={() => pick('sure')} onClose={() => pick('')} />;
  return createPortal(
    <div className={`gd ${kind}${why ? ' pick' : ''}`} role="dialog" aria-label={why ? WHY[why] : name}>
      <div className="gd-c">
        <span className="gd-i"><Lock size={26} /></span>
        <h2>{why ? WHY[why] || WHY.unable : kind === 'change' ? name : `${open ? 'Opening' : 'Deleting'} ${name}`}</h2>
        <p>{why ? name : 'Confirm with Windows'}</p>
        {why && <div className="gd-w">
          <button className="btn pri" autoFocus onClick={() => pick('hello')}><RotateCw size={15} />Try again</button>
          <button className="btn" onClick={() => pick('password')}><KeyRound size={15} />Use Windows password</button>
          <button className="btn" onClick={() => pick('signin')}><LogIn size={15} />Lock Windows and sign in</button>
          <button className="btn ghost" onClick={() => pick('')}>{open ? 'Back to all series' : 'Cancel'}</button>
        </div>}
      </div>
    </div>, document.body);
}
