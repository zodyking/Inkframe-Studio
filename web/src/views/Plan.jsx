// Production plan: quality, clip model, sound, grids and spending limit, with live prices.
import { useEffect, useMemo, useState } from 'react';
import { formatOf } from '@shared/schema.js';
import { TIERS, planOf, usd } from '@shared/budget.js';
import { PACES, CADENCES } from '@shared/runs.js';
import { useStudio } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { Picker, useMenu } from '../ui/kit.jsx';

// Priced list of what is left to make; follows edits, finished work and Settings.
export function useEstimate(e) {
  const { sid, settings } = useStudio();
  const [est, setEst] = useState(null);
  const { format, plan, scenes, pages, cues, script } = e.data;
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => api.post(`/series/${sid}/estimate`, { id: e.id, data: { format, plan, scenes, pages, cues, script } }).then((r) => on && setEst(r)).catch(() => on && setEst(null)), 250);
    return () => { on = false; clearTimeout(t); };
  }, [sid, e.id, format, plan, scenes, pages, cues, script, settings]);
  return est;
}

export const price = (k) => (k?.cost == null ? '' : ` · ${usd(k.cost)}`);

export function PlanBar({ e, medium, est, disabled }) {
  const { update } = useStudio();
  const plan = planOf(e), anime = medium === 'anime';
  const [limit, setLimit] = useState(plan.limit || '');
  useEffect(() => setLimit(plan.limit || ''), [plan.limit]);
  const set = (patch) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, plan: { ...(cur.data.plan || {}), ...patch } } }));
  const m = useMenu();
  const models = useMemo(() => (est?.models || []).map((x) => ({ id: x.id, label: x.name, hint: x.rate == null ? '' : `$${x.rate.toFixed(3)}/s · ${x.res}`, search: x.id })), [est]);
  const clip = est?.clip, moves = anime && formatOf('anime', e.data.format).picture !== 'image';
  return (
    <div className="plan" aria-disabled={disabled}>
      {anime && <div className="plan-f"><label className="f">Quality</label>
        <div className="seg">{Object.entries(TIERS).map(([k, t]) => <button key={k} disabled={disabled} className={plan.tier === k ? 'on' : ''} onClick={() => set({ tier: k })}>{t.label}</button>)}</div></div>}
      {clip && <div className="plan-f grow"><label className="f">Clips</label>
        <button className="sel model-pick" disabled={disabled || !models.length} onClick={m.open}><span className="sp ell">{clip.name}</span><span className="small mute">{clip.rate == null ? '' : `$${clip.rate.toFixed(3)}/s`} {clip.res}</span></button>
        {m.anchor && <Picker anchor={m.anchor} onClose={m.close} width={400} limit={100} placeholder="Search clip models…" selected={[plan.model || '']} items={[{ id: '', label: 'Recommended' }, ...models]} onPick={(x) => set({ model: x.id })} />}</div>}
      {moves && <div className="plan-f"><label className="f" htmlFor="pl-pace">Pace</label>
        <select id="pl-pace" className="sel" disabled={disabled} value={plan.pace} title="How fast new shot lists and clips are cut" onChange={(ev) => set({ pace: ev.target.value })}>{PACES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>}
      {moves && clip && <div className="plan-f"><label className="f" htmlFor="pl-cad">Drawings</label>
        <select id="pl-cad" className="sel" disabled={disabled} value={plan.cadence} title="How many drawings a second the animation has" onChange={(ev) => set({ cadence: ev.target.value })}>{CADENCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>}
      <div className="plan-f"><label className="f">Spending limit</label>
        <div className="row" style={{ gap: 6 }}><span className="mute">$</span><input className="inp" type="number" min="0" step="5" style={{ width: 84 }} disabled={disabled} value={limit} placeholder="None" onChange={(ev) => setLimit(ev.target.value)} onBlur={() => +limit !== plan.limit && set({ limit: +limit || 0 })} onKeyDown={(ev) => ev.key === 'Enter' && ev.target.blur()} /></div></div>
      <div className="plan-f checks">
        <label className="row small" title="Every scene is staged in 3D before anything is drawn"><input type="checkbox" disabled={disabled} checked={plan.block} onChange={(ev) => set({ block: ev.target.checked })} />Stage scenes first</label>
        {moves && clip?.together && <label className="row small" title="Neighbouring shots become one clip that cuts between them, so faces, voices and action carry over"><input type="checkbox" disabled={disabled} checked={plan.together} onChange={(ev) => set({ together: ev.target.checked })} />Film shots together</label>}
        {moves && clip && <label className="row small" title="Clips copy the camera and movement of the staged scene"><input type="checkbox" disabled={disabled} checked={plan.guide} onChange={(ev) => set({ guide: ev.target.checked })} />Clips follow the scene</label>}
        {anime && clip && <label className="row small"><input type="checkbox" disabled={disabled} checked={plan.sound} onChange={(ev) => set({ sound: ev.target.checked })} />Clip sound</label>}
        {moves && clip && <label className="row small"><input type="checkbox" disabled={disabled || !plan.sound} checked={plan.speech} onChange={(ev) => set({ speech: ev.target.checked })} />Characters speak in clips</label>}
        {anime && <label className="row small" title="Finds missing people, wrong words and broken drawings, and redraws those once"><input type="checkbox" disabled={disabled} checked={plan.check} onChange={(ev) => set({ check: ev.target.checked })} />Check every take</label>}
        {moves && plan.check && <label className="row small" title="Buys one more clip when one comes out broken"><input type="checkbox" disabled={disabled} checked={plan.reshoot} onChange={(ev) => set({ reshoot: ev.target.checked })} />Reshoot broken clips</label>}
        {est?.canGrid && <label className="row small" title="Cheaper, and keeps shots of a scene matching"><input type="checkbox" disabled={disabled} checked={plan.grid} onChange={(ev) => set({ grid: ev.target.checked })} />Four {anime ? 'shots' : 'panels'} per drawing</label>}
      </div>
    </div>
  );
}
