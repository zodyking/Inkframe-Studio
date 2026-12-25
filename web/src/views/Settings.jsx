import { useEffect, useRef, useState } from 'react';
import { ExternalLink, LogIn, LogOut, RefreshCw, Gauge, Crown, Coins, ChevronDown, Sparkles, PenLine, Image, Clapperboard, AudioLines, SlidersHorizontal, Play, Lock, BookOpen, PencilLine, Trash2, History, Download, KeyRound, Fingerprint, Link2, Plus } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { firstRun } from '../lib/firstrun.js';
import { guarded, newPin } from '../lib/guard.jsx';
import { Spinner, useAsync, Picker, useMenu } from '../ui/kit.jsx';
import { UpdateCard } from '../ui/Update.jsx';
import VoiceModels from './VoiceModels.jsx';
import { ArrowRight } from 'lucide-react';
import { useWallet } from '../lib/wallet.jsx';
import { money } from '@shared/spend.js';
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
      <div className="page-h"><h1>Settings</h1><div className="sp" /><div className="seg">{[['ai', 'Defaults'], ['voices', 'Voice models'], ['conn', 'Connections'], ['safety', 'Protection'], ['updates', 'Updates']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div></div>{(() => { if (!tab) setTimeout(() => setTab(Object.values(settings.providers).some((p) => p.connected) ? 'ai' : 'conn')); return null; })()}
      {tab !== 'voices' && <SignalBoard settings={settings} onSource={() => setTab('conn')} onJob={(g) => { localStorage.setItem('ink.aiGroups', JSON.stringify([g])); setPick(g); setTab('ai'); }} />}
      {tab === 'ai' && <Defaults key={pick} settings={settings} reload={loadSettings} />}
      {tab === 'voices' && <VoiceModels settings={settings} reload={loadSettings} />}
      {tab === 'conn' && <div className="sec"><div className="prov" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>{['chatgpt', 'openrouter'].map((id) => <Provider key={id} id={id} p={settings.providers[id]} chatgpt={settings.chatgpt} reload={loadSettings} />)}</div><Comfy reload={loadSettings} /><FilmLinks settings={settings} reload={loadSettings} /><button className="btn" style={{ marginTop: 16 }} onClick={() => { location.hash = '/welcome'; }}><Play size={15} />Play the welcome</button></div>}
      {tab === 'safety' && <Protection />}
      {tab === 'updates' && <UpdateCard />}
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
        {pin.provider ? <ModelPick provider={pin.provider} task={t} value={pin.model || ''} best={r?.model} onChange={(m) => setTask(t, { model: m || undefined })} /> : <span className="sp" />}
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
function ModelPick({ provider, task, value, best, onChange }) {
  const [list, setList] = useState(null);
  const m = useMenu();
  const load = (refresh) => api.get(`/providers/${provider}/models?task=${task}${refresh ? '&refresh=1' : ''}`).then(setList).catch(() => setList([]));
  useEffect(() => { setList(null); load(); }, [provider, task]);
  const cur = list?.find((x) => x.id === value), named = (id) => { const x = list?.find((y) => y.id === id); return x && (x.short || x.name); };
  const gone = value && list && list.length && !cur;
  return <>
    <button className="sel model-pick" style={{ flex: 1 }} onClick={m.open} disabled={!list}>
      <span className="sp ell">{!list ? 'Loading models…' : value ? (cur ? `${cur.maker} · ${cur.short || cur.name}` : value) : named(best) ? `Recommended · ${named(best)}` : 'Recommended'}</span>
      {gone && <span className="chip warn" title="This model isn't offered for this task any more. The recommended model is used instead.">Unavailable</span>}
    </button>
    <button className="btn ghost sm icon" title="Refresh models" onClick={() => load(true)}><RefreshCw size={13} /></button>
    {m.anchor && list && <Picker anchor={m.anchor} onClose={m.close} width={440} limit={400} placeholder={`Search ${list.length} models…`} selected={[value || '__rec']}
      items={[{ id: '__rec', label: 'Recommended' }, ...list.map((x) => ({ id: x.id, label: x.short || x.name, group: x.maker, search: x.id }))]}
      onPick={(x) => onChange(x.id === '__rec' ? '' : x.id)} />}
  </>;
}

function Provider({ id, p, chatgpt, reload }) {
  const { toast, nav } = useStudio(), { wallet } = useWallet();
  const [key, setKey] = useState('');
  const [working, run] = useAsync(), busy = working || !!firstRun; // on film, connections stay as they are
  const put = (b, msg) => run(async () => { await guarded('keys', p.name, (way) => api.put(`/providers/${id}`, b, way)); if (b.key) { try { const t = await api.post(`/providers/${id}/test`); toast(`${p.name} connected · ${t.models} models`, 'ok'); } catch (e) { toast(`${p.name}: ${e.message}`, 'error'); } } else if (msg) toast(msg); setKey(''); reload(); });
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <span className={'dotc' + (p.connected ? ' on' : '')} /><b className="sp">{p.name}</b>{id === 'openrouter' && p.connected && wallet && <button className="btn sm ghost" onClick={() => nav('spending')}>{wallet.left == null ? 'Spending' : `${money(Math.max(0, wallet.left))} left`}<ArrowRight size={14} /></button>}</div>
      <div className="row wrap" style={{ gap: 6, marginBottom: 14 }}>{p.caps.map((c) => <span key={c} className="chip" style={{ fontSize: 11, padding: '1px 8px' }}>{CAP[c]}</span>)}</div>
      {p.signin ? (
        chatgpt.status === 'unavailable' ? <p className="small mute">Not included in this build.</p> :
        p.connected ? <div className="row"><span className="small dim sp">{(!firstRun && (chatgpt.identity?.email || chatgpt.identity?.name)) || 'Signed in'}</span><button className="btn sm" disabled={busy} onClick={() => run(async () => { await guarded('keys', p.name, (way) => api.post('/chatgpt/signout', {}, way)); reload(); })}><LogOut size={14} />Sign out</button></div>
          : <div className="row"><span className="small dim sp">Use your ChatGPT plan.</span><button className="btn sm pri" disabled={busy} onClick={() => run(async () => { await api.post('/chatgpt/signin'); reload(); }, 'Signed in to ChatGPT')}>{busy ? <Spinner /> : <LogIn size={14} />}Sign in</button></div>
      ) : (
        <div className="row">
          <input className="inp" type="password" value={key} disabled={!!firstRun} onChange={(e) => setKey(e.target.value)} placeholder={p.hasKey ? '•••••••• saved' : 'API key'} onKeyDown={(e) => e.key === 'Enter' && key && put({ key })} />
          {key ? <button className="btn sm pri" disabled={busy} onClick={() => put({ key })}>{busy ? <Spinner /> : 'Save'}</button>
            : p.hasKey ? <button className="btn sm ghost danger" disabled={busy} onClick={() => put({ key: '' }, 'Key removed')}>Remove</button>
            : <><a className="btn sm ghost" href={p.key} target="_blank" rel="noreferrer">Get key<ExternalLink size={12} /></a><button className="btn sm pri" disabled={busy} onClick={() => run(async () => { await api.post('/openrouter/signin'); reload(); }, 'OpenRouter connected')}>{busy ? <Spinner /> : <LogIn size={14} />}Sign in</button></>}
        </div>
      )}
    </div>
  );
}

// Seedance, Wan and others only take a scene film from a web address. Free, no account.
function FilmLinks({ settings, reload }) {
  const { toast } = useStudio(), prefs = settings.prefs || {};
  const set = (on) => api.put('/settings', { prefs: { ...prefs, filmLinks: on } }).then(reload, (e) => toast(e.message, 'error'));
  return <div className="card" style={{ padding: 0, marginTop: 16 }}><label className="sw-row" title="A private link through Cloudflare, open only while a clip is being made"><Link2 size={18} /><b className="sp">Share scene films with clip models</b><span className="small mute">Free, no account</span><input type="checkbox" checked={prefs.filmLinks !== false} onChange={(e) => set(e.target.checked)} /></label></div>;
}

// ComfyUI, for those who run it. Its workflows can then be picked per task under Defaults.
function Comfy({ reload }) {
  const { toast } = useStudio(), [c, setC] = useState(null), [url, setUrl] = useState(''), [busy, run] = useAsync(), file = useRef();
  useEffect(() => { api.get('/comfy').then((x) => { setC(x); setUrl(x.url || 'http://127.0.0.1:8188'); }).catch(() => {}); }, []);
  if (!c) return null;
  const done = (x) => { setC(x); reload(); };
  const pick = (files) => run(async () => { for (const f of files) { let graph; try { graph = JSON.parse(await f.text()); } catch { throw new Error(`${f.name} is not a ComfyUI workflow`); } done(await api.post('/comfy/flows', { name: f.name, graph })); } toast('Workflow added. Pick it for a task under Defaults.', 'ok'); });
  return (
    <div className="card" style={{ marginTop: 16, padding: 16 }}>
      <div className="row"><span className={'dotc' + (c.url ? ' on' : '')} /><b>ComfyUI</b><span className="small mute sp">Optional</span>
        <input className="inp" style={{ width: 240 }} value={url} aria-label="ComfyUI address" disabled={!!c.url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !c.url && run(async () => done(await api.put('/comfy', { url })))} />
        {c.url ? <button className="btn sm ghost" disabled={busy} onClick={() => run(async () => done(await api.put('/comfy', { url: '' })))}>Disconnect</button> : <button className="btn sm" disabled={busy || !url} onClick={() => run(async () => done(await api.put('/comfy', { url })))}>{busy ? <Spinner /> : 'Connect'}</button>}</div>
      {(c.url || c.flows.length > 0) && <div style={{ marginTop: 12 }}>
        {c.flows.map((f) => <div key={f.id} className="row" style={{ padding: '6px 0' }}>{f.kind === 'video' ? <Clapperboard size={16} /> : <Image size={16} />}<span className="sp ell">{f.name}</span>{f.takes.map((t) => <span key={t} className="chip" style={{ fontSize: 11, padding: '1px 8px' }}>{t}</span>)}<button className="btn sm ghost icon" title="Remove" aria-label={`Remove ${f.name}`} onClick={() => run(async () => done(await api.del(`/comfy/flows/${f.id}`)))}><Trash2 size={14} /></button></div>)}
        <input ref={file} type="file" accept=".json,application/json" multiple hidden onChange={(e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) pick(l); }} />
        <button className="btn sm" disabled={busy} title="In ComfyUI: Export (API). Name nodes Prompt, Layout, Depth, Start, Reference or Film to choose what goes where." onClick={() => file.current.click()}><Plus size={14} />Add workflow</button></div>}
    </div>);
}

// What asks for the PIN. Turning one off needs the PIN too.
const PROTECT = [['open', 'Opening a series', BookOpen], ['edit', 'Editing a wiki page', PencilLine], ['remove', 'Deleting', Trash2], ['restore', 'Restoring an old version', History], ['backup', 'Backing up a series', Download], ['keys', 'Changing connections', KeyRound]];
function Protection() {
  const { toast, loadSettings } = useStudio(), [g, setG] = useState(null);
  useEffect(() => { api.get('/guard').then(setG).catch((e) => toast(e.message, 'error')); }, []);
  if (!g) return <Spinner />;
  const done = (next) => { setG(next); loadSettings(); }, failed = (e) => !e.cancelled && toast(e.message, 'error');
  const set = (patch) => guarded('change', 'Protection', (way) => api.put('/guard', patch, way)).then(done).catch(failed);
  const pin = () => newPin(g.pin).then((next) => { done(next); toast(g.pin ? 'PIN changed' : 'PIN created', 'ok'); }).catch(failed);
  return (
    <div className="sec">
      <div className="sec-h"><h3>Ask for your PIN</h3></div>
      {!g.can && <p className="dim">Available in the Windows app.</p>}
      <div className="card" style={{ padding: 0 }}>
        <div className="sw-row"><Lock size={18} /><b className="sp">PIN</b><button className={'btn sm' + (g.pin ? '' : ' pri')} disabled={!g.can} onClick={pin}>{g.pin ? 'Change' : 'Create PIN'}</button></div>
        {[...PROTECT, ['hello', 'Allow Windows face or fingerprint', Fingerprint]].map(([k, l, Icon]) => <label key={k} className="sw-row"><Icon size={18} /><b className="sp">{l}</b><input type="checkbox" disabled={!g.can} checked={g[k]} onChange={(e) => set({ [k]: e.target.checked })} /></label>)}
      </div>
    </div>
  );
}
