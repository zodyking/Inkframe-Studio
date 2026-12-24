import { useEffect, useState } from 'react';
import { ExternalLink, LogIn, LogOut, RefreshCw, Gauge, Crown, Coins, ChevronDown, Sparkles, PenLine, Image, Clapperboard, AudioLines, SlidersHorizontal, Play } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { guarded } from '../lib/guard.jsx';
import { Spinner, useAsync, Picker, useMenu } from '../ui/kit.jsx';
import { UpdateCard } from '../ui/Update.jsx';
import VoiceModels from './VoiceModels.jsx';
import { SignalBoard } from '../ui/Showpiece.jsx';

const MODES = [{ id: 'best', label: 'Best quality', icon: Crown }, { id: 'balanced', label: 'Balanced', icon: Gauge }, { id: 'cheap', label: 'Lowest cost', icon: Coins }];
const CAN = { text: 'Connect ChatGPT or OpenRouter' };
const CAP = { text: 'Text', image: 'Images', video: 'Video', music: 'Music', sfx: 'Sound FX' };

export default function Settings() {
  const { settings, loadSettings, route } = useStudio();
  const [tab, setTab] = useState(route.id), [pick, setPick] = useState('');
  useEffect(() => { if (route.id) setTab(route.id); }, [route.id]);
  if (!settings) return <div className="page"><Spinner /></div>;
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-h"><h1>Settings</h1><div className="sp" /><div className="seg">{[['ai', 'Defaults'], ['voices', 'Voice models'], ['conn', 'Connections'], ['safety', 'Protection'], ['usage', 'Usage'], ['updates', 'Updates']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div></div>{(() => { if (!tab) setTimeout(() => setTab(Object.values(settings.providers).some((p) => p.connected) ? 'ai' : 'conn')); return null; })()}
      {tab !== 'voices' && <SignalBoard settings={settings} onSource={() => setTab('conn')} onJob={(g) => { localStorage.setItem('ink.aiGroups', JSON.stringify([g])); setPick(g); setTab('ai'); }} />}
      {tab === 'ai' && <Defaults key={pick} settings={settings} reload={loadSettings} />}
      {tab === 'voices' && <VoiceModels settings={settings} reload={loadSettings} />}
      {tab === 'conn' && <div className="sec"><div className="prov" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>{['chatgpt', 'openrouter'].map((id) => <Provider key={id} id={id} p={settings.providers[id]} chatgpt={settings.chatgpt} reload={loadSettings} />)}</div><button className="btn" style={{ marginTop: 16 }} onClick={() => { location.hash = '/welcome'; }}><Play size={15} />Play the welcome</button></div>}
      {tab === 'safety' && <Protection />}
      {tab === 'updates' && <UpdateCard />}
      {tab === 'usage' && <Usage rows={settings.usage} />}
    </div>
  );
}

const GROUP_ICON = { Assistant: Sparkles, Writing: PenLine, Images: Image, Video: Clapperboard, Audio: AudioLines };
const CREATIVITY = [['', 'Model default'], ['0.3', 'Precise'], ['0.7', 'Balanced'], ['1', 'Creative']];
const LENGTH = [['', 'Default'], ['4000', 'Short'], ['12000', 'Long'], ['32000', 'Very long']];
const PARTS = [['', '1 scene per request'], ['2', '2 scenes per request'], ['3', '3 scenes per request'], ['0', 'Whole script at once']];

function Defaults({ settings, reload }) {
  const [routing, setRouting] = useState(settings.routing);
  const [resolved, setResolved] = useState({});
  const [open, setOpen] = useState(() => JSON.parse(localStorage.getItem('ink.aiGroups') || '["Writing"]'));
  const toggle = (g) => setOpen((o) => { const n = o.includes(g) ? o.filter((x) => x !== g) : [...o, g]; localStorage.setItem('ink.aiGroups', JSON.stringify(n)); return n; });
  const save = async (r) => { setRouting(r); await api.put('/settings', { routing: r }); reload(); };
  const setTask = (t, patch) => { const n = { ...(routing[t] || {}), ...patch }; for (const k in n) if (n[k] === undefined || n[k] === '') delete n[k]; save({ ...routing, [t]: Object.keys(n).length ? n : undefined }); };
  useEffect(() => { Promise.all(Object.keys(settings.tasks).map(async (t) => [t, await api.get(`/route/${t}`).catch(() => null)])).then((x) => setResolved(Object.fromEntries(x))); }, [routing, settings.providers]);
  const connected = Object.entries(settings.providers).filter(([, p]) => p.connected);
  const groups = {};
  for (const [t, info] of Object.entries(settings.tasks)) ((groups[info.group || 'Other'] ||= {})[info.sub || ''] ||= []).push([t, info]);
  return (
    <>
      <div className="sec">
        <div className="sec-h"><h3>Quality</h3></div>
        <div className="seg">{MODES.map((m) => <button key={m.id} className={(routing.mode || 'balanced') === m.id ? 'on' : ''} onClick={() => save({ ...routing, mode: m.id })}><m.icon size={14} />{m.label}</button>)}</div>
      </div>
      <div className="sec">
        <div className="sec-h"><h3>AI tasks</h3></div>
        {!connected.length && <p className="dim">Add a connection to turn on AI. Everything else works offline.</p>}
        {Object.entries(groups).map(([g, subs]) => {
          const Icon = GROUP_ICON[g] || Sparkles, on = open.includes(g);
          const tasks = Object.values(subs).flat(), custom = tasks.filter(([t]) => routing[t]?.provider).length;
          return (
            <div key={g} className={'ai-group card' + (on ? ' open' : '')}>
              <button className="ai-group-h" onClick={() => toggle(g)}>
                <Icon size={17} className="ai" /><b className="sp">{g}</b>
                <span className="small mute">{tasks.length} {tasks.length === 1 ? "task" : "tasks"}{custom ? ` · ${custom} customized` : ''}</span>
                <ChevronDown size={16} className="chev" />
              </button>
              {on && Object.entries(subs).map(([sub, list]) => (
                <div key={sub} className="ai-sub">
                  {sub && <div className="ai-sub-h">{sub}</div>}
                  {list.map(([t, info]) => <TaskRow key={t} t={t} info={info} settings={settings} pin={routing[t] || {}} r={resolved[t]} connected={connected} setTask={setTask} />)}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

function TaskRow({ t, info, settings, pin, r, connected, setTask }) {
  const [more, setMore] = useState(false);
  const opts = connected.filter(([, p]) => p.caps.includes(info.cap));
  const like = info.like && settings.tasks[info.like];
  const text = info.cap === 'text';
  const tuned = ['temperature', 'maxTokens', 'parts'].filter((k) => pin[k] != null).length;
  return (
    <div className="ai-row">
      <div className="row">
        <div style={{ width: 210 }}><b>{info.label}</b><div className="small mute ell" title={r ? r.model : ''}>{r ? `${settings.providers[r.provider]?.name} · ${r.model}` : opts.length ? 'Not available' : CAN[info.cap] || 'Connect OpenRouter'}</div></div>
        <select className="sel" style={{ width: 200 }} value={pin.provider || ''} disabled={!opts.length} onChange={(e) => setTask(t, { provider: e.target.value || undefined, model: undefined })}>
          <option value="">{like ? `Same as ${like.label}` : 'Automatic'}</option>{opts.map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
        </select>
        {pin.provider ? <ModelPick provider={pin.provider} task={t} value={pin.model || ''} onChange={(m) => setTask(t, { model: m || undefined })} /> : <span className="sp" />}
        {text && <button className={'btn ghost sm icon' + (more || tuned ? ' on' : '')} title="Fine-tune" onClick={() => setMore(!more)}><SlidersHorizontal size={14} /></button>}
      </div>
      {more && text && (
        <div className="ai-tune">
          <label>Creativity<select className="sel" value={pin.temperature ?? ''} onChange={(e) => setTask(t, { temperature: e.target.value })}>{CREATIVITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>Reply length<select className="sel" value={pin.maxTokens ?? ''} onChange={(e) => setTask(t, { maxTokens: e.target.value })}>{LENGTH.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {info.parts && <label>Writing<select className="sel" value={pin.parts ?? ''} onChange={(e) => setTask(t, { parts: e.target.value })}>{PARTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
        </div>
      )}
    </div>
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
  const [busy, run] = useAsync();
  const put = (b, msg) => run(async () => { await api.put(`/providers/${id}`, b); if (b.key) { try { const t = await api.post(`/providers/${id}/test`); toast(`${p.name} connected · ${t.models} models`, 'ok'); } catch (e) { toast(`${p.name}: ${e.message}`, 'error'); } } else if (msg) toast(msg); setKey(''); reload(); });
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <span className={'dotc' + (p.connected ? ' on' : '')} /><b className="sp">{p.name}</b></div>
      <div className="row wrap" style={{ gap: 6, marginBottom: 14 }}>{p.caps.map((c) => <span key={c} className="chip" style={{ fontSize: 11, padding: '1px 8px' }}>{CAP[c]}</span>)}</div>
      {p.signin ? (
        chatgpt.status === 'unavailable' ? <p className="small mute">Not included in this build.</p> :
        p.connected ? <div className="row"><span className="small dim sp">{chatgpt.identity?.email || chatgpt.identity?.name || 'Signed in'}</span><button className="btn sm" disabled={busy} onClick={() => run(async () => { await api.post('/chatgpt/signout'); reload(); })}><LogOut size={14} />Sign out</button></div>
          : <div className="row"><span className="small dim sp">Use your ChatGPT plan.</span><button className="btn sm pri" disabled={busy} onClick={() => run(async () => { await api.post('/chatgpt/signin'); reload(); }, 'Signed in to ChatGPT')}>{busy ? <Spinner /> : <LogIn size={14} />}Sign in</button></div>
      ) : (
        <div className="row">
          <input className="inp" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={p.hasKey ? '•••••••• saved' : 'API key'} onKeyDown={(e) => e.key === 'Enter' && key && put({ key })} />
          {key ? <button className="btn sm pri" disabled={busy} onClick={() => put({ key })}>{busy ? <Spinner /> : 'Save'}</button>
            : p.hasKey ? <button className="btn sm ghost danger" onClick={() => put({ key: '' }, 'Key removed')}>Remove</button>
            : <><a className="btn sm ghost" href={p.key} target="_blank" rel="noreferrer">Get key<ExternalLink size={12} /></a><button className="btn sm pri" disabled={busy} onClick={() => run(async () => { await api.post('/openrouter/signin'); reload(); }, 'OpenRouter connected')}>{busy ? <Spinner /> : <LogIn size={14} />}Sign in</button></>}
        </div>
      )}
    </div>
  );
}

// What Windows has to confirm. Turning one off needs a confirmation too.
function Protection() {
  const { toast } = useStudio(), [g, setG] = useState(null);
  useEffect(() => { api.get('/guard').then(setG).catch((e) => toast(e.message, 'error')); }, []);
  if (!g) return <Spinner />;
  const set = (patch) => guarded('change', 'Protection', (way) => api.put('/guard', patch, way)).then(setG).catch((e) => !e.cancelled && toast(e.message, 'error'));
  return (
    <div className="sec">
      <div className="sec-h"><h3>Ask for Windows sign-in</h3></div>
      {!g.can && <p className="dim">Available in the Windows app.</p>}
      <div className="card" style={{ padding: 0 }}>
        {[['open', 'Opening a series'], ['remove', 'Deleting']].map(([k, l]) => <label key={k} className="sw-row"><b className="sp">{l}</b><input type="checkbox" disabled={!g.can} checked={g[k]} onChange={(e) => set({ [k]: e.target.checked })} /></label>)}
        <label className="sw-row"><b className="sp">Confirm with</b><select className="sel" style={{ width: 260 }} disabled={!g.can} value={g.way} onChange={(e) => set({ way: e.target.value })}><option value="hello">PIN, face, fingerprint or password</option><option value="password">Always the password</option></select></label>
      </div>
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
      {total > 0 && <div style={{ padding: 12, borderTop: '1px solid var(--line)' }} className="small dim">Reported cost: ${total.toFixed(2)} (OpenRouter only).</div>}
    </div>
  );
}
