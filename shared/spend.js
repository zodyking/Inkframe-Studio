// What the money bought, in the four kinds people think in.
export const KINDS = [{ id: 'text', label: 'Writing' }, { id: 'image', label: 'Pictures' }, { id: 'video', label: 'Clips' }, { id: 'audio', label: 'Sound' }];
export const kindOf = (cap) => (cap === 'image' || cap === 'video' ? cap : ['music', 'sfx', 'voice'].includes(cap) ? 'audio' : 'text');
export const RANGES = [{ id: 'today', label: 'Today' }, { id: 'week', label: '7 days' }, { id: 'month', label: '30 days' }, { id: 'year', label: '12 months' }];

// Tenths of a cent matter when a request costs less than one.
export function money(n) {
  const v = Math.abs(+n || 0), s = n < 0 ? '−' : '';
  if (!v) return '$0';
  if (v < 0.001) return `${s}<$0.001`;
  return v < 0.1 ? `${s}$${v.toFixed(3)}` : `${s}$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function count(n) {
  if (!(n >= 1000)) return String(n || 0);
  const [v, u] = n < 999.5e3 ? [n / 1e3, 'K'] : [n / 1e6, 'M'];
  return `${+v.toFixed(v < 10 ? 1 : 0)}${u}`;
}

// The columns of a range, oldest first, in this PC's own days: [{ from, to }]
export function columns(range, now = Date.now()) {
  const d = new Date(now), y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
  const make = (n, at) => Array.from({ length: n }, (_, i) => ({ from: +at(i), to: +at(i + 1) }));
  // An hour goes missing when the clocks change.
  if (range === 'today') return make(24, (i) => new Date(y, m, day, i)).filter((c) => c.to > c.from);
  if (range === 'year') return make(12, (i) => new Date(y, m - 11 + i, 1));
  const n = range === 'week' ? 7 : 30;
  return make(n, (i) => new Date(y, m, day - n + 1 + i));
}

// Days the balance lasts at the recent pace, or null while there is too little to go by.
export const runway = (left, perDay) => (left > 0 && perDay > 0 ? Math.floor(left / perDay) : null);
export const lasts = (days) => (days == null ? '' : days < 1 ? 'Less than a day left' : days === 1 ? 'About a day left' : days < 60 ? `About ${days} days left` : days < 700 ? `About ${Math.round(days / 30)} months left` : 'Lasts for years');
