import { Component, Fragment, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, Sun, Moon, Plus } from 'lucide-react';
import { assetUrl } from '../lib/api.js';
import { isExtra, speakerName } from '@shared/filler.js';
import { useStudio } from '../lib/store.jsx';

export function Modal({ title, onClose, children, footer, wide, icon }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={'modal' + (wide ? ' wide' : '')}>
        <div className="modal-h">{icon}<h2>{title}</h2><button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>, document.body);
}

export function Lightbox({ src, onClose }) {
  if (!src) return null;
  return createPortal(<div className="overlay lightbox" onClick={onClose}>{/\.(mp4|webm)|video/.test(src.type || '') ? <video src={src.url} controls autoPlay /> : <img src={src.url || src} alt="" />}</div>, document.body);
}

export function Toasts() {
  const { toasts, setToasts } = useStudio();
  return createPortal(<div className="toasts">{toasts.map((t) => (
    <div key={t.id} className={'toast ' + t.kind}><span>{t.text}</span>{t.action && <button onClick={() => { t.action.run(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>{t.action.label}</button>}</div>
  ))}</div>, document.body);
}

// Anchored popover menu
export function Menu({ anchor, onClose, children, width }) {
  const ref = useRef();
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const h = ref.current?.offsetHeight || 300;
    const top = r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6;
    setPos({ top, left: Math.min(r.left, innerWidth - (width || 240) - 8) });
  }, [anchor, width]);
  useEffect(() => {
    const f = (e) => { if (!ref.current?.contains(e.target) && !anchor.contains(e.target)) onClose(); };
    const k = (e) => e.key === 'Escape' && onClose();
    const wait = setTimeout(() => addEventListener('mousedown', f));
    addEventListener('keydown', k);
    return () => { clearTimeout(wait); removeEventListener('mousedown', f); removeEventListener('keydown', k); };
  }, [anchor, onClose]);
  return createPortal(<div ref={ref} className={anchor.closest('.room') ? 'menu room' : 'menu'} style={{ ...pos, width, opacity: pos ? 1 : 0 }}>{children}</div>, document.body);
}

export function useMenu() {
  const [anchor, setAnchor] = useState(null);
  return { anchor, open: (e) => setAnchor(e.currentTarget), close: useCallback(() => setAnchor(null), []) };
}

export function AutoText({ value, onChange, className = 'ta', ...p }) {
  const ref = useRef();
  useLayoutEffect(() => { const t = ref.current; if (!t) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }, [value]);
  return <textarea ref={ref} rows={1} className={className} value={value || ''} onChange={(e) => onChange(e.target.value)} {...p} />;
}

export function Img({ id, alt = '', ...p }) { return id ? <img src={assetUrl(id)} alt={alt} loading="lazy" draggable={false} {...p} /> : null; }
export const Spinner = () => <div className="spin" />;

// Searchable picker
export function Picker({ anchor, onClose, items, onPick, placeholder, selected = [], onCreate, createLabel = (t) => `Create “${t}”`, multi, width = 260, limit = 60 }) {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const t = q.trim();
  const words = t.toLowerCase().split(/\s+/).filter(Boolean);
  const list = items.filter((i) => { const h = `${i.label} ${i.group || ''} ${i.search || ''}`.toLowerCase(); return words.every((w) => h.includes(w)); }).slice(0, limit);
  const canCreate = !!(t && onCreate && !items.some((i) => i.label.toLowerCase() === t.toLowerCase()));
  const pick = (i) => { onPick(i); if (!multi) onClose(); };
  const make = () => { onCreate(t); if (multi) setQ(''); else onClose(); };
  const n = list.length + (canCreate ? 1 : 0);
  return (
    <Menu anchor={anchor} onClose={onClose} width={width}>
      <input autoFocus className="inp" placeholder={placeholder || (onCreate ? 'Find or create…' : 'Search…')} value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') setHi((h) => Math.min(h + 1, n - 1)); if (e.key === 'ArrowUp') setHi((h) => Math.max(0, h - 1)); if (e.key === 'Enter') { e.preventDefault(); if (hi < list.length && list[hi]) pick(list[hi]); else if (canCreate) make(); } }} />
      {list.map((i, k) => (<Fragment key={i.id}>
        {i.group && i.group !== list[k - 1]?.group && <div className="menu-group">{i.group}</div>}
        <button className={k === hi ? 'hi' : ''} onMouseEnter={() => setHi(k)} onClick={() => pick(i)}>
          {i.icon}<span style={{ flex: 1 }}>{i.label}</span>{i.hint && <span className="mute small">{i.hint}</span>}{selected.includes(i.id) && <Check size={14} />}
        </button>
      </Fragment>))}
      {canCreate && <button className={hi === list.length ? 'hi' : ''} onMouseEnter={() => setHi(list.length)} onClick={make}><Plus size={14} /><span style={{ flex: 1 }}>{createLabel(t)}</span></button>}
      {!n && <div className="mute small" style={{ padding: 10 }}>{onCreate ? 'Type a name' : 'Nothing here yet'}</div>}
    </Menu>
  );
}

// A line said by somebody without a record, in a speaker list.
export const ExtraOption = ({ v }) => <option value={isExtra(v) ? v : 'extra:bystander'}>{isExtra(v) ? speakerName(null, v) : 'Bystander'}</option>;

export function Confirm({ title, body, ok = 'Delete', no = 'Cancel', onOk, onClose }) {
  return <Modal title={title} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{no}</button><button className="btn pri" onClick={() => { onOk(); onClose(); }}>{ok}</button></>}><p className="dim" style={{ margin: 0 }}>{body}</p></Modal>;
}

export function useAsync() {
  const [busy, setBusy] = useState(false);
  const { toast } = useStudio();
  const run = useCallback(async (fn, okMsg) => {
    setBusy(true);
    try { const r = await fn(); if (okMsg) toast(okMsg, 'ok'); return r; }
    catch (e) { if (!e.cancelled) toast(e.status === 412 ? e.message : e.message || 'Something went wrong', 'error', e.status === 412 ? { label: 'Settings', run: () => { location.hash = location.hash.replace(/\/s\/([^/]+).*/, '/s/$1/settings'); } } : undefined); }
    finally { setBusy(false); }
  }, [toast]);
  return [busy, run];
}

export const fileToDataUrl = (f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });

const getTheme = () => document.documentElement.dataset.theme || 'dark';
export function useTheme() {
  const [theme, set] = useState(getTheme);
  useEffect(() => { const f = () => set(getTheme()); addEventListener('ink-theme', f); return () => removeEventListener('ink-theme', f); }, []);
  const setTheme = (t) => {
    const root = document.documentElement;
    root.classList.add('theming');
    root.dataset.theme = t; document.cookie = `ink-theme=${t}; Max-Age=34560000; Path=/; SameSite=Strict`;
    dispatchEvent(new Event('ink-theme'));
    setTimeout(() => root.classList.remove('theming'), 300);
  };
  return [theme, setTheme];
}
export function ThemeToggle({ nav }) {
  const [theme, setTheme] = useTheme();
  const dark = theme === 'dark';
  const Icon = dark ? Sun : Moon;
  const flip = () => setTheme(dark ? 'light' : 'dark');
  const label = dark ? 'Light mode' : 'Dark mode';
  if (nav) return <button className="nav theme-tg" onClick={flip}><Icon size={16} /><span className="lbl">{label}</span></button>;
  return <button className="btn ghost icon theme-tg" onClick={flip} title={label} aria-label={label}><Icon size={17} /></button>;
}

// Keeps one broken view from blanking the whole window.
export class Boundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { console.error(err, info?.componentStack); }
  componentDidUpdate(prev) { if (this.state.err && prev.resetKey !== this.props.resetKey) this.setState({ err: null }); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="empty" style={{ padding: 48, textAlign: 'center' }}>
        <b>This page couldn't load</b>
        <div className="dim small" style={{ margin: '8px 0 16px' }}>{String(this.state.err?.message || this.state.err)}</div>
        <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
          {this.props.extra}
          <button className="btn" onClick={() => this.setState({ err: null })}>Try again</button>
        </div>
      </div>
    );
  }
}
