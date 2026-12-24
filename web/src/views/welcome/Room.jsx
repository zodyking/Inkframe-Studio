// The workspace, printed in flat ink colors. Drawn twice: unlit and gray, then in full color over it.
import { memo } from 'react';

const BOOKS = [['#1f66cc', 84, 30], ['#ffffff', 92, 26], ['#e0412a', 78, 34], ['#171a1b', 90, 24], ['#ffd23f', 84, 30], ['#187f49', 72, 28], ['#ffffff', 90, 36], ['#e0412a', 86, 24], ['#1f66cc', 76, 32]];
export const STROKE = 'M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z';
export const SOCKET = { brain: [1010, 768], hands: [1350, 768] };

function Room({ id }) {
  let x = 1052;
  return <svg className="wl-room" viewBox="0 0 1600 900" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <defs>
      <pattern id={`${id}-dots`} width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="8" cy="8" r="4" fill="#f29e38" /></pattern>
      <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stopColor="#000" /><stop offset="1" stopColor="#fff" /></linearGradient>
      <mask id={`${id}-low`}><rect width="1600" height="840" fill={`url(#${id}-fade)`} /></mask>
    </defs>
    <rect width="1600" height="900" fill="#ffd23f" />
    <rect width="1600" height="840" fill={`url(#${id}-dots)`} mask={`url(#${id}-low)`} />
    <path d="M0 838h1600v62H0z" fill="#b92f1b" /><path d="M0 838h1600" stroke="#171a1b" strokeWidth="7" />
    <g stroke="#171a1b" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round">
      {/* a page pinned to the wall */}
      <g transform="rotate(-4 770 220)"><rect x="700" y="112" width="146" height="206" fill="#fff" /><path d="M714 126h118v66l-118 20zM714 226l54-9v87h-54zM782 215l50-8v95h-50z" fill="#fff" strokeWidth="4" /><path d="M714 212l60-86h34l-70 82z" fill="#171a1b" stroke="none" /><circle cx="808" cy="250" r="14" fill="#e0412a" strokeWidth="4" /><path d="M722 300l20-46 18 46z" fill="#171a1b" stroke="none" /></g>
      {/* the poster */}
      <g transform="rotate(3 1512 214)"><rect x="1444" y="104" width="136" height="214" fill="#1f66cc" /><circle cx="1512" cy="196" r="44" fill="#ffd23f" strokeWidth="4" /><path d="M1450 312l40-78 24 34 20-24 40 68z" fill="#fff" strokeWidth="4" /></g>
      {/* shelf */}
      {BOOKS.map(([c, h, w], i) => { const at = x; x += w + 3; return <g key={i}><rect x={at} y={208 - h} width={w} height={h} fill={c} strokeWidth="5" /><path d={`M${at + 8} ${222 - h}h${w - 16}`} stroke={c === '#171a1b' ? '#fff' : '#171a1b'} strokeWidth="4" /></g>; })}
      <path d="M1030 210h330v16h-330z" fill="#fff" /><path d="M1070 228v22M1320 228v22" />
      {/* desk */}
      <path d="M744 640h832v30H744z" fill="#fff" /><path d="M768 670h784v176H768z" fill="#e0412a" />
      <path d="M786 688h748v140H786z" fill="#ff6d52" strokeWidth="4" />
      {Object.entries(SOCKET).map(([k, [cx, cy]]) => <g key={k}><rect x={cx - 74} y={cy - 64} width="148" height="122" rx="22" fill="#fff" /><rect x={cx - 25} y={cy - 26} width="13" height="42" rx="6" fill="#171a1b" stroke="none" /><rect x={cx + 12} y={cy - 26} width="13" height="42" rx="6" fill="#171a1b" stroke="none" /></g>)}
      {/* monitor */}
      <path d="M1128 602h104l16 38h-136z" fill="#566061" /><rect x="958" y="298" width="444" height="306" rx="30" fill="#f2f4f4" /><rect x="982" y="322" width="396" height="258" rx="16" fill="#171a1b" />
      {/* ink, brushes and paper */}
      <g><path d="M1300 640v-34h-10v-14h50v14h-10v34z" transform="translate(140 0)" fill="#171a1b" /><path d="M1454 592l8-66M1466 592l18-60" stroke="#8a5a2b" strokeWidth="8" /><path d="M1454 592l8-66M1466 592l18-60" strokeWidth="2" /></g>
      <path d="M896 640l12-12h40l-8 12z" fill="#fff" strokeWidth="4" />
      {/* bin */}
      <path d="M646 784h108l-14 96h-80z" fill="#aeb6b7" /><path d="M672 800l6 64M700 800v64M728 800l-6 64" strokeWidth="4" /><path d="M638 784h124" strokeWidth="9" />
    </g>
  </svg>;
}
export default memo(Room);
