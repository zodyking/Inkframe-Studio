// The page that introduces somebody: each panel is one thing the talk settles, and the figure in the middle is only an
// outline until the character is known. The real drawing steps into it.
import { ASPECTS, WANTS } from '@shared/creator.js';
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
// Somebody standing with their back to the light: hair in the wind, long open coat, nothing given away.
const HAIR = 'M100 6c12-7 27-5 35 4 9-2 17 2 21 9-7-1-12 1-15 5 6 9 7 20 4 31l12 7c-6 3-11 3-16 1-3 8-8 14-14 18l-1 13H93l-1-14c-9-6-15-16-16-28-5-1-9-4-12-9 5 1 9 0 12-3-1-15 7-29 24-34z';
const COAT = 'M92 86c-20 6-38 12-43 30-6 24-11 55-15 86-3 18-9 34-8 50 0 9 4 14 9 14 6-1 9-7 11-16 7-26 12-52 16-78l4 46c-3 50-13 104-28 150 11 5 23 7 35 6l7-40 6 126-14 16c-2 4 0 7 4 7h27l7-150 7 150h27c4 0 6-3 4-7l-14-16 6-126 9 42c14 1 28-3 40-11-18-46-30-98-34-148l5-45c4 26 9 52 16 78 2 9 5 15 11 16 5 0 9-5 9-14 1-16-5-32-8-50-4-31-9-62-15-86-5-18-23-24-43-30l-11 14z';
const FOLD = 'M92 88l20 30 20-30M112 118l-8 62-14 140M112 118l9 62 15 138M78 190h70';

export default function Portrait({ s, active, front, going }) {
  const { ents } = useStudio(), p = s.sheet, text = `${s.settled.tie || ''} ${p?.relations.map((r) => r.target).join(' ') || ''}`.toLowerCase();
  const tied = Object.values(ents).filter((e) => e.type === 'character' && e.id !== s.made && portraitOf(e) && e.name && text.includes(e.name.split(' ')[0].toLowerCase())).slice(0, 2).map((e) => assetUrl(portraitOf(e)));
  const told = (id) => WANTS.filter((n) => n.topic === id && s.settled[n.id]), known = (id) => !!p || told(id).length > 0;
  const ART = {
    part: <><path d={lines(300, 90, 130, 110, 3)} fill="#ffd23f" /></>,
    look: <><path d={lines(176, 420, 170, 90, 6)} fill="#ffd23f" /><rect x="0" y="600" width="370" height="260" fill="url(#cpt)" /></>,
    want: <><path d={lines(470, 186, 46, 60, 8)} fill="#171a1b" /><polygon className="wzp-star" points={star(470, 186, 44, 19, 5)} fill="#ffd23f" stroke="#171a1b" strokeWidth="3" /></>,
    past: <><rect x="340" y="270" width="250" height="150" fill="#171a1b" /><circle cx="468" cy="326" r="40" fill="#f2f4f4" /><path d="M468 280l-10 24 14 13-16 20 12 36" fill="none" stroke="#171a1b" strokeWidth="6" strokeLinejoin="round" /></>,
    flaw: <><rect x="340" y="410" width="250" height="140" fill="url(#cpt)" /><Bust x={400} y={424} k={1.3} fill="#171a1b" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={360 + i * 40} y={i % 2 ? 474 : 480} width="28" height="18" rx="9" fill="none" stroke="#c93d25" strokeWidth="6" transform={`rotate(-8 460 500)`} />)}</>,
    tie: <><rect x="330" y="550" width="260" height="150" fill="#ffd23f" />{!tied.length && <><Bust x={378} y={562} k={1.05} fill="#171a1b" /><Bust x={474} y={562} k={1.05} fill="#fff" stroke="#171a1b" strokeWidth="2.5" /></>}</>,
    way: <><path d={lines(456, 752, 40, 80, 12)} fill="#e0412a" /><path d="M404 796l104-84M508 796l-104-84" stroke="#171a1b" strokeWidth="13" strokeLinecap="round" /><path d="M404 796l104-84M508 796l-104-84" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></>,
  };
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--rx', ((e.clientY - r.top) / r.height - 0.5).toFixed(3)); e.currentTarget.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); };
  const share = ASPECTS.filter((a) => known(a.id)).length / ASPECTS.length, name = p?.name || '';
  return <div className={'wzp cp' + (going ? ' going' : '')} onPointerMove={move} onPointerLeave={(e) => { e.currentTarget.style.setProperty('--rx', 0); e.currentTarget.style.setProperty('--ry', 0); }}>
    <div className="rays" />
    <svg className="wzp-sheet" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${ASPECTS.filter((a) => known(a.id)).length} of ${ASPECTS.length} panels inked`}>
      <defs><pattern id="cpt" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff" /><circle cx="3.5" cy="3.5" r="1.5" fill="#aeb6b7" /></pattern>
        {ASPECTS.map((a) => <clipPath key={a.id} id={`cp-${a.id}`}><polygon points={pts(SHAPE[a.id])} /></clipPath>)}
        <clipPath id="cp-fill"><rect className="cp-rise" x="0" y={-10 + 560 * (1 - share)} width="240" height="600" /></clipPath></defs>
      <rect width={W} height={H} rx="6" fill="#fff" />
      {ASPECTS.map((a, i) => { const on = known(a.id), b = box(SHAPE[a.id]), now = active === a.id, big = a.id === 'part' && name; return <g key={a.id} className={'wzp-p' + (on ? ' known' : '')} style={{ '--i': i }}>
        <title>{told(a.id).map((n) => s.settled[n.id]).join(' ') || a.label}</title>
        <polygon className="wzp-bed" points={pts(SHAPE[a.id])} />
        <g clipPath={`url(#cp-${a.id})`}><g className="wzp-art" style={{ opacity: on ? 1 : 0 }}>{ART[a.id]}</g>
          {a.id === 'tie' && tied.map((src, n) => <image key={src} className="wzp-img" href={src} x={b.x + (b.width / tied.length) * n - 10} y={b.y + 6} width={b.width / tied.length + 20} height={b.height * 2.4} preserveAspectRatio="xMidYMin meet" />)}
          {a.id === 'look' && !front && <g transform="translate(34 178) scale(1.24 1.27)"><g className="cp-body"><path d={`${HAIR}${COAT}`} fill="#fff" stroke="#aeb6b7" strokeWidth="2.5" strokeLinejoin="round" /><g clipPath="url(#cp-fill)"><path d={COAT} fill="#171a1b" /><path d={HAIR} fill="#171a1b" /><path d={FOLD} fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" /></g></g></g>}
          {a.id === 'look' && front && <image key={front} className="wzp-img" href={assetUrl(front)} x="22" y="178" width="310" height="650" preserveAspectRatio="xMidYMax meet" />}</g>
        <polygon className="wzp-ink" points={pts(SHAPE[a.id])} pathLength="1" style={{ strokeDashoffset: on ? 0 : 1 }} />
        {now && <polygon className="wzp-now" points={pts(SHAPE[a.id])} pathLength="1" />}
        {big ? <text key={name} className="cp-name" x="300" y="98" textAnchor="middle" textLength={name.length > 15 ? 510 : undefined} lengthAdjust="spacingAndGlyphs">{name}</text>
          : <foreignObject x={b.x + (a.id === 'look' ? 8 : 10)} y={a.id === 'part' ? b.y + 8 : b.y + b.height - 44} width={b.width - 20} height="36"><div className={'wzp-l' + (on ? ' on' : '')}><span>{a.label}</span></div></foreignObject>}
      </g>; })}
    </svg>
  </div>;
}
