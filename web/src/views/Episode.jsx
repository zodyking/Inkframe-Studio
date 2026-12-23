// An episode's pages: Direct sets up the shots, Shoot makes them, Edit cuts them together.
import { useStudio } from '../lib/store.jsx';
import { currentStep } from '@shared/workflow.js';
import { ToStory } from './Story.jsx';
import Direct from './Direct.jsx';
import Shoot from './Shoot.jsx';
import Editor from './Editor.jsx';

export function animeMode(e, sub) {
  if (['script', 'summary', 'board', 'production', 'edit'].includes(sub)) return sub;
  return e ? currentStep(e).sub : 'script';
}
// Pages with the director chat docked inside them.
export const hasDirector = (mode) => mode === 'board' || mode === 'edit';

export function EpisodeWorkspace({ e }) {
  const { route } = useStudio(), mode = animeMode(e, route.sub);
  if (mode === 'board') return <Direct key={e.id} e={e} />;
  if (mode === 'production') return <Shoot key={e.id} e={e} />;
  if (mode === 'edit') return <Editor key={e.id} e={e} />;
  // Summary and script open on the Story page.
  return <ToStory id={e.id} sub={mode} />;
}
