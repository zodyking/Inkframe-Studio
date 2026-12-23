import { useMemo, useRef, useState } from 'react';
import './voice.css';
import { Mic, Play, Wand2, Plus, Cpu, Copy, Trash2, Share, Check, Pencil, Search, Sparkles, Library, User } from 'lucide-react';
import { useStudio } from '../../lib/store.jsx';
import { api, assetUrl } from '../../lib/api.js';
import { AutoText, Confirm, Menu, Picker, Spinner, useMenu } from '../../ui/kit.jsx';
import { portraitOf } from '../Record.jsx';
import { useJobs, LIVE } from '../../lib/jobs.jsx';
import { useNarrator } from '../../lib/narrator.js';
import { fetchAsset, openTake, playTake, stopTake } from '../../lib/voiceplay.js';
import { ACCENTS, DESIGNER, ENGINES, LANGS, NEUTRAL, PACES, RATES, accents, bornWith, brief, cleanVoice, codeOf, describe, fieldFor, isNarrator, langOfPreset, narratorVoice, paceAt, paceOf, pitchAt, speakable, traitsOf, voicesOf } from '@shared/voices.js';
import { OWN_MODEL, VOICES, naturalOf } from '@shared/narrator.js';
import { speakerName } from '@shared/filler.js';
import { clipLines, spokenIn } from '@shared/director.js';
import { SOUNDS } from '@shared/accents.js';
import { GenderPick, Orb, ToneWheel, VoiceMap } from './Shape.jsx';
import { EnginePick, Gallery, LangPick, Recordings } from './Sources.jsx';
import Effects from './Effects.jsx';
import Engines from './Engines.jsx';
import Takes from './Takes.jsx';

const newId = () => Math.random().toString(36).slice(2, 12);
const SRC = [['design', 'Design'], ['preset', 'Ready-made'], ['own', 'Recording']];
// A ready-made voice, placed on the map by what its note says.
const presetTraits = (v) => { const p = VOICES.find((x) => x.id === v.preset); const t = { ...traitsOf({ data: { voiceDesc: p?.note || '' } }), note: '' }, hz = naturalOf(v.preset); return hz ? { ...t, pitch: pitchAt(hz, t) } : t; };
const shapeOf = (v) => (v.src === 'preset' ? presetTraits(v) : v.traits);
const line = (v) => (v.src === 'design' ? brief(v.traits) : v.src === 'own' ? v.was ? brief(v.traits) : `Recording · ${LANGS[v.lang]}` : `${VOICES.find((x) => x.id === v.preset).name} · ${VOICES.find((x) => x.id === v.preset).note}`);

// Every voice of the series: the narrator and voices made here speak through Voicebox, characters speak in their clips.
export default function Voice({ id }) {
  const st = useStudio(), { series, byType, saveSeries, nav, toast, sid } = st, jobs = useJobs(), chars = byType.character || [], [q, setQ] = useState(''), add = useMenu(), zip = useRef(), [engines, setEngines] = useState(false);
  const latest = useRef(); latest.current = series;
  const voices = voicesOf(series), c = chars.find((x) => x.id === id), v = c ? null : voices.find((x) => x.id === id) || voices[0], open = (x) => { stopTake(); nav('voice', x); };
  const hit = (n) => n.toLowerCase().includes(q.trim().toLowerCase()), writing = Object.values(jobs.jobs).some((j) => j.kind === 'voices' && LIVE(j));
  const blank = chars.filter((x) => traitsOf(x).auto.length > 1);
  // The narrator of an older series is not on the list until something about it changes.
  const store = (list, data = {}) => saveSeries({ data: { voices: list, ...data } }), raw = () => latest.current.data.voices || [];
  const put = (vid, patch) => { const now = voicesOf(latest.current).find((x) => x.id === vid); if (!now) return; const next = cleanVoice({ ...now, ...patch }), l = raw(), has = l.some((x) => x.id === vid); store(has ? l.map((x) => (x.id === vid ? next : x)) : [...l, next], vid === 'narrator' && !has ? { narrator: { ...latest.current.data.narrator, voiceId: 'v:narrator' } } : {}); };
  const make = (x) => { const n = cleanVoice({ name: 'New voice', traits: NEUTRAL, ...x, id: newId() }); store([...raw(), n]); open(n.id); add.close(); };
  const write = async (args, note) => { try { const r = await jobs.run('voices', args); toast(r.ok ? note || `${r.ok} voices written` : 'Nothing left to write', 'ok'); st.refresh(); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } };
  const bring = async (f) => { try { const r = await fetch(`/api/series/${sid}/voicebox/import`, { method: 'POST', headers: { 'content-type': 'application/zip' }, body: f }), d = await r.json(); if (!r.ok) throw new Error(d.error); make({ name: d.name, src: 'own', lang: d.lang, samples: d.samples }); } catch (e) { toast(e.message, 'error'); } };
  return (
    <div className="vs">
      <aside className="vs-lib">
        <div className="row"><h1 className="sp">Voices</h1><button className="btn icon sm" aria-label="Voice engines" title="Voice engines" onClick={() => setEngines(true)}><Cpu size={15} /></button><button className="btn pri sm" onClick={add.open}><Plus size={15} />New</button></div>
        <label className="vs-q"><Search size={14} /><input placeholder="Search" aria-label="Search voices" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="vs-list">
          <h4>Studio</h4>
          {voices.filter((x) => hit(x.name)).map((x) => <button key={x.id} className={'vs-i' + (x.id === v?.id ? ' on' : '')} onClick={() => open(x.id)}><Orb t={shapeOf(x)} size={38} /><span><b>{x.name}</b><small>{line(x)}</small></span>{isNarrator(series, x) && <Mic size={14} aria-label="Narrator" />}</button>)}
          {chars.length > 0 && <div className="row"><h4 className="sp">Characters</h4>{blank.length > 0 && <button className="btn ai-btn sm" disabled={writing} title="The AI fills in the voices that are missing something" onClick={() => write({})}>{writing ? <Spinner /> : <Wand2 size={13} />}Fill in {blank.length}</button>}</div>}
          {chars.filter((x) => hit(x.name)).map((x) => { const p = portraitOf(x), t = traitsOf(x); return <button key={x.id} className={'vs-i' + (x.id === c?.id ? ' on' : '')} onClick={() => open(x.id)}><i className="vs-pic">{p ? <img src={assetUrl(p)} alt="" /> : <Orb t={t} size={38} />}</i><span><b>{x.name}</b><small>{brief(t)}</small></span></button>; })}
        </div>
      </aside>
      <Stage key={c?.id || v.id} {...{ c, v, chars, voices, make, put, open, write, writing, store, raw }} setEngines={setEngines} />
      <input ref={zip} type="file" accept=".zip,application/zip" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) bring(f); }} />
      {add.anchor && <Menu anchor={add.anchor} onClose={add.close} width={210}>
        <button onClick={() => make({ src: 'design', name: 'New voice' })}><Sparkles size={15} />Design a voice</button>
        <button onClick={() => make({ src: 'preset' })}><Library size={15} />Ready-made voice</button>
        <button onClick={() => make({ src: 'own' })}><Mic size={15} />From a recording</button>
        <button onClick={() => { zip.current.click(); add.close(); }}><Share size={15} />Voicebox file</button></Menu>}
      {engines && <Engines onClose={() => setEngines(false)} />}
    </div>
  );
}

function Stage({ c, v, chars, voices, make, put, open, write, writing, store, raw }) {
  const { series, update, saveSeries, nav, toast, discard } = useStudio(), state = useNarrator(), [tab, setTab] = useState('voice'), [ask, setAsk] = useState(false), accent = useMenu(), narrator = v && isNarrator(series, v);
  const t = c ? traitsOf(c) : v.traits, set = (patch) => put(v.id, patch), written = c?.data.voiceDesc || '';
  const traits = (p) => (c ? update(c.id, (e) => ({ ...e, data: { ...e.data, ...Object.fromEntries(Object.entries(p).map(([k, x]) => [fieldFor(k), x])) } })) : set({ traits: { ...v.traits, ...p }, ...(p.lang ? { lang: codeOf(p.lang) } : {}) }));
  const others = useMemo(() => [...chars.filter((x) => x.id !== c?.id).map((x) => ({ id: x.id, name: x.name, pic: portraitOf(x), t: traitsOf(x) })), ...voices.filter((x) => x.id !== v?.id && x.src === 'design').map((x) => ({ id: x.id, name: x.name, t: x.traits }))], [chars, voices, c, v]);
  const design = !!c || v.src === 'design', mine = series.data.fxPresets || [], sentence = describe(c ? t : { ...t, lang: '' });
  const swap = (src) => set({ src, was: undefined, model: src === 'design' ? DESIGNER : src === 'own' ? OWN_MODEL : VOICES.find((x) => x.id === v.preset).model, lang: src === 'preset' ? codeOf(langOfPreset(v.preset)) : v.lang });
  const lock = async (take) => { try { const s = await openTake(take.id, fetchAsset(take.id)), n = s.buffer.duration; if (n < 2 || n > 30) throw new Error('Keep a take of 2 to 30 seconds.'); set({ src: 'own', samples: [{ asset: take.id, text: take.text }], model: OWN_MODEL, pace: take.raw ? paceOf(v) : v.pace, was: { model: v.model, samples: v.samples } }); toast('Every line now copies this take', 'ok'); } catch (e) { toast(e.message, 'error'); } };
  const share = async () => { try { const r = await fetch('/api/voicebox/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) }); if (!r.ok) throw new Error((await r.json()).error); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `${v.name}.voicebox.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch (e) { toast(e.message, 'error'); } };
  // Its recordings and tries go with it.
  const drop = async () => { const { [v.id]: tries = [], ...voiceTakes } = series.data.voiceTakes || {}; if (await discard([v, tries.map((x) => ({ asset: x.id }))], v.name, () => store(raw().filter((x) => x.id !== v.id), { voiceTakes, ...(narrator ? { narrator: {} } : {}) }))) open(''); };
  const saveFx = (fx, m) => { if (m) return saveSeries({ data: { fxPresets: mine.filter((x) => x !== m) } }); const name = `Mine ${mine.length + 1}`; saveSeries({ data: { fxPresets: [...mine, { name, fx: structuredClone(fx) }] } }); };
  const setPace = (p) => (c ? traits({ pace: p }) : design ? set({ pace: 1, traits: { ...v.traits, pace: p } }) : set({ pace: RATES[PACES.indexOf(p)] }));
  const reopen = () => set({ src: 'design', model: v.was.model, samples: v.was.samples || [], was: undefined, pace: 1, traits: { ...v.traits, pace: paceAt(v.pace) } });
  const kept = v?.was && v.samples[0], hearKept = async () => { try { playTake(kept.asset, (await openTake(kept.asset, fetchAsset(kept.asset))).buffer); } catch (e) { toast(e.message, 'error'); } };
  // Only accents this voice can really take on. The video AI and the Designer are told any accent in words.
  const ready = v?.src === 'preset', JA = design && t.lang === 'Japanese', groups = Object.entries(ACCENTS).filter(([g]) => (c ? true : g === 'Japanese' ? JA : !JA && g !== 'Character')).map(([g, l]) => [g, ready ? l.filter((x) => SOUNDS[x]) : l]);
  const speaksAccent = c || (design ? ['English', 'Japanese', ''].includes(t.lang) : accents(v)), accentNow = ready ? v.accent : t.accent, pickAccent = (x) => (ready ? set({ accent: x }) : traits({ accent: x }));
  const AccentField = <div><label className="f">Accent</label><button className="sel vs-acc" onClick={accent.open}><span className={'ell' + (accentNow ? '' : ' mute')}>{accentNow || (ready && bornWith(v.preset)) || 'Neutral'}</span></button></div>;
  const stored = v && raw().some((x) => x.id === v.id);
  return (
    <main className="vs-main">
      <div className="vs-scroll">
        <header className="vs-h">
          <Orb t={c ? t : shapeOf(v)} size={96} live />
          <div className="sp">{c ? <h2>{c.name}</h2> : <input className="inp bare vs-name" aria-label="Name" value={v.name} onChange={(e) => set({ name: e.target.value })} />}
            <small>{c ? brief(t) : line(v)}</small></div>
          {c ? <><button className="btn ai-btn" disabled={writing} onClick={() => write({ ids: [c.id], more: true }, 'Voice written')}>{writing ? <Spinner /> : <Wand2 size={15} />}Write with AI</button><button className="btn" onClick={() => make({ name: c.name, src: 'design', traits: { ...t, lang: t.lang || 'English' }, lang: codeOf(t.lang) })}><Copy size={14} />Save as voice</button><button className="btn icon" aria-label="Open character" title="Open character" onClick={() => nav('characters', c.id)}><User size={15} /></button></>
            : <>{narrator ? <span className="chip vs-nar"><Mic size={13} />Narrator</span> : <button className="btn" disabled={!speakable(v)} onClick={() => saveNarrator(v)}><Mic size={14} />Use as narrator</button>}
              <button className="btn icon" aria-label="Duplicate" title="Duplicate" onClick={() => make({ ...v, name: `${v.name} copy` })}><Copy size={15} /></button>
              {v.src === 'own' && state?.ready && speakable(v) && <button className="btn icon" aria-label="Export for Voicebox" title="Export for Voicebox" onClick={share}><Share size={15} /></button>}
              {stored && <button className="btn icon danger" aria-label="Delete voice" title="Delete voice" onClick={() => setAsk(true)}><Trash2 size={15} /></button>}</>}
        </header>
        {v && <div className="vs-tabs" role="tablist">{[['voice', 'Voice'], ['fx', 'Sound effects', v.look?.[0] || (v.fx.length ? 'On' : '')], ...(narrator ? [['lines', 'Lines to read']] : [])].map(([k, l, n]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{n && <em>{n}</em>}</button>)}</div>}
        {tab === 'fx' && v ? <Effects v={v} set={set} mine={mine} onSave={saveFx} /> : null}
        {tab === 'lines' && narrator ? <Lines ready={!!state?.ready && speakable(v)} /> : tab === 'fx' && v ? null : <>
          {v && !v.was && <div className="seg vs-src">{SRC.map(([k, l]) => <button key={k} className={v.src === k ? 'on' : ''} onClick={() => { if (v.src !== k) swap(k); }}>{l}</button>)}</div>}
          {kept && <section className="vcard vs-kept"><button className="btn icon play" aria-label="Play the kept take" onClick={hearKept}><Play size={16} /></button><div className="sp"><b><Check size={15} />Voice kept</b><p>{kept.text}</p></div><button className="btn" onClick={reopen}><Pencil size={14} />Edit voice</button></section>}
          {design && <div className="vs-design">
            <section className="vcard vs-more">
              {speaksAccent && AccentField}
              <div><label className="f">Language</label>{c ? <select className="sel" aria-label="Language" value={t.lang} onChange={(e) => traits({ lang: e.target.value })}><option value="">Same as the episode</option>{Object.values(LANGS).map((l) => <option key={l}>{l}</option>)}</select> : <LangPick v={v} set={({ lang }) => traits({ lang: LANGS[lang] })} />}</div>
              <div className="wide"><label className="f">Manner</label><AutoText value={c ? written : t.note} placeholder="Trails off when nervous, laughs through the nose" aria-label="Manner" onChange={(note) => traits({ note })} /></div>
              {c && <div className="wide heard-as"><b>What the video AI hears</b><p>{sentence}</p></div>}
            </section>
            <section className="vcard"><div className="vcard-h"><h3 className="sp">Pitch and age</h3><GenderPick t={t} set={traits} /></div><VoiceMap t={t} set={traits} others={others} onOpen={open} /></section>
            <section className="vcard"><div className="vcard-h"><h3 className="sp">Tone</h3>{t.tone.length > 0 && <button className="btn ghost sm" onClick={() => traits({ tone: [] })}>Clear</button>}</div><ToneWheel t={t} set={traits} /></section>
          </div>}
          {v && !design && <section className="vcard vs-more">
            {accents(v) ? AccentField : v.src === 'own' && <div><label className="f">Accent</label><span className="vs-fix">From the recording</span></div>}
            <div><label className="f">Language</label><LangPick v={v} set={set} /></div>
            <EnginePick v={v} set={set} />
            {ENGINES[v.model].act && <div className="wide"><label className="f">Always sounds</label><input className="inp" value={v.style} placeholder="Tired, half whispering" onChange={(e) => set({ style: e.target.value })} /></div>}
          </section>}
          {v?.src === 'preset' && <Gallery v={v} set={set} />}
          {v?.src === 'own' && !v.was && <Recordings v={v} set={set} />}
        </>}
      </div>
      {tab !== 'lines' && <Takes subject={{ id: c?.id || v.id, t: c ? t : v.traits, v, c, set }} onLock={lock} onPace={setPace} />}
      {accent.anchor && <Picker anchor={accent.anchor} onClose={accent.close} limit={90} placeholder={ready ? 'Find an accent' : 'Find or type an accent'} items={[{ id: '', label: ready && bornWith(v.preset) ? 'As it is' : 'Neutral' }, ...groups.flatMap(([group, l]) => l.map((x) => ({ id: x, label: x, group })))]} selected={[accentNow]} onPick={(x) => pickAccent(x.id)} onCreate={ready ? undefined : pickAccent} />}
      {ask && <Confirm title={`Delete ${v.name}?`} body={narrator ? 'The narrator goes back to George. Recorded lines stay.' : 'Recorded lines stay.'} onOk={drop} onClose={() => setAsk(false)} />}
    </main>
  );
  function saveNarrator(x) { const old = narratorVoice(series), l = raw(), n = series.data.narrator || {}; store(old.id === 'narrator' && n.voiceId && !l.some((y) => y.id === 'narrator') ? [...l, old] : l, { narrator: { ...n, voiceId: `v:${x.id}` } }); }
}

// Everything the narrator reads: lines without a speaker, and lines no clip speaks.
function Lines({ ready }) {
  const { byType, ents, update, toast } = useStudio(), jobs = useJobs(), [gen, setGen] = useState(null), stop = useRef(false);
  const lines = useMemo(() => (byType.episode || []).flatMap((ep) => (ep.data.scenes || []).flatMap((s, si) => (s.shots || []).flatMap((f, fi) => { const clip = clipLines(ep, f); return (f.dialogue || []).filter((d) => d.text?.trim() && !['caption', 'sfx'].includes(d.kind) && !clip.includes(d) && !(spokenIn(f) && d.speaker && !d.audio)).map((d) => ({ ep, f, d, at: `${si + 1}.${fi + 1}` })); }))), [byType.episode]);
  const listen = async (x) => { try { playTake(x, (await openTake(x, fetchAsset(x))).buffer); } catch (e) { toast(e.message, 'error'); } };
  const missing = lines.filter((l) => !l.d.audio);
  const record = async (l) => {
    setGen(l.d);
    try { const a = await jobs.run('voice', { text: l.d.text, direction: l.d.direction });
      update(l.ep.id, (ep) => ({ ...ep, data: { ...ep.data, scenes: ep.data.scenes.map((s) => ({ ...s, shots: (s.shots || []).map((f) => (f.id === l.f.id ? { ...f, dialogue: f.dialogue.map((d) => (d === l.d || (d.id && d.id === l.d.id) ? { ...d, audio: a.id } : d)) } : f)) })) } })); return true;
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setGen(null); }
  };
  const all = async () => { stop.current = false; for (const l of missing) if (stop.current || !(await record(l))) break; };
  if (!lines.length) return <p className="mute">No narrator lines yet.</p>;
  return (
    <section className="vcard">
      <div className="row" style={{ marginBottom: 6 }}><b className="sp">Lines · {lines.length}</b>{missing.length > 1 && <button className="btn sm ai-btn" disabled={!!gen || !ready} onClick={all}><Wand2 size={14} />Record {missing.length}</button>}</div>
      {lines.map((l) => (
        <div key={`${l.ep.id}${l.f.id}${l.d.id || l.d.text}`} className="voice-l">
          <span className="chip">Ep {l.ep.data.number} · {l.at}</span>
          <div className="sp">{speakerName(ents, l.d.speaker) && <span className="mute small">{speakerName(ents, l.d.speaker)} </span>}{l.d.text}</div>
          {l.d.audio && <button className="btn sm icon" aria-label="Play" onClick={() => listen(l.d.audio)}><Play size={13} /></button>}
          <button className="btn sm ai-btn" disabled={!!gen || !ready} onClick={() => record(l)}>{gen === l.d ? <Spinner /> : <Mic size={13} />}{l.d.audio ? 'Retake' : 'Record'}</button>
        </div>))}
    </section>
  );
}
