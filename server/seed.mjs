import { bell } from './sample/bell.mjs';
import { Series, Settings, Wipe, tx } from './db.mjs';
import { SAMPLE, OLD_SAMPLE } from '../shared/welcome.js';

// A finished sample series, so a new user sees what the studio makes and not an empty form.
export const seed = () => tx(bell);

// Once per library: people who already had the app get the current example too, and the old one goes if nobody touched it.
// After that it is theirs, so deleting it sticks. A new library is offered it on the shelf instead.
export function renewSample() {
  if (Settings.get('sample.renewed') === true) return;
  const list = Series.list();
  if (list.length && !list.some((s) => s.name === SAMPLE)) seed();
  for (const s of list) if (s.name === OLD_SAMPLE && !Series.changed(s.id)) Wipe.series(s.id);
  Settings.set('sample.renewed', true);
}
