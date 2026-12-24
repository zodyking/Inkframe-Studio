// The set: people standing on a floor, a camera with a lens, and a light, all in one small 3D space.
// The viewfinder, the floor plan, the tiles, the layout sketch sent to the image model and the words in the
// prompts all come from here, so what the user sets up by eye is what gets asked for.
// Meters and degrees. +x is screen right and +z is toward the opening camera; a heading of 0 looks along +z.

import { openStaged, stillOf } from './blocking.js';
import { POSE_SAY } from './poses.js';

const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, p) => a + (b - a) * p;
const smooth = (p) => p * p * (3 - 2 * p);
// -180..180
export const norm = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

// ---------- Vocabulary ----------
// h: meters of the subject the frame covers top to bottom. at: how high on a 1.7 m person it looks.
export const SIZES = {
  'Extreme wide': { h: 15, at: 2.6 }, Wide: { h: 5.2, at: 1.35 }, Full: { h: 2.3, at: 0.9 }, Medium: { h: 1.25, at: 1.22 },
  'Medium close-up': { h: 0.85, at: 1.42 }, 'Close-up': { h: 0.52, at: 1.54 }, 'Extreme close-up': { h: 0.24, at: 1.58 },
  'Over-the-shoulder': { h: 1, at: 1.45 }, POV: { h: 1.3, at: 1.35 }, Insert: { h: 0.45, at: 1 },
};
// el: how far the camera sits above the subject, in degrees.
export const ANGLE_EL = { 'Eye level': 0, 'Low angle': -24, 'High angle': 32, "Bird's eye": 80, "Worm's eye": -52, Dutch: 0 };
export const LENSES = [
  { mm: 14, label: 'Ultra wide', say: 'ultra-wide 14mm lens, stretched exaggerated perspective' },
  { mm: 24, label: 'Wide', say: 'wide 24mm lens, deep space' },
  { mm: 35, label: 'Classic', say: '35mm lens' },
  { mm: 50, label: 'Natural', say: '50mm lens, natural perspective' },
  { mm: 85, label: 'Portrait', say: '85mm lens, gently flattened background' },
  { mm: 135, label: 'Telephoto', say: '135mm telephoto lens, compressed background close behind the subject' },
];
export const lensOf = (mm) => LENSES.reduce((a, l) => (Math.abs(l.mm - (+mm || 35)) < Math.abs(a.mm - (+mm || 35)) ? l : a), LENSES[2]);
export const FOCUS = [
  { id: 'deep', label: 'All sharp', say: 'deep focus, everything sharp' },
  { id: 'soft', label: 'Soft background', say: 'shallow focus, soft blurred background' },
  { id: 'fore', label: 'Through foreground', say: 'framed through a large out-of-focus foreground shape' },
];
export const SPEEDS = [
  { id: 'normal', label: 'Real time', say: '' },
  { id: 'slow', label: 'Slow motion', say: 'Slow motion throughout, every movement stretched and weightless' },
  { id: 'ramp', label: 'Speed ramp', say: 'Speed ramp: the wind-up in slow motion, then the action snaps to full speed' },
  { id: 'freeze', label: 'Impact freeze', say: 'At the moment of contact everything freezes for a beat, then bursts back into motion' },
];

// Camera moves. say: how the clip model is told. go: the camera at p (0..1) of the shot.
export const CAMERA_MOVES = [
  { id: 'Static', say: 'locked off, no movement', go: (c) => c },
  { id: 'Push in', say: 'slow, steady push in toward the subject', go: (c, p) => ({ ...c, dist: c.dist * mix(1, 0.62, smooth(p)) }) },
  { id: 'Pull out', say: 'slow, steady pull back that reveals the space around the subject', go: (c, p) => ({ ...c, dist: c.dist * mix(0.66, 1.05, smooth(p)) }) },
  { id: 'Pan left', say: 'smooth pan from right to left', go: (c, p) => ({ ...c, yaw: mix(0.3, -0.3, smooth(p)) * c.fov }) },
  { id: 'Pan right', say: 'smooth pan from left to right', go: (c, p) => ({ ...c, yaw: mix(-0.3, 0.3, smooth(p)) * c.fov }) },
  { id: 'Tilt up', say: 'smooth tilt upward', go: (c, p) => ({ ...c, pitch: mix(-0.55, 0.05, smooth(p)) * c.fov }) },
  { id: 'Tilt down', say: 'smooth tilt downward', go: (c, p) => ({ ...c, pitch: mix(0.6, -0.02, smooth(p)) * c.fov }) },
  { id: 'Tracking', say: 'tracking shot, the camera travels alongside the subject at the same speed', go: (c, p) => ({ ...c, slide: mix(-0.32, 0.32, p) * c.wide }) },
  { id: 'Crane up', say: 'crane shot rising up and over the scene', go: (c, p) => ({ ...c, el: c.el + mix(-4, 34, smooth(p)), dist: c.dist * mix(0.9, 1.25, smooth(p)) }) },
  { id: 'Crane down', say: 'crane shot descending from high above to the subject', go: (c, p) => ({ ...c, el: c.el + mix(38, 0, smooth(p)), dist: c.dist * mix(1.35, 1, smooth(p)) }) },
  { id: 'Orbit', say: 'smooth arc around the subject, which stays centered', go: (c, p) => ({ ...c, az: c.az + mix(-32, 32, smooth(p)) }) },
  { id: 'Handheld', say: 'handheld camera with nervous natural shake', go: (c, p) => ({ ...c, yaw: (Math.sin(p * 19) + Math.sin(p * 43) * 0.5) * c.fov * 0.012, pitch: (Math.cos(p * 23) + Math.sin(p * 37) * 0.5) * c.fov * 0.012, roll: c.roll + Math.sin(p * 15) * 0.7 }) },
  { id: 'Crash zoom', bold: true, say: 'sudden crash zoom that snaps into the face and holds', go: (c, p) => ({ ...c, dist: c.dist * mix(3, 1, p < 0.35 ? 0 : 1 - (1 - clamp((p - 0.35) / 0.18, 0, 1)) ** 3) }) },
  { id: 'Whip pan', bold: true, say: 'whip pan: a violent, motion-blurred swing of the camera that lands on the subject', go: (c, p) => ({ ...c, yaw: mix(-2.2, 0, 1 - (1 - clamp(p / 0.4, 0, 1)) ** 4) * c.fov }) },
  { id: 'Dolly zoom', bold: true, say: 'dolly zoom (vertigo effect): the camera pushes in while the lens zooms out, so the subject stays the same size and the background stretches away', go: (c, p) => { const k = mix(1.7, 0.5, smooth(p)); return { ...c, dist: c.dist * k, fov: clamp(deg(2 * Math.atan(Math.tan(rad(c.fov / 2)) / k)), 4, 120) }; } },
  { id: '360 orbit', bold: true, say: 'fast full 360 degree orbit around the subject, which stays centered', go: (c, p) => ({ ...c, az: c.az + 360 * smooth(p) }) },
  { id: 'Bullet time', bold: true, say: 'bullet time: the action hangs frozen in mid-air while the camera sweeps around it', go: (c, p) => ({ ...c, az: c.az + mix(-85, 85, smooth(p)), el: c.el - 8 }) },
  { id: 'Drone dive', bold: true, say: 'FPV drone dive: the camera plunges from high above, banks, and rushes up to the subject', go: (c, p) => { const q = smooth(p); return { ...c, dist: c.dist * mix(5, 1, q), el: c.el + mix(58, 0, q), az: c.az + mix(-60, 0, q), roll: c.roll + Math.sin(q * Math.PI) * 26 }; } },
  { id: 'Ground rush', bold: true, say: 'the camera races forward just above the ground toward the subject', go: (c, p) => ({ ...c, dist: c.dist * mix(4, 1, p * p), el: mix(-6, c.el, p) }) },
  { id: 'Barrel roll', bold: true, say: 'the camera rolls a full turn around its own axis while pushing forward', go: (c, p) => ({ ...c, roll: c.roll + 360 * smooth(p), dist: c.dist * mix(1.4, 0.9, p) }) },
];
// Names used before moves had a direction.
const OLD = { pan: 'Pan right', tilt: 'Tilt up', crane: 'Crane down', 'crash zoom in': 'Crash zoom', dolly: 'Push in', 'dolly in': 'Push in', 'dolly out': 'Pull out', 'zoom in': 'Push in', 'zoom out': 'Pull out', arc: 'Orbit', follow: 'Tracking', '360': '360 orbit', 'fpv dive': 'Drone dive', still: 'Static', none: 'Static' };
export const MOVE_NAMES = CAMERA_MOVES.map((m) => m.id);
export function moveOf(name) {
  const k = String(name || '').trim().toLowerCase();
  if (!k) return CAMERA_MOVES[0];
  return CAMERA_MOVES.find((m) => m.id.toLowerCase() === (OLD[k] || k).toLowerCase()) || { id: String(name).trim(), say: k, go: (c) => c };
}

// tint: [color, strength] laid over the viewfinder. back: the light comes from behind the subject.
export const LIGHTS = [
  { id: 'Clear day', say: 'clear bright daylight, crisp shadows', tint: ['#fff6d8', 0.1] },
  { id: 'Golden hour', say: 'golden hour, low warm orange sun, long shadows', tint: ['#ff9a3c', 0.32] },
  { id: 'Blue hour', say: 'blue hour just after sunset, soft cool light', tint: ['#4a76c9', 0.36] },
  { id: 'Moonlight', say: 'cold blue moonlight, deep shadows', tint: ['#1d3a78', 0.52] },
  { id: 'Overcast', say: 'flat grey overcast light, muted color', tint: ['#8f9aa3', 0.3] },
  { id: 'Neon night', say: 'night lit by magenta and cyan neon, wet reflections', tint: ['#c02bd0', 0.34] },
  { id: 'Firelight', say: 'flickering orange firelight from below, dark surroundings', tint: ['#d9480f', 0.42] },
  { id: 'Storm', say: 'dark storm, hard white lightning flashes', tint: ['#26313d', 0.52] },
  { id: 'God rays', say: 'shafts of light cutting through haze', tint: ['#ffe9a8', 0.26] },
  { id: 'Silhouette', say: 'strong backlight, subject almost a black silhouette against a glowing sky', tint: ['#ff7a45', 0.34], back: true },
  { id: 'Hard noir', say: 'one hard light, half of every face in black shadow', tint: ['#101418', 0.5] },
  { id: 'Red alert', say: 'everything washed in deep red light', tint: ['#c1121f', 0.46] },
];
export const lightOf = (id) => LIGHTS.find((l) => l.id.toLowerCase() === String(id || '').trim().toLowerCase());

// still: drawn into the picture. clip: what it does in motion.
export const EFFECTS = [
  { id: 'Speed lines', still: 'radial speed lines rushing toward the action', clip: 'speed lines streak past' },
  { id: 'Impact frame', still: '', clip: 'a one-frame high-contrast black and white impact flash on contact' },
  { id: 'Shockwave', still: 'a ring-shaped shockwave tearing outward', clip: 'a shockwave ring bursts outward on contact' },
  { id: 'Aura', still: 'a blazing energy aura around the body', clip: 'the aura flares and licks upward like fire' },
  { id: 'Lightning', still: 'crackling arcs of lightning', clip: 'lightning arcs crackle and jump' },
  { id: 'Debris', still: 'shattered rock and debris hanging in the air', clip: 'debris lifts, spins and scatters' },
  { id: 'Afterimages', still: 'ghostly afterimages trailing behind the movement', clip: 'afterimages trail each fast movement' },
  { id: 'Smear', still: '', clip: 'fast hits are drawn as stretched smear frames' },
  { id: 'Screen shake', still: '', clip: 'the camera jolts hard on every impact' },
  { id: 'Embers', still: 'glowing embers drifting in the air', clip: 'embers drift upward' },
  { id: 'Petals', still: 'cherry blossom petals on the wind', clip: 'petals swirl past on the wind' },
  { id: 'Rain', still: 'heavy rain', clip: 'heavy rain falls and splashes' },
  { id: 'Dust', still: 'a rolling cloud of dust', clip: 'dust rolls outward along the ground' },
  { id: 'Lens flare', still: 'an anamorphic lens flare', clip: 'a lens flare slides across the frame' },
];
export const effectsOf = (list) => (Array.isArray(list) ? list : []).map((x) => EFFECTS.find((e) => e.id.toLowerCase() === String(x).toLowerCase())).filter(Boolean);

// One-click set-ups. Everything a set-up doesn't mention goes back to neutral.
export const SETUPS = [
  { id: 'Establish', group: 'Simple', set: { shot: 'Extreme wide', angle: 'High angle', lens: 24, move: 'Crane down' } },
  { id: 'Two shot', group: 'Simple', set: { shot: 'Medium', angle: 'Eye level', lens: 35, move: 'Static' }, all: true },
  { id: 'Talk', group: 'Simple', set: { shot: 'Medium close-up', angle: 'Eye level', lens: 50, move: 'Static', focus: 'soft' } },
  { id: 'Over shoulder', group: 'Simple', set: { shot: 'Over-the-shoulder', angle: 'Eye level', lens: 50, move: 'Static', focus: 'soft' } },
  { id: 'Reaction', group: 'Simple', set: { shot: 'Close-up', angle: 'Eye level', lens: 85, move: 'Push in', focus: 'soft' } },
  { id: 'Walk with', group: 'Simple', set: { shot: 'Full', angle: 'Eye level', lens: 35, move: 'Tracking' } },
  { id: 'Realization', group: 'Drama', set: { shot: 'Medium close-up', angle: 'Eye level', lens: 35, move: 'Dolly zoom' } },
  { id: 'Menace', group: 'Drama', set: { shot: 'Medium', angle: 'Low angle', lens: 24, move: 'Push in' }, light: 'Hard noir' },
  { id: 'Powerless', group: 'Drama', set: { shot: 'Wide', angle: "Bird's eye", lens: 35, move: 'Pull out' } },
  { id: 'Lone silhouette', group: 'Drama', set: { shot: 'Wide', angle: 'Low angle', lens: 135, move: 'Static' }, light: 'Silhouette' },
  { id: 'Unease', group: 'Drama', set: { shot: 'Medium close-up', angle: 'Dutch', lens: 24, move: 'Handheld' } },
  { id: 'Eyes', group: 'Drama', set: { shot: 'Extreme close-up', angle: 'Eye level', lens: 85, move: 'Static' } },
  { id: 'Hero landing', group: 'Epic', set: { shot: 'Full', angle: "Worm's eye", lens: 14, move: 'Crash zoom', speed: 'freeze', fx: ['Shockwave', 'Debris', 'Screen shake'] } },
  { id: 'Power up', group: 'Epic', set: { shot: 'Full', angle: 'Low angle', lens: 24, move: '360 orbit', speed: 'slow', fx: ['Aura', 'Debris', 'Lightning'] } },
  { id: 'Bullet time', group: 'Epic', set: { shot: 'Full', angle: 'Eye level', lens: 24, move: 'Bullet time', speed: 'slow', fx: ['Debris'] }, all: true },
  { id: 'Clash', group: 'Epic', set: { shot: 'Full', angle: 'Low angle', lens: 24, move: 'Orbit', speed: 'freeze', fx: ['Shockwave', 'Impact frame', 'Speed lines'] }, all: true },
  { id: 'Chase', group: 'Epic', set: { shot: 'Full', angle: 'Low angle', lens: 14, move: 'Tracking', speed: 'normal', fx: ['Speed lines', 'Smear', 'Dust'] } },
  { id: 'Dive in', group: 'Epic', set: { shot: 'Full', angle: 'Eye level', lens: 14, move: 'Drone dive', speed: 'ramp' } },
  { id: 'Finisher', group: 'Epic', set: { shot: 'Medium', angle: 'Dutch', lens: 14, move: 'Crash zoom', speed: 'ramp', fx: ['Speed lines', 'Impact frame', 'Smear', 'Screen shake'] } },
  { id: 'Aftermath', group: 'Epic', set: { shot: 'Wide', angle: 'Low angle', lens: 135, move: 'Pull out', speed: 'slow', fx: ['Dust', 'Embers'], focus: 'fore' }, light: 'Golden hour' },
];
export const setupOf = (id) => SETUPS.find((s) => s.id === id);
export const applySetup = (s, ids = []) => ({ lens: undefined, speed: undefined, fx: undefined, view: undefined, light: undefined, ...renameFocus(s.set), ...(s.light ? { light: s.light } : {}), on: s.all && ids.length > 1 ? 'all' : undefined, ...(s.group === 'Epic' ? { key: true } : {}) });
// "focus" on a shot already means the reframing point in the edit, so depth of field is kept as "depth".
const renameFocus = ({ focus, ...set }) => ({ ...set, depth: focus });

// Ready-made runs of shots. A and B are the first two people in the scene.
export const SEQUENCES = [
  { id: 'Standoff', note: '4 shots', beats: [['Establish', 'A and B face each other across the open ground, still', 3], ['Eyes', "A's eyes narrow", 2, 'A'], ['Eyes', "B's eyes lock on", 2, 'B'], ['Two shot', 'Neither of them moves; the wind picks up', 3]] },
  { id: 'Fight exchange', note: '6 shots', beats: [['Menace', 'A drops into a fighting stance and coils to strike', 2, 'A'], ['Chase', 'A dashes at B', 2, 'A'], ['Clash', 'A strikes and B blocks; the ground cracks under them', 3], ['Reaction', 'B slides back, stunned by the force', 2, 'B'], ['Bullet time', 'B counters in mid-air, A bending just out of reach', 4], ['Finisher', "A's final blow lands", 2, 'A']] },
  { id: 'Power awakening', note: '5 shots', beats: [['Powerless', 'A kneels, beaten', 3, 'A'], ['Eyes', "A's eyes snap open, glowing", 2, 'A'], ['Power up', 'Energy erupts around A as they rise', 5, 'A'], ['Reaction', 'B steps back in disbelief', 2, 'B'], ['Hero landing', 'A stands transformed, the ground cratered beneath them', 3, 'A']] },
  { id: 'Grand entrance', note: '3 shots', beats: [['Dive in', 'The camera finds A waiting far below', 4, 'A'], ['Lone silhouette', 'A stands against the light, clothes moving in the wind', 3, 'A'], ['Menace', 'A lifts their head and looks straight ahead', 3, 'A']] },
  { id: 'Heart to heart', note: '5 shots', beats: [['Two shot', 'A and B stand close, neither speaking', 3], ['Over shoulder', 'A tries to find the words', 3, 'A'], ['Over shoulder', 'B looks away, then back', 3, 'B'], ['Reaction', "A's composure breaks", 3, 'A'], ['Aftermath', 'They stay there as the light fades', 4]] },
];
export function sequenceShots(seq, cast, name = (id) => id) {
  const [a, b] = cast, pick = { A: a, B: b || a };
  const say = (t) => t.replace(/\bA\b/g, () => (a ? name(a.id) : 'the first fighter')).replace(/\bB\b/g, () => (b ? name(b.id) : 'the opponent'));
  return seq.beats.map(([setup, action, duration, who]) => {
    const people = who ? [pick[who]] : [a, b], s = setupOf(setup);
    if (setup === 'Over shoulder' || setup === 'Chase') people.push(who === 'A' ? b : a);
    const ids = [...new Map(people.filter(Boolean).map((c) => [c.id, c])).values()];
    return { ...clean(applySetup(s, ids)), action: say(action), duration, cast: ids.map((c) => ({ ...c })), ...(who && pick[who] ? { on: pick[who].id } : {}) };
  });
}
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

// ---------- Standing on the floor ----------
// Where people stand before anyone moves them. The order is the order they first appear in the scene, so everyone
// keeps their side of the frame from shot to shot.
export function defaultMarks(ids) {
  const n = ids.length, out = {};
  ids.forEach((id, i) => {
    if (n === 1) out[id] = { x: 0, z: 0, face: 15 };
    else if (n === 2) out[id] = i ? { x: 0.8, z: 0, face: -62 } : { x: -0.8, z: 0, face: 62 };
    else { const t = i / (n - 1), a = mix(-1, 1, t); out[id] = { x: round(a * (0.55 * n)), z: round(-0.9 * (1 - a * a)), face: round(-55 * a) }; }
  });
  return out;
}
const round = (x) => Math.round(x * 100) / 100;

// Mannequins for looking through the camera at a shot nobody is in yet. Preview only: never part of a prompt or sketch.
export function standIns(f) {
  const pair = f.on === 'all' || f.shot === 'Over-the-shoulder' || f.shot === 'POV', ids = pair ? ['stand-in-1', 'stand-in-2'] : ['stand-in-1'], marks = defaultMarks(ids);
  return ids.map((id) => ({ id, h: 1.7, standIn: true, ...marks[id] }));
}
// Plain blocks around a set that has no picture, all outside the floor plan's reach, so camera moves and lenses have
// something to move against. x, z: middle on the floor. w, h, d: size.
export const LANDMARKS = [
  { x: -2.4, z: -6.2, w: 1.1, h: 3.4, d: 1.1, color: '#8ea9bb' }, { x: 2.6, z: -7.4, w: 2.2, h: 2.1, d: 1.4, color: '#a5b8a4' }, { x: 5.6, z: -4.4, w: 1, h: 4.6, d: 1, color: '#a79fbd' },
  { x: 7.6, z: 0.6, w: 1.4, h: 2.6, d: 2.4, color: '#8ea9bb' }, { x: 5.8, z: 4.8, w: 1.2, h: 1.2, d: 1.2, color: '#a5b8a4' }, { x: 1.8, z: 7.4, w: 1, h: 3.8, d: 1, color: '#a79fbd' },
  { x: -3.2, z: 7, w: 2.4, h: 1.8, d: 1.2, color: '#8ea9bb' }, { x: -6.4, z: 3.6, w: 1, h: 4.2, d: 1, color: '#a5b8a4' }, { x: -7.4, z: -1.2, w: 1.6, h: 1.5, d: 2, color: '#a79fbd' },
  { x: -6.6, z: -5.8, w: 1.8, h: 5.4, d: 1.8, color: '#a5b8a4' }, { x: 0.4, z: -12, w: 2.6, h: 6.4, d: 2, color: '#a79fbd' }, { x: 9.5, z: -10, w: 3, h: 7, d: 3, color: '#8ea9bb' },
];

// ---------- Camera ----------
// people: [{ id, x, z, face, h }] for the shot's cast, h in meters. Returns the camera at the start framing.
// A shot of a coded scene (f.staged) is seen through the camera its code gives it.
export function cameraFor(f, people = []) {
  if (f.staged) return cameraAt(f, people);
  const size = SIZES[f.shot] || SIZES.Medium, fov = deg(2 * Math.atan(20.25 / 2 / lensOf(f.lens).mm));
  const chosen = people.find((p) => p.id === f.on), talker = people.find((p) => (f.dialogue || []).some((d) => d.speaker === p.id && d.text));
  const rig = f.shot === 'Over-the-shoulder' || f.shot === 'POV' ? f.shot : null;
  const tight = size.h < 1.1 || rig;
  const target = chosen || (f.on !== 'all' && tight ? talker || people[0] : null) || (people.length === 1 ? people[0] : null);
  const group = target ? [target] : people;
  const el0 = ANGLE_EL[f.angle] ?? 0, roll = (f.view?.roll ?? (f.angle === 'Dutch' ? 14 : 0));
  const k = (target?.h || 1.7) / 1.7, mid = (c) => (group.length ? group.reduce((a, p) => a + p[c], 0) / group.length : 0);
  const xs = group.map((p) => p.x), span = group.length > 1 ? Math.max(...xs) - Math.min(...xs) + 1.1 : 0;
  const h = Math.max(size.h * (size.h < 3 ? k : 1), (span * 9) / 16);
  // Looking at a face means looking where the face is: a little in front of the body, at eye height.
  const aim = [mid('x'), (span && (span * 9) / 16 > size.h ? 0.95 : size.at) * k, mid('z')];
  const dist = Math.max(0.28, h / 2 / Math.tan(rad(fov / 2)));
  let az = f.view?.az ?? 0, el = f.view?.el ?? el0;
  const other = rig && people.find((p) => p !== target);
  if (rig && target && other) {
    // Behind the other person, looking at the target. Which shoulder follows the side the camera is already on.
    const line = deg(Math.atan2(other.x - target.x, other.z - target.z)), side = Math.sign(norm((f.view?.az ?? 0) - line)) || 1;
    const gap = Math.hypot(other.x - target.x, other.z - target.z);
    if (rig === 'POV') return cam({ aim, az: line, el: deg(Math.asin(clamp((other.h * 0.93 - aim[1]) / Math.max(gap, 0.5), -0.9, 0.9))), dist: Math.max(0.6, gap), fov: clamp(fov, 26, 75), roll, hide: other.id });
    return cam({ aim, az: line + side * 11, el: 4 + el0 * 0.4, dist: gap + 1.15, fov: clamp(fov, 26, 60), roll, over: other.id });
  }
  // Low shots stay above the floor.
  if (el < 0) el = Math.max(el, -deg(Math.asin(clamp((aim[1] - 0.12) / dist, 0, 0.98))));
  return cam({ aim, az, el, dist, fov, roll });
}
const cam = (c) => ({ yaw: 0, pitch: 0, slide: 0, ...c, wide: 2 * c.dist * Math.tan(rad(c.fov / 2)) * (16 / 9) });
// The moment of a move that makes the picture: where a sideways move crosses the subject, or where a swing lands.
const REST = { 'Pan left': 0.5, 'Pan right': 0.5, Tracking: 0.5, Orbit: 0.5, 'Bullet time': 0.5, 'Tilt up': 1, 'Tilt down': 1, 'Crane down': 1, 'Whip pan': 1 };
const secondsOf = (sc, id) => sc.clock.get(id)?.len || 0;
export const restAt = (f) => { if (!f.staged) return REST[moveOf(f.move).id] || 0; const sc = openStaged(f.staged), len = secondsOf(sc, f.staged.id); return len ? stillOf(sc, f.staged.id) / len : 0; };
export function cameraAt(f, people, p) {
  if (f.staged) { const sc = openStaged(f.staged, people), at = p ?? restAt(f); return sc.camera(f.staged.id, at * secondsOf(sc, f.staged.id)); }
  return moveOf(f.move).go(cameraFor(f, people), clamp(p || 0, 0, 1));
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function eye(c) {
  const a = rad(c.az), e = rad(c.el), right = [Math.cos(a), 0, -Math.sin(a)];
  const aim = c.aim.map((v, i) => v + right[i] * c.slide);
  return { pos: [aim[0] + c.dist * Math.sin(a) * Math.cos(e), Math.max(0.06, aim[1] + c.dist * Math.sin(e)), aim[2] + c.dist * Math.cos(a) * Math.cos(e)], aim, right };
}
// Returns point => { x, y, d, s }: x and y in frame heights from the middle (y down), d the distance ahead, s frame heights per meter there.
export function projector(c) {
  const { pos, F, R, U, s, cr, sr } = basis(c);
  return (p) => {
    const q = p.map((v, i) => v - pos[i]), d = dot(q, F), k = s / Math.max(d, 0.02), x = dot(q, R) * k, y = -dot(q, U) * k;
    return { x: x * cr - y * sr, y: x * sr + y * cr, d, s: k };
  };
}
// The camera's own axes: F ahead, R to the right, U up, before its roll (cr, sr) is applied to the picture.
export function basis(c) {
  const { pos, right } = eye(c), a = rad(c.az), e = rad(c.el);
  const fwd = [-Math.sin(a) * Math.cos(e), -Math.sin(e), -Math.cos(a) * Math.cos(e)], up = cross(right, fwd);
  const turn = (u, v, t) => u.map((x, i) => x * Math.cos(t) + v[i] * Math.sin(t));
  const F = turn(fwd, right, rad(c.yaw)), R = turn(right, fwd.map((x) => -x), rad(c.yaw));
  return { pos, F: turn(F, up, rad(c.pitch)), R, U: turn(up, F.map((x) => -x), rad(c.pitch)), s: 0.5 / Math.tan(rad(c.fov / 2)), cr: Math.cos(rad(c.roll)), sr: Math.sin(rad(c.roll)) };
}
export const ASPECT = 16 / 9;

// How somebody looks from the camera: 0 faces it, 90 is a profile facing screen right, 180 is seen from behind.
export const turned = (c, p) => { const { pos } = eye(c); return norm(p.face - deg(Math.atan2(pos[0] - p.x, pos[2] - p.z))); };
const facing = (t) => { const a = Math.abs(t), side = t > 0 ? 'right' : 'left'; return a < 28 ? 'facing the camera' : a < 68 ? `in three-quarter view turned to screen ${side}` : a < 118 ? `in profile facing screen ${side}` : a < 155 ? `seen from behind, turned to screen ${side}` : 'seen from behind'; };

// Everyone in the shot as seen through the camera, nearest last.
export function seen(f, people, p = restAt(f)) {
  const c = cameraAt(f, people, p), at = projector(c);
  if (f.staged) {
    const sc = openStaged(f.staged, people), t = sc.world(f.staged.id, p * secondsOf(sc, f.staged.id));
    return people.filter((x) => x.id !== c.hide && sc.ids.includes(x.id)).map((x) => {
      const b = sc.person(x.id, t), foot = at(b.parts.feet), chest = at(b.parts.chest), top = at([b.parts.head[0], b.top, b.parts.head[2]]);
      const pts = Object.values(b.parts).map(at).filter((q) => q.d > 0.1);
      return { ...x, x: b.x, z: b.z, face: b.face, pose: sc.stance(x.id, t), foot, chest, top, turn: turned(c, b), over: x.id === c.over, inside: pts.some((q) => Math.abs(q.x) < ASPECT / 2 && Math.abs(q.y) < 0.5) };
    }).sort((a, b) => b.chest.d - a.chest.d);
  }
  return people.filter((x) => x.id !== c.hide).map((x) => {
    const foot = at([x.x, 0, x.z]), top = at([x.x, x.h, x.z]), chest = at([x.x, x.h * 0.78, x.z]);
    return { ...x, foot, top, chest, turn: turned(c, x), over: x.id === c.over, inside: chest.d > 0.1 && Math.abs(chest.x) < ASPECT / 2 + 0.08 && Math.min(top.y, foot.y) < 0.5 && Math.max(top.y, foot.y) > -0.5 };
  }).sort((a, b) => b.chest.d - a.chest.d);
}
// Left-to-right order on screen, for checking that nobody swaps sides between shots.
export const sides = (f, people) => seen(f, people).filter((x) => x.inside).sort((a, b) => a.chest.x - b.chest.x).map((x) => x.id);

// Mirror the camera across the line between two people, which puts them back on their own sides.
export function mirrored(f, people) {
  const [a, b] = people; if (!b) return f.view;
  const line = deg(Math.atan2(b.x - a.x, b.z - a.z));
  return { ...(f.view || {}), az: Math.round(norm(2 * line - (f.view?.az ?? 0))) };
}

// ---------- In words ----------
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
export function lensWords(f) {
  const out = [];
  if (f.lens) out.push(lensOf(f.lens).say);
  const d = FOCUS.find((x) => x.id === f.depth); if (d) out.push(d.say);
  const roll = f.view?.roll; if (Math.abs(roll || 0) > 4) out.push(`horizon tilted ${Math.round(Math.abs(roll))} degrees`);
  return out.join(', ');
}
// Light keeps its place on the set, so its side of the frame changes with the camera and never with the wording.
export function lightWords(light, sun, f, people) {
  const l = lightOf(light), look = l?.say || (light ? String(light) : '');
  if (l?.back) return look;
  if (sun == null) return look;
  const t = norm(sun - cameraFor(f, people).az), a = Math.abs(t), s = t > 0 ? 'right' : 'left';
  const from = a < 30 ? 'from behind the camera' : a < 75 ? `from the front ${s}` : a < 115 ? `from screen ${s}` : a < 155 ? `from behind on the ${s}, rim-lighting the edges` : 'from directly behind the subject, rim-lighting the edges';
  return [look, `main light ${from}`].filter(Boolean).join(', ');
}
// Who stands where. placed: the user set this shot up on the floor plan, so single figures are described too.
export function blockingWords(f, people, name, { placed } = {}) {
  const all = seen(f, people), vis = all.filter((x) => x.inside).sort((a, b) => a.chest.x - b.chest.x);
  if (!vis.length || (vis.length < 2 && !placed)) return '';
  const where = (x) => (x.chest.x < -0.3 ? 'on the left of the frame' : x.chest.x > 0.3 ? 'on the right of the frame' : 'in the center');
  const near = Math.min(...vis.map((x) => x.chest.d)), parts = vis.map((x) => `${name(x.id)} ${x.over ? 'in the near foreground with their back to us' : `${where(x)}${x.chest.d > near * 1.6 ? ', further back' : ''}, ${facing(x.turn)}`}${POSE_SAY[x.pose] ? `, ${POSE_SAY[x.pose]}` : ''}`);
  const out = f.on && f.on !== 'all' ? all.filter((x) => !x.inside).map((x) => name(x.id)) : [];
  return `Blocking: ${parts.join('; ')}${out.length ? `. ${list(out)} ${out.length > 1 ? 'are' : 'is'} outside the frame` : ''}`;
}
