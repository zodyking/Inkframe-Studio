// What flies off a word: one canvas over the page that exists only while something is in the air.
const TAU = Math.PI * 2, any = (a, b) => a + Math.random() * (b - a), one = (l) => l[Math.floor(Math.random() * l.length)];
let cv, c, bits = [], raf = 0, before = 0;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Shapes are drawn around 0,0 at size 1; p.k is what is left of its life, from 1 to 0.
const SHAPE = {
  dot() { c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.fill(); },
  ring() { c.lineWidth = 0.14; c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.stroke(); },
  drop() { c.beginPath(); c.moveTo(0, -0.8); c.bezierCurveTo(0.15, -0.3, 0.45, -0.05, 0.45, 0.2); c.arc(0, 0.2, 0.45, 0, Math.PI); c.bezierCurveTo(-0.45, -0.05, -0.15, -0.3, 0, -0.8); c.fill(); },
  star() { c.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 0.14 : 0.62, a = (i * TAU) / 8; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); },
  flake() { c.lineWidth = 0.13; c.lineCap = 'round'; for (let i = 0; i < 3; i++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(-0.5, 0); c.lineTo(0.5, 0); c.stroke(); } },
  heart() { c.beginPath(); c.moveTo(0, 0.45); c.bezierCurveTo(-0.9, -0.15, -0.4, -0.7, 0, -0.25); c.bezierCurveTo(0.4, -0.7, 0.9, -0.15, 0, 0.45); c.fill(); },
  coin(p) { c.scale(Math.max(0.12, Math.abs(Math.cos(p.t * 11 + p.o))), 1); c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.fill(); c.lineWidth = 0.1; c.strokeStyle = '#a96300'; c.stroke(); },
  paper(p) { c.scale(1, Math.cos(p.t * 9 + p.o)); c.fillRect(-0.3, -0.5, 0.6, 1); },
  line() { c.beginPath(); c.moveTo(-0.5, 0); c.quadraticCurveTo(0, -0.06, 0.5, 0); c.quadraticCurveTo(0, 0.06, -0.5, 0); c.fill(); },
  feather() { c.beginPath(); c.moveTo(-0.5, 0.1); c.quadraticCurveTo(0, -0.4, 0.5, 0); c.quadraticCurveTo(0, 0.1, -0.5, 0.1); c.fill(); },
  // The mark for anger in manga.
  vein() { c.lineWidth = 0.16; c.lineCap = 'round'; for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); c.beginPath(); c.moveTo(0.14, 0.55); c.quadraticCurveTo(0.14, 0.14, 0.55, 0.14); c.stroke(); } },
  bolt(p) { c.lineWidth = 0.05; c.lineJoin = 'miter'; if (Math.random() < 0.3 || !p.path) p.path = Array.from({ length: 7 }, (_, i) => [i / 6 - 0.5, i % 6 ? any(-0.16, 0.16) : 0]); c.beginPath(); p.path.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); },
  slash(p) { const w = 0.05 * p.k, far = Math.min(1, (1 - p.k) * 5); c.beginPath(); c.moveTo(-0.5, 0); c.lineTo(-0.5 + far * 0.5, -w); c.lineTo(-0.5 + far, 0); c.lineTo(-0.5 + far * 0.5, w); c.fill(); },
  blot(p) { c.beginPath(); for (let i = 0; i < 9; i++) { const a = (i * TAU) / 9, r = 0.32 + 0.2 * Math.abs(Math.sin(p.o * (i + 1))); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.lineJoin = 'round'; c.lineWidth = 0.2; c.stroke(); c.fill(); },
};
// n pieces of a shape. x, y: where in the word they start, 0 to 1; vx, vy: speed; g: fall; grow: size over its life.
const RECIPE = {
  burn: [{ n: 26, shape: 'dot', col: ['#ffd23f', '#ff8a1f', '#e0412a', '#ff5a2b'], size: [4, 13], y: [0.3, 1], vx: [-26, 26], vy: [-150, -50], g: -60, life: [0.4, 1.1], sway: 30, grow: -1 }],
  zap: [{ n: 4, shape: 'bolt', col: ['#ffd23f', '#82b1ff', '#ffffff'], size: [0.9, 1.5], wide: true, y: [0.1, 0.9], turn: 0.3, life: [0.12, 0.34], flick: true }, { n: 12, shape: 'dot', col: ['#ffd23f', '#82b1ff'], size: [2, 5], vx: [-260, 260], vy: [-260, 160], g: 500, life: [0.2, 0.5] }],
  slam: [{ n: 16, shape: 'dot', col: ['#8f9a9a', '#cdd2d2', '#6d7778'], size: [8, 24], y: [0.85, 1], vx: [-240, 240], vy: [-70, 5], g: -20, drag: 4, life: [0.35, 0.8], grow: 1, fade: 0.55 }],
  cut: [{ n: 1, shape: 'slash', col: ['#e0412a'], size: [1.7, 1.7], wide: true, x: [0.5, 0.5], y: [0.5, 0.5], angle: -0.32, life: [0.45, 0.45] }, { n: 9, shape: 'line', col: ['#8f9a9a', '#e0412a'], size: [8, 18], y: [0.3, 0.7], vx: [60, 300], vy: [-190, -30], g: 420, turn: 3, life: [0.3, 0.6] }],
  bleed: [{ n: 9, shape: 'drop', col: ['#c62828', '#a01717'], size: [6, 13], y: [0.8, 1], vx: [-8, 8], vy: [0, 50], g: 420, life: [0.5, 1], late: 0.5 }],
  freeze: [{ n: 15, shape: 'flake', col: ['#82b1ff', '#4f9fe0', '#b7dcff'], size: [7, 16], y: [-0.3, 0.8], vx: [-26, 26], vy: [12, 60], turn: 2, sway: 22, life: [0.8, 1.7] }],
  shake: [{ n: 8, shape: 'drop', col: ['#82b1ff', '#4f9fe0'], size: [5, 9], y: [0, 0.2], vx: [-110, 110], vy: [-170, -80], g: 480, life: [0.35, 0.7] }],
  rage: [{ n: 2, shape: 'vein', col: ['#e0412a'], size: [20, 30], x: [0.85, 1.1], y: [-0.3, 0.1], life: [0.9, 1.2], pulse: true }, { n: 12, shape: 'dot', col: ['#cdd2d2', '#8f9a9a'], size: [7, 16], x: [0, 1], y: [0, 0.1], vx: [-60, 60], vy: [-150, -60], drag: 2, grow: 1, fade: 0.5, life: [0.3, 0.7] }],
  ghost: [{ n: 9, shape: 'ring', col: ['#8f9a9a', '#a89cc8'], size: [8, 20], y: [0, 0.6], vx: [-14, 14], vy: [-60, -20], sway: 40, grow: 1.4, life: [0.9, 1.8], fade: 0.6 }],
  love: [{ n: 11, shape: 'heart', col: ['#e0412a', '#ff8fa3', '#ff6d52'], size: [9, 21], y: [0, 0.6], vx: [-40, 40], vy: [-120, -50], sway: 26, life: [0.8, 1.5] }],
  droop: [{ n: 7, shape: 'drop', col: ['#4f9fe0', '#82b1ff'], size: [6, 11], y: [0.8, 1], vx: [-3, 3], vy: [10, 40], g: 260, life: [0.7, 1.1], late: 0.7 }],
  glow: [{ n: 16, shape: 'star', col: ['#ffd23f', '#f7c41f', '#ffe88a'], size: [8, 23], x: [-0.1, 1.1], y: [-0.4, 1.2], vx: [-12, 12], vy: [-26, 4], turn: 1.4, life: [0.5, 1.3], late: 0.5, pulse: true }],
  coin: [{ n: 10, shape: 'coin', col: ['#ffd23f', '#f7c41f'], size: [11, 17], y: [0, 0.4], vx: [-120, 120], vy: [-330, -180], g: 760, life: [0.7, 1] }],
  wave: [{ n: 16, shape: 'drop', col: ['#1f66cc', '#4f9fe0', '#82b1ff'], size: [5, 12], y: [0, 0.3], vx: [-130, 130], vy: [-230, -90], g: 560, life: [0.5, 0.9] }, { n: 6, shape: 'ring', col: ['#4f9fe0'], size: [6, 13], y: [0.3, 1], vy: [-60, -25], sway: 18, life: [0.7, 1.3] }],
  drift: [{ n: 9, shape: 'feather', col: ['#8f9a9a', '#cdd2d2', '#82b1ff'], size: [12, 24], y: [-0.2, 0.8], vx: [50, 150], vy: [-50, 10], turn: 1.2, sway: 34, life: [0.9, 1.7] }],
  dash: [{ n: 12, shape: 'line', col: ['#171a1b', '#8f9a9a'], ink: true, size: [30, 80], x: [-0.2, 0.3], y: [0, 1], vx: [-420, -200], flat: true, drag: 3, life: [0.2, 0.45] }],
  hop: [{ n: 20, shape: 'paper', col: ['#ffd23f', '#e0412a', '#1f66cc', '#1b8a50'], size: [7, 13], y: [0, 0.4], vx: [-150, 150], vy: [-300, -120], g: 460, turn: 5, drag: 0.8, life: [0.7, 1.3] }],
  twist: [{ n: 16, shape: 'dot', col: ['#a05cc4', '#ffd23f', '#1f66cc'], size: [4, 8], x: [0.5, 0.5], y: [0.5, 0.5], orbit: true, life: [0.7, 1.1] }],
  grow: [{ n: 14, shape: 'line', col: ['#ffd23f', '#f7c41f'], size: [18, 40], x: [0.5, 0.5], y: [0.5, 0.5], burst: [120, 340], drag: 2.4, life: [0.3, 0.6] }],
  tiny: [{ n: 8, shape: 'dot', col: ['#8f9a9a', '#ffd23f'], size: [3, 5], vx: [-30, 30], vy: [-60, -20], life: [0.3, 0.7] }],
  rain: [{ n: 26, shape: 'line', col: ['#82b1ff', '#4f9fe0'], size: [26, 60], x: [0, 1], y: [0, 1], vx: [-60, -40], vy: [700, 1100], angle: 1.65, life: [0.7, 1.2], late: 0.2, fade: 0.8 }],
  ink: [{ n: 1, shape: 'blot', col: ['#171a1b'], ink: true, size: [20, 38], x: [0.5, 0.5], y: [0.5, 0.5], life: [1, 1.5] }, { n: 9, shape: 'dot', col: ['#171a1b', '#ffd23f'], ink: true, size: [4, 10], x: [0.5, 0.5], y: [0.5, 0.5], burst: [90, 330], drag: 5, life: [0.6, 1.3] }],
};
RECIPE.boom = [...RECIPE.slam, ...RECIPE.burn, { ...RECIPE.grow[0], n: 26, size: [30, 90], burst: [300, 900] }];

// Sends the pieces of a feeling off a rectangle on the page. big: how much of it.
export function burst(name, box, big = 1) {
  if (still() || !RECIPE[name] || !box.width || document.hidden) return;
  if (!cv) { cv = document.createElement('canvas'); cv.className = 'lw-air'; cv.setAttribute('aria-hidden', 'true'); }
  if (!cv.isConnected) { document.body.append(cv); const d = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * d; cv.height = innerHeight * d; c = cv.getContext('2d'); }
  const scale = Math.min(1.7, Math.max(0.65, box.height / 34)), night = document.documentElement.dataset.theme === 'dark';
  for (const r of RECIPE[name]) for (let i = 0; i < Math.ceil(r.n * big); i++) {
    const way = any(0, TAU), v = r.burst ? any(...r.burst) : 0, color = one(r.col);
    bits.push({ ...r, col: night && r.ink && color === '#171a1b' ? '#f2f4f4' : color, x: box.left + box.width * any(...(r.x || [0, 1])), y: box.top + box.height * any(...(r.y || [0, 1])), vx: (v ? Math.cos(way) * v : any(...(r.vx || [0, 0]))) * scale, vy: (v ? Math.sin(way) * v : any(...(r.vy || [0, 0]))) * scale, a: v ? way : r.flat ? 0 : r.angle ?? (['drop', 'heart', 'vein'].includes(r.shape) ? 0 : any(-0.6, 0.6)), spin: r.turn ? any(-r.turn, r.turn) : 0, size: r.wide ? box.width * any(...r.size) : any(...r.size) * scale, life: any(...r.life), o: any(0, 9), t: r.late ? -any(0, r.late) : 0, wide: box.width });
  }
  if (bits.length > 420) bits = bits.slice(-420);
  if (!raf) { before = performance.now(); raf = requestAnimationFrame(frame); }
}
function frame(at) {
  const dt = Math.min(0.05, Math.max(0, at - before) / 1000), d = cv.width / innerWidth; before = at;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
  bits = bits.filter((p) => (p.t += dt) < p.life);
  for (const p of bits) {
    if (p.t < 0) continue;
    p.k = 1 - p.t / p.life; const slow = p.drag ? Math.exp(-p.drag * dt) : 1;
    p.vx *= slow; p.vy = p.vy * slow + (p.g || 0) * dt; p.x += p.vx * dt + (p.sway ? Math.sin(p.t * 5 + p.o) * p.sway * dt : 0); p.y += p.vy * dt; p.a += p.spin * dt;
    let { x, y } = p; if (p.orbit) { const r = (1 - p.k) * p.wide * 0.7 + 6, w = p.o + p.t * 7; x += Math.cos(w) * r; y += Math.sin(w) * r * 0.5; }
    const size = Math.max(0.1, p.size * (p.grow ? (p.grow > 0 ? 1 + (1 - p.k) * p.grow : p.k) : 1) * (p.pulse ? Math.sin(Math.min(1, (1 - p.k) * 1.02) * Math.PI) ** 0.5 : 1));
    c.setTransform(d, 0, 0, d, x * d, y * d); c.rotate(p.a); c.scale(size, size);
    c.globalAlpha = (p.fade || 1) * (p.flick && Math.random() < 0.25 ? 0.2 : Math.min(1, p.k * 2.5)); c.fillStyle = c.strokeStyle = p.col;
    SHAPE[p.shape](p);
  }
  c.globalAlpha = 1;
  if (bits.length) raf = requestAnimationFrame(frame); else { raf = 0; cv.remove(); }
}
