import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = mkdtempSync(join(tmpdir(), 'ink-comfy-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Settings } = await import('../server/db.mjs');
const P = await import('../server/ai/providers.mjs');
const comfy = await import('../server/ai/comfy.mjs');

// A stand-in for ComfyUI that keeps what it was sent.
const got = { uploads: [], prompts: [], posts: [] }; let result = () => ({ status: { status_str: 'success', completed: true }, outputs: {} }), refuse;
const server = createServer((q, a) => {
  const parts = []; q.on('data', (d) => parts.push(d)).on('end', () => {
    const body = Buffer.concat(parts), json = (o, code = 200) => { a.writeHead(code, { 'content-type': 'application/json' }); a.end(JSON.stringify(o)); }, u = new URL(q.url, 'http://x');
    if (u.pathname === '/system_stats') return json({ system: { os: 'nt' }, devices: [] });
    if (u.pathname === '/upload/image') { const name = /filename="([^"]+)"/.exec(body.toString('latin1'))[1]; got.uploads.push(name); return json({ name, subfolder: 'inkframe', type: 'input' }); }
    if (u.pathname === '/prompt') { if (refuse) return json(refuse, 400); got.prompts.push(JSON.parse(body).prompt); return json({ prompt_id: 'j1', number: 1, node_errors: {} }); }
    if (u.pathname === '/history/j1') { const r = result(); return json(r ? { j1: r } : {}); }
    if (u.pathname === '/queue' && q.method === 'GET') return json({ queue_running: [[0, 'j1']], queue_pending: [] });
    if (u.pathname === '/view') { a.writeHead(200, { 'content-type': /mp4/.test(u.search) ? 'video/mp4' : 'image/png' }); return a.end(u.searchParams.get('filename')); }
    got.posts.push([u.pathname, JSON.parse(body.toString() || '{}')]); json({});
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r)); after(() => server.close());
const at = `127.0.0.1:${server.address().port}`, node = (class_type, title, inputs = {}) => ({ class_type, inputs, _meta: { title } });
const picture = { 1: node('CheckpointLoaderSimple', 'Model', { ckpt_name: 'x' }), 2: node('CLIPTextEncode', 'CLIP Text Encode', { text: 'old', clip: ['1', 1] }), 3: node('CLIPTextEncode', 'Negative', { text: 'bad', clip: ['1', 1] }), 4: node('LoadImage', 'Depth', { image: 'a.png' }), 5: node('LoadImage', 'Reference', { image: 'b.png' }), 6: node('EmptyLatentImage', 'Size', { width: 1024, height: 1024, batch_size: 1 }), 7: node('ControlNetApply', 'Control', { conditioning: ['2', 0], image: ['4', 0] }), 8: node('KSampler', 'KSampler', { seed: 1, positive: ['7', 0], negative: ['3', 0], latent_image: ['6', 0] }), 9: node('SaveImage', 'Save', { images: ['8', 0] }) };
const clip = { 1: node('PrimitiveStringMultiline', 'Prompt', { value: 'old' }), 2: node('LoadImage', 'Load Image', { image: 'a.png' }), 3: node('LoadVideo', 'Film depth', { file: 'x.mp4' }), 4: node('WanVaceToVideo', 'Wan', { width: 832, height: 480, length: 81 }), 5: node('CreateVideo', 'Make', { fps: 16 }), 6: node('SaveVideo', 'Save', {}) };
const pic = (s) => ({ mime: 'image/png', b64: Buffer.from(s).toString('base64') });

test('it is optional: nothing picks it by itself', async () => {
  assert.equal(await P.route('image'), null); await comfy.connect(at); comfy.add('Panels.json', picture);
  assert.equal(await P.connected('comfyui'), true); assert.equal(await P.route('image'), null, 'only when chosen');
  await assert.rejects(comfy.connect('127.0.0.1:1'), /not answering/); await assert.rejects(comfy.connect('file:///x'), /not an address/); assert.match(comfy.view().url, /^http:/);
});

test('a workflow is read, and a wrong file says what to do', () => {
  assert.throws(() => comfy.add('x', { nodes: [], links: [] }), /Export \(API\)/); assert.throws(() => comfy.add('x', { a: 1 }), /not a ComfyUI workflow/); assert.throws(() => comfy.add('x', { 1: node('LoadImage', 'a') }), /saves no picture/);
  assert.deepEqual(comfy.mapOf(picture), { prompt: ['2'], layout: [], depth: ['4'], start: [], reference: ['5'], film: [], filmDepth: false });
  const m = comfy.mapOf(clip); assert.deepEqual([m.prompt, m.start, m.film, m.filmDepth], [['1'], ['2'], ['3'], true]);
  comfy.add('Clips.json', clip); const v = comfy.view().flows; assert.deepEqual(v.map((f) => [f.name, f.kind, f.takes]), [['Panels', 'image', ['Scene layout', 'Character art']], ['Clips', 'video', ['Scene film', 'Opening picture']]]);
});

test('a picture and a clip are made with the shot in them', async () => {
  const [i, c] = comfy.flows(); Settings.set('routing', { mode: 'balanced', image: { provider: 'comfyui', model: i.id }, video: { provider: 'comfyui', model: c.id } });
  assert.equal((await P.route('imagePanel')).model, i.id);
  result = () => ({ status: { status_str: 'success', completed: true }, outputs: { 9: { images: [{ filename: 'tmp.png', type: 'temp' }, { filename: 'out.png', type: 'output' }] } } });
  const r = await P.image({ prompt: 'Kaede waits', refs: [{ ...pic('layout'), layout: true, depth: () => pic('depth') }, pic('kaede')], aspect: '16:9' });
  assert.deepEqual([r.images.length, r.images[0].buf.toString(), r.cost], [1, 'out.png', 0]);
  const g = got.prompts.at(-1); assert.equal(g[2].inputs.text, 'Kaede waits'); assert.equal(g[3].inputs.text, 'bad'); assert.equal(g[4].inputs.image, `inkframe/${got.uploads[0]}`); assert.equal(g[5].inputs.image, `inkframe/${got.uploads[1]}`); assert.notEqual(g[8].inputs.seed, 1);
  assert.deepEqual([g[6].inputs.width, g[6].inputs.height], [1360, 768]); assert.equal(comfy.flows()[0].graph[2].inputs.text, 'old', 'the saved workflow stays as it was');
  result = () => ({ status: { status_str: 'success', completed: true }, outputs: { 6: { images: [{ filename: 'clip.mp4', subfolder: 'video', type: 'output' }], animated: [true] } } });
  const v = await P.video({ prompt: 'They fight', guide: { mime: 'video/mp4', buf: Buffer.from('film') }, refs: [pic('opening')], duration: 3, aspect: '16:9' });
  assert.equal(v.mime, 'video/mp4'); const w = got.prompts.at(-1); assert.match(w[3].inputs.file, /^inkframe\/.*\.mp4$/); assert.equal(w[4].inputs.length, 49); assert.equal(w[1].inputs.value, 'They fight');
});

test('trouble is said plainly, and stopping stops only this task', async () => {
  result = () => ({ status: { status_str: 'error', messages: [['execution_error', { exception_message: 'Out of memory\n' }]] } }); await assert.rejects(P.image({ prompt: 'x', refs: [pic('a')] }), /ComfyUI: Out of memory/);
  refuse = { error: { message: 'Prompt outputs failed validation' }, node_errors: { 1: { class_type: 'CheckpointLoaderSimple', errors: [{ message: 'Value not in list', details: "ckpt_name: 'x' not in list" }] } } };
  await assert.rejects(P.image({ prompt: 'x', refs: [pic('a')] }), /CheckpointLoaderSimple: ckpt_name/); refuse = null;
  await assert.rejects(P.video({ prompt: 'x', image: pic('a') }), /Stage this scene first/);
  result = () => null; const ac = new AbortController(); setTimeout(() => ac.abort(), 300); await assert.rejects(P.image({ prompt: 'x', refs: [pic('a')], signal: ac.signal }), /Cancelled/);
  assert.deepEqual(got.posts, [['/queue', { delete: ['j1'] }], ['/interrupt', { prompt_id: 'j1' }]]);
  for (const f of comfy.flows()) comfy.remove(f.id); assert.equal(await P.connected('comfyui'), false);
});
