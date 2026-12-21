import { useEffect, useState } from 'react';
import { ExternalLink, LogIn, LogOut, Check, RefreshCw, Gauge, Crown, Coins, ChevronDown } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { Spinner, useAsync, AutoText, Picker, useMenu } from '../ui/kit.jsx';

const MODES = [{ id: 'best', label: 'Best quality', icon: Crown }, { id: 'balanced', label: 'Balanced', icon: Gauge }, { id: 'cheap', label: 'Lowest cost', icon: Coins }];
const GROUPS = [['Accounts', ['chatgpt']], ['Cloud', ['openrouter', 'anthropic', 'openai', 'gemini', 'elevenlabs', 'fal']], ['On this computer', ['ollama', 'lmstudio', 'comfyui', 'custom']]];
const CAP = { text: 'Text', image: 'Images', voice: 'Voice', video: 'Video', music: 'Music', sfx: 'Sound FX' };

export default function Settings() {
  const { settings, loadSettings } = useStudio();
  const [tab, setTab] = useState(null);
  if (!settings) return <div className="page"><Spinner /></div>;
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-h"><h1>Settings</h1><div className="sp" /><div className="seg">{[['ai', 'Defaults'], ['conn', 'Connections'], ['usage', 'Usage']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div></div>{(() => { if (!tab) setTimeout(() => setTab(Object.values(settings.providers).some((p) => p.connected) ? 'ai' : 'conn')); return null; })()}
      {tab === 'ai' && <Defaults settings={settings} reload={loadSettings} />}
      {tab === 'conn' && GROUPS.map(([g, ids]) => <div key={g} className="sec"><div className="sec-h"><h3>{g}</h3></div><div className="prov">{ids.map((id) => <Provider key={id} id={id} p={settings.providers[id]} chatgpt={settings.chatgpt} reload={loadSettings} />)}</div></div>)}
      {tab === 'usage' && <Usage rows={settings.usage} />}
    </div>
  );
}

function Defaults({ settings, reload }) {
  const [routing, setRouting] = useState(settings.routing);
  const [resolved, setResolved] = useState({});
  const save = async (r) => { setRouting(r); await api.put('/settings', { routing: r }); reload(); };
  useEffect(() => { Promise.all(Object.keys(settings.tasks).map(async (t) => [t, await api.get(`/route/${t}`).catch(() => null)])).then((x) => setResolved(Object.fromEntries(x))); }, [routing, settings.providers]);
  const connected = Object.entries(settings.providers).filter(([, p]) => p.connected);
  return (
    <>
      <div className="sec">
        <div className="sec-h"><h3>Quality</h3></div>
        <div className="seg">{MODES.map((m) => <button key={m.id} className={(routing.mode || 'balanced') === m.id ? 'on' : ''} onClick={() => save({ ...routing, mode: m.id })}><m.icon size={14} />{m.label}</button>)}</div>
      </div>
      <div className="sec">
        <div className="sec-h"><h3>Models by task</h3></div>
        {!connected.length && <p className="dim">Add a connection to turn on AI. Everything else works offline.</p>}
        <div className="card">
          {Object.entries(settings.tasks).map(([t, info], i) => {
            const pin = routing[t] || {}, r = resolved[t];
            const opts = connected.filter(([, p]) => p.caps.includes(info.cap));
            const like = info.like && settings.tasks[info.like];
            return (
              <div key={t} className="row" style={{ padding: '14px 18px', borderTop: i ? '1px solid var(--line)' : 0 }}>
                <div style={{ width: 190 }}><b>{info.label}</b><div className="small mute ell" title={r ? r.model : ''}>{r ? `${settings.providers[r.provider]?.name} · ${r.model}` : opts.length ? 'Not available' : 'No provider connected'}</div></div>
                <select className="sel" style={{ width: 200 }} value={pin.provider || ''} disabled={!opts.length} onChange={(e) => save({ ...routing, [t]: e.target.value ? { provider: e.target.value } : undefined })}>
                  <option value="">{like ? `Same as ${like.label}` : 'Automatic'}</option>{opts.map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
                </select>
                {pin.provider && <ModelPick provider={pin.provider} task={t} value={pin.model || ''} onChange={(m) => save({ ...routing, [t]: { ...pin, model: m || undefined } })} />}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

// Only models the provider offers for this kind of task, searchable.
function ModelPick({ provider, task, value, onChange }) {
  const [list, setList] = useState(null);
  const m = useMenu();
  const load = (refresh) => api.get(`/providers/${provider}/models?task=${task}${refresh ? '&refresh=1' : ''}`).then(setList).catch(() => setList([]));
  useEffect(() => { setList(null); load(); }, [provider, task]);
  const cur = list?.find((x) => x.id === value);
  const gone = value && list && list.length && !cur;
  return <>
    <button className="sel model-pick" style={{ flex: 1 }} onClick={m.open} disabled={!list}>
      <span className="sp ell">{!list ? 'Loading models…' : value ? (cur ? `${cur.maker} · ${cur.short || cur.name}` : value) : 'Recommended'}</span>
      {gone && <span className="chip warn" title="This model isn't offered for this task any more. The recommended model is used instead.">Unavailable</span>}
    </button>
    <button className="btn ghost sm icon" title="Refresh models" onClick={() => load(true)}><RefreshCw size={13} /></button>
    {m.anchor && list && <Picker anchor={m.anchor} onClose={m.close} width={440} limit={400} placeholder={`Search ${list.length} models…`} selected={[value || '__rec']}
      items={[{ id: '__rec', label: 'Recommended' }, ...list.map((x) => ({ id: x.id, label: x.short || x.name, group: x.maker, search: x.id }))]}
      onPick={(x) => onChange(x.id === '__rec' ? '' : x.id)} />}
  </>;
}

function Provider({ id, p, chatgpt, reload }) {
  const { toast } = useStudio();
  const [key, setKey] = useState('');
  const [base, setBase] = useState(p.base || '');
  const [wf, setWf] = useState(p.workflow || '');
  const [busy, run] = useAsync();
  const put = (b, msg) => run(async () => { await api.put(`/providers/${id}`, b); if (b.key || b.enabled) { try { const t = await api.post(`/providers/${id}/test`); toast(`${p.name} connected · ${t.models} models`, 'ok'); } catch (e) { toast(`${p.name}: ${e.message}`, 'error'); } } else if (msg) toast(msg); setKey(''); reload(); });
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <span className={'dotc' + (p.connected ? ' on' : '')} /><b className="sp">{p.name}</b>
        {p.caps.map((c) => <span key={c} className="chip" style={{ fontSize: 11, padding: '1px 8px' }}>{CAP[c]}</span>)}
      </div>
      {p.signin ? (
        chatgpt.status === 'unavailable' ? <p className="small mute">Not included in this build.</p> :
        p.connected ? <div className="row"><span className="small dim sp">{chatgpt.identity?.email || chatgpt.identity?.name || 'Signed in'}</span><button className="btn sm" disabled={busy} onClick={() => run(async () => { await api.post('/chatgpt/signout'); reload(); })}><LogOut size={14} />Sign out</button></div>
          : <div className="row"><span className="small dim sp">Use your ChatGPT plan.</span><button className="btn sm pri" disabled={busy} onClick={() => run(async () => { await api.post('/chatgpt/signin'); reload(); }, 'Signed in to ChatGPT')}>{busy ? <Spinner /> : <LogIn size={14} />}Sign in</button></div>
      ) : p.local || p.custom ? (
        <div className="col" style={{ gap: 8 }}>
          <input className="inp" value={base} onChange={(e) => setBase(e.target.value)} placeholder="Server URL" />
          {p.custom && <input className="inp" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={p.hasKey ? '•••••••• saved' : 'API key (optional)'} />}
          {id === 'comfyui' && <AutoText className="ta mono" value={wf} onChange={setWf} placeholder='API-format workflow JSON. Use "{{prompt}}" and "{{seed}}" placeholders.' />}
          <div className="row"><span className="sp" />{p.enabled && <button className="btn sm ghost" onClick={() => put({ enabled: false }, 'Turned off')}>Turn off</button>}
            <button className="btn sm pri" disabled={busy} onClick={() => put({ enabled: true, base, ...(key ? { key } : {}), ...(id === 'comfyui' ? { workflow: wf } : {}) })}>{busy ? <Spinner /> : p.enabled ? <RefreshCw size={14} /> : <Check size={14} />}{p.enabled ? 'Save' : 'Connect'}</button></div>
        </div>
      ) : (
        <div className="row">
          <input className="inp" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={p.hasKey ? '•••••••• saved' : 'API key'} onKeyDown={(e) => e.key === 'Enter' && key && put({ key })} />
          {key ? <button className="btn sm pri" disabled={busy} onClick={() => put({ key })}>{busy ? <Spinner /> : 'Save'}</button>
            : p.hasKey ? <button className="btn sm ghost danger" onClick={() => put({ key: '' }, 'Key removed')}>Remove</button>
            : <a className="btn sm ghost" href={p.key} target="_blank" rel="noreferrer">Get key<ExternalLink size={12} /></a>}
        </div>
      )}
    </div>
  );
}

function Usage({ rows }) {
  if (!rows?.length) return <p className="dim">No AI usage in the last 30 days.</p>;
  const total = rows.reduce((a, r) => a + (r.cost || 0), 0);
  return (
    <div className="card">
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead><tr className="dim" style={{ textAlign: 'left' }}><th style={{ padding: 12 }}>Model</th><th>Calls</th><th>Tokens in</th><th>Tokens out</th><th>Cost</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.provider + r.model} style={{ borderTop: '1px solid var(--line)' }}><td style={{ padding: 12 }}>{r.model}<div className="small mute">{r.provider}</div></td><td>{r.calls}</td><td>{(r.tin || 0).toLocaleString()}</td><td>{(r.tout || 0).toLocaleString()}</td><td>{r.cost ? `$${r.cost.toFixed(3)}` : '—'}</td></tr>)}</tbody>
      </table>
      {total > 0 && <div style={{ padding: 12, borderTop: '1px solid var(--line)' }} className="small dim">Reported cost: ${total.toFixed(2)} (OpenRouter reports cost; other providers show tokens).</div>}
    </div>
  );
}
