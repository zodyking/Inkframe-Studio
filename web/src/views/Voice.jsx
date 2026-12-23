import { useEffect, useMemo, useState } from 'react';
import { Mic, Play, Sparkles, Wand2, AudioLines, Square } from 'lucide-react';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Spinner, useAsync } from '../ui/kit.jsx';
import { portraitOf } from './Record.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { clipLines, spokenIn } from '@shared/director.js';

// The narrator isn't a record: their voice is kept with the series.
const NARRATOR = 'narrator';

const speakBrowser = (text, voiceName) => {
  const u = new SpeechSynthesisUtterance(text);
  const v = speechSynthesis.getVoices().find((x) => x.name === voiceName); if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
};

export default function Voice() {
  const { byType, ents, series } = useStudio();
  const chars = byType.character || [];
  const narrator = { id: NARRATOR, name: 'Narrator', data: series?.data?.narrator || {} };
  const [cid, setCid] = useState(chars[0]?.id);
  const c = cid === NARRATOR ? narrator : ents[cid] || chars[0];
  const lines = useMemo(() => {
    const out = [];
    for (const ep of byType.episode || []) (ep.data.scenes || []).forEach((s, si) => s.shots.forEach((f, fi) => (f.dialogue || []).forEach((d, di) => !['caption', 'sfx'].includes(d.kind) && d.text && out.push({ ep, si, fi, di, d, who: d.speaker || NARRATOR, clip: spokenIn(f) && !!d.speaker && !d.audio, later: clipLines(ep, f).includes(d) }))));
    return out;
  }, [byType.episode]);
  const counts = useMemo(() => { const m = {}; for (const l of lines) { m[l.who] ||= [0, 0]; m[l.who][0]++; if (l.d.audio || l.clip) m[l.who][1]++; } return m; }, [lines]);
  if (!chars.length) return <div className="page"><div className="empty"><div className="ico"><Mic size={28} /></div><h3>No cast yet</h3><p>Create characters to cast their voices.</p></div></div>;
  return (
    <div className="page" style={{ maxWidth: 1400 }}>
      <div className="page-h"><h1>Voices</h1></div>
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 20, alignItems: 'start' }}>
        <div className="card" style={{ padding: 8 }}>
          {[...chars, narrator].map((x) => { const p = x.id === NARRATOR ? null : portraitOf(x), n = counts[x.id]; return (
            <div key={x.id} className={'node row' + (x.id === c?.id ? ' on' : '')} style={{ padding: 8, borderRadius: 10, cursor: 'pointer', background: x.id === c?.id ? 'var(--panel2)' : 'none' }} onClick={() => setCid(x.id)}>
              <div style={{ width: 34, height: 34, borderRadius: 10, overflow: 'hidden', background: 'var(--bg2)', flex: 'none' }}>{p && <img src={assetUrl(p)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} alt="" />}{x.id === NARRATOR && <Mic size={16} style={{ margin: 9 }} />}</div>
              <div className="sp"><b style={{ display: 'block' }}>{x.name}</b><span className="small mute">{x.data.voiceId || x.data.voiceDesc ? 'Cast' : 'No voice'}{n ? ` · ${n[1]}/${n[0]} lines` : ''}</span></div>
              <span className={'dotc' + (x.data.voiceId || x.data.voiceDesc ? ' on' : '')} />
            </div>); })}
        </div>
        {c && <CastPanel key={c.id} c={c} lines={lines.filter((l) => l.who === c.id)} />}
      </div>
    </div>
  );
}

function CastPanel({ c, lines }) {
  const jobs = useJobs();
  const { setField: setChar, saveSeries, sid, settings, update, toast, nav } = useStudio();
  const narrates = c.id === NARRATOR, who = narrates ? undefined : c.id;
  const setField = (id, k, v) => (narrates ? saveSeries({ data: { narrator: { ...c.data, [k]: v } } }) : setChar(id, k, v));
  const textOn = useConnected('text');
  const provs = Object.entries(settings?.providers || {}).filter(([, p]) => p.connected && p.caps.includes('voice')).map(([id, p]) => ({ id, name: p.name }));
  const saved = c.data.voiceProvider, provider = saved === 'browser' || provs.some((p) => p.id === saved) ? saved : provs[0]?.id || 'browser';
  const [voices, setVoices] = useState([]);
  const [busy, run] = useAsync();
  const [gen, setGen] = useState(null);
  useEffect(() => {
    if (provider === 'browser') { const load = () => setVoices(speechSynthesis.getVoices().map((v) => ({ id: v.name, name: v.name, tags: v.lang }))); load(); speechSynthesis.onvoiceschanged = load; return; }
    api.get(`/voices/${provider}`).then(setVoices).catch(() => setVoices([]));
  }, [provider]);
  const sample = c.data.voiceSample || c.data.catchphrases?.[0] || (narrates ? 'Long ago, the sea sang to us.' : `My name is ${c.name}.`);
  const audition = () => provider === 'browser' ? speakBrowser(sample, c.data.voiceId) : run(async () => { const a = await jobs.run('voice', { text: sample, character: who, provider }); new Audio(assetUrl(a.id)).play(); });
  const suggest = () => run(async () => {
    const list = voices.slice(0, 80).map((v) => `${v.id} | ${v.name} | ${v.tags || ''}`).join('\n');
    const r = await api.post(`/series/${sid}/quick`, { prompt: `Pick the best voice for this anime ${narrates ? 'narrator' : 'character'}. Reply with only the voice id.\nCharacter: ${c.name}, ${c.data.gender || ''}, age ${c.data.age || '?'}. Personality: ${(c.data.traits || []).join(', ')}. Voice: ${c.data.voiceDesc || ''}\nVoices (id | name | tags):\n${list}` });
    const v = voices.find((x) => r.text.includes(x.id)); if (v) { setField(c.id, 'voiceId', v.id); toast(`Cast ${v.name}`); } else toast('No clear match. Pick one manually.', 'warn');
  });
  const lineGen = async (l) => {
    setGen(l.d.id || l.di);
    try {
      const a = await jobs.run('voice', { text: l.d.text, character: who, direction: l.d.direction });
      update(l.ep.id, (ep) => { const d = structuredClone(ep.data); d.scenes[l.si].shots[l.fi].dialogue[l.di].audio = a.id; return { ...ep, data: d }; });
      return a;
    } catch (e) { toast(e.message, 'error'); } finally { setGen(null); }
  };
  const missing = lines.filter((l) => !l.d.audio && !l.clip && !l.later);
  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="card pad">
        <div className="row" style={{ marginBottom: 14 }}><AudioLines size={18} className="ai" /><h3 className="sp" style={{ fontSize: 20 }}>{c.name}</h3></div>
        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div style={{ gridColumn: '1/-1' }}><label className="f">Voice direction</label><AutoText value={c.data.voiceDesc} onChange={(v) => setField(c.id, 'voiceDesc', v)} placeholder="Bright, husky teen voice, quick delivery, warm laugh" /></div>
          <div><label className="f">Provider</label><select className="sel" value={provider} onChange={(e) => { if (narrates) saveSeries({ data: { narrator: { ...c.data, voiceProvider: e.target.value, voiceId: '' } } }); else { setField(c.id, 'voiceProvider', e.target.value); setField(c.id, 'voiceId', ''); } }}>{provs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="browser">Device voices (preview)</option></select></div>
          <div><label className="f">Voice</label><div className="row"><select className="sel" value={c.data.voiceId || ''} onChange={(e) => setField(c.id, 'voiceId', e.target.value)}><option value="">Choose…</option>{voices.map((v) => <option key={v.id} value={v.id}>{v.name}{v.tags ? ` — ${v.tags}` : ''}</option>)}</select>
            {textOn && voices.length > 0 && <button className="btn icon ai-btn" title="Cast with AI" disabled={busy} onClick={suggest}><Sparkles size={15} /></button>}</div></div>
          <div style={{ gridColumn: '1/-1' }}><label className="f">Audition line</label><div className="row"><input className="inp" value={c.data.voiceSample || ''} placeholder={sample} onChange={(e) => setField(c.id, 'voiceSample', e.target.value)} /><button className="btn pri" disabled={busy} onClick={audition}>{busy ? <Spinner /> : <Play size={15} />}Audition</button></div></div>
        </div>
        {!provs.length && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => nav('settings')}>Connect OpenRouter</button>}
      </div>
      <div className="card pad">
        <div className="row" style={{ marginBottom: 10 }}><b className="sp">Lines · {lines.length}</b>
          {missing.length > 0 && provider !== 'browser' && <button className="btn sm ai-btn" disabled={!!gen} onClick={async () => { for (const l of missing) await lineGen(l); }}><Wand2 size={14} />Record {missing.length} missing</button>}</div>
        {!lines.length && <p className="mute small" style={{ margin: 0 }}>No lines yet</p>}
        {lines.map((l) => (
          <div key={`${l.ep.id}${l.si}${l.fi}${l.di}`} className="row" style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
            <span className="chip" style={{ flex: 'none' }}>Ep {l.ep.data.number} · {l.si + 1}.{l.fi + 1}</span>
            <div className="sp"><div>{l.d.text}</div>{l.d.direction && <div className="small mute">{l.d.direction}</div>}</div>
            {!l.d.audio && (l.clip || l.later) && <span className="chip">{l.clip ? 'In clip' : 'Clip will speak'}</span>}
            {l.d.audio && <button className="btn sm icon" onClick={() => new Audio(assetUrl(l.d.audio)).play()}><Play size={13} /></button>}
            {provider === 'browser' ? <button className="btn sm icon" onClick={() => speakBrowser(l.d.text, c.data.voiceId)}><Play size={13} /></button>
              : <button className="btn sm ai-btn" disabled={!!gen} onClick={() => lineGen(l)}>{gen === (l.d.id || l.di) ? <Spinner /> : <Mic size={13} />}{l.d.audio ? 'Retake' : 'Record'}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}
