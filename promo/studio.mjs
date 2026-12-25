// The demo's stand-in for OpenRouter: the same addresses and the same kind of answers, from this computer. Nothing is
// sent anywhere. Pictures, clips and sounds are the ones of the example series, handed out after a realistic wait.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MEDIA, hash } from './sample.mjs';

const ART = fileURLToPath(new URL('./art/', import.meta.url));
const TYPES = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', mp4: 'video/mp4', mp3: 'audio/mpeg' };
const PICTURE = 'google/gemini-nano-banana-3', CLIP = 'bytedance/seedance-2.6-flash'; // the models that made the art, at what they cost
const PRICE = { picture: 0.05, second: 0.1, music: 0.08, sfx: 0.01 };
const text = (id, name, created, input = ['text', 'image']) => ({ id, name, created, supported_parameters: ['reasoning', 'temperature', 'tools'], architecture: { input_modalities: input, output_modalities: ['text'] } });
const MODELS = {
  text: [text('openai/gpt-6.3-astra', 'OpenAI: GPT-6.3 Astra', 1796000000), text('openai/gpt-6.2-sol', 'OpenAI: GPT-6.2 Sol', 1795000000), text('openai/gpt-6.1-terra', 'OpenAI: GPT-6.1 Terra', 1794000000), text('openai/gpt-6-luna', 'OpenAI: GPT-6 Luna', 1793000000)],
  image: [{ id: PICTURE, name: 'Google: Gemini Nano Banana 3', created: 1795000000, supported_parameters: { input_references: { max: 10 }, aspect_ratio: { values: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'] } } }],
  video: [{ id: CLIP, name: 'ByteDance: Seedance 2.6 Flash', created: 1795000000, supported_durations: Array.from({ length: 12 }, (_, i) => i + 1), supported_aspect_ratios: ['16:9', '9:16', '1:1'], supported_resolutions: ['720p'], supported_frame_images: ['first_frame'], generate_audio: true, pricing_skus: { duration_seconds: String(PRICE.second) } }],
  music: [{ id: 'google/lyria-4', name: 'Google: Lyria 4', created: 1795000000, architecture: { output_modalities: ['audio'] } }],
  sfx: [{ id: 'bytedance-seed/seed-audio-1-5', name: 'ByteDance: Seed Audio 1.5', created: 1795000000, architecture: { output_modalities: ['speech'] } }],
};

const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Which file answers a picture request, by what the request says it shows.
export function pictures(sample) {
  const all = sample.all, file = (v) => sample.files[Array.isArray(v) ? v[0]?.asset : v?.asset || v], of = (t) => all.filter((e) => e.type === t);
  const frames = [...of('chapter').flatMap((e) => e.data.pages.flatMap((p) => p.panels)), ...of('episode').flatMap((e) => e.data.scenes.flatMap((s) => s.shots))].map((f) => ({ action: flat(f.action), boy: flat(f.action.replaceAll('Kohaku', 'The boy with a wrench')), still: file(f.image), clip: file(f.video) }));
  const manga = frames.filter((f) => /^m/.test(f.still)), anime = frames.filter((f) => /^a/.test(f.still)), sheets = new Set(of('character').map((c) => c.name.split(' ')[0].toLowerCase()));
  const named = (head, types) => all.filter((e) => types.includes(e.type) && head.includes(e.name)).sort((a, b) => head.indexOf(a.name) - head.indexOf(b.name) || b.name.length - a.name.length)[0];
  const shot = (prompt, list) => { const p = flat(prompt); return list.filter((f) => f.action && (p.includes(f.action) || p.includes(f.boy))).sort((a, b) => b.action.length - a.action.length)[0]; };
  const pick = (prompt) => {
    const head = prompt.slice(0, 700);
    if (/title logo/i.test(head)) return ['title', 'title.png'];
    if (/^Redraw the attached picture from scratch/.test(prompt)) return ['style', /Black, white and gray only|one single picture, no panel/i.test(prompt) ? 'style-manga.jpg' : 'style-anime.jpg'];
    if (/cover/i.test(prompt.slice(0, 200))) return ['cover', 'cover.webp'];
    const f = shot(prompt, /manga|screentone/i.test(prompt) ? manga : anime) || shot(prompt, frames); if (f) return ['frame', f.still];
    const who = named(prompt, ['character']);
    if (/expression/i.test(head) && who) return ['expressions', `${who.name.split(' ')[0].toLowerCase()}-expressions.webp`];
    if (/turnaround|model sheet|character sheet|six (labeled )?(panels|views)/i.test(head) && who) return ['sheet', `${who.name.split(' ')[0].toLowerCase()}-sheet.jpg`];
    if (/emblem|crest/i.test(head)) { const e = named(prompt, ['faction']); if (e) return ['emblem', file(e.data.crest)]; }
    const plate = of('episode').flatMap((e) => e.data.scenes).find((s) => /set|background|no people|empty/i.test(head) && flat(prompt).includes(flat(s.summary)));
    if (plate) return ['set', file(plate.plate)];
    for (const e of all.filter((x) => x.type === 'location')) for (const s of e.data.scenes || []) if (prompt.includes(s.name) && prompt.includes(e.name) && file(s.image)) return ['place', file(s.image)];
    const e = named(head, ['item', 'power', 'creature', 'uniform', 'location', 'world']) || named(prompt, ['item', 'power', 'creature', 'uniform', 'location', 'world']);
    if (e) return [e.type, file(e.data.images)];
    if (who && sheets.has(who.name.split(' ')[0].toLowerCase())) return ['character', `${who.name.split(' ')[0].toLowerCase()}-front.webp`];
    return ['', 'rooftops.webp'];
  };
  return { pick, frames: anime, shot };
}
const load = (name) => readFileSync(existsSync(join(ART, name)) ? join(ART, name) : join(MEDIA, name));

export async function openStudio({ sample, answers, pace = { speed: 1 }, log = () => {} }) {
  const art = pictures(sample), jobs = new Map(), byStill = new Map(art.frames.map((f) => [hash(load(f.still)), f])); let used = 0, n = 0;
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms / pace.speed)), between = (a, b) => a + Math.random() * (b - a), pay = (cost) => { used += cost; return { cost }; };
  const server = createServer((req, res) => {
    const parts = []; let gone = false; res.on('close', () => { gone = true; });
    req.on('data', (c) => parts.push(c)); req.on('end', () => reply(req, res, parts, () => gone).catch((err) => { log({ kind: '', what: 'error', note: err.stack }); if (!res.headersSent) { res.statusCode = 500; res.end(JSON.stringify({ error: { message: 'The demo has nothing prepared for this.' } })); } }));
  });
  async function reply(req, res, parts, gone) {
    const url = new URL(req.url, 'http://demo'), at = url.pathname.replace(/^\/v1/, ''), send = (o) => { if (gone()) return; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (at === '/models') { const out = url.searchParams.get('output_modalities'); return send({ data: out === 'speech' ? MODELS.sfx : out === 'audio' ? MODELS.music : MODELS.text }); }
    if (at === '/images/models') return send({ data: MODELS.image });
    if (at === '/videos/models') return send({ data: MODELS.video });
    if (at === '/key') return send({ data: { label: 'Demo', limit: null, limit_remaining: null, usage: used } });
    if (at === '/credits') return send({ data: { total_credits: 25, total_usage: used } });
    if (at === '/generation') return send({ data: { total_cost: PRICE.sfx } });
    if (at.startsWith('/media/')) { const name = decodeURIComponent(at.slice(7)); res.setHeader('content-type', TYPES[name.split('.').pop()]); return res.end(load(name)); }
    if (at.startsWith('/videos/')) { const j = jobs.get(at.slice(8)); return send(!j ? { status: 'failed', error: 'This clip is gone' } : Date.now() < j.ready ? { status: 'in_progress' } : { status: 'completed', urls: [`${base}/media/${j.clip}`], usage: { cost: j.cost } }); }
    const b = JSON.parse(Buffer.concat(parts).toString() || '{}');
    if (at === '/images') {
      const [kind, name] = art.pick(b.prompt); log({ kind: kind && `picture: ${kind}`, what: name, note: b.prompt });
      await wait(between(4500, 8500)); const buf = load(name || 'rooftops.webp');
      return send({ data: [{ b64_json: buf.toString('base64'), media_type: TYPES[(name || '.webp').split('.').pop()] }], usage: pay(PRICE.picture) });
    }
    if (at === '/videos') {
      const first = b.frame_images?.[0]?.image_url.url.split(',')[1], f = (first && byStill.get(hash(Buffer.from(first, 'base64')))) || art.shot(b.prompt, art.frames), clip = f?.clip || art.frames[0].clip, id = `clip-${++n}`, cost = b.duration * PRICE.second;
      log({ kind: f ? 'clip' : '', what: clip, note: b.prompt }); pay(cost); jobs.set(id, { clip, cost, ready: Date.now() + between(9000, 16000) / pace.speed });
      return send({ id, status: 'pending', polling_url: `${base}/videos/${id}` });
    }
    if (at === '/audio/speech') { log({ kind: 'sound', what: 'sfx-bell.mp3', note: b.input }); await wait(between(2500, 4000)); pay(PRICE.sfx); res.setHeader('content-type', 'audio/mpeg'); return res.end(load('sfx-bell.mp3')); }
    if (at === '/chat/completions') {
      if (b.stream) { log({ kind: 'music', what: 'music.mp3', note: '' }); await wait(between(7000, 10000)); res.setHeader('content-type', 'text/event-stream'); res.write(`data: ${JSON.stringify({ choices: [{ delta: { audio: { data: load('music.mp3').toString('base64') } } }] })}\n\n`); return res.end(`data: ${JSON.stringify({ choices: [], usage: pay(PRICE.music) })}\n\ndata: [DONE]\n\n`); }
      const say = (m) => (typeof m?.content === 'string' ? m.content : m?.content?.find?.((c) => c.type === 'text')?.text || ''), system = say(b.messages.find((m) => m.role === 'system')), user = say(b.messages.findLast((m) => m.role === 'user'));
      const r = answers({ system, user, messages: b.messages, tools: b.tools }), size = r.text.length;
      log({ kind: r.kind, what: r.text.slice(0, 90), note: `${system}\n----\n${user}` });
      await wait(between(1100, 1900) + Math.min(6500, size * 1.3));
      const tin = Math.round((system.length + user.length) / 4), tout = Math.round(size / 4);
      return send({ choices: [{ finish_reason: 'stop', message: { content: r.text, ...(r.calls ? { tool_calls: r.calls.map((c, i) => ({ id: `call-${++n}-${i}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) } }], usage: { prompt_tokens: tin, completion_tokens: tout, ...pay((tin * 1.2 + tout * 9) / 1e6) } });
    }
    res.statusCode = 404; log({ kind: '', what: `${req.method} ${at}`, note: '' }); send({ error: { message: 'The demo has nothing prepared for this.' } });
  }
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); }); server.unref();
  const base = `http://127.0.0.1:${server.address().port}/v1`;
  // ChatGPT's side of the same studio, for when only ChatGPT is connected. It has no tool calls of its own.
  const respond = async ({ input, instructions = '' }) => {
    const user = input.findLast((m) => m.role === 'user')?.content || '', done = /^TOOL RESULT/.test(user), tools = /\nTOOLS\. To act/.test(instructions);
    const messages = done ? [{ role: 'user', content: input.findLast((m) => m.role === 'user' && !/^TOOL RESULT/.test(m.content))?.content || '' }, { role: 'tool' }] : input, r = answers({ system: instructions, user, messages });
    log({ kind: r.kind, what: r.text.slice(0, 90), note: `${instructions}\n----\n${user}` }); await wait(between(1100, 1900) + Math.min(6500, r.text.length * 1.3));
    return { text: tools ? JSON.stringify(r.calls ? { calls: r.calls } : { reply: r.text }) : r.text };
  };
  return { base, respond, close: () => server.close() };
}
