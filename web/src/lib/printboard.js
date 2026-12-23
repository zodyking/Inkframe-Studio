// The storyboard on paper: one row per cut with its picture, action, dialogue and time.
import { settle, peopleIn, plateOf } from '@shared/continuity.js';
import { cutNo, runtime, seconds } from '@shared/board.js';
import { speakerName } from '@shared/filler.js';
import { moveOf } from '@shared/stage.js';
import { assetUrl } from './api.js';
import { drawSet, picture, viewFor } from './stage.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const CSS = `@page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;font:9pt/1.4 system-ui,sans-serif;color:#171a1b;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:15pt;margin:0 0 1mm}.sub{color:#566061;margin-bottom:5mm}h2{font-size:11pt;margin:0;padding:2mm 0;break-after:avoid}h2 small{font-weight:400;color:#566061;margin-left:2mm}
table{width:100%;border-collapse:collapse;margin-bottom:6mm;table-layout:fixed}td,th{border:.3mm solid #171a1b;padding:2mm;vertical-align:top;text-align:left;overflow-wrap:anywhere}th{font-size:7.5pt;padding:1mm 2mm;background:#eef0f0}
tr{break-inside:avoid}thead{display:table-header-group}.p{padding:0;width:62mm}.p img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.c,.t{width:13mm;font-weight:700}.cam{display:block;color:#566061;font-size:7.5pt;margin-top:1.5mm}.l{margin-bottom:1mm}`;

export async function printBoard(e, ents) {
  // Opened inside the click, or the browser blocks it.
  const w = open('', '_blank'); if (!w) return;
  const scenes = e.data.scenes || [], sketches = {};
  const jobs = scenes.flatMap((s) => (s.shots || []).filter((f) => !f.image).map((f) => { const whole = settle(e, s, f); return { id: f.id, model: { f: whole, people: peopleIn(ents, whole), ents, plate: plateOf(e, s) || ents[whole.location]?.data.images?.[0]?.asset, plain: true } }; }));
  // Sketches need the cast's reference art loaded first.
  const art = [...new Set(jobs.flatMap(({ model: m }) => [m.plate, ...m.people.flatMap((p) => [0, 90, -90, 180].map((a) => viewFor(ents[p.id], a).id))]).filter(Boolean))];
  for (let i = 0; i < 50 && !art.map(picture).every(Boolean); i++) await new Promise((ok) => setTimeout(ok, 100));
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360;
  for (const { id, model } of jobs) { drawSet(cv.getContext('2d'), 640, 360, model); sketches[id] = cv.toDataURL('image/jpeg', 0.85); }
  const row = (s, i) => (f, j) => `<tr><td class="c">${cutNo(i, j)}</td><td class="p"><img src="${f.image ? new URL(assetUrl(f.image), location.href) : sketches[f.id]}"></td><td>${esc(f.action)}<span class="cam">${esc([f.shot || 'Medium', f.angle, moveOf(f.move).id !== 'Static' && moveOf(f.move).id].filter(Boolean).join(' · '))}</span></td><td>${(f.dialogue || []).map((d) => `<div class="l"><b>${esc(speakerName(ents, d.speaker) || (d.kind === 'sfx' ? '' : 'Narrator'))}</b> ${esc(d.text)}</div>`).join('')}${(e.data.cues || []).filter((c) => c.at === f.id).map((c) => `<div class="l">♪ ${esc(c.label || c.prompt)}</div>`).join('')}</td><td class="t">${Math.round(seconds(f) * 100) / 100}s</td></tr>`;
  if (w.closed) return;
  w.document.write(`<!doctype html><title>${esc(e.name)} storyboard</title><style>${CSS}</style><h1>${esc(e.name)}</h1><div class="sub">Episode ${esc(e.data.number)} · ${mmss(runtime(scenes))}</div>${scenes.map((s, i) => `<h2>${i + 1}. ${esc(s.summary || ents[s.location]?.name || 'Scene')}<small>${esc([ents[s.location]?.name, s.time, mmss(runtime([s]))].filter(Boolean).join(' · '))}</small></h2><table><thead><tr><th class="c">Cut</th><th class="p" style="padding:1mm 2mm">Picture</th><th>Action</th><th>Dialogue and sound</th><th class="t">Time</th></tr></thead><tbody>${(s.shots || []).map(row(s, i)).join('')}</tbody></table>`).join('')}`);
  w.document.close();
  await Promise.all([...w.document.images].map((im) => im.decode().catch(() => {})));
  if (!w.closed) w.print();
}
