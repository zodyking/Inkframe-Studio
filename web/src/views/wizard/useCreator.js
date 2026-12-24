// The character being talked through, as the page sees it. Kept on the server, so it can be finished later.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { briefOf } from '@shared/creator.js';
import { api } from '../../lib/api.js';
import { useStudio } from '../../lib/store.jsx';
import { LIVE, progressOf, useJobs, useTick } from '../../lib/jobs.jsx';

export function useCreator() {
  const { sid, refresh, saved } = useStudio(), { jobs, run } = useJobs();
  const [s, setS] = useState(null), [pending, setPending] = useState(''), [problem, setProblem] = useState(null), latest = useRef(null);
  // Answers can cross each other on the way back: only the newest request is shown.
  const take = useCallback(async (call) => { const mine = latest.current = call, r = await call; if (mine === latest.current) setS(r); return r; }, []);
  const load = useCallback(() => take(api.get(`/series/${sid}/creator`)), [sid, take]);
  const talk = Object.values(jobs).find((j) => j.kind === 'creator' && j.sid === sid && LIVE(j));
  useEffect(() => { load().catch(setProblem); }, [talk?.id, load]);
  const work = useCallback(async (args) => {
    setProblem(null); setPending(args.act);
    try { await saved(); await run('creator', args, undefined, undefined, true); } catch (e) { if (!e.cancelled) setProblem(e); }
    await load().catch(setProblem); setPending('');
  }, [run, load, saved]);
  const mine = (text) => setS((x) => ({ ...x, turns: [...x.turns, { id: `me-${x.turns.length}`, who: 'me', text }] }));
  const post = useCallback(async (body) => { setProblem(null); try { return await take(api.post(`/series/${sid}/creator`, body)); } catch (e) { setProblem(e); return null; } }, [sid, take]);

  const busy = pending || (talk ? 'say' : ''), due = !!s && s.enough && !s.sheet;
  useEffect(() => { if (due && !busy && !problem) work({ act: 'sheet' }); }, [due, busy, problem, work]);

  // The page may have brought the first stats of the series with it.
  const paged = !!s?.sheet; useEffect(() => { if (paged) refresh().catch(() => {}); }, [paged]);

  // The profile being written, or how it went. After an outfit is picked, that task finishes the job.
  const mineOf = (kind) => Object.values(jobs).filter((j) => j.sid === sid && s?.made && (kind === 'profile' ? j.kind === kind && j.target?.id === s.made : j.kind === kind && j.key.includes(s.made))).sort((a, b) => b.created - a.created)[0];
  const job = mineOf('dress') || mineOf('profile'), live = !!job && LIVE(job);
  useTick(live, 700);
  const write = useCallback((x) => api.post(`/series/${sid}/jobs`, { kind: 'profile', args: { id: x.made, concept: briefOf(x), sheet: true, gear: false } }), [sid]);
  return useMemo(() => ({
    s, busy, problem, job, live, part: job ? (live ? progressOf(job) : 1) : pending === 'make' ? 0 : 1,
    say: (text) => { mine(text || 'They look like the photo.'); return work({ act: 'say', text }); },
    decide: () => { mine('You decide.'); return work({ act: 'decide' }); },
    enough: () => { mine("That's enough. Show me."); return work({ act: 'enough' }); },
    change: (text) => { mine(text); return work({ act: 'sheet', text }); },
    retry: () => work({ act: 'retry' }),
    edit: post, again: () => post({ restart: true }),
    make: async () => { setPending('make'); const x = await post({ make: true }); if (x) { try { await write(x); await refresh(); } catch (e) { setProblem(e); } } setPending(''); },
    rewrite: async () => { setProblem(null); try { await write(s); } catch (e) { setProblem(e); } },
  }), [s, busy, problem, job, live, pending, work, post, write, refresh, live && Date.now()]);
}
