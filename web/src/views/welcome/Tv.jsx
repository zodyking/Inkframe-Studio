// The narrator's screen, held up close: a cartoon plays on it, or a sign-in page opens on it. In the Windows app the
// page itself is drawn by the shell (desktop/browser_windows.go) right over the empty part; this is the frame around it.
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, LockKeyhole, RotateCcw, X } from 'lucide-react';
import Cartoon from './Cartoons.jsx';

const shell = window.inkBrowser;
export const inside = !!shell;
const tell = (what, r) => shell?.(what, ...(r || [0, 0, 0, 0])).catch(() => {});
tell('close'); // the page was loaded again while something was open

// The narrator's head on top of it, talking.
function Head({ guide }) {
  const mouth = useRef(), g = useRef(guide); g.current = guide;
  useEffect(() => {
    let f, talk = 0;
    const frame = () => { f = requestAnimationFrame(frame); talk += ((g.current.key ? g.current.level() : 0) - talk) * 0.5; const o = 5 + talk * 30, w = 20 + talk * 5; mouth.current?.setAttribute('d', `M${-w} 0C${-w * 0.6} ${o + 5} ${w * 0.6} ${o + 5} ${w} 0C${w * 0.5} 4 ${-w * 0.5} 4 ${-w} 0Z`); };
    f = requestAnimationFrame(frame); return () => cancelAnimationFrame(f);
  }, []);
  return <svg className="wl-head" viewBox="0 0 220 170" aria-hidden="true"><path d="M92 130h36l10 36H82z" fill="#566061" stroke="#171a1b" strokeWidth="6" strokeLinejoin="round" /><rect x="14" y="8" width="192" height="132" rx="20" fill="#f2f4f4" stroke="#171a1b" strokeWidth="6" /><rect className="wl-head-s" x="28" y="22" width="164" height="104" rx="10" />
    {[80, 140].map((x) => <g key={x} className="wl-head-e" style={{ transformOrigin: `${x}px 62px` }}><ellipse cx={x} cy="62" rx="15" ry="21" fill="#fff" /><ellipse className="wl-head-p" cx={x} cy="66" rx="7" ry="10" fill="#171a1b" /></g>)}<path ref={mouth} transform="translate(110 96)" fill="#fff" stroke="#fff" strokeWidth="4" strokeLinejoin="round" /></svg>;
}

// show: the cartoon to play, children: something to choose instead. page: a sign-in page is open, url: where it is now.
export default function Tv({ guide, show, page, url, stuck, onOut, onClose, children }) {
  const hole = useRef();
  useEffect(() => {
    if (!page || !inside) return;
    const put = () => { const r = hole.current?.getBoundingClientRect(), k = devicePixelRatio; if (r) tell('place', [r.left * k, r.top * k, r.width * k, r.height * k].map(Math.round)); };
    const t = setTimeout(put, 750), o = new ResizeObserver(() => { if (ready) put(); }); let ready = false; const u = setTimeout(() => { ready = true; }, 740); // once the screen has come close
    o.observe(hole.current); addEventListener('resize', put);
    return () => { clearTimeout(t); clearTimeout(u); o.disconnect(); removeEventListener('resize', put); tell('close'); };
  }, [page]);
  const host = url ? new URL(url).hostname : '';
  return <section className={'wl-tv' + (page ? ' is-page' : '')}>
    <Head guide={guide} />
    <div className="wl-tv-s">
      {page && <div className="wl-url"><LockKeyhole size={15} /><b>{host}</b>
        <button className="btn sm ghost" onClick={() => tell('start')}><RotateCcw size={15} />Start over</button>
        <button className={'btn sm' + (stuck ? ' pri wl-go' : '')} onClick={onOut}><ExternalLink size={15} />Open in my browser</button>
        <button className="btn sm ghost" aria-label="Close" title="Close" onClick={onClose}><X size={17} /></button></div>}
      {page ? <div ref={hole} className="wl-hole"><i /><i /><i /></div> : children || <Cartoon key={show} id={show} />}
      {!page && !children && <div className="wl-glass" />}
    </div>
  </section>;
}
