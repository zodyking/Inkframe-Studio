// The jointed figure that stands in for everybody in a coded scene: poses, walking and running, and where each joint is.
const rad = (d) => (d * Math.PI) / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, p) => a + (b - a) * p;

// Degrees. Arms and legs are [forward, out, bend, in]: raised forward, spread sideways, elbow or knee, forearm turned inward.
// la is the left arm, rl the right leg. pitch tips the whole body (90 face down, -90 on the back). quick: snapped into.
const REST = { la: [4, 8, 10, 4], ra: [4, 8, 10, 4], ll: [2, 3, 3], rl: [-2, 3, 3] };
const p = (o) => ({ lean: 0, side: 0, twist: 0, pitch: 0, nod: 0, ...REST, ...o });
export const POSES = {
  stand: p({}),
  guard: p({ lean: 12, twist: -22, la: [68, 6, 88, 14], ra: [42, 10, 112, 24], ll: [30, 8, 36], rl: [-22, 10, 32] }),
  punch: p({ lean: 18, twist: 34, ra: [96, 0, 3, 0], la: [36, 10, 118, 16], ll: [42, 6, 48], rl: [-32, 8, 14], quick: true }),
  kick: p({ lean: -20, twist: 12, rl: [98, 6, 6], ll: [-4, 3, 12], la: [44, 24, 84, 10], ra: [-10, 34, 40, 0], quick: true }),
  windup: p({ lean: -8, twist: -30, ra: [172, 14, 62, 6], la: [148, 8, 64, 24], ll: [26, 8, 26], rl: [-24, 8, 26] }),
  slash: p({ lean: 28, twist: 28, ra: [52, -14, 10, 6], la: [50, 4, 22, 34], ll: [48, 6, 54], rl: [-36, 8, 14], quick: true }),
  block: p({ lean: 4, la: [82, 12, 96, 40], ra: [82, 12, 96, 40], ll: [22, 8, 28], rl: [-20, 10, 26], quick: true }),
  cast: p({ lean: 10, la: [86, 8, 8, 6], ra: [86, 8, 8, 6], ll: [28, 7, 30], rl: [-20, 8, 18] }),
  point: p({ ra: [90, 4, 2, 0] }),
  reach: p({ lean: 16, ra: [78, 4, 14, 6], ll: [16, 3, 14], rl: [-14, 3, 8] }),
  raise: p({ la: [168, 14, 10, 0], ra: [168, 14, 10, 0], nod: -14 }),
  wave: p({ ra: [150, 24, 34, 0] }),
  crossed: p({ la: [38, 6, 84, 66], ra: [34, 6, 92, 66] }),
  think: p({ ra: [38, 4, 134, 24], la: [34, 6, 82, 60], nod: 10 }),
  talk: p({ lean: 3, ra: [30, 16, 84, 0], la: [16, 10, 44, 6] }),
  bow: p({ lean: 52, nod: 12, la: [48, 4, 6, 4], ra: [48, 4, 6, 4] }),
  weep: p({ lean: 14, nod: 26, la: [62, 4, 132, 30], ra: [62, 4, 132, 30] }),
  embrace: p({ lean: 8, la: [76, 12, 46, 46], ra: [76, 12, 46, 46] }),
  carry: p({ lean: -4, la: [44, 8, 58, 22], ra: [44, 8, 58, 22] }),
  crouch: p({ lean: 34, la: [48, 10, 40, 10], ra: [48, 10, 40, 10], ll: [92, 12, 132], rl: [70, 12, 126] }),
  kneel: p({ lean: 4, ll: [86, 5, 88], rl: [2, 4, 92], ra: [14, 8, 26, 6], la: [46, 6, 52, 6] }),
  knees: p({ lean: 6, nod: 12, ll: [4, 8, 98], rl: [4, 8, 98] }),
  sit: p({ ll: [86, 6, 86], rl: [86, 6, 86], la: [32, 6, 52, 10], ra: [32, 6, 52, 10] }),
  slump: p({ lean: 22, nod: 34, ll: [80, 12, 14], rl: [96, 10, 70], la: [30, 10, 18, 4], ra: [34, 10, 24, 4] }),
  lie: p({ pitch: -90, la: [2, 18, 8, 0], ra: [2, 18, 8, 0], ll: [2, 6, 4], rl: [2, 6, 4] }),
  prone: p({ pitch: 90, la: [150, 16, 60, 10], ra: [20, 16, 20, 0], ll: [0, 6, 4], rl: [8, 8, 30] }),
  recoil: p({ lean: -26, nod: -16, la: [56, 34, 30, 0], ra: [48, 34, 30, 0], ll: [34, 8, 16], rl: [-10, 10, 28], quick: true }),
  fall: p({ pitch: -48, lean: 8, la: [86, 34, 24, 0], ra: [70, 38, 30, 0], ll: [44, 10, 34], rl: [20, 12, 40], quick: true, air: true }),
  leap: p({ lean: 14, la: [60, 34, 40, 0], ra: [-30, 34, 40, 0], ll: [66, 6, 82], rl: [-14, 6, 48], air: true }),
  dive: p({ pitch: 66, la: [160, 8, 10, 0], ra: [160, 8, 10, 0], ll: [-4, 4, 10], rl: [-4, 4, 18], air: true }),
  hover: p({ lean: 2, la: [6, 30, 18, 0], ra: [6, 30, 18, 0], ll: [14, 5, 34], rl: [2, 5, 16], air: true }),
};
// How a pose is put to a model that only reads.
export const POSE_SAY = {
  guard: 'in a fighting stance', punch: 'throwing a punch, arm fully extended', kick: 'mid-kick, leg raised high', windup: 'arms drawn back overhead, about to strike', slash: 'mid-slash, following through', block: 'arms up, blocking', cast: 'both hands thrust forward', point: 'pointing straight ahead', reach: 'reaching out', raise: 'both arms raised', wave: 'one hand raised', crossed: 'arms crossed', think: 'hand to the chin', talk: 'gesturing while talking', bow: 'bowing', weep: 'face buried in the hands', embrace: 'arms around somebody', carry: 'carrying something in both arms', crouch: 'crouching low', kneel: 'down on one knee', knees: 'on both knees', sit: 'sitting', slump: 'slumped on the ground', lie: 'lying on the back', prone: 'lying face down', recoil: 'reeling backwards', fall: 'falling backwards through the air', leap: 'in mid-leap', dive: 'diving forward through the air', hover: 'hovering in the air',
};
export const POSE_NAMES = Object.keys(POSES);
export const poseOf = (name) => POSES[name] || POSES.stand;
// Head height of poses near the floor, as a share of standing height.
export const GROUNDED = { sit: 0.66, kneel: 0.7, knees: 0.68, crouch: 0.6, slump: 0.4, lie: 0.06, prone: 0.08 };

const mul = (A, B) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]));
const app = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const RY = (d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const RX = (d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const RZ = (d) => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
// side: 1 is the left of the body, which is +x when it faces +z.
const limb = (fwd, out, side) => { const a = rad(fwd), o = rad(out); return [side * Math.sin(o), -Math.cos(a) * Math.cos(o), Math.sin(a) * Math.cos(o)]; };

// Walking and running are worked out from distance covered, so feet don't skate.
function stride(pose, speed, dist, pace, h) {
  if (pace === 'slide' || pace === 'leap' || pose.air) return pose;
  const w = clamp((speed - 0.15) / 0.6, 0, 1); if (!w) return pose;
  const fast = pace === 'dash' ? 1 : clamp((speed - 2.1) / 2, 0, 1), back = pace === 'back' ? -1 : 1, turn = (dist / (h * mix(0.82, pace === 'dash' ? 2.4 : 1.6, fast))) * Math.PI * 2 * back;
  const s = Math.sin(turn), c = Math.cos(turn), A = mix(25, 50, fast), leg = (q, lift) => [q * A + fast * 12, 3, mix(6, 14, fast) + mix(46, 92, fast) * Math.max(0, lift) ** 1.5];
  const busy = Math.max(Math.abs(pose.la[0] - 4), Math.abs(pose.ra[0] - 4)) > 25 ? 0.15 : 1, arm = (own, q) => own.map((v, i) => mix(v, [q * A * 0.85, 9, mix(16, 88, fast), 8][i], w * busy));
  const to = (own, n) => own.slice(0, 3).map((v, i) => mix(v, n[i], w));
  return { ...pose, lean: mix(pose.lean, Math.max(pose.lean, (pace === 'dash' ? 34 : mix(3, 16, fast)) * back), w), twist: mix(pose.twist, -s * 7, w * busy), ll: to(pose.ll, leg(s, c)), rl: to(pose.rl, leg(-s, -c)), la: arm(pose.la, -s), ra: arm(pose.ra, s) };
}

// Everything about one body at one moment: named points in the world, bones to draw, and what the hands hold on to.
export function bodyOf({ h, x, y, z, face, pose: own, look = [0, 0], speed = 0, dist = 0, pace }) {
  const pose = stride(own, speed, dist, pace, h), root = mul(RY(face), RX(pose.pitch)), chest = mul(root, mul(RY(pose.twist), mul(RX(pose.lean), RZ(-pose.side))));
  const up = (M, v) => app(M, v), hips = [0, 0, 0], waist = up(root, [0, 0.03 * h, 0]), neck = add(waist, up(chest, [0, 0.275 * h, 0]));
  // The head goes where it looks and undoes most of the body's twist and lean.
  const level = 1 - Math.min(1, Math.abs(pose.pitch) / 60), H = mul(chest, mul(RY(clamp(look[0] - pose.twist * level, -88, 88)), RX(clamp(pose.nod - look[1] - pose.lean * 0.75 * level, -60, 60))));
  const head = add(neck, up(H, [0, 0.105 * h, 0.01 * h])), nose = add(head, up(H, [0, -0.005 * h, 0.085 * h])), brow = up(H, [0, 0, 1]), crown = up(H, [0, 1, 0]);
  const arm = (a, side) => { const s = add(waist, up(chest, [side * 0.108 * h, 0.24 * h, 0])), e = add(s, up(chest, limb(a[0], a[1], side)), 0.158 * h), f = unit(up(chest, limb(a[0] + a[2], a[1] - a[3], side))), w = add(e, f, 0.142 * h), hand = add(w, f, 0.035 * h), g = unit(add(f, cross(f, up(chest, [1, 0, 0])), 1.7)); return { s, e, w, hand, f, g }; };
  const leg = (a, side) => { const s = up(root, [side * 0.055 * h, -0.01 * h, 0]), k = add(s, up(root, limb(a[0], a[1], side)), 0.245 * h), n = add(k, up(root, limb(a[0] - a[2], a[1] * 0.5, side)), 0.235 * h), flat = Math.abs(pose.pitch) > 40 || pose.air ? unit(up(root, limb(a[0] - a[2] + 70, 0, side))) : unit(add(up(RY(face), [side * 0.12, 0, 1]), [0, -clamp(Math.sin(rad(a[2] - a[0])), 0, 0.8), 0])), toe = add(n, flat, 0.095 * h); return { s, k, n, toe }; };
  const L = arm(pose.la, 1), R = arm(pose.ra, -1), l = leg(pose.ll, 1), r = leg(pose.rl, -1);
  // Set down on the floor by whatever is lowest.
  const low = Math.min(...[l, r].flatMap((q) => [q.n[1] - 0.03 * h, q.toe[1] - 0.022 * h, q.k[1] - 0.042 * h]), hips[1] - 0.085 * h, neck[1] - 0.08 * h, head[1] - 0.075 * h, L.hand[1] - 0.02 * h, R.hand[1] - 0.02 * h);
  const to = (v) => [v[0] + x, v[1] - low + y, v[2] + z];
  const bones = [
    [to(hips), to(waist), 0.078, 0.076, 'body'], [to(waist), to(add(waist, up(chest, [0, 0.17 * h, 0]))), 0.074, 0.088, 'body'], [to(add(waist, up(chest, [0.05 * h, 0.215 * h, 0]))), to(add(waist, up(chest, [-0.05 * h, 0.215 * h, 0]))), 0.07, 0.07, 'body'], [to(neck), to(add(neck, up(H, [0, 0.05 * h, 0]))), 0.034, 0.032, 'skin'],
    ...[L, R].flatMap((q) => [[to(q.s), to(q.e), 0.036, 0.031, 'limb'], [to(q.e), to(q.w), 0.03, 0.024, 'limb'], [to(q.w), to(q.hand), 0.027, 0.025, 'skin']]),
    ...[l, r].flatMap((q) => [[to(q.s), to(q.k), 0.056, 0.042, 'limb'], [to(q.k), to(q.n), 0.041, 0.029, 'limb'], [to(q.n), to(q.toe), 0.031, 0.024, 'dark']]),
    [to(add(head, up(H, [0, -0.022 * h, 0.008 * h]))), to(add(head, up(H, [0, 0.014 * h, 0]))), 0.062, 0.072, 'skin'], [to(add(head, up(H, [0, 0.02 * h, -0.016 * h]))), to(add(head, up(H, [0, -0.03 * h, -0.03 * h]))), 0.073, 0.05, 'dark'], [to(add(head, up(H, [0, -0.012 * h, 0.06 * h]))), to(nose), 0.015, 0.01, 'skin'],
    ...[-1, 1].map((s) => [to(add(head, up(H, [s * 0.026 * h, 0.006 * h, 0.061 * h]))), to(add(head, up(H, [s * 0.026 * h, -0.006 * h, 0.063 * h]))), 0.0115, 0.0115, 'eye']),
  ].map(([a, b, ra, rb, tone]) => ({ a, b, ra: ra * h, rb: rb * h, tone }));
  const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
  return { bones, brow, crown, parts: { head: to(head), eyes: to(add(head, brow, 0.06 * h)), chest: to(add(waist, up(chest, [0, 0.2 * h, 0]))), hips: to(hips), hand: to(R.hand), 'left hand': to(L.hand), feet: mid(to(l.n), to(r.n)) }, grip: { right: { at: to(R.hand), dir: R.g }, left: { at: to(L.hand), dir: L.g } }, top: Math.max(to(head)[1] + 0.075 * h) };
}
export const PARTS = ['head', 'eyes', 'chest', 'hips', 'hand', 'left hand', 'feet'];
