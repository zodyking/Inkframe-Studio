import { useMemo, useRef, useState } from 'react';
import { Mic, Play, Download, Square, Upload, Check, Wand2 } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Confirm, Spinner, useAsync } from '../ui/kit.jsx';
import { portraitOf } from './Record.jsx';
import { useJobs, progressOf, useTick, LIVE } from '../lib/jobs.jsx';
import { useNarrator, loadNarrator } from '../lib/narrator.js';
import { VOICES, SAMPLES, MODELS, OWN_MODEL, narratorOf } from '@shared/narrator.js';
import { clipLines, spokenIn } from '@shared/director.js';

const gb = (mb) => (mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${mb} MB`);
let player; const play = (id) => { player?.pause(); player = new Audio(assetUrl(id)); player.play(); };

// The narrator is the only voice recorded here. Characters are described, and speak in their clips.
export default function Voice() {
  const { byType, setField } = useStudio(), chars = byType.character || [];
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-h"><h1>Voices</h1></div>
      <div className="col" style={{ gap: 20 }}>
        <Narrator />
        {chars.length > 0 && <section className="card pad">
          <h2 style={{ fontSize: 20, marginBottom: 6 }}>Characters</h2>
          {chars.map((c) => { const p = portraitOf(c); return (
            <div key={c.id} className="voice-c">
              <span className="pic">{p && <img src={assetUrl(p)} alt="" />}</span><b className="ell">{c.name}</b>
              <AutoText value={c.data.voiceDesc} onChange={(v) => setField(c.id, 'voiceDesc', v)} placeholder="Bright, husky teen voice, quick delivery, warm laugh" aria-label={`${c.name}'s voice`} />
            </div>); })}
        </section>}
      </div>
    </div>
  );
}

function Narrator() {
  const { series, saveSeries, sid, toast } = useStudio(), jobs = useJobs(), state = useNarrator();
  const n = narratorOf(series), saved = series?.data?.narrator || {};
  const set = (patch) => saveSeries({ data: { narrator: { ...saved, ...patch } } });
  const [busy, run] = useAsync(), [ask, setAsk] = useState(false), [typed, setLine] = useState(null), inp = useRef();
  const setting = Object.values(jobs.jobs).find((j) => j.kind === 'voicebox' && LIVE(j)), trying = Object.values(jobs.jobs).find((j) => j.kind === 'voice' && LIVE(j));
  const sample = SAMPLES[(VOICES.find((v) => v.id === n.voiceId)?.lang || '').replace(/^Expressive (\w+).*/, '$1')] || SAMPLES.English, line = typed ?? sample;
  useTick(!!setting);
  const setup = async () => { try { await jobs.run('voicebox', {}); toast('The narrator is ready'); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } loadNarrator(); };
  const listen = () => run(async () => { const a = await jobs.run('voice', { text: line.trim() || sample }); play(a.id); loadNarrator(); });
  const add = (file) => run(async () => { const a = await api.upload(sid, file); set({ voiceId: 'own', own: { asset: a.id, text: '' } }); });
  const groups = useMemo(() => Object.entries(VOICES.reduce((m, v) => { (m[v.lang] ||= []).push(v); return m; }, {})), []);
  const own = saved.voiceId === 'own', size = state && !state.models.includes(own ? OWN_MODEL : n.model) ? MODELS[own ? OWN_MODEL : n.model] : 0;
  const waiting = own && !n.own;
  if (!state) return <section className="card pad"><Spinner /></section>;
  return (
    <section className="card pad col" style={{ gap: 16 }}>
      <div className="row"><Mic size={18} className="ai" /><h2 className="sp" style={{ fontSize: 20 }}>Narrator</h2>{state.ready && <span className="chip"><Check size={12} />Runs on this PC</span>}</div>
      {setting ? <div className="row"><div className="gen-bar sp"><i style={{ width: `${Math.max(2, progressOf(setting) * 100)}%` }} /></div><span className="small">{setting.note || 'Waiting'}</span><button className="btn sm" onClick={() => jobs.cancel(setting.id)}><Square size={13} />Stop</button></div>
        : !state.ready ? <div className="row wrap">{state.supported ? <><button className="btn pri" onClick={setup}><Download size={16} />Set up narrator · {gb(Math.round(state.size / 1e6))}</button><span className="mute small">Free, runs on this PC</span></> : <span className="mute">The narrator needs the Windows app.</span>}</div>
        : <>
          <div className="grid2" style={{ gridTemplateColumns: '1.4fr 1fr', gap: 16 }}>
            <div><label className="f" htmlFor="nv">Voice</label><select id="nv" className="sel" value={own ? 'own' : n.voiceId} onChange={(ev) => set({ voiceId: ev.target.value })}>
              {groups.map(([g, l]) => <optgroup key={g} label={g}>{l.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.note}</option>)}</optgroup>)}
              <optgroup label="Yours"><option value="own">From a recording · English</option></optgroup></select></div>
            <div><label className="f" htmlFor="np">Pace · {Math.round(n.pace * 100)}%</label><input id="np" type="range" min="0.7" max="1.3" step="0.05" value={n.pace} onChange={(ev) => set({ pace: +ev.target.value })} style={{ width: '100%', height: 38 }} /></div>
          </div>
          {own && <div className="col" style={{ gap: 8 }}>
            <div className="row wrap"><input ref={inp} type="file" accept=".wav,.mp3,.flac,.ogg,audio/wav,audio/mpeg,audio/flac,audio/ogg" hidden onChange={(ev) => { if (ev.target.files[0]) add(ev.target.files[0]); ev.target.value = ''; }} />
              <button className="btn sm" onClick={() => inp.current.click()}><Upload size={14} />{saved.own?.asset ? 'Replace recording' : 'Add recording'}</button>
              {saved.own?.asset && <button className="btn sm icon" aria-label="Play recording" onClick={() => play(saved.own.asset)}><Play size={13} /></button>}
              <span className="mute small">3 to 30 seconds of a voice you may use</span></div>
            {saved.own?.asset && <div><label className="f">Words in the recording</label><AutoText value={saved.own.text} onChange={(v) => set({ own: { ...saved.own, text: v } })} /></div>}
          </div>}
          <div><label className="f">Try it</label><div className="row"><input className="inp" value={line} maxLength={300} onChange={(ev) => setLine(ev.target.value)} /><button className="btn pri" disabled={busy || waiting} onClick={listen}>{busy ? <Spinner /> : <Play size={15} />}Listen{size ? ` · ${gb(size)}` : ''}</button></div>
            {busy && trying?.note && <span className="mute small">{trying.note}</span>}</div>
          <Lines ready={!waiting} />
        </>}
      <div className="row small mute"><a className="wl" href="https://github.com/jamiepine/voicebox" target="_blank" rel="noreferrer">Voicebox {state.version}</a>{state.ready && !setting && <a className="wl" onClick={() => setAsk(true)}>Remove</a>}</div>
      {ask && <Confirm title="Remove the narrator from this PC?" body="Recorded lines stay. You can set it up again." ok="Remove" onOk={async () => { try { await api.del('/voicebox'); } catch (e) { toast(e.message, 'error'); } loadNarrator(); }} onClose={() => setAsk(false)} />}
    </section>
  );
}

// Everything the narrator reads: lines without a speaker, and lines no clip speaks.
function Lines({ ready }) {
  const { byType, ents, update, toast } = useStudio(), jobs = useJobs(), [gen, setGen] = useState(null), stop = useRef(false);
  const lines = useMemo(() => (byType.episode || []).flatMap((ep) => (ep.data.scenes || []).flatMap((s, si) => (s.shots || []).flatMap((f, fi) => { const clip = clipLines(ep, f); return (f.dialogue || []).filter((d) => d.text?.trim() && !['caption', 'sfx'].includes(d.kind) && !clip.includes(d) && !(spokenIn(f) && d.speaker && !d.audio)).map((d) => ({ ep, f, d, at: `${si + 1}.${fi + 1}` })); }))), [byType.episode]);
  const missing = lines.filter((l) => !l.d.audio);
  const record = async (l) => {
    setGen(l.d);
    try { const a = await jobs.run('voice', { text: l.d.text, direction: l.d.direction });
      update(l.ep.id, (ep) => ({ ...ep, data: { ...ep.data, scenes: ep.data.scenes.map((s) => ({ ...s, shots: (s.shots || []).map((f) => (f.id === l.f.id ? { ...f, dialogue: f.dialogue.map((d) => (d === l.d || (d.id && d.id === l.d.id) ? { ...d, audio: a.id } : d)) } : f)) })) } })); return true;
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setGen(null); }
  };
  const all = async () => { stop.current = false; for (const l of missing) if (stop.current || !(await record(l))) break; };
  if (!lines.length) return null;
  return (
    <div>
      <div className="row" style={{ marginBottom: 6 }}><b className="sp">Lines · {lines.length}</b>{missing.length > 1 && <button className="btn sm ai-btn" disabled={!!gen || !ready} onClick={all}><Wand2 size={14} />Record {missing.length}</button>}</div>
      {lines.map((l) => (
        <div key={`${l.ep.id}${l.f.id}${l.d.id || l.d.text}`} className="voice-l">
          <span className="chip">Ep {l.ep.data.number} · {l.at}</span>
          <div className="sp">{l.d.speaker && ents[l.d.speaker] && <span className="mute small">{ents[l.d.speaker].name} </span>}{l.d.text}</div>
          {l.d.audio && <button className="btn sm icon" aria-label="Play" onClick={() => play(l.d.audio)}><Play size={13} /></button>}
          <button className="btn sm ai-btn" disabled={!!gen || !ready} onClick={() => record(l)}>{gen === l.d ? <Spinner /> : <Mic size={13} />}{l.d.audio ? 'Retake' : 'Record'}</button>
        </div>))}
    </div>
  );
}
