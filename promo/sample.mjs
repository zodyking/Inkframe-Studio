// Reads the example series out as plain data, with the file behind every picture, clip and sound. It is built in a
// throwaway library by a second process, so the demo's own library starts empty.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MEDIA = fileURLToPath(new URL('../server/sample/bell/', import.meta.url));
export const hash = (buf) => createHash('sha1').update(buf).digest('hex');

export function readSample() {
  const root = mkdtempSync(join(tmpdir(), 'inkframe-demo-'));
  try {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), root], { env: { ...process.env, INKFRAME_HOME: join(root, 'home'), INKFRAME_STATE: join(root, 'state'), INKFRAME_LEGACY: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
    return JSON.parse(readFileSync(join(root, 'sample.json'), 'utf8'));
  } finally { rmSync(root, { recursive: true, force: true }); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { bell } = await import('../server/sample/bell.mjs'), { Assets, Entities, Series } = await import('../server/db.mjs');
  await bell();
  const series = Series.list()[0], all = Entities.all(series.id), names = new Map(readdirSync(MEDIA).map((f) => [hash(readFileSync(join(MEDIA, f))), f])), files = {};
  for (const id of new Set(JSON.stringify([series, all]).match(/\b[0-9a-f]{16}\b/g))) { const a = Assets.get(id), b = a && Assets.b64(id); if (b) files[id] = names.get(hash(Buffer.from(b, 'base64'))) || ''; }
  writeFileSync(join(process.argv[2], 'sample.json'), JSON.stringify({ series, all, files }));
  process.exit(0);
}
