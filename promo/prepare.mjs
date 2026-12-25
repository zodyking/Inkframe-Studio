// Goes through the series wizard without a screen, choosing the first answer every time.
import { Series } from '../server/db.mjs';
import { choose, getSetup, interview, makePlan } from '../server/ai/setup.mjs';
import { build as run, decide } from '../server/ai/build.mjs';
import { UNNAMED } from '../shared/wizard.js';
import { PREMISE } from './story.mjs';

export async function build() {
  const sid = Series.create(UNNAMED, { wizard: {} }).id, signal = new AbortController().signal;
  let s = await interview(sid, { text: PREMISE, signal });
  while (!s.enough) s = await interview(sid, { text: s.turns.at(-1).choices[0], signal });
  await choose(sid, { pick: 'look', value: 'clean', signal }); await choose(sid, { pick: 'medium', value: 'chapter', signal });
  await makePlan(sid, { signal });
  for (;;) { const r = await run(sid, null, { signal, step() {} }); if (!r.waiting) break; decide(sid, getSetup(sid).turns.findLast((t) => t.kind === 'question').choices[0]); }
  Series.update(sid, { data: { ...Series.get(sid).data, wizard: { done: true } } });
  return sid;
}
