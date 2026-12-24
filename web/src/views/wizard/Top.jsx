// The bar over every guided page: whose it is, voice, effects, theme and the way out.
import { Bell, BellOff, Volume2, VolumeX } from 'lucide-react';
import { useSounds } from '../../lib/foley.js';
import { ThemeToggle } from '../../ui/kit.jsx';

export default function Top({ title, guide, speak, children }) {
  const [sounds, setSounds] = useSounds();
  return <header className="wz-h">
    <img src="/logo.svg" width="28" alt="" /><b className="ell">{title}</b><span className="sp" />
    <button className="btn ghost" aria-pressed={guide.auto} onClick={() => { const on = !guide.auto; guide.setAuto(on); if (on) speak(); else guide.stop(); }}>{guide.auto ? <Volume2 size={17} /> : <VolumeX size={17} />}{guide.auto ? 'Voice on' : 'Voice off'}</button>
    <button className="btn ghost" aria-pressed={sounds} onClick={() => setSounds(!sounds)}>{sounds ? <Bell size={16} /> : <BellOff size={16} />}{sounds ? 'Effects on' : 'Effects off'}</button>
    <ThemeToggle />
    {children}
  </header>;
}
