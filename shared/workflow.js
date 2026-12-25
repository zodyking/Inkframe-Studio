// The studio's workflow in one place: what the steps are, how far along each one is,
// and what to do next. The sidebar, home page, lists and step bars all read from here,
// so changing a step means changing it once.
import { STAGES, CODEX } from './schema.js';
import { hasStory, hasSummary } from './story.js';
import { inWizard } from './wizard.js';
import { stageState, planJobs, boardOf, frames } from './director.js';
import { staleSlots } from './style.js';

const LABELS = { episode: { production: 'Shoot', delivery: 'Edit' }, chapter: { production: 'Art', delivery: 'Publish' } };
// Where a step lives, when it isn't a page of its own.
const ROUTES = { episode: { delivery: 'edit' } };
// Writing happens on the Story page, for manga and anime alike.
export const WRITING = ['summary', 'script'];

export const unitWord = (e) => (e.type === 'chapter' ? 'Chapter' : 'Episode');
export const viewOf = (e) => (e.type === 'chapter' ? 'manga' : 'anime');
export const isFinished = (e) => e.data.status === 'Done';
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// Panels of an episode's storyboard that have no picture yet.
export const undrawn = (e) => frames(e).filter(({ f }) => !f.image && !f.video).length;

// Steps of one chapter or episode: [{ id, label, view, sub, status, open }].
export function unitSteps(e) {
  const st = stageState(e), anime = e.type === 'episode';
  // The summary comes first. It is never signed off: having one is enough.
  const summary = { id: 'summary', label: 'Summary', sub: 'summary', view: 'story', status: hasSummary(e) || isFinished(e) ? 'approved' : 'todo', open: true };
  return [summary, ...STAGES.map(({ id, label }) => {
    let { status, open } = st[id];
    if (anime) {
      open = true;
      if (status === 'locked') status = 'todo';
      // The storyboard is done once every panel has its picture. It stays open to change and is never signed off.
      if (id === 'board' && ['draft', 'edited', 'approved'].includes(status)) status = undrawn(e) ? 'draft' : 'approved';
    }
    if (id === 'delivery' && isFinished(e)) status = 'approved';
    return { id, label: LABELS[e.type]?.[id] || label, sub: ROUTES[e.type]?.[id] || id, view: WRITING.includes(id) ? 'story' : viewOf(e), status, open };
  })];
}

// The step bar ends an episode with its export. It makes files and has nothing to finish, so lists and progress leave it out.
export function barSteps(e) {
  const steps = unitSteps(e);
  return e.type === 'episode' ? [...steps, { id: 'export', label: 'Export', sub: 'export', view: 'anime', status: isFinished(e) ? 'approved' : 'todo', open: frames(e).length > 0 }] : steps;
}

// The step to work on now. Work already storyboarded without a script, or written without a summary, doesn't go back for one.
export function currentStep(e) {
  const steps = unitSteps(e);
  if (isFinished(e)) return steps.at(-1);
  const drawn = boardOf(e).length > 0, begun = drawn || (e.data.script?.scenes || []).length > 0;
  return steps.find((s) => s.status !== 'approved' && !(s.id === 'summary' && begun) && !(s.id === 'script' && s.status === 'todo' && drawn)) || steps.at(-1);
}

// The next action on a chapter or episode, worded as something to do.
export function nextFor(e) {
  const s = currentStep(e), manga = e.type === 'chapter';
  const at = (label) => ({ label, view: s.view, id: e.id, sub: s.sub, step: s.id });
  if (isFinished(e)) return at('Open');
  if (s.id === 'summary') return at('Write the summary');
  if (s.id === 'script') return at(s.status === 'stale' ? 'Update the script' : s.status === 'todo' ? 'Write the script' : 'Approve the script');
  if (s.id === 'board') {
    if (s.status === 'stale') return at('Update the storyboard');
    if (s.status === 'todo' || s.status === 'locked') return at(manga ? 'Storyboard the pages' : 'Storyboard the script');
    return at(manga ? 'Approve the storyboard' : `Draw ${count(undrawn(e), 'panel')}`);
  }
  if (s.id === 'production') {
    const left = planJobs(e).filter((j) => !j.done).length;
    return at(manga ? `Draw ${count(left, 'panel')}` : `Shoot ${count(left, 'item')}`);
  }
  return at(manga ? 'Publish' : 'Edit and export');
}

export const hasArt = (c) => [...(c.data.views || []), ...(c.data.crest || []), ...(c.data.images || [])].some((v) => v?.asset);
// Full-body cutout for line-ups.
export const cutout = (c) => (c.data.views || []).find((v) => v.slot === 'Front' && v.asset)?.asset;

const castIn = (e) => {
  const ids = new Set();
  for (const g of boardOf(e)) for (const f of g.panels || g.shots || []) for (const c of f.cast || []) ids.add(c.id);
  return ids;
};

// Stages of the whole series: [{ id, view, group, status: todo|doing|done, progress 0..1, note, optional }].
export function seriesSteps(series, byType) {
  const d = series?.data || {}, of = (t) => byType[t] || [];
  const story = [d.logline, d.genre?.length || d.tone, d.artStyle, hasStory(series)].filter(Boolean).length;
  const cast = of('character'), drawn = cast.filter(hasArt).length;
  const places = of('location').length, worlds = of('world').length;
  const codex = CODEX.reduce((n, t) => n + of(t).length, 0);
  const units = (type, one) => {
    const list = of(type), done = list.filter(isFinished).length;
    const parts = list.reduce((a, e) => a + unitSteps(e).filter((s) => s.status === 'approved').length / (STAGES.length + 1), 0);
    return { progress: list.length ? parts / list.length : 0, done: list.length > 0 && done === list.length, note: list.length ? (done ? `${done} of ${list.length} finished` : count(list.length, one)) : 'Not started' };
  };
  const speaking = new Set(of('episode').flatMap((e) => (e.data.scenes || []).flatMap((s) => (s.shots || []).flatMap((f) => (f.dialogue || []).map((l) => l.speaker))).filter(Boolean)));
  const voiced = cast.filter((c) => speaking.has(c.id) && c.data.voiceDesc).length, voices = cast.filter((c) => speaking.has(c.id)).length;
  const rows = [
    { id: 'story', group: 'plan', progress: story / 4, note: ['Not started', 'Started', 'Started', 'Almost there', 'Ready'][story] },
    { id: 'characters', group: 'plan', progress: cast.length ? Math.max(0.15, drawn / cast.length) : 0, note: cast.length ? `${drawn} of ${cast.length} drawn` : 'Not started' },
    { id: 'world', group: 'plan', optional: true, progress: worlds || places ? 1 : 0, note: worlds || places ? count(places, 'place') : 'Optional' },
    { id: 'codex', group: 'plan', optional: true, progress: codex ? 1 : 0, note: codex ? count(codex, 'entry', 'entries') : 'Optional' },
    { id: 'manga', group: 'make', ...units('chapter', 'chapter') },
    { id: 'anime', group: 'make', ...units('episode', 'episode') },
    { id: 'voice', group: 'make', optional: true, progress: voices ? voiced / voices : 0, note: voices ? `${voiced} of ${voices} described` : 'Optional' },
  ];
  return rows.map(({ done, ...r }) => ({ ...r, view: r.id, status: (done ?? r.progress >= 1) ? 'done' : r.progress > 0 ? 'doing' : 'todo' }));
}

// What to do next across the series, most useful first.
// Each: { label, about?, view, id?, sub?, create? }.
export function nextUp(series, byType) {
  const d = series?.data || {}, out = [];
  const cast = byType.character || [];
  // Work under way comes first, latest on top. Of the ones not begun, only the earliest chapter and episode are next.
  const open = (t) => (byType[t] || []).filter((e) => !isFinished(e));
  const begun = (e) => boardOf(e).length > 0 || (e.data.script?.scenes || []).length > 0;
  const fresh = (t) => open(t).filter((e) => !begun(e)).sort((a, b) => (a.data.number ?? 0) - (b.data.number ?? 0)).slice(0, 1);
  const units = [...[...open('chapter'), ...open('episode')].filter(begun).sort((a, b) => b.updated - a.updated), ...fresh('chapter'), ...fresh('episode')];
  if (inWizard(series)) out.push({ label: 'Finish setting up', view: 'start' });
  if (!d.logline) out.push({ label: 'Write the premise', view: 'story', id: 'premise' });
  if (!d.artStyle) out.push({ label: 'Choose the art style', view: 'story', id: 'look' });
  else if (staleSlots(d).length) out.push({ label: 'Update the style sample', view: 'story', id: 'look' });
  if (!cast.length) out.push({ label: 'Create your first character', view: 'characters' });
  if (!hasStory(series)) out.push({ label: 'Write the story script', view: 'story', id: 'script' });
  // Cast without reference art look different in every picture, so they come before the pictures.
  const asked = new Set();
  for (const e of units) {
    const n = nextFor(e), about = `${unitWord(e)} ${e.data.number ?? ''}: ${e.name}`.replace(/ :/, ':');
    if (n.step === 'production' || (e.type === 'episode' && n.step === 'board')) {
      const ids = castIn(e);
      for (const c of cast) if (ids.has(c.id) && !hasArt(c) && !asked.has(c.id)) { asked.add(c.id); out.push({ label: `Design ${c.name}`, about: `Appears in ${unitWord(e).toLowerCase()} ${e.data.number ?? ''}`.trim(), view: 'characters', id: c.id, sub: 'look' }); }
    }
    out.push({ ...n, about });
  }
  if (cast.length && !units.length) out.push({ label: 'Start a chapter', view: 'manga' }, { label: 'Start an episode', view: 'anime' });
  for (const c of cast) if (!hasArt(c) && !asked.has(c.id)) out.push({ label: `Design ${c.name}`, view: 'characters', id: c.id, sub: 'look' });
  return out;
}
