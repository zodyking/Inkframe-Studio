import { useId } from 'react';
import { ExternalLink, ReceiptText } from 'lucide-react';
import { useWallet, useRunning } from '../lib/wallet.jsx';
import { useStudio } from '../lib/store.jsx';
import { Menu, useMenu } from './kit.jsx';
import { lasts, money } from '@shared/spend.js';
import './wallet.css';

export const TOP_UP = 'https://openrouter.ai/settings/credits';
export const RESET = { daily: 'today', weekly: 'this week', monthly: 'this month' };
export const levelOf = (w) => (w?.left == null || !(w.full > 0) ? 0 : Math.max(0, Math.min(1, w.left / w.full)));

// The money as ink in a bottle: full after a top-up, lower with everything that is made.
export function Bottle({ level, label }) {
  const id = useId(), top = 216 - 138 * level;
  const wave = 'M-200 0q25-9 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V170H-200Z';
  const glass = 'M78 44h44v18c0 8 4 12 14 16 28 11 44 30 44 58v52c0 20-10 30-30 30H50c-20 0-30-10-30-30v-52c0-28 16-47 44-58 10-4 14-8 14-16Z';
  return (
    <svg className="bottle" viewBox="0 0 200 230" role="img" aria-label={label}>
      <clipPath id={id}><path d={glass} /></clipPath>
      <path className="bt-glass" d={glass} />
      <g clipPath={`url(#${id})`}><g className="bt-ink" style={{ transform: `translateY(${top}px)` }}><path className="bt-w back" d={wave} /><path className="bt-w" d={wave} /></g></g>
      <path className="bt-shine" d="M42 130c3-15 12-25 26-31" />
      <path className="bt-line" d={glass} />
      <rect className="bt-cap" x="66" y="14" width="68" height="32" rx="9" />
    </svg>
  );
}

// Top bar: what is left, with each cost dropping off as it happens.
export function WalletChip() {
  const { wallet: w, ticks } = useWallet(), { nav } = useStudio(), m = useMenu(), left = useRunning(w?.left);
  if (!w?.connected || (w.left == null && !w.key)) return null;
  const state = w.empty ? ' empty' : w.low ? ' low' : '', full = levelOf(w);
  const rows = [['Today', w.key?.today], ['This week', w.key?.week], ['This month', w.key?.month]].filter(([, v]) => v != null);
  return <>
    <button className={'btn sm wallet' + state} onClick={m.open} title="OpenRouter credit" aria-label={w.left == null ? 'OpenRouter spending' : `${money(w.left)} of OpenRouter credit left`}>
      <i className="wl-drop" aria-hidden="true"><b style={{ height: `${Math.max(w.left > 0 ? 12 : 0, full * 100)}%` }} /></i>
      {w.left == null ? 'Spending' : money(Math.max(0, left ?? 0))}
      <span className="wl-ticks" aria-hidden="true">{ticks.map((t) => <em key={t.id}>−{money(t.cost)}</em>)}</span>
    </button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={280}>
      <div className={'wl-pop' + state}>
        {w.left != null && <><strong>{money(Math.max(0, w.left))}</strong><span>{w.empty ? 'No credit left' : lasts(w.days) || 'OpenRouter credit'}</span><div className="wl-bar"><i style={{ width: `${full * 100}%` }} /></div></>}
        {rows.length > 0 && <dl>{rows.map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{money(v)}</dd></div>)}</dl>}
        <div className="wl-act"><a className={'btn sm' + (w.low ? ' pri' : '')} href={TOP_UP} target="_blank" rel="noreferrer">Add credit<ExternalLink size={13} /></a><button className="btn sm" onClick={() => { m.close(); nav('spending'); }}><ReceiptText size={14} />Spending</button></div>
      </div>
    </Menu>}
  </>;
}
