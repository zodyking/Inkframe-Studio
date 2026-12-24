import './footer.css';
import { Star } from 'lucide-react';
import { LINKS } from '@shared/links.js';
import { api } from '../lib/api.js';
import { useNews } from './Update.jsx';

// Opens in the user's own browser, where they are signed in to GitHub, not in a window of the app.
const Out = ({ to, children, ...p }) => <a href={LINKS[to]} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); api.post('/open', { to }).catch(() => window.open(LINKS[to], '_blank', 'noreferrer')); }} {...p}>{children}</a>;

const GitHub = () => <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.530 15.590c.4.070.550-.170.550-.380v-1.490c-2.230.480-2.700-.950-2.700-.950-.360-.920-.890-1.170-.890-1.170-.730-.5.050-.490.050-.490.8.060 1.230.830 1.230.830.720 1.220 1.880.870 2.340.660.070-.520.280-.870.5-1.070-1.780-.2-3.640-.890-3.640-3.950 0-.870.310-1.590.820-2.150-.080-.2-.360-1.020.080-2.120 0 0 .670-.210 2.200.820a7.600 7.600 0 0 1 4 0c1.530-1.040 2.200-.820 2.200-.820.440 1.100.160 1.920.080 2.120.510.560.820 1.270.820 2.150 0 3.070-1.870 3.750-3.650 3.950.290.250.540.730.540 1.480v2.200c0 .210.150.460.550.380A8 8 0 0 0 8 0z" /></svg>;

// slim: under a page that fills the window.
export default function Footer({ slim }) {
  const showNews = useNews();
  return (
    <footer className={'foot' + (slim ? ' slim' : '')}>
      <img src="/logo.svg" width="22" height="22" alt="" />
      <span>Created by <Out to="repo" className="foot-by">Zody King</Out></span>
      <nav><button onClick={showNews}>What’s new</button><Out to="bug">Report a problem</Out></nav>
      <Out to="repo" className="foot-star"><GitHub />Rate this repo<Star size={15} /></Out>
    </footer>
  );
}
