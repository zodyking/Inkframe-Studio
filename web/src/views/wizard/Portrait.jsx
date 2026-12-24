// The page that introduces somebody: each panel is one thing the talk settles, and the figure in the middle is only an
// outline until the character is known. The real drawing steps into it.
import { ASPECTS } from '@shared/creator.js';
import { portraitOf } from '../Record.jsx';
import { useStudio } from '../../lib/store.jsx';
import { assetUrl } from '../../lib/api.js';
import { Bust, box, lines, pts, star } from './Page.jsx';

const W = 600, H = 860;
const SHAPE = {
  part: [[24, 24], [576, 24], [576, 118], [24, 150]], look: [[24, 162], [356, 143], [318, 836], [24, 836]],
  want: [[368, 142], [576, 130], [576, 268], [361, 268]], past: [[360, 280], [576, 280], [576, 406], [353, 406]],
  flaw: [[352, 418], [576, 418], [576, 544], [345, 544]], tie: [[344, 556], [576, 556], [576, 690], [337, 690]], way: [[336, 702], [576, 702], [576, 836], [330, 836]],
};
// A standing figure in a long coat.
const HEAD = 'M100 8c-20 0-31 15-31 35 0 7 1 13 3 19-5-3-8 2-6 8 2 5 5 8 9 8 5 12 14 20 25 20s20-8 25-20c4 0 7-3 9-8 2-6-1-11-6-8 2-6 3-12 3-19 0-20-11-35-31-35z';
const HAIR = 'M66 60C54 30 66 4 96 2l12-8-1 9c26 3 36 26 27 57-3-12-8-21-14-27-15 8-34 10-46 7-4 5-7 11-8 20z';
const BODY = 'M88 92v12c-22 5-42 12-47 34L22 250c-2 10 4 16 11 17l9 1 14-70 4 62-20 128h32l6 142-17 14v10h34l5-166 5 166h34v-10l-17-14 6-142h32l-20-128 4-62 14 70 9-1c7-1 13-7 11-17l-19-112c-5-22-25-29-47-34V92z';
const FOLD = 'M88 104l12 26 12-26M100 130v258M60 260l-2 12h84l-2-12';

export default function Portrait({ s, active, front, going }) {
  const { ents } = useStudio(), p = s.sheet, text = `${s.settled.tie || ''} ${p?.relations.map((r) => r.target).join(' ') || ''}`.toLowerCase();
  const tied = Object.values(ents).filter((e) => e.type === 'character' && e.id !== s.made && portraitOf(e) && e.name && text.includes(e.name.split(' ')[0].toLowerCase())).slice(0, 2).map((e) => assetUrl(portraitOf(e)));
  const known = (id) => !!p || !!s.settled[id];
  const ART = {
    part: <><path d={lines(300, 90, 130, 110, 3)} fill="#ffd23f" /></>,
    look: <><path d={lines(176, 420, 170, 90, 6)} fill="#ffd23f" /><rect x="0" y="600" width="370" height="260" fill="url(#cpt)" /></>,
    want: <><path d={lines(490, 214, 46, 60, 8)} fill="#171a1b" /><polygon className="wzp-star" points={star(490, 214, 48, 20, 5)} fill="#ffd23f" stroke="#171a1b" strokeWidth="3" /></>,
    past: <><rect x="340" y="270" width="250" height="150" fill="#171a1b" /><circle cx="500" cy="350" r="44" fill="#f2f4f4" /><path d="M500 300l-10 26 14 14-16 22 12 40" fill="none" stroke="#171a1b" strokeWidth="6" strokeLinejoin="round" /></>,
    flaw: <><rect x="340" y="410" width="250" height="140" fill="url(#cpt)" /><Bust x={436} y={436} k={1.3} fill="#171a1b" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={360 + i * 40} y={i % 2 ? 494 : 500} width="28" height="18" rx="9" fill="none" stroke="#c93d25" strokeWidth="6" transform={`rotate(-8 460 500)`} />)}</>,
    tie: <><rect x="330" y="550" width="260" height="150" fill="#ffd23f" />{!tied.length && <><Bust x={378} y={592} k={1.05} fill="#171a1b" /><Bust x={474} y={592} k={1.05} fill="#fff" stroke="#171a1b" strokeWidth="2.5" /></>}</>,
    way: <><path d={lines(456, 776, 40, 80, 12)} fill="#e0412a" /><path d="M400 822l104-96M512 822l-104-96" stroke="#171a1b" strokeWidth="13" strokeLinecap="round" /><path d="M400 822l104-96M512 822l-104-96" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></>,
  };
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--rx', ((e.clientY - r.top) / r.height - 0.5).toFixed(3)); e.currentTarget.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); };
  const share = ASPECTS.filter((a) => known(a.id)).length / ASPECTS.length, name = p?.name || '';
  return <div className={'wzp cp' + (going ? ' going' : '')} onPointerMove={move} onPointerLeave={(e) => { e.currentTarget.style.setProperty('--rx', 0); e.currentTarget.style.setProperty('--ry', 0); }}>
    <div className="rays" />
    <svg className="wzp-sheet" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${ASPECTS.filter((a) => known(a.id)).length} of ${ASPECTS.length} panels inked`}>
      <defs><pattern id="cpt" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff" /><circle cx="3.5" cy="3.5" r="1.5" fill="#aeb6b7" /></pattern>
        {ASPECTS.map((a) => <clipPath key={a.id} id={`cp-${a.id}`}><polygon points={pts(SHAPE[a.id])} /></clipPath>)}
        <clipPath id="cp-fill"><rect className="cp-rise" x="0" y={-10 + 560 * (1 - share)} width="200" height="600" /></clipPath></defs>
      <rect width={W} height={H} rx="6" fill="#fff" />
      {ASPECTS.map((a, i) => { const on = known(a.id), b = box(SHAPE[a.id]), now = active === a.id, big = a.id === 'part' && name; return <g key={a.id} className={'wzp-p' + (on ? ' known' : '')} style={{ '--i': i }}>
        <title>{s.settled[a.id] || a.label}</title>
        <polygon className="wzp-bed" points={pts(SHAPE[a.id])} />
        <g clipPath={`url(#cp-${a.id})`}><g className="wzp-art" style={{ opacity: on ? 1 : 0 }}>{ART[a.id]}</g>
          {a.id === 'tie' && tied.map((src, n) => <image key={src} className="wzp-img" href={src} x={b.x + (b.width / tied.length) * n - 10} y={b.y + 6} width={b.width / tied.length + 20} height={b.height * 2} preserveAspectRatio="xMidYMin meet" />)}
          {a.id === 'look' && !front && <g transform="translate(18 196) scale(1.62 1.12)" className="cp-body"><g fill="#fff" stroke="#aeb6b7" strokeWidth="2.5" strokeLinejoin="round"><path d={BODY} /><path d={HEAD} /></g><g clipPath="url(#cp-fill)"><path d={BODY} fill="#171a1b" /><path d={FOLD} fill="none" stroke="#fff" strokeWidth="2" /><path d={HEAD} fill="#fff" stroke="#171a1b" strokeWidth="2.5" /><path d={HAIR} fill="#171a1b" /></g></g>}
          {a.id === 'look' && front && <image key={front} className="wzp-img" href={assetUrl(front)} x="22" y="178" width="310" height="650" preserveAspectRatio="xMidYMax meet" />}</g>
        <polygon className="wzp-ink" points={pts(SHAPE[a.id])} pathLength="1" style={{ strokeDashoffset: on ? 0 : 1 }} />
        {now && <polygon className="wzp-now" points={pts(SHAPE[a.id])} pathLength="1" />}
        {big ? <text key={name} className="cp-name" x="300" y="98" textAnchor="middle" textLength={name.length > 15 ? 510 : undefined} lengthAdjust="spacingAndGlyphs">{name}</text>
          : <foreignObject x={b.x + (a.id === 'look' ? 8 : 10)} y={a.id === 'look' ? b.y + b.height - 44 : b.y + 8 + (a.id === 'want' ? 10 : 0)} width={b.width - 20} height="36"><div className={'wzp-l' + (on ? ' on' : '')}><span>{a.label}</span></div></foreignObject>}
      </g>; })}
    </svg>
  </div>;
}
