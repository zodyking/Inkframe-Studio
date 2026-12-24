// The new series setup as the page sees it: the conversation, the plan and the build, kept on the server.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PICKS } from '@shared/wizard.js';
import { api } from '../../lib/api.js';
import { useStudio } from '../../lib/store.jsx';
import { LIVE, progressOf as jobProgress, useJobs, useTick } from '../../lib/jobs.jsx';

export function useSetup() {
  const { sid, refresh, saved } = useStudio(), { jobs, run, cancel } = useJobs();
  const [s, setS] = useState(null), [pending, setPending] = useState(''), [problem, setProblem] = useState(null), latest = useRef(null);
  // Answers can cross each other on the way back: only the newest request is shown.
  const take = useCallback(async (call) => {
    const mine = latest.current = call;
    const r = await call;
    if (mine === latest.current) { setS(r); return r; }
    return latest.current; // whoever waits goes on with the state the page will show
  }, []);
  const load = useCallback(() => take(api.get(`/series/${sid}/setup`)), [sid, take]);
  const at = (kind) => Object.values(jobs).find((j) => j.kind === kind && j.sid === sid && LIVE(j));
  const talk = at('interview'), plan = at('blueprint'), build = at('build');
  const busy = pending || (talk && 'interview') || (plan && 'blueprint') || '';

  // Read again whenever one of its tasks starts or ends, or the build moves on.
  const mark = [talk?.id, plan?.id, build?.id, build?.phase].join('|');
  useEffect(() => { load().catch(setProblem); }, [mark, load]);

  const work = useCallback(async (kind, args) => {
    setProblem(null); setPending(kind);
    try { await saved(); await run(kind, args, undefined, undefined, true); } catch (e) { if (!e.cancelled) setProblem(e); }
    await load().catch(setProblem); setPending('');
  }, [run, load, saved]);
  const mine = (text) => setS((x) => ({ ...x, turns: [...x.turns, { id: `me-${x.turns.length}`, who: 'me', text }] }));
  const post = useCallback(async (body) => { setProblem(null); try { return await take(api.post(`/series/${sid}/setup`, body)); } catch (e) { setProblem(e); } }, [sid, take]);
  // Started and let go: it carries on when this page is closed, and says so elsewhere when it needs something.
  const start = useCallback(async () => { setProblem(null); setPending('build'); try { await saved(); await api.post(`/series/${sid}/jobs`, { kind: 'build', args: {} }); await load(); } catch (e) { setProblem(e); } setPending(''); }, [sid, load, saved]);

  // With both choices made there is nothing left to ask.
  const due = !!s && s.enough && PICKS.every((p) => s.picks[p.id]) && !s.plan && !s.build;
  useEffect(() => { if (due && !busy && !problem) work('blueprint', {}); }, [due, busy, problem, work]);

  useTick(!!build, 700);
  const view = useMemo(() => {
    if (!s?.build) return s;
    if (!build) return s;
    return { ...s, build: { ...s.build, state: 'running', phase: build.phase || s.build.phase } };
  }, [s, build]);
  return {
    s: view, busy, problem, job: build, live: build?.total ? jobProgress(build) : 0, load,
    say: (text, shown) => { mine(text); return work('interview', { act: 'say', text, shown }); },
    decide: () => { mine('You decide.'); return work('interview', { act: 'decide' }); },
    enough: () => { mine("That's enough. Build it."); return work('interview', { act: 'enough' }); },
    retry: () => work(due ? 'blueprint' : 'interview', due ? {} : { act: 'retry' }),
    change: (text) => { mine(text); return work('blueprint', { change: text }); },
    // Own words or pictures for the look are read by the AI first, which takes a moment.
    pick: async (pick, value, label, assets) => { const reads = pick === 'look' && label === undefined; if (reads) setPending('style'); await saved(); const ok = await post({ pick, value, label, assets }); refresh(); if (reads) setPending(''); return !!ok; },
    edit: post, start,
    answer: async (text) => { if (await post({ answer: text })) await start(); },
    pause: () => build && cancel(build.id),
  };
}
