// The last page of a chapter: the book as it will print, and the ways to get it out.
import { useState } from 'react';
import { AlertTriangle, ArrowRight, BookOpenText, ChevronLeft, ChevronRight, Copy, Printer } from 'lucide-react';
import { planJobs, scriptText } from '@shared/director.js';
import { PAGE, orderOf, spreads } from '@shared/pages.js';
import { useStudio } from '../lib/store.jsx';
import { MangaPage, OrderPicker } from '../ui/MangaPage.jsx';
import { useFit } from './Export.jsx';
import './export.css';

export default function Publish({ e, onPrint, onRead }) {
  const { ents, series, toast, nav } = useStudio(), pages = e.data.pages || [], order = orderOf(series, e), rtl = order === 'rtl', scroll = order === 'scroll';
  const [way, setWay] = useState('pages'), [at, setAt] = useState(0), two = way === 'spreads' && !scroll;
  const views = two ? spreads(pages.length) : pages.map((_, i) => [i]), i = Math.min(at, Math.max(0, views.length - 1)), open = views[i] || [];
  const [box, size] = useFit(PAGE.w * (two ? 2 : 1), PAGE.h), left = planJobs(e).filter((j) => !j.done).length;
  // The same page stays open when the view changes.
  const show = (w) => { if (w === way) return; const page = open.find((x) => x != null) ?? 0, to = w === 'spreads' ? spreads(pages.length) : pages.map((_, k) => [k]); setAt(Math.max(0, to.findIndex((s) => s.includes(page)))); setWay(w); };
  const facing = (s) => (rtl ? [...s].reverse() : s), sample = pages.length > 2 ? [1, 2] : [0, 1];
  const turn = (d) => setAt(Math.max(0, Math.min(views.length - 1, i + d)));
  const Side = ({ d, icon: Icon }) => <button className="xp-turn" disabled={d < 0 ? i <= 0 : i >= views.length - 1} onClick={() => turn(d)} aria-label={d < 0 ? 'Previous page' : 'Next page'}><Icon size={22} /></button>;
  const nums = open.filter((x) => x != null).map((x) => x + 1);
  return (
    <div className="xp">
      <section className="xp-stage">
        <div className="xp-book"><Side d={rtl ? 1 : -1} icon={ChevronLeft} />
          <div className="xp-hero" ref={box}><div className="xp-pages" style={size}>{facing(open).map((p, k) => (p == null ? <div key={'x' + k} className="none" /> : <MangaPage key={pages[p].id} page={pages[p]} order={order} />))}</div></div>
          <Side d={rtl ? -1 : 1} icon={ChevronRight} /></div>
        <div className="xp-bar" style={{ justifyContent: 'center' }}><span className="xp-tc">{pages.length ? `${nums.length > 1 ? 'Pages' : 'Page'} ${nums.join(' and ')} of ${pages.length}` : 'No pages yet'}</span></div>
      </section>
      <section className="xp-side">
        <div className="xp-scroll">
          {left > 0 && <button className="xp-warn" onClick={() => nav('manga', e.id, 'production')}><AlertTriangle size={16} /><span className="sp">{left} {left === 1 ? 'panel is' : 'panels are'} not drawn yet</span>Art<ArrowRight size={15} /></button>}
          <h2>Print</h2>
          <div className="xp-ways">
            <button className={'xp-way' + (!two ? ' on' : '')} aria-pressed={!two} onClick={() => show('pages')}><span>{pages[0] && <MangaPage page={pages[0]} order={order} />}</span><b>Single pages</b><small>B5</small></button>
            {!scroll && <button className={'xp-way' + (two ? ' on' : '')} aria-pressed={two} onClick={() => show('spreads')}><span>{facing(sample).map((p) => pages[p] && <MangaPage key={p} page={pages[p]} order={order} />)}</span><b>Spreads</b><small>Two pages side by side</small></button>}
          </div>
          <div className="xp-line"><h2 className="sp">Reading order</h2><OrderPicker /></div>
          <h2>More</h2>
          <div className="xp-reads">
            <button className="btn" disabled={!pages.length} onClick={onRead}><BookOpenText size={18} />Open the reader<ArrowRight size={16} /></button>
            <button className="btn" onClick={() => navigator.clipboard.writeText(scriptText(e.data.script, (x) => ents[x]?.name)).then(() => toast('Script copied', 'ok'), () => toast("The script couldn't be copied", 'error'))}><Copy size={17} />Copy the script</button>
          </div>
        </div>
        <footer className="xp-foot"><div className="sp"><b>{pages.length} {pages.length === 1 ? 'page' : 'pages'}</b><small>{two ? 'Spreads' : 'Single pages'}</small></div>
          <button className="btn pri xp-go" disabled={!pages.length} onClick={() => onPrint(two)}><Printer size={18} />Print or save PDF</button></footer>
      </section>
    </div>
  );
}
