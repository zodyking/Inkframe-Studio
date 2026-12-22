// What a character needs before the writers and artists can use them, by editor section.
// Drives the "still blank" strip on the character page and the background profile writer.
import { isEmpty } from './schema.js';

export const ESSENTIALS = {
  core: ['role', 'gender', 'age', 'summary'],
  look: ['build', 'hair', 'eyes'],
  outfits: ['outfits'],
  mind: ['traits', 'goals', 'speech'],
  bonds: ['relations'],
  story: ['backstory'],
  voice: ['voiceDesc'],
};
// Section ids still missing something essential. A lone character has nobody to relate to.
// dressed: an assigned uniform is what they wear, so no outfit of their own is needed.
export const missingSections = (e, { alone, dressed } = {}) => Object.entries(ESSENTIALS)
  .filter(([id, keys]) => !(id === 'bonds' && alone) && !(id === 'outfits' && dressed) && keys.some((k) => isEmpty(e.data[k]))).map(([id]) => id);

const plain = (n) => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');
export const placeholder = (n) => !plain(n) || /^(new character|untitled)$/.test(plain(n));
// Scripts name characters, so two with one name get mixed up.
export const nameTaken = (name, list, id) => !placeholder(name) && list.find((x) => x.id !== id && plain(x.name) === plain(name));
