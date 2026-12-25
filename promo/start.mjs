// Demo mode, for filming the app. The real server and the real screens, with prepared answers in place of the AI.
// Not part of the app: desktop/pack.go never packs this folder, and nothing in the app can switch it on.
//
//   node promo/start.mjs                 a new computer: the welcome, then an empty library
//   node promo/start.mjs --at=connected  the welcome done, both accounts connected
//   node promo/start.mjs --at=built      the first chapter already made by the series wizard
//   node promo/start.mjs --at=finished   the whole example project, episode included
//   --keep      go on with the last run instead of starting clean
//   --speed=2   shorter waits (0.5 for longer ones)
//   --port=8797
import { registerHooks } from 'node:module';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 16)) { console.error(`The demo needs Node 22.16 or newer. This is ${process.versions.node}.`); process.exit(1); }
const arg = (name, dflt) => { const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`)); return a ? a.split('=')[1] ?? true : dflt; };
const at = arg('at', 'fresh'), keep = arg('keep', false), speed = Math.min(100, Math.max(0.2, +arg('speed', 1) || 1)), port = +arg('port', 8797), AT = ['fresh', 'connected', 'built', 'finished'];
if (!AT.includes(at)) { console.error(`--at is one of ${AT.join(', ')}.`); process.exit(1); }

// Its own folder, never the library of an installed app. Only a folder this script made is ever emptied.
const DATA = fileURLToPath(new URL('../demo-data/', import.meta.url)), MARK = join(DATA, 'demo.txt');
if (existsSync(DATA) && !existsSync(MARK)) { console.error(`${DATA} was not made by the demo. Move it away first.`); process.exit(1); }
const fresh = !keep || !existsSync(MARK);
if (fresh) { rmSync(DATA, { recursive: true, force: true }); mkdirSync(DATA, { recursive: true }); writeFileSync(MARK, 'The demo keeps its library here. It is emptied at every start without --keep.\n'); }
Object.assign(process.env, { PORT: String(port), INKFRAME_TOKEN: 'demo', INKFRAME_HOME: join(DATA, 'home'), INKFRAME_STATE: join(DATA, 'state'), INKFRAME_LEGACY: '', INKFRAME_NO_OPEN: '1' });

// The two sign-ins are swapped for ones that connect to nothing.
const signin = new URL('./signin.mjs', import.meta.url).href, SWAP = { 'chatgpt.mjs': ['chatgpt', 'settle available session signIn cancel signOut models respond'], 'openrouter.mjs': ['openrouter', 'cancel signIn check credits'] };
registerHooks({
  resolve: (spec, ctx, next) => { const name = spec.split('/').pop(); return SWAP[name] && ctx.parentURL?.includes('/server/') ? { url: `demo:${name}`, shortCircuit: true } : next(spec, ctx); },
  load: (url, ctx, next) => { const [name, list] = (url.startsWith('demo:') && SWAP[url.slice(5)]) || []; return name ? { format: 'module', shortCircuit: true, source: `import { ${name} as it } from ${JSON.stringify(signin)};\nexport const { ${list.split(' ').join(', ')} } = it;` } : next(url, ctx); },
});

const { readSample } = await import('./sample.mjs'), { makeAnswers } = await import('./answers.mjs'), { openStudio } = await import('./studio.mjs');
const { Entities, Secrets, Series, Settings } = await import('../server/db.mjs'), { PROVIDERS } = await import('../server/ai/providers.mjs');
const sample = readSample(), LOG = join(DATA, 'requests.log');
// Requests nobody prepared an answer for are marked, so they are easy to find after a run.
const log = ({ kind, what, note }) => appendFileSync(LOG, `${kind ? '' : '!!! '}${kind || 'not prepared'} | ${String(what).replace(/\s+/g, ' ')}\n${kind && !process.env.DEMO_LOG ? '' : `${note}\n========\n`}`);
const answers = makeAnswers(sample, { exists: (type, name) => Series.list().some((s) => Entities.byType(s.id, type).some((e) => e.name.toLowerCase() === name.toLowerCase())) });
const pace = { speed }, studio = await openStudio({ sample, answers, log, pace });
globalThis.demoStudio = studio; PROVIDERS.openrouter.base = studio.base;

if (fresh) {
  Settings.set('rates', { ...Settings.get('rates', {}), 'image|google/gemini-nano-banana-3|1K': { per: 0.05, n: 1 } });
  if (at !== 'fresh') { Secrets.set('key:openrouter', 'demo'); Settings.set('demo.chatgpt', { on: true }); Settings.set('prefs', { ...Settings.get('prefs', {}), welcomed: true }); }
  if (at === 'built') { console.log('Making the first chapter...'); pace.speed = 200; await (await import('./prepare.mjs')).build(); pace.speed = speed; }
  if (at === 'finished') await (await import('../server/sample/bell.mjs')).bell();
}
await import('../server/index.mjs');
console.log(`\nDemo mode, with prepared results. Open http://127.0.0.1:${port}/?t=demo\n`);
