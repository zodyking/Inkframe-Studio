// An episode's pages: Storyboard sets up and draws the shots, Shoot makes them, Edit cuts them together, Export makes the files.
import { useStudio } from '../lib/store.jsx';
import { currentStep } from '@shared/workflow.js';
import { ToStory } from './Story.jsx';
import Storyboard from './Storyboard.jsx';
import Shoot from './Shoot.jsx';
import Editor from './Editor.jsx';
import Export from './Export.jsx';
import { useMeasuredCuts } from '../lib/cuts.js';

export function animeMode(e, sub) {
  if (['script', 'summary', 'board', 'production', 'edit', 'export'].includes(sub)) return sub;
  return e ? currentStep(e).sub : 'script';
}
// Pages with the director chat docked inside them.
export const hasDirector = (mode) => mode === 'board' || mode === 'edit';

export function EpisodeWorkspace({ e }) {
  const { route } = useStudio(), mode = animeMode(e, route.sub);
  useMeasuredCuts(e);
  if (mode === 'board') return <Storyboard key={e.id} e={e} />;
  if (mode === 'production') return <Shoot key={e.id} e={e} />;
  if (mode === 'edit') return <Editor key={e.id} e={e} />;
  if (mode === 'export') return <Export key={e.id} e={e} />;
  // Summary and script open on the Story page.
  return <ToStory id={e.id} sub={mode} />;
}
