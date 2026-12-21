// Small helpers for reading media files: length, and a still for clips that have no art.
import { useEffect, useState } from 'react';
import { assetUrl } from './api.js';

// Length in seconds of an audio or video asset, or null. Recordings without a length in the header are measured by seeking.
export function probe(id, kind = 'video') {
  return new Promise((ok) => {
    const v = document.createElement(kind); v.preload = 'metadata'; v.muted = true;
    const end = (d) => { clearTimeout(tm); v.onloadedmetadata = v.ondurationchange = v.onerror = null; v.removeAttribute('src'); v.load(); ok(Number.isFinite(d) && d > 0 ? d : null); };
    const tm = setTimeout(() => end(null), 15000);
    v.onerror = () => end(null);
    v.onloadedmetadata = () => { if (Number.isFinite(v.duration)) end(v.duration); else { v.ondurationchange = () => { if (Number.isFinite(v.duration)) end(v.duration); }; v.currentTime = 1e7; } };
    v.src = assetUrl(id);
  });
}

const posters = new Map();
let chain = Promise.resolve(); // one at a time: browsers cap open videos
function poster(id, at) {
  const key = `${id}@${at}`;
  if (!posters.has(key)) posters.set(key, chain = chain.then(() => new Promise((ok) => {
    const v = document.createElement('video'); v.preload = 'auto'; v.muted = true;
    const end = (url) => { clearTimeout(tm); v.onloadeddata = v.onseeked = v.onerror = null; v.removeAttribute('src'); v.load(); ok(url); };
    const tm = setTimeout(() => end(null), 10000);
    const grab = () => { const c = document.createElement('canvas'), w = 240; c.width = w; c.height = Math.round((w * v.videoHeight) / v.videoWidth) || 135; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); end(c.toDataURL('image/jpeg', 0.75)); };
    v.onerror = () => end(null);
    v.onloadeddata = () => { if (at < 0.05) return grab(); v.onseeked = grab; v.currentTime = Math.min(at, (v.duration || at) - 0.05); };
    v.src = assetUrl(id);
  })));
  return posters.get(key);
}
export function usePoster(id, at = 0) {
  const [src, set] = useState(null), sec = Math.round(+at || 0);
  useEffect(() => { set(null); if (!id) return; let on = true; poster(id, sec).then((u) => on && set(u)); return () => { on = false; }; }, [id, sec]);
  return src;
}
