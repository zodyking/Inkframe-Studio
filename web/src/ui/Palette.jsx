import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Sparkles } from 'lucide-react';
import { TYPES, PRODUCTION, CODEX } from '@shared/schema.js';
import { useStudio } from '../lib/store.jsx';
import { TypeIcon } from './icons.jsx';
import { viewFor } from './fields.jsx';

const VIEWS = [['home', 'Home'], ['story', 'Story'], ['characters', 'Characters'], ['world', 'World'], ['codex', 'Codex'], ['manga', 'Manga'], ['anime', 'Anime'], ['voice', 'Voices'], ['assets', 'Media'], ['spending', 'Spending'], ['settings', 'Settings']];

export default function Palette({ onClose }) {
  const { ents, nav, create, setAssistant } = useStudio();
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const items = useMemo(() => {
    const s = q.toLowerCase().trim();
    const recs = Object.values(ents).filter((e) => e.type !== 'map' && e.type !== 'param' && !e.data.folder && (!s || e.name.toLowerCase().includes(s) || (e.data.aliases || []).some((a) => a.toLowerCase().includes(s))))
      .slice(0, 30).map((e) => ({ k: e.id, icon: <TypeIcon type={e.type} />, label: e.name, hint: TYPES[e.type]?.label || (e.type === 'note' ? 'Note' : PRODUCTION[e.type]) || e.type, run: () => nav(viewFor(e.type), e.id) }));
    const views = VIEWS.filter(([, l]) => !s || l.toLowerCase().includes(s)).map(([v, l]) => ({ k: v, icon: <TypeIcon type={v === 'characters' ? 'character' : v} />, label: l, hint: 'Go to', run: () => nav(v) }));
    const acts = s ? [
      { k: 'ask', icon: <Sparkles size={16} className="ai" />, label: `Ask assistant: “${q}”`, hint: 'AI', run: () => { setAssistant(true); setTimeout(() => { const t = document.querySelector('.compose textarea'); if (t) { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, q); t.dispatchEvent(new Event('input', { bubbles: true })); t.focus(); } }, 60); } },
      ...['character', 'location', ...CODEX].map((t) => ({ k: 'new' + t, icon: <Plus size={16} />, label: `New ${TYPES[t].label.toLowerCase()} “${q}”`, hint: 'Create', run: async () => { const e = await create(t, q); nav(viewFor(t), e.id); } })),
    ] : [];
    return [...recs, ...views, ...acts];
  }, [q, ents]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const go = (i) => { i?.run(); onClose(); };
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ placeItems: 'start center' }}>
      <div className="palette">
        <input autoFocus placeholder="Search everything or type a command" value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, items.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); } if (e.key === 'Enter') go(items[hi]); }} />
        <div className="res">{items.map((i, n) => <button key={i.k} className={n === hi ? 'hi' : ''} onMouseEnter={() => setHi(n)} onClick={() => go(i)}>{i.icon}<span>{i.label}</span><small>{i.hint}</small></button>)}</div>
      </div>
    </div>, document.body);
}
