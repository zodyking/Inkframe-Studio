// The whole app over the whole screen. The Windows app removes its own frame (inkWindow, from
// desktop/screen_windows.go); in a browser the page asks the browser.
import { useSyncExternalStore } from 'react';

const root = document.documentElement, native = window.inkWindow;
let full = false, borrowed = false;
const subs = new Set();
const put = (v) => { if (v !== full) { full = v; subs.forEach((f) => f()); } };
const ask = (what) => native(what).then(put).catch(() => {});

export const inApp = !!native;
export const useFull = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => full);
export const setFull = (on) => (native ? ask(on ? 'full' : 'window') : (on ? root.requestFullscreen() : document.exitFullscreen()).catch(() => {}));
export const toggleFull = () => setFull(!full);
export const minimize = () => ask('minimize');
export const closeApp = () => ask('close');

if (native) {
  ask('state');
  window.screen.addEventListener?.('change', () => ask('fit'));
}
document.addEventListener('fullscreenchange', () => {
  const el = document.fullscreenElement;
  if (!native) return put(el === root);
  // A player or reader that asks for the screen gets all of it, and the window goes back after.
  if (el && !full) { borrowed = true; native('borrow').catch(() => {}); } else if (!el && borrowed) { borrowed = false; native('return').catch(() => {}); }
});
