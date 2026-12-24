import { useMemo, useRef, useState } from 'react';
import './voice.css';
import { AudioLines, Check, ChevronDown, Copy, Cpu, Library, MessageCircle, Mic, MoreHorizontal, Pencil, Play, Plus, Search, Share, SlidersHorizontal, Sparkles, Trash2, User, Wand2 } from 'lucide-react';
import { useStudio } from '../../lib/store.jsx';
import { api, assetUrl } from '../../lib/api.js';
import { AutoText, Confirm, Menu, Picker, Spinner, useMenu } from '../../ui/kit.jsx';
import { portraitOf } from '../Record.jsx';
import { useJobs, LIVE } from '../../lib/jobs.jsx';
import { useNarrator } from '../../lib/narrator.js';
import { fetchAsset, openTake, playTake, stopTake } from '../../lib/voiceplay.js';
import { ACCENTS, DESIGNER, ENGINES, LANGS, NEUTRAL, PACES, RATES, accents, bornWith, brief, cleanVoice, codeOf, copierFor, describe, fieldFor, isNarrator, langOfPreset, narratorVoice, paceAt, paceOf, pitchAt, speakable, strengths, traitsOf, voicesOf } from '@shared/voices.js';
import { OWN_MODEL, VOICES, naturalOf } from '@shared/narrator.js';
import { speakerName } from '@shared/filler.js';
import { clipLines, spokenIn } from '@shared/director.js';
import { SOUNDS, STRENGTHS } from '@shared/accents.js';
import { GenderPick, Orb, PacePick, ToneWheel, VoiceMap } from './Shape.jsx';
import { EnginePick, Gallery, LangPick, Recordings, enginesOf } from './Sources.jsx';
import Effects from './Effects.jsx';
import Engines from './Engines.jsx';
import Takes from './Takes.jsx';

const newId = () => Math.random().toString(36).slice(2, 12);
const SRC = [['design', 'Describe a voice', Sparkles], ['preset', 'Pick a voice', Library], ['own', 'Copy a voice', Mic]];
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
        <div className="row"><h1 className="sp">Voices</h1><button className="btn icon sm" aria-label="Voice models" title="Voice models" onClick={() => setEngines(true)}><Cpu size={15} /></button><button className="btn pri sm" onClick={add.open}><Plus size={15} />New</button></div>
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
        <button onClick={() => make({ src: 'design', name: 'New voice' })}><Sparkles size={15} />Describe a voice</button>
        <button onClick={() => make({ src: 'preset' })}><Library size={15} />Pick a voice</button>
        <button onClick={() => make({ src: 'own' })}><Mic size={15} />Copy a voice</button>
        <button onClick={() => { zip.current.click(); add.close(); }}><Share size={15} />Voicebox file</button></Menu>}
      {engines && <Engines onClose={() => setEngines(false)} />}
    </div>
  );
}

// One step of making a voice. Closed, it says what was chosen; only one is open at a time.
function Part({ icon: Icon, title, sum, open, onOpen, children }) {
  return (
    <section className={'vpart' + (open ? ' on' : '')}>
      <button className="vpart-h" aria-expanded={open} onClick={onOpen}><Icon size={18} /><b>{title}</b><span className="ell">{sum}</span><ChevronDown size={16} /></button>
      {open && <div className="vpart-b">{children}</div>}
    </section>
  );
}

function Stage({ c, v, chars, voices, make, put, open, write, writing, store, raw }) {
  const { series, update, saveSeries, nav, toast, discard } = useStudio(), state = useNarrator(), [tab, setTab] = useState('voice'), [ask, setAsk] = useState(false), accent = useMenu(), more = useMenu(), narrator = v && isNarrator(series, v);
  const t = c ? traitsOf(c) : v.traits, set = (patch) => put(v.id, patch), written = c?.data.voiceDesc || '';
  const traits = (p) => (c ? update(c.id, (e) => ({ ...e, data: { ...e.data, ...Object.fromEntries(Object.entries(p).map(([k, x]) => [fieldFor(k), x])) } })) : set({ traits: { ...v.traits, ...p }, ...(p.lang ? { lang: codeOf(p.lang) } : {}) }));
  const others = useMemo(() => [...chars.filter((x) => x.id !== c?.id).map((x) => ({ id: x.id, name: x.name, pic: portraitOf(x), t: traitsOf(x) })), ...voices.filter((x) => x.id !== v?.id && x.src === 'design').map((x) => ({ id: x.id, name: x.name, t: x.traits }))], [chars, voices, c, v]);
  const design = !!c || v.src === 'design', cast = !!v?.was, ready = v?.src === 'preset', mine = series.data.fxPresets || [], [part, setPart] = useState(c || v.src === 'design' ? 'who' : ready ? 'pick' : cast ? 'speech' : 'rec');
  const swap = (src) => { set({ src, was: undefined, model: src === 'design' ? DESIGNER : src === 'own' ? OWN_MODEL : VOICES.find((x) => x.id === v.preset).model, lang: src === 'preset' ? codeOf(langOfPreset(v.preset)) : v.lang }); setPart({ design: 'who', preset: 'pick', own: 'rec' }[src]); };
  // An audition was chosen: from now on every line is copied from its recording.
  const choose = async (take) => {
    try {
      const ref = take.ref || { asset: take.id, text: take.text }, n = (await openTake(ref.asset, fetchAsset(ref.asset))).buffer.duration; if (n < 2 || n > 30) throw new Error('Choose one of 2 to 30 seconds.');
      set({ src: 'own', samples: [ref], model: copierFor(v.traits), lang: ENGINES[copierFor(v.traits)].langs.includes(v.lang) ? v.lang : 'en', pace: paceOf(v), was: { model: v.model, samples: v.samples } }); setPart('speech'); toast(`${v.name} has a voice`, 'ok');
    } catch (e) { toast(e.message, 'error'); }
  };
  const share = async () => { try { const r = await fetch('/api/voicebox/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) }); if (!r.ok) throw new Error((await r.json()).error); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `${v.name}.voicebox.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch (e) { toast(e.message, 'error'); } };
  // Its recordings and tries go with it.
  const drop = async () => { const { [v.id]: tries = [], ...voiceTakes } = series.data.voiceTakes || {}; if (await discard([v, tries.map((x) => [{ asset: x.id }, x.ref])], v.name, () => store(raw().filter((x) => x.id !== v.id), { voiceTakes, ...(narrator ? { narrator: {} } : {}) }))) open(''); };
  const saveFx = (fx, m) => { if (m) return saveSeries({ data: { fxPresets: mine.filter((x) => x !== m) } }); const name = `Mine ${mine.length + 1}`; saveSeries({ data: { fxPresets: [...mine, { name, fx: structuredClone(fx) }] } }); };
  const setPace = (p) => (c ? traits({ pace: p }) : design ? set({ pace: 1, traits: { ...v.traits, pace: p } }) : set({ pace: RATES[PACES.indexOf(p)] })), paceNow = c ? t.pace : paceAt(paceOf(v));
  const reopen = () => { set({ src: 'design', model: v.was.model, samples: v.was.samples || [], was: undefined, pace: 1, lang: codeOf(v.traits.lang), traits: { ...v.traits, pace: paceAt(v.pace) } }); setPart('who'); };
  const hearChosen = async () => { const a = v.samples[0].asset; try { playTake(a, (await openTake(a, fetchAsset(a))).buffer); } catch (e) { toast(e.message, 'error'); } };
  // Only what this voice can really take on. The video AI and the Designer are told any accent in words.
  const JA = design && t.lang === 'Japanese', groups = Object.entries(ACCENTS).filter(([g]) => (c ? true : g === 'Japanese' ? JA : !JA && g !== 'Character')).map(([g, l]) => [g, ready ? l.filter((x) => SOUNDS[x]) : l]);
  const speaksAccent = c || (design ? ['English', 'Japanese', ''].includes(t.lang) : accents(v)), accentNow = ready ? v.accent : t.accent, pickAccent = (x) => (ready ? set({ accent: x }) : traits({ accent: x }));
  const thick = c || !speaksAccent ? [] : strengths(accentNow, design), level = ready ? v.strength : t.strength === 1 ? 1 : 2, act = v && !design && ENGINES[v.model].act;
  const langNow = c ? t.lang || 'As the episode' : design ? t.lang || 'English' : LANGS[v.lang], accentWord = accentNow || (ready && bornWith(v.preset)) || 'No accent', models = v ? enginesOf(v) : [];
  const P = (id, icon, title, sum, body) => <Part key={id} icon={icon} title={title} sum={sum} open={part === id} onOpen={() => setPart(part === id ? '' : id)}>{body}</Part>;
  const stored = v && raw().some((x) => x.id === v.id), item = (f) => () => { more.close(); f(); };
  return (
    <main className="vs-main">
      <header className="vs-h">
        <Orb t={c ? t : shapeOf(v)} size={64} live />
        <div className="sp">{c ? <h2>{c.name}</h2> : <input className="inp bare vs-name" aria-label="Name" value={v.name} onChange={(e) => set({ name: e.target.value })} />}
          <small>{c ? brief(t) : line(v)}</small></div>
        {c ? <><button className="btn ai-btn" disabled={writing} onClick={() => write({ ids: [c.id], more: true }, 'Voice written')}>{writing ? <Spinner /> : <Wand2 size={15} />}Write with AI</button><button className="btn" onClick={() => make({ name: c.name, src: 'design', traits: { ...t, lang: t.lang || 'English' }, lang: codeOf(t.lang) })}><Copy size={14} />Make a studio voice</button><button className="btn icon" aria-label="Open character" title="Open character" onClick={() => nav('characters', c.id)}><User size={15} /></button></>
          : <>{narrator ? <span className="chip vs-nar"><Mic size={13} />Narrator</span> : <button className="btn" disabled={!speakable(v)} onClick={() => (v.src === 'design' ? toast('Choose an audition first') : saveNarrator(v))}><Mic size={14} />Use as narrator</button>}
            <button className="btn icon" aria-label="More" title="More" onClick={more.open}><MoreHorizontal size={16} /></button></>}
      </header>
      {narrator && <div className="vs-tabs" role="tablist">{[['voice', 'Voice'], ['lines', 'Lines to read']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>}
      {tab === 'lines' && narrator ? <div className="vs-scroll"><Lines ready={!!state?.ready && speakable(v)} /></div> : <div className="vs-two">
        <div className="vs-make">
          {v && !cast && <div className="vs-src" role="radiogroup" aria-label="Made from">{SRC.map(([k, l, Icon]) => <button key={k} role="radio" aria-checked={v.src === k} className={v.src === k ? 'on' : ''} onClick={() => { if (v.src !== k) swap(k); }}><Icon size={17} />{l}</button>)}</div>}
          {cast && <section className="vs-kept"><button className="btn icon play" aria-label="Play the chosen audition" onClick={hearChosen}><Play size={16} /></button><div className="sp"><b><Check size={15} />Chosen voice</b><small>{brief(v.traits)}</small></div><button className="btn" onClick={reopen}><Pencil size={14} />Change it</button></section>}
          {design && P('who', User, 'Speaker', `${t.gender}, ${t.age.toLowerCase()}, ${t.pitch.toLowerCase()} pitch`, <><GenderPick t={t} set={traits} /><VoiceMap t={t} set={traits} others={others} onOpen={open} /></>)}
          {design && P('tone', AudioLines, 'Tone', t.tone.join(', ') || 'Plain', <><ToneWheel t={t} set={traits} />{t.tone.length > 0 && <button className="btn ghost sm vs-clear" onClick={() => traits({ tone: [] })}>Clear</button>}</>)}
          {ready && P('pick', Library, 'Voice', line(v), <Gallery v={v} set={set} />)}
          {v?.src === 'own' && !cast && P('rec', Mic, 'Recordings', v.samples.length ? `${v.samples.length} of 5` : 'None yet', <Recordings v={v} set={set} />)}
          {models.length > 1 && P('model', Cpu, 'Voice model', ENGINES[v.model].name, <EnginePick v={v} set={set} />)}
          {P('speech', MessageCircle, 'Speech', [langNow, speaksAccent && (accentNow ? `${accentNow}${/accent|speech|dialect/i.test(accentNow) ? '' : ' accent'}` : accentWord), `${paceNow} pace`].filter(Boolean).join(' · '), <div className="vs-more">
            <div><label className="f">Language</label>{c ? <select className="sel" aria-label="Language" value={t.lang} onChange={(e) => traits({ lang: e.target.value })}><option value="">Same as the episode</option>{Object.values(LANGS).map((l) => <option key={l}>{l}</option>)}</select> : <LangPick v={v} set={design ? ({ lang }) => traits({ lang: LANGS[lang] }) : set} />}</div>
            {speaksAccent ? <div><label className="f">Accent</label><button className="sel vs-acc" onClick={accent.open}><span className={'ell' + (accentNow ? '' : ' mute')}>{accentWord}</span></button></div> : v?.src === 'own' && <div><label className="f">Accent</label><span className="vs-fix">{cast && v.traits.accent ? v.traits.accent : 'From the recording'}</span></div>}
            {thick.length > 0 && <div className="wide"><label className="f">How strong</label><div className="seg">{thick.map((n) => <button key={n} className={level === n ? 'on' : ''} onClick={() => (ready ? set({ strength: n }) : traits({ strength: n }))}>{STRENGTHS[design && n === 2 ? 2 : n - 1]}</button>)}</div></div>}
            <div className="wide"><PacePick value={paceNow} onPick={setPace} /></div>
            {design && <div className="wide"><label className="f">Manner</label><AutoText value={c ? written : t.note} placeholder="Trails off when nervous, laughs through the nose" aria-label="Manner" onChange={(note) => traits({ note })} /></div>}
            {act && <div className="wide"><label className="f">Always sounds</label><input className="inp" value={v.style} placeholder="Tired, half whispering" onChange={(e) => set({ style: e.target.value })} /></div>}
          </div>)}
          {v && P('fx', SlidersHorizontal, 'Sound effects', v.look?.[0] || (v.fx.length ? 'Your own mix' : 'None'), <Effects v={v} set={set} mine={mine} onSave={saveFx} />)}
          {c && <div className="heard-as"><b>What the video AI hears</b><p>{describe(t)}</p></div>}
        </div>
        <Takes subject={{ id: c?.id || v.id, t: c ? t : v.traits, v, c, set }} onChoose={choose} onModel={models.length > 1 ? () => setPart('model') : null} />
      </div>}
      {more.anchor && <Menu anchor={more.anchor} onClose={more.close} width={210}>
        <button onClick={item(() => make({ ...v, name: `${v.name} copy` }))}><Copy size={15} />Duplicate</button>
        {v.src === 'own' && state?.ready && speakable(v) && <button onClick={item(share)}><Share size={15} />Export for Voicebox</button>}
        {stored && <button className="danger" onClick={item(() => setAsk(true))}><Trash2 size={15} />Delete voice</button>}</Menu>}
      {accent.anchor && <Picker anchor={accent.anchor} onClose={accent.close} limit={90} placeholder={ready ? 'Find an accent' : 'Find or type an accent'} items={[{ id: '', label: ready && bornWith(v.preset) ? 'As it is' : 'No accent' }, ...groups.flatMap(([group, l]) => l.map((x) => ({ id: x, label: x, group })))]} selected={[accentNow]} onPick={(x) => pickAccent(x.id)} onCreate={ready ? undefined : pickAccent} />}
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
