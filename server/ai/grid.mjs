// Cuts a 2x2 picture grid into its four pictures. Finds the real gutters instead of assuming the middle,
// and refuses a picture that has no clear grid.
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export function decode({ buf, mime }) {
  if (buf[0] === 0x89) return PNG.sync.read(buf);
  if (buf[0] === 0xff && buf[1] === 0xd8) return jpeg.decode(buf, { maxMemoryUsageInMB: 1024, useTArray: true });
  throw Object.assign(new Error(`Can't cut a ${mime} picture`), { code: 'grid' });
}

// Middle gutter along one axis: a run of near-white lines close to the center, else one strong straight edge.
function gutter(lines, n) {
  const lo = Math.round(n * 0.42), hi = Math.round(n * 0.58), mid = n / 2;
  let best = null;
  for (let i = lo; i <= hi; i++) {
    if (lines.white[i] < 0.96) continue;
    let j = i; while (j + 1 < n && lines.white[j + 1] >= 0.96) j++;
    // A wide white band is a bright scene, not a gutter.
    if (j - i < n * 0.06) { const d = Math.abs((i + j) / 2 - mid); if (!best || d < best.d) best = { d, a: i, b: j + 1 }; }
    i = j;
  }
  if (best) return best;
  const mean = lines.step.reduce((a, x) => a + x, 0) / n;
  let at = -1;
  for (let i = Math.round(n * 0.49); i <= Math.round(n * 0.51); i++) if (at < 0 || lines.step[i] > lines.step[at]) at = i;
  return at > 0 && lines.step[at] > Math.max(18, mean * 4) ? { a: at, b: at } : null;
}

function scan({ data, width, height }, vertical) {
  const n = vertical ? width : height, m = vertical ? height : width;
  const white = new Float32Array(n), step = new Float32Array(n), skip = Math.max(1, Math.floor(m / 400));
  for (let i = 0; i < n; i++) {
    let w = 0, s = 0, c = 0;
    for (let j = 0; j < m; j += skip) {
      const p = (vertical ? j * width + i : i * width + j) * 4, q = i ? p - (vertical ? 4 : width * 4) : p;
      if (data[p] > 232 && data[p + 1] > 232 && data[p + 2] > 232) w++;
      s += Math.abs(data[p] - data[q]) + Math.abs(data[p + 1] - data[q + 1]) + Math.abs(data[p + 2] - data[q + 2]);
      c++;
    }
    white[i] = w / c; step[i] = s / c / 3;
  }
  return { white, step };
}

function crop(img, x0, y0, x1, y1, ratio) {
  let w = x1 - x0, h = y1 - y0;
  if (w / h > ratio) { const k = Math.round(h * ratio); x0 += (w - k) >> 1; w = k; } else { const k = Math.round(w / ratio); y0 += (h - k) >> 1; h = k; }
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) { const s = ((y0 + y) * img.width + x0) * 4; out.data.set(img.data.subarray(s, s + w * 4), y * w * 4); }
  return PNG.sync.write(out);
}

export function cutGrid(file, aspect = '16:9') {
  const img = decode(file), { width: W, height: H } = img;
  const cols = scan(img, true), rows = scan(img, false);
  const v = gutter(cols, W), h = gutter(rows, H);
  if (!v || !h) throw Object.assign(new Error('The shots came back without a clear grid.'), { code: 'grid' });
  // Trim a white frame around the whole sheet, up to 5% a side.
  const edge = (white, n) => { let a = 0, b = n; const max = n * 0.05; while (a < max && white[a] >= 0.96) a++; while (n - b < max && white[b - 1] >= 0.96) b--; return [a, b]; };
  const [l, r] = edge(cols.white, W), [t, b] = edge(rows.white, H);
  // A hair inside each cell, so soft gutter edges don't show.
  const pad = Math.max(1, Math.round(Math.min(W, H) * 0.002));
  const [rw, rh] = aspect.split(':').map(Number), ratio = rw / rh;
  const X = [[l + pad, v.a - pad], [v.b + pad, r - pad]], Y = [[t + pad, h.a - pad], [h.b + pad, b - pad]];
  return Y.flatMap(([y0, y1]) => X.map(([x0, x1]) => crop(img, x0, y0, x1, y1, ratio)));
}

// A reference picture at a size video models need: big PNGs go out as JPEGs of at most 1280 pixels, so a request with a dozen of them still gets through.
export function lighter(x) {
  if (x.b64.length < 1.2e6) return x;
  let img; try { img = decode({ buf: Buffer.from(x.b64, 'base64'), mime: x.mime }); } catch { return x; }
  const by = Math.max(1, Math.ceil(Math.max(img.width, img.height) / 1280)), w = Math.floor(img.width / by), h = Math.floor(img.height / by), data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let px = 0; px < w; px++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) { const p = ((y * by + j) * img.width + px * by + i) * 4, a = img.data[p + 3] / 255; r += img.data[p] * a + 255 * (1 - a); g += img.data[p + 1] * a + 255 * (1 - a); b += img.data[p + 2] * a + 255 * (1 - a); }
    const n = by * by, o = (y * w + px) * 4; data[o] = r / n; data[o + 1] = g / n; data[o + 2] = b / n; data[o + 3] = 255;
  }
  return { ...x, mime: 'image/jpeg', b64: jpeg.encode({ data, width: w, height: h }, 88).data.toString('base64') };
}
