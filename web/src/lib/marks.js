// Finds the names of characters, places, items… in whatever is being written.
import { useMemo } from 'react';
import { COMMANDS, marker } from '@shared/mentions.js';
import { useStudio } from './store.jsx';

const NAMED = new Set([...COMMANDS.map((c) => c.type), 'character', 'item'].filter(Boolean));
let last = { list: [], mark: () => [] };
// Typing changes a chapter or a note, not who exists, so the same finder is kept until a named record changes.
function markerFor(ents) {
  const list = Object.values(ents).filter((e) => NAMED.has(e.type));
  if (list.length !== last.list.length || list.some((e, i) => e !== last.list[i])) last = { list, mark: marker(Object.fromEntries(list.map((e) => [e.id, e]))) };
  return last.mark;
}
export function useMarker() { const { ents } = useStudio(); return useMemo(() => markerFor(ents), [ents]); }
export const markClass = (m) => `nmk k-${m.cmd}`;
