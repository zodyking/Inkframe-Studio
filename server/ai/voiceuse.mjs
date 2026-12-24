// The narrator's request for each kind of work, with the voice models chosen in Settings.
import { Assets, Settings } from '../db.mjs';
import { cleanUses, narratorFor } from '../../shared/voiceuse.js';
import { pitchOf, readWav } from '../../shared/wave.js';

const heights = new Map(); // how high a recording speaks: asset -> Hz
function height(v) {
  const id = v.samples[0]?.asset; if (!id) return 0;
  if (!heights.has(id)) { let hz = 0; try { hz = pitchOf(readWav(Assets.bytes(id))).mid; } catch {} heights.set(id, hz); }
  return heights.get(id);
}
export const uses = () => cleanUses(Settings.get('voiceUses', {}));
export const narrator = (series, use) => narratorFor(series, use, uses(), height);
