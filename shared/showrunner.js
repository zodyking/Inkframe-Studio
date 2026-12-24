// How the AI plans a series: like the executive producer of a show that has to last. Who the story needs beyond its
// leads, who comes and goes, and whether anybody should have powers at all. Every planner takes its rules from here.
import { FILLER_RULE } from './filler.js';

export const PRODUCER_RULE = 'Think like the executive producer of a series that has to last for years. A handful of leads cannot tell it alone. Around them lives a community: people with jobs, families, opinions and troubles of their own, who help, block, tempt, lie to, teach, love and leave the leads. Some return again and again, some matter for one story and go, some are only a face behind a counter. They ground the story, show what the conflict costs ordinary people, and give the audience somebody to love and to lose. Let bonds grow over time before you test them, and let every departure leave a mark.';

export const POWER_RULE = 'Powers, abilities and transformations are story decisions, never decoration. Before giving anybody one, ask whether this world has such things, whether this person\'s part in the story needs it, and whether a scene would fail without it. If any answer is no, they have none, and that is the normal case even in a story full of powers. In a grounded story nobody has any: people are skilled, stubborn, clever or afraid instead. Objects are ordinary too, unless the story turns on what they do. The few who do have something pay for it.';

// For the one who plans chapters and episodes: the only writer who may bring in people with a name.
const NO_NEW = 'and never invent a named character';
export const NEW_FACES_RULE = 'You may bring in new people with a name, listed in "newcomers", when an episode needs somebody the CAST does not have: a patient, a teacher, a witness, a neighbour, a rival for one arc. Usually 0 to 2 at a time, never a copy of somebody who exists. Each has a job in that episode, something they want, and a tie to somebody we know. They are ordinary people without powers unless the story turns on one. First look whether somebody seen before should return instead';
export const withNewFaces = (rule) => rule.replace(FILLER_RULE, `${FILLER_RULE.replace(NO_NEW, 'and never give one a name')} ${NEW_FACES_RULE}.`);

const str = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '');
const pick = (v, all, d) => all.find((x) => x.toLowerCase() === str(v, 40).toLowerCase()) || d;
// Supporting: returns, with a story of their own. Minor: matters once or twice, then goes.
export const FACE_ROLES = ['Supporting', 'Minor'];
const GENDERS = ['Male', 'Female', 'Non-binary', 'Genderless', 'Unknown'];
export const FACE_SHAPE = `{"name":"","role":"${FACE_ROLES.join('|')}","gender":"${GENDERS.join('|')}","age":"number","concept":"1 sentence: their job here, what they want, who they are tied to","thread":"1 sentence: their own small story, and how it ends or how they leave"}`;
export function cleanFace(x) {
  const name = str(x?.name, 60); if (!name) return null;
  return { name, role: pick(x.role, FACE_ROLES, 'Supporting'), gender: pick(x.gender, GENDERS, ''), age: str(x.age, 12), concept: str(x.concept, 300), thread: str(x.thread, 300) };
}
// A new face as a character record. at: the chapter or episode they first appear in.
export const faceData = (f, track, at) => ({ role: f.role, gender: f.gender, age: f.age, concept: f.concept, ...(f.thread ? { arcs: [{ name: 'Own story', detail: f.thread }] } : {}), ...(at > 1 ? { entrance: { [track]: at } } : {}) });
