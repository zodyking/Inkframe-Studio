// Smart Parameters: story-specific character fields the user defines (e.g. "Chakra nature").
// A parameter is a record of type 'param' in the series:
//   data = { kind: one|many|text|number, options: [], scope: series|faction|character, target, group, visual, rank }
// kind 'stat' is a character stat (Strength, Chakra...): same record, its own page and rules, see stats.js. The lists here leave it out.
// rank: its options are ranks that uniforms can be assigned to; unset, a parameter named "Rank" counts as one.
// scope says which characters carry it: every character, members of one affiliation, or one character.
// Values live on the character: data.params = { [paramId]: value }.

export const PARAM_KINDS = [['one', 'Pick one'], ['many', 'Pick several'], ['text', 'Text'], ['number', 'Number']];
export const PARAM_SCOPES = [['series', 'All characters'], ['faction', 'Affiliation members'], ['character', 'One character']];

const s = (v) => (v == null ? '' : typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const uniq = (a) => [...new Map(a.map((x) => [x.toLowerCase(), x])).values()];

export function normalizeParam(d) {
  d = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  const kind = d.kind === 'stat' || PARAM_KINDS.some(([k]) => k === d.kind) ? d.kind : 'one';
  const scope = PARAM_SCOPES.some(([k]) => k === d.scope) ? d.scope : 'series';
  const options = uniq((Array.isArray(d.options) ? d.options : typeof d.options === 'string' ? d.options.split(/[,;\n]/) : []).map(s).filter(Boolean));
  return { ...d, kind, scope, target: scope === 'series' ? '' : s(d.target), options, group: s(d.group), visual: !!d.visual };
}

export function paramValue(p, v) {
  const kind = p?.data?.kind || 'one';
  if (kind === 'many') return uniq((Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\n]/) : v == null ? [] : [v]).map(s).filter(Boolean));
  if (kind === 'number') { const n = Number(v); return v === '' || v == null || Number.isNaN(n) ? '' : n; }
  return Array.isArray(v) ? v.map(s).filter(Boolean).join(', ') : s(v);
}

export const paramText = (v) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));
export const hasValue = (v) => (Array.isArray(v) ? v.length > 0 : v !== '' && v != null);

export const paramList = (g) => Object.values(g).filter((x) => x?.type === 'param' && x.data.kind !== 'stat').sort((a, b) => (a.data.group || '').localeCompare(b.data.group || '') || a.name.localeCompare(b.name));

// Whether a parameter or stat is one this character has.
export function carries(ch, p) {
  const d = p.data || {};
  if (d.scope === 'character') return d.target === ch.id;
  if (d.scope === 'faction') return (ch.data?.affiliation || []).includes(d.target);
  return true;
}
// Parameters that apply to a character.
export const paramsFor = (ch, g) => (ch?.type === 'character' ? paramList(g).filter((p) => carries(ch, p)) : []);

// [{ p, value }] for parameters with a value, in display order.
export function paramFacts(ch, g) {
  const vals = ch?.data?.params || {};
  return paramsFor(ch, g).map((p) => ({ p, value: paramValue(p, vals[p.id]) })).filter((x) => hasValue(x.value));
}

export const findParam = (g, key) => {
  const k = s(key).toLowerCase();
  return paramList(g).find((p) => p.id === key) || paramList(g).find((p) => p.name.toLowerCase() === k);
};

// Values typed that aren't options yet become options.
export function withOptions(p, value) {
  const d = normalizeParam(p.data);
  if (d.kind !== 'one' && d.kind !== 'many') return d;
  const add = [].concat(value).map(s).filter((x) => x && !d.options.some((o) => o.toLowerCase() === x.toLowerCase()));
  return add.length ? { ...d, options: [...d.options, ...add] } : d;
}
