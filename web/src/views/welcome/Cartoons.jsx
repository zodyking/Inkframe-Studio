// The cartoons on the narrator's screen, one for each thing worth explaining: 800 x 500, flat ink colors, CSS motion.
import suzu from '../../../../server/sample/bell/suzu-front.webp';
import ritsu from '../../../../server/sample/bell/ritsu-front.webp';

const INK = '#171a1b', RED = '#e0412a', BLUE = '#1f66cc', SUN = '#ffd23f', GREEN = '#187f49', ORANGE = '#f29e38';
const Suzu = (p) => <image href={suzu} width="290" height="1065" {...p} />;
const Ritsu = (p) => <image href={ritsu} width="358" height="1063" {...p} />;
const Rays = ({ x = 400, y = 250, fill }) => <g className="wl-c-spin" style={{ transformOrigin: `${x}px ${y}px` }}>{Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${x} ${y}L${x - 74} ${y - 700}h148z`} fill={fill} transform={`rotate(${i * 30} ${x} ${y})`} />)}</g>;
const later = (s, more) => ({ animationDelay: `${s}s`, ...more });
const Label = (p) => <text fontFamily="var(--display)" fontWeight="800" fill={INK} textAnchor="middle" stroke="none" {...p} />;

// A film leader counts down to the title.
const What = () => <><rect width="800" height="500" fill="#f7efd8" />
  <circle className="wl-c-sweep" cx="400" cy="250" r="260" fill="none" stroke="#171a1b24" strokeWidth="520" />
  <path d="M0 250h800M400 0v500" strokeWidth="4" /><circle cx="400" cy="250" r="190" fill="none" /><circle cx="400" cy="250" r="162" fill="none" strokeWidth="4" />
  {[3, 2, 1].map((n, i) => <Label key={n} className="wl-c-count" style={later(i * 0.8)} x="400" y="338" fontSize="250">{n}</Label>)}
  <g className="wl-c-cut" style={later(2.4)}><rect width="800" height="500" fill={RED} stroke="none" /><g stroke="none"><Rays fill="#ff6d52" /></g>
    <g className="wl-c-slam" style={later(2.5)}><path d="M120 150l560-34 26 230-580 34z" fill={SUN} strokeWidth="9" /><g transform="rotate(-3 400 250)"><Label x="410" y="244" fontSize="86">HOW IT</Label><Label x="410" y="330" fontSize="104">WORKS</Label></g></g></g></>;

// The studio is a laptop with a roof on it, and everything made flies in and stays.
const App = () => <><rect width="800" height="500" fill="#82b1ff" /><g stroke="none"><Rays fill="#9cc2ff" y={330} /></g><path d="M0 420h800v80H0z" fill={GREEN} />
  <g className="wl-c-lid" style={{ transformOrigin: '400px 400px' }}><rect x="190" y="150" width="420" height="256" rx="18" fill="#f2f4f4" /><rect x="208" y="168" width="384" height="222" rx="8" fill={SUN} />
    <clipPath id="wl-lap"><rect x="211" y="171" width="378" height="216" rx="6" /></clipPath><g clipPath="url(#wl-lap)" stroke="none"><g className="wl-c-rise" style={later(1.3)}><Ritsu x="410" y="196" width="150" height="310" /></g><g className="wl-c-rise" style={later(1)}><Suzu x="250" y="190" width="150" height="330" /></g>
      <g className="wl-c-rise" style={later(1.6)} stroke={INK} strokeWidth="5"><rect x="352" y="318" width="104" height="66" fill={INK} /><path className="wl-c-clap" d="M352 316l4-20h102l-2 20z" fill="#fff" /><path d="M372 316l10-20M398 316l10-20M424 316l10-20" /></g></g></g>
  <path d="M150 404h500l34 30H116z" fill="#cdd2d2" />
  <g className="wl-c-drop" style={later(2.3)}><path d="M150 156L400 34l250 122z" fill={RED} /><path d="M520 92V44h44v70" fill="#fff" /><rect x="318" y="92" width="164" height="46" rx="6" fill="#fff" strokeWidth="5" /><Label x="400" y="126" fontSize="32">STUDIO</Label></g>
  {[[-70, 120, '#fff'], [860, 90, SUN], [-70, 330, '#fff'], [860, 300, '#fff']].map(([x, y, c], i) => <g key={i} className="wl-c-home" style={later(3.1 + i * 0.35, { '--x': `${x - 400}px`, '--y': `${y - 280}px` })}><path d="M372 244h56v74h-56z" fill={c} strokeWidth="5" /><path d="M382 262h36M382 278h36M382 294h22" strokeWidth="4" /></g>)}</>;

// The talent works far away, at the other end of a long cable.
const LIT = Array.from({ length: 24 }, (_, i) => [510 + (i % 4) * 30, 126 + Math.floor(i / 4) * 40, i]);
const Ai = () => <><rect width="800" height="500" fill="#0b2a57" /><g fill="#fff" stroke="none">{[[70, 70], [190, 40], [300, 110], [420, 50], [130, 170], [250, 200], [720, 60], [760, 150]].map(([x, y], i) => <circle key={i} className="wl-c-blink" style={later(i * 0.3)} cx={x} cy={y} r="4" />)}</g><circle cx="110" cy="100" r="42" fill={SUN} />
  <path d="M430 420q160-80 370-30v110H430z" fill={BLUE} /><path d="M0 420q240-46 460 14l340 6v60H0z" fill={GREEN} />
  <g className="wl-c-grow" style={later(0.5, { transformOrigin: '560px 410px' })}><path d="M660 410V170h100v240z" fill="#566061" /><path d="M490 410V96h136v314z" fill="#aeb6b7" /><g stroke="none">{LIT.map(([x, y, i]) => <rect key={i} className="wl-c-blink" style={later((i * 0.37) % 1.6)} x={x} y={y} width="18" height="20" fill={[SUN, '#fff', '#55c98a'][i % 3]} />)}{[200, 240, 280, 320].map((y, i) => <rect key={y} className="wl-c-blink" style={later(i * 0.3)} x="680" y={y} width="60" height="14" fill="#82b1ff" />)}</g>
    <g className="wl-c-sway" style={{ transformOrigin: '558px 96px' }}><path d="M558 96V74" /><rect x="506" y="14" width="104" height="62" rx="10" fill={RED} /><Label x="558" y="60" fontSize="42" fill="#fff">A.I.</Label></g></g>
  <g><rect x="60" y="346" width="120" height="76" rx="8" fill="#f2f4f4" /><rect x="70" y="356" width="100" height="56" rx="4" fill={SUN} strokeWidth="4" /><path d="M50 348l70-44 70 44z" fill={RED} /><path d="M42 424h156l10 14H32z" fill="#cdd2d2" /></g>
  <path className="wl-c-draw" pathLength="1" style={later(1.4)} d="M200 420C300 480 330 330 400 372S460 430 500 392" fill="none" stroke="#fff" strokeWidth="9" />
  {[0, 1].map((i) => <g key={i} opacity="0"><animateMotion path={i ? 'M500 392C460 430 460 430 400 372S300 480 200 420' : 'M200 420C300 480 330 330 400 372S460 430 500 392'} begin={`${2.3 + i * 1.3}s`} dur="2.6s" keyPoints="0;1;1" keyTimes="0;.45;1" calcMode="linear" repeatCount="indefinite" /><animate attributeName="opacity" begin={`${2.3 + i * 1.3}s`} dur="2.6s" values="1;0" keyTimes="0;.46" calcMode="discrete" repeatCount="indefinite" />
    <rect x="-24" y="-17" width="48" height="34" rx="4" fill={i ? SUN : '#fff'} strokeWidth="5" /><path d={i ? 'M-18 12l12-16 9 9 7-7 8 14z' : 'M-22-14L0 4 22-14'} fill={i ? RED : 'none'} strokeWidth="4" /></g>)}</>;

// Somebody types, and something that has read every book answers.
const Gpt = () => <><rect width="800" height="500" fill={SUN} /><g stroke="none"><Rays fill="#ffdf73" x={620} y={300} /></g><path d="M0 440h800v60H0z" fill={ORANGE} />
  {[[RED, 178], ['#fff', 160], [BLUE, 190], [GREEN, 150]].map(([c, w], i) => <g key={i} className="wl-c-drop" style={later(0.2 + i * 0.16)}><rect x={620 - w / 2} y={410 - i * 34} width={w} height="32" rx="5" fill={c} /><path d={`M${634 - w / 2} ${410 - i * 34}v32`} strokeWidth="4" /></g>)}
  <g className="wl-c-drop" style={later(1)}><g className="wl-c-bob"><rect x="540" y="176" width="160" height="128" rx="34" fill="#fff" /><path d="M620 176v-32" /><circle cx="620" cy="134" r="13" fill={RED} /><circle cx="588" cy="236" r="26" fill="#82b1ff" /><circle cx="652" cy="236" r="26" fill="#82b1ff" /><path d="M614 236h12" /><circle cx="590" cy="238" r="8" fill={INK} /><circle cx="650" cy="238" r="8" fill={INK} /><path d="M602 280q18 14 36 0" fill="none" /></g></g>
  <g className="wl-c-pop" style={later(1.5, { transformOrigin: '70px 170px' })}><path d="M60 60h380a22 22 0 0 1 22 22v64a22 22 0 0 1-22 22H110l-44 34 4-34H60a22 22 0 0 1-22-22V82a22 22 0 0 1 22-22z" fill="#fff" /><Label x="250" y="124" fontSize="27">A story about a ninja chef?</Label></g>
  <g className="wl-c-pop" style={later(3, { transformOrigin: '500px 270px' })}><path d="M80 230h370a22 22 0 0 1 22 22l44 14-44 24v70a22 22 0 0 1-22 22H80a22 22 0 0 1-22-22V252a22 22 0 0 1 22-22z" fill={BLUE} /><g stroke="none">
    <Label x="84" y="286" fontSize="34" fill={SUN} textAnchor="start">Chapter one.</Label><g className="wl-c-type" style={later(3.7)}><Label x="84" y="340" fontSize="34" fill="#fff" textAnchor="start">The soup was a trap.</Label></g></g></g></>;

// Ideas become scripts, and everybody's grudges are kept in order.
const Face = ({ x, y, who, fill }) => <g><circle cx={x} cy={y} r="74" fill={fill} /><clipPath id={`wl-h-${who}`}><circle cx={x} cy={y} r="70" /></clipPath><g clipPath={`url(#wl-h-${who})`}>{who === 'k' ? <Suzu x={x - 168} y={y - 82} width="330" height="729" /> : <Ritsu x={x - 146} y={y - 72} width="290" height="600" />}</g><circle cx={x} cy={y} r="74" fill="none" /></g>;
const GptUse = () => <><rect width="800" height="500" fill={RED} /><g stroke="none"><Rays fill="#ea5a44" x={180} y={250} /></g>
  {[-9, 5].map((r, i) => <rect key={r} className="wl-c-drop" style={later(i * 0.2)} x="74" y="104" width="230" height="310" fill="#fff" transform={`rotate(${r} 190 260)`} />)}
  <g className="wl-c-drop" style={later(0.4)}><rect x="74" y="104" width="230" height="310" fill="#fff" /><Label x="189" y="150" fontSize="28">EPISODE 1</Label>{[180, 208, 236, 276, 304, 332, 372].map((y, i) => <path key={y} className="wl-c-draw" pathLength="1" style={later(1 + i * 0.32, { animationDuration: '.35s' })} d={`M${i % 3 ? 98 : 134} ${y}h${[108, 176, 150, 110, 180, 130, 90][i]}`} strokeWidth="7" />)}</g>
  <g className="wl-c-quill"><path d="M0 0l16-54 60-78q26 20 14 50L40-14z" fill={SUN} /><path d="M0 0l60-90" strokeWidth="4" /></g>
  <g className="wl-c-pop" style={later(2.2, { transformOrigin: '470px 180px' })}><Face x={470} y={170} who="k" fill={SUN} /></g><g className="wl-c-pop" style={later(2.6, { transformOrigin: '680px 330px' })}><Face x={684} y={336} who="g" fill="#82b1ff" /></g>
  <path className="wl-c-draw" pathLength="1" style={later(3)} d="M534 214l92 74" stroke="#fff" strokeWidth="9" />
  <g className="wl-c-angry" style={later(3.5)}><path d="M598 184l-26 50h26l-18 50 58-66h-28l22-34z" fill={SUN} transform="translate(-14 14)" /></g></>;

// One phone line, a whole crowd at the other end.
const CROWD = Array.from({ length: 12 }, (_, i) => [380 + (i % 4) * 112, 100 + Math.floor(i / 4) * 140, [SUN, '#ff6d52', '#82b1ff', '#55c98a', '#fff', ORANGE][(i * 5) % 6], i]);
const Or = () => <><rect width="800" height="500" fill={BLUE} /><g fill="#2b74dc" stroke="none">{Array.from({ length: 60 }, (_, i) => <circle key={i} cx={(i % 10) * 84 + (Math.floor(i / 10) % 2) * 42} cy={Math.floor(i / 10) * 90 + 30} r="11" />)}</g>
  <g className="wl-c-ring"><path d="M52 372q-6-92 104-92t104 92z" fill={RED} /><circle cx="156" cy="336" r="24" fill="#fff" /><path d="M50 262q-6-56 106-56t106 56l-10 26h-46l-8-30q-42-12-84 0l-8 30H60z" fill={INK} /></g>
  {CROWD.map(([x, y, , i]) => <path key={i} className="wl-c-draw" pathLength="1" style={later(1 + i * 0.09, { animationDuration: '.5s' })} d={`M256 340C310 340 300 ${y + 34} ${x} ${y + 34}`} fill="none" stroke={SUN} strokeWidth="5" />)}
  {CROWD.map(([x, y, c, i]) => <g key={i} className="wl-c-pop" style={later(1.4 + i * 0.12, { transformOrigin: `${x}px ${y + 40}px` })}><g className="wl-c-bob" style={later(-i * 0.23)}>
    <rect x={x - 38} y={y - 26} width="76" height="68" rx={i % 2 ? 34 : 14} fill={c} strokeWidth="5" /><path d={i % 3 ? `M${x - 38} ${y - 22}q2-34 40-32 42 2 34 32z` : `M${x} ${y - 26}v-18m-9 0h18`} fill={i % 2 ? INK : RED} strokeWidth="5" /><circle cx={x - 13} cy={y + 4} r="6" fill={INK} stroke="none" /><circle cx={x + 13} cy={y + 4} r="6" fill={INK} stroke="none" /><path d={`M${x - 10} ${y + 20}q10 9 20 0`} fill="none" strokeWidth="4" />
    <path d={`M${x + 34} ${y + 44}l16-46`} strokeWidth="7" /><path d={`M${x + 46} ${y - 2}l8-18 6 22z`} fill={[RED, SUN, '#fff'][i % 3]} strokeWidth="4" /></g></g>)}</>;

// Pencil, paint, and then she runs.
const OrUse = () => <><rect width="800" height="500" fill="#fff" /><path d="M0 60h800M0 440h800M120 0v500M680 0v500" stroke="#82b1ff" strokeWidth="2" />
  <g className="wl-c-cut" style={later(3)}><rect width="800" height="500" fill={ORANGE} stroke="none" /><g className="wl-c-rush" stroke="none">{Array.from({ length: 14 }, (_, i) => <rect key={i} x={(i * 331) % 1500} y={24 + i * 34} width={160 + ((i * 97) % 220)} height={i % 3 ? 8 : 18} fill={i % 2 ? SUN : '#fff'} />)}</g></g>
  <g className="wl-c-dash"><g className="wl-c-sketch"><Suzu x="238" y="24" width="324" height="716" /></g><g className="wl-c-paint"><Suzu x="238" y="24" width="324" height="716" /></g></g>
  <g className="wl-c-pencil"><path d="M0 0l10-34 90-90 24 24-90 90z" fill={SUN} /><path d="M0 0l10-34 24 24z" fill="#fff" /></g>
  <g className="wl-c-brush"><path d="M0 0q-8-44 26-54l24 24Q40 4 0 0z" fill={RED} /><path d="M26-54l84-84 24 24-84 84z" fill="#fff" /></g>
  <g className="wl-c-cut" style={later(3)}><path d="M0 0h800v44H0zM0 456h800v44H0z" fill={INK} /><g className="wl-c-reel" fill="#fff" stroke="none">{Array.from({ length: 16 }, (_, i) => <g key={i}><rect x={i * 60 + 10} y="10" width="34" height="24" rx="5" /><rect x={i * 60 + 10} y="466" width="34" height="24" rx="5" /></g>)}</g></g></>;

// Coins in, pictures out, and the bar goes down a little each time.
const OrPay = () => <><rect width="800" height="500" fill={GREEN} /><g stroke="none"><Rays fill="#208e54" x={270} y={260} /></g>
  {[0, 1, 2, 3].map((i) => <g key={i} className="wl-c-coin" style={later(0.5 + i * 0.28)}><circle cx={170 + i * 62} cy="120" r="32" fill={SUN} /><Label x={170 + i * 62} y="135" fontSize="42">$</Label></g>)}
  <g className="wl-c-drop"><rect x="76" y="150" width="388" height="240" rx="26" fill={RED} /><path d="M180 150h180" stroke={INK} strokeWidth="14" /><Label x="110" y="228" fontSize="36" fill="#fff" textAnchor="start">PREPAID</Label><rect x="380" y="194" width="52" height="42" rx="8" fill={SUN} strokeWidth="5" />
    <rect x="110" y="308" width="320" height="42" rx="21" fill="#fff" strokeWidth="5" /><clipPath id="wl-meter"><rect x="116" y="314" width="308" height="30" rx="15" /></clipPath><g clipPath="url(#wl-meter)" stroke="none"><rect className="wl-c-meter" x="116" y="314" width="308" height="30" fill={SUN} /></g></g>
  {[0, 1, 2].map((i) => <g key={i} className="wl-c-print" style={later(2.6 + i * 0.95, { '--r': `${[-8, 5, -3][i]}deg`, '--y': `${[-116, 8, 130][i]}px` })}><rect x="548" y="190" width="150" height="126" fill="#fff" /><rect x="560" y="202" width="126" height="84" fill={['#82b1ff', SUN, '#ff6d52'][i]} strokeWidth="4" /><clipPath id={`wl-p-${i}`}><rect x="562" y="204" width="122" height="80" /></clipPath><g clipPath={`url(#wl-p-${i})`}>{i % 2 ? <Ritsu x="566" y="198" width="116" height="240" /> : <Suzu x="560" y="200" width="126" height="278" />}</g></g>)}</>;

// The app writes down what to draw, the person carries it to ChatGPT, and carries the picture back.
const GptAlone = () => <><rect width="800" height="500" fill="#82b1ff" /><g stroke="none"><Rays fill="#9cc2ff" y={300} /></g><path d="M0 430h800v70H0z" fill={BLUE} />
  <g className="wl-c-drop"><rect x="56" y="210" width="250" height="170" rx="14" fill="#f2f4f4" /><rect x="72" y="226" width="218" height="138" rx="6" fill={SUN} /><path d="M34 380h294l24 30H10z" fill="#cdd2d2" /><Label x="181" y="196" fontSize="30">THE APP</Label></g>
  <g className="wl-c-drop" style={later(0.3)}><g className="wl-c-bob"><rect x="530" y="222" width="190" height="150" rx="38" fill="#fff" /><path d="M625 222v-26" /><circle cx="586" cy="290" r="28" fill="#82b1ff" /><circle cx="664" cy="290" r="28" fill="#82b1ff" /><path d="M614 290h22" /><circle cx="588" cy="292" r="8" fill={INK} /><circle cx="662" cy="292" r="8" fill={INK} /><path d="M606 338q19 14 38 0" fill="none" /></g><path d="M500 388h250v42H500z" fill={RED} /><Label x="625" y="182" fontSize="30">CHATGPT</Label></g>
  <path className="wl-c-draw" pathLength="1" style={later(0.9)} d="M250 180C330 70 470 70 540 160" fill="none" stroke="#fff" strokeWidth="9" /><path className="wl-c-draw" pathLength="1" style={later(3.4)} d="M510 400C450 480 380 480 330 420" fill="none" stroke="#fff" strokeWidth="9" />
  {[0, 1].map((i) => <g key={i} opacity="0"><animateMotion path={i ? 'M520 380C450 470 370 460 200 300' : 'M190 290C300 70 480 70 600 280'} begin={`${i ? 3.6 : 1.2}s`} dur="2.2s" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .35 1" fill="freeze" /><animate attributeName="opacity" begin={`${i ? 3.6 : 1.2}s`} dur="2.2s" values={i ? '1;1' : '1;1;0'} keyTimes={i ? '0;1' : '0;.96;1'} fill="freeze" />
    {i ? <><rect x="-76" y="-54" width="152" height="108" fill="#fff" /><clipPath id="wl-back"><rect x="-64" y="-42" width="128" height="84" /></clipPath><rect x="-64" y="-42" width="128" height="84" fill="#ff6d52" stroke="none" /><g clipPath="url(#wl-back)"><Suzu x="-64" y="-46" width="128" height="282" /></g><rect x="-64" y="-42" width="128" height="84" fill="none" strokeWidth="4" /></>
      : <><path d="M-44-56h88V56h-88z" fill="#fff" /><path d="M-26-30h52M-26-8h52M-26 14h52M-26 36h30" strokeWidth="5" /></>}
    <g transform={i ? 'translate(58 40)' : 'translate(30 44)'}><path d="M0 0l0 46 12-10 9 20 12-6-9-19h16z" fill="#fff" strokeWidth="5" /></g></g>)}</>;

// Side by side: one writes on the plan, the other paints out of the prepaid card.
const Both = () => <><rect width="400" height="500" fill={SUN} stroke="none" /><rect x="400" width="400" height="500" fill={BLUE} stroke="none" /><g stroke="none"><clipPath id="wl-b-l"><path d="M0 0h400v500H0z" /></clipPath><clipPath id="wl-b-r"><path d="M400 0h400v500H400z" /></clipPath><g clipPath="url(#wl-b-l)"><Rays fill="#ffdf73" x={200} y={250} /></g><g clipPath="url(#wl-b-r)"><Rays fill="#2b74dc" x={600} y={250} /></g></g>
  <g className="wl-c-drop"><g className="wl-c-bob"><rect x="46" y="150" width="136" height="112" rx="30" fill="#fff" /><path d="M114 150v-24" /><circle cx="86" cy="200" r="21" fill="#82b1ff" /><circle cx="142" cy="200" r="21" fill="#82b1ff" /><circle cx="88" cy="202" r="6" fill={INK} /><circle cx="140" cy="202" r="6" fill={INK} /><path d="M100 238q14 10 28 0" fill="none" /></g></g>
  <g className="wl-c-drop" style={later(0.3)}><rect x="204" y="120" width="156" height="210" fill="#fff" />{[156, 184, 212, 240, 268, 296].map((y, i) => <path key={y} className="wl-c-draw" pathLength="1" style={later(1 + i * 0.35, { animationDuration: '.4s' })} d={`M224 ${y}h${[70, 114, 96, 116, 80, 104][i]}`} strokeWidth="7" />)}</g>
  <g className="wl-c-pop" style={later(1.2, { transformOrigin: '200px 410px' })}><rect x="60" y="370" width="280" height="78" rx="16" fill="#fff" /><Label x="200" y="421" fontSize="34">YOUR PLAN</Label></g>
  <g className="wl-c-drop" style={later(2.6)}><rect x="450" y="96" width="210" height="240" fill="#fff" /><clipPath id="wl-b-p"><rect x="464" y="110" width="182" height="212" /></clipPath><rect x="464" y="110" width="182" height="212" fill={ORANGE} stroke="none" /><g clipPath="url(#wl-b-p)"><Ritsu x="466" y="116" width="178" height="529" /></g><rect x="464" y="110" width="182" height="212" fill="none" strokeWidth="4" /></g>
  <g className="wl-c-pop" style={later(3.1, { transformOrigin: '720px 260px' })}><g className="wl-c-sway" style={{ transformOrigin: '720px 320px' }}><path d="M696 300q-8-48 28-58l26 26q-4 46-54 32z" fill={RED} /><path d="M724 242l44-92 26 14-44 104z" fill="#fff" /></g></g>
  <g className="wl-c-pop" style={later(3.6, { transformOrigin: '600px 410px' })}><rect x="460" y="370" width="280" height="78" rx="16" fill={RED} /><Label x="600" y="421" fontSize="34" fill="#fff">PREPAID</Label></g>
  <path d="M400 0v500" strokeWidth="10" /><g className="wl-c-slam" style={later(1.9)}><circle cx="400" cy="250" r="44" fill="#fff" /><path d="M400 228v44M378 250h44" strokeWidth="11" /></g></>;

const ALL = { 'w-what': What, 'w-app': App, 'w-ai': Ai, 'w-gpt': Gpt, 'w-gpt-use': GptUse, 'w-gpt-alone': GptAlone, 'w-both': Both, 'w-or': Or, 'w-or-use': OrUse, 'w-or-pay': OrPay };
export default function Cartoon({ id }) {
  const Scene = ALL[id];
  return <svg className={`wl-toon is-${id}`} viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" stroke={INK} strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{Scene && <Scene />}</svg>;
}
