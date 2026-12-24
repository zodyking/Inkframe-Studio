import './assistant.css';
import { SmartText } from './SmartText.jsx';
import { useEffect, useRef, useState } from 'react';
import { Sparkles, Send, X, Undo2, Paperclip, Eraser, Clapperboard, BookOpen, Bell, BellOff, Volume2, VolumeX } from 'lucide-react';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { useJobs } from '../lib/jobs.jsx';
import { fileToDataUrl, Confirm } from './kit.jsx';
import { TypeIcon } from './icons.jsx';
import { ReadButton } from './Reader.jsx';
import { play, useSounds } from '../lib/foley.js';
import { useGuide } from '../lib/guide.js';
import { Living } from './living/Living.jsx';
import { burst } from './living/sparks.js';
import { viewFor } from './fields.jsx';

const VERB = { search: 'Searched', get: 'Read', create: 'Created', update: 'Updated', delete: 'Deleted', update_series: 'Updated series', open: 'Opened', generate_image: 'Generated art', research_records: 'Started web research', web_search: 'Searched the web', web_read: 'Read a page', save_web_image: 'Saved a picture', edit_cut: 'Edited cut', editor: 'Moved playhead', draft_stage: 'Drafted', write_story: 'Wrote the story', plan_story_units: 'Planned', write_summary: 'Summarized', spot_audio: 'Spotted audio', run_director: 'Produced', make_episode: 'Started the episode', production_status: 'Checked status', approve_stage: 'Approved' };
const HIDDEN = new Set(['search', 'get', 'editor', 'production_status']);
const DIRECTOR_SUGS = ['Tighten the pacing', 'Make a 60s vertical cut for Shorts', 'Add a title card and dissolves between scenes', 'Color captions by character with name prefixes', 'Spot music and SFX'];

function suggestions(e, view) {
  if (e?.type === 'character') return ['Write 3 signature abilities', 'Design a battle outfit and a transformation', 'Suggest relationships with the cast', 'Fill in everything missing'];
  if (e?.type === 'location') return ['Write its history and culture', 'Add 3 landmarks', 'Create 3 notable residents'];
  if (e?.type === 'chapter') return ['Storyboard this chapter', 'Punch up the dialogue', 'Add a cliffhanger final page'];
  if (e?.type === 'episode') return ['Adapt the linked chapters', 'Add an anime-original scene', 'Write voice directions for every line'];
  if (view === 'world') return ['Create 3 nations with distinct cultures', 'Write the power system rules'];
  return ['Create a rival for the protagonist', 'Outline chapters 2–5', 'Who is in the most scenes?'];
}

// Shown and said without the marks some models put around words.
const tidy = (t) => String(t || '').replace(/\r/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,4} /gm, '').replace(/`([^`\n]+)`/g, '$1').trim();
const near = (el) => el && el.scrollHeight - el.scrollTop - el.clientHeight < 140;

// Who is talking: it moves with the voice, scribbles while it works, and can be poked.
function Face({ guide, busy, director }) {
  const ref = useRef();
  useEffect(() => {
    if (!guide.key) { ref.current.style.setProperty('--v', 0); return; }
    let f; const step = () => { ref.current?.style.setProperty('--v', guide.level().toFixed(3)); f = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(f);
  }, [guide.key, guide]);
  const poke = (e) => { if (guide.key) return guide.stop(); play('string', Math.floor(Math.random() * 8)); burst('ink', e.currentTarget.getBoundingClientRect(), 0.7); };
  return <button ref={ref} className={'asst-face' + (busy ? ' busy' : '')} onClick={poke} title={guide.key ? 'Stop' : undefined} aria-label={guide.key ? 'Stop the voice' : director ? 'Director' : 'Assistant'}>{director ? <Clapperboard size={17} /> : <svg viewBox="10 10 44 44" aria-hidden="true"><path d="M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z" /></svg>}</button>;
}

export default function Assistant({ director }) {
  const { sid, route, series, ents, setAssistant, refresh, saved, nav, toast, remove } = useStudio();
  const on = useConnected('text'), q = useJobs(), guide = useGuide(), [sounds, setSounds] = useSounds();
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [imgs, setImgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState([]);
  const [fresh, setFresh] = useState(null); // the message that is being said, and whether all of it is there
  const [doomed, setDoomed] = useState([]); // records it was asked to delete, for the user to confirm
  const end = useRef(), box = useRef(), inp = useRef(), file = useRef(), stop = useRef(null);
  const open = route.id && ents[route.id];
  useEffect(() => { api.get(`/series/${sid}/chat`).then(setMsgs).catch(() => {}); }, [sid]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, steps]);
  useEffect(() => { if (guide.auto) guide.expect(); }, [sid]);
  const follow = () => { if (near(box.current)) end.current?.scrollIntoView({ block: 'end' }); };
  useEffect(() => { const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'j') { e.preventDefault(); inp.current?.focus(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);

  const send = async (t = text) => {
    if (!t.trim() || busy) return;
    setText(''); setBusy(true); setSteps([]); guide.stop(); play('send');
    const from = box.current?.parentElement.querySelector('.compose .pri'); if (from) burst('ink', from.getBoundingClientRect(), 0.7);
    const sent = imgs; setImgs([]);
    setMsgs((m) => { setFresh({ i: m.length }); return [...m, { role: 'user', content: t, images: sent }]; });
    let changed = false, reply = null;
    const ac = new AbortController(); stop.current = ac;
    try {
      await saved(route.id);
      await api.stream(`/series/${sid}/chat`, { text: t, images: sent.length ? sent : undefined, focus: director ? { view: route.view, id: route.id, stage: 'edit', playhead: director.playhead(), selection: director.selection() } : { view: route.view, id: route.id, stage: route.sub } }, (ev) => {
        if (ev.type === 'editor') director?.onEditor(ev);
        if (ev.type === 'make') { q.run('episode', { id: ev.id, ...(ev.until ? { until: ev.until } : {}) }).catch((err) => !err.cancelled && toast(err.message, 'error')); nav('anime', ev.id, 'production'); }
        if (ev.type === 'delete') setDoomed((d) => [...d.filter((x) => x.id !== ev.id), ev]);
        if (ev.type === 'tool') setSteps((s) => [...s, ev]);
        if (ev.type === 'changed') { changed = true; refresh(ev.id).catch(() => {}); }
        if (ev.type === 'navigate' && !(director && ev.id === route.id)) { if (ev.id && ev.etype) nav(viewFor(ev.etype), ev.id, ev.sub); else if (ev.view) nav(ev.view); }
        if (ev.type === 'reply') reply = ev;
        if (ev.type === 'error') reply = { text: ev.error, error: true, code: ev.code };
      });
    } catch (e) { reply = { text: e.message, error: true }; }
    const words = tidy(reply?.text);
    setSteps((s) => { setMsgs((m) => { setFresh({ i: m.length }); return [...m, { role: 'assistant', content: reply?.text || '', changes: reply?.changes, steps: s, error: reply?.error }]; }); return []; });
    if (words && !reply.error) { play('arrive'); if (guide.auto) guide.read(words); }
    if (changed) refresh();
    setBusy(false);
  };
  const undo = async (i) => { await api.post('/undo', { changes: msgs[i].changes }); setMsgs((m) => m.map((x, j) => (j === i ? { ...x, undone: true } : x))); refresh(); toast('Changes undone'); };

  return (
    <aside className={'asst' + (director ? ' dir' : '')}>
      <div className="asst-h"><Face guide={guide} busy={busy} director={!!director} /><b>{director ? 'Director' : 'Assistant'}</b>
        <button className="btn ghost sm icon" aria-pressed={guide.auto} title={guide.auto ? 'Voice on' : 'Voice off'} aria-label="Voice" onClick={() => { guide.setAuto(!guide.auto); if (guide.auto) guide.stop(); }}>{guide.auto ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
        <button className="btn ghost sm icon" aria-pressed={sounds} title={sounds ? 'Effects on' : 'Effects off'} aria-label="Effects" onClick={() => setSounds(!sounds)}>{sounds ? <Bell size={14} /> : <BellOff size={14} />}</button>
        {msgs.length > 0 && <button className="btn ghost sm icon" title="Clear chat" onClick={() => { guide.stop(); api.del(`/series/${sid}/chat`); setMsgs([]); }}><Eraser size={14} /></button>}
        <button className="btn ghost sm icon" onClick={() => setAssistant(false)} aria-label="Close"><X size={15} /></button></div>
      {!director && <div className="asst-ctx"><span className="chip" title="Open series"><BookOpen size={12} />{series.name}</span>{open && <span className="chip vi"><TypeIcon type={open.type} size={12} />{open.name}</span>}</div>}
      <div className="msgs" ref={box} data-stage="">
        {!msgs.length && <div className="dim" style={{ padding: '30px 6px', textAlign: 'center' }}><Sparkles size={26} className="ai" /><p>{director ? 'Tell me what the cut needs.' : 'Ask for anything in your series. I can read, write, organize and illustrate it.'}</p></div>}
        {msgs.map((m, i) => (
          <div key={i} className={'msg ' + m.role} style={m.error ? { borderColor: 'var(--bad)' } : null}>
            {m.error ? m.content : <Living text={tidy(m.content)} said={fresh?.i !== i} quick={m.role === 'user'} guide={m.role === 'assistant' && fresh?.i === i ? guide : undefined} grow onWord={follow} onDone={() => setFresh((f) => (f?.i === i ? { ...f, all: true } : f))} />}
            {m.images?.length > 0 && <div className="row" style={{ marginTop: 6 }}>{m.images.map((u, k) => <img key={k} src={u} style={{ width: 60, height: 60, objectFit: 'cover', borderRadius: 8 }} alt="" />)}</div>}
            {m.steps?.filter((s) => !HIDDEN.has(s.name)).length > 0 && <div className="steps">{m.steps.filter((s) => !HIDDEN.has(s.name)).map((s, k) => <span key={k} className="chip" style={{ fontSize: 11 }}>{VERB[s.name] || s.name}{s.args?.name ? ` ${s.args.name}` : ''}</span>)}</div>}
            {m.role === 'assistant' && !m.error && (fresh?.i !== i || fresh.all || !m.content) && (m.content || m.changes?.length > 0) && <div className="msg-f">{m.content && <ReadButton text={m.content} id={`chat${i}`} title={director ? 'Director' : 'Assistant'} />}{!m.changes?.length ? null : m.undone ? <span className="small mute">Undone</span> : <button className="btn sm ghost" onClick={() => undo(i)}><Undo2 size={13} />Undo</button>}</div>}
            {m.error && m.code === 'no_provider' && <div className="msg-f"><button className="btn sm" onClick={() => nav('settings')}>Open settings</button></div>}
          </div>
        ))}
        {busy && <div className="msg assistant"><div className="row"><span className="asst-dots" aria-hidden="true"><i /><i /><i /></span><span className="dim" role="status">{steps.length ? `${VERB[steps.at(-1).name] || 'Working'}…` : 'Thinking…'}</span></div>
          {steps.length > 0 && <div className="steps">{steps.map((s, k) => <span key={k} className="chip" style={{ fontSize: 11 }}>{VERB[s.name] || s.name}</span>)}</div>}</div>}
        <div ref={end} />
      </div>
      {!busy && on && <div className="sugs">{(director ? DIRECTOR_SUGS : suggestions(open, route.view)).map((s) => <span key={s} className="chip click" onClick={() => send(s)}>{s}</span>)}</div>}
      <div className="compose">
        {!on ? <button className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => nav('settings')}>Connect AI to start</button> : (
          <div className="box">
            {imgs.length > 0 && <div className="row" style={{ padding: 4 }}>{imgs.map((u, k) => <img key={k} src={u} onClick={() => setImgs(imgs.filter((_, j) => j !== k))} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, cursor: 'pointer' }} alt="" />)}</div>}
            <SmartText inputRef={inp} className="" rows={2} value={text} placeholder={director ? 'Direct the cut…' : open ? `Ask about ${open.name}…` : 'Ask or tell me to do something…'} onChange={setText}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              onPaste={async (e) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith('image/')); if (f.length) setImgs([...imgs, ...(await Promise.all(f.map(fileToDataUrl)))]); }} />
            <div className="row">
              <input ref={file} type="file" accept="image/*" hidden multiple onChange={async (e) => { setImgs([...imgs, ...(await Promise.all([...e.target.files].map(fileToDataUrl)))]); e.target.value = ''; }} />
              <button className="btn ghost sm icon" onClick={() => file.current.click()} title="Attach image"><Paperclip size={15} /></button>
              <span className="sp" /><kbd>Ctrl J</kbd>
              <button className="btn sm pri icon" disabled={busy || !text.trim()} onClick={() => send()} aria-label="Send"><Send size={14} /></button>
            </div>
          </div>
        )}
      </div>
      {!busy && doomed[0] && <Confirm key={doomed[0].id} title={`Delete ${doomed[0].name}?`} body="Its pictures and old versions go too. This can't be undone." onOk={() => remove(doomed[0].id, 'sure')} onClose={() => setDoomed((d) => d.slice(1))} />}
    </aside>
  );
}
