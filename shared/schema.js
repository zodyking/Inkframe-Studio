import { MOVE_NAMES } from './stage.js';
import { AGES, GENDERS, LANGS, PACES, PITCHES } from './voices.js';
import { heightText } from './height.js';
import { normalizeParam } from './params.js';
import { assignParts } from './palette.js';
import { RELATION_KINDS, normalizeRelations } from './relations.js';
import { EVENTS, STATUSES, eventOf } from './life.js';
import { cleanStats } from './stats.js';

// One schema drives the editor, the wiki view, AI tools and the context compiler.
// Field: { k, label, t, opts?, ref?, of?, visual?, voice?, story?, manual? } (manual: AI writers leave it to the user)
// edit: a label for the editor only.
// t: text | long | num | select | tags | ref | refs | colors | list | images | unlock | stats
// parts (on colors): each color belongs to a body part, see palette.js.
// Tags on a field say which AI tasks it matters to: visual (art), voice (speech), story (writing).

const unlock = { k: 'unlock', label: 'Revealed at', t: 'unlock', story: 1 };

export const TYPES = {
  world: {
    label: 'World', plural: 'Worlds', icon: 'globe',
    sections: [
      { id: 'core', label: 'Overview', fields: [
        { k: 'summary', label: 'Summary', t: 'long', story: 1, visual: 1 },
        { k: 'genre', label: 'Genre', t: 'tags', story: 1 },
        { k: 'tone', label: 'Tone', t: 'text', story: 1, visual: 1 },
        { k: 'era', label: 'Era / tech level', t: 'text', story: 1, visual: 1 },
        { k: 'source', label: 'Based on', t: 'text', story: 1, manual: 1 }, // an existing manga or book: writers stay true to it
      ] },
      { id: 'rules', label: 'Rules', fields: [
        { k: 'powerSystem', label: 'Power system', t: 'long', story: 1 },
        { k: 'cosmology', label: 'Cosmology', t: 'long', story: 1 },
        { k: 'laws', label: 'Hard rules', t: 'list', story: 1, of: [
          { k: 'rule', label: 'Rule', t: 'text' }, { k: 'detail', label: 'Detail', t: 'long' } ] },
      ] },
      { id: 'look', label: 'Look', fields: [
        { k: 'visualStyle', label: 'Visual language', t: 'long', visual: 1 },
        { k: 'palette', label: 'Palette', t: 'colors', visual: 1 },
        { k: 'images', label: 'Gallery', t: 'images', visual: 1 },
      ] },
    ],
  },
  location: {
    label: 'Location', plural: 'Locations', icon: 'map-pin',
    sections: [
      { id: 'core', label: 'Overview', fields: [
        { k: 'kind', label: 'Kind', t: 'select', story: 1, opts: ['Continent', 'Nation', 'Region', 'Province', 'City', 'Town', 'Village', 'District', 'Landmark', 'Building', 'Room', 'Wilderness', 'Ocean', 'Realm'] },
        { k: 'world', label: 'World', t: 'ref', ref: 'world', story: 1 },
        { k: 'parent', label: 'Part of', t: 'ref', ref: 'location', story: 1 },
        { k: 'summary', label: 'Summary', t: 'long', story: 1, visual: 1 },
        { k: 'climate', label: 'Climate', t: 'text', visual: 1, story: 1 },
        { k: 'population', label: 'Population', t: 'text', story: 1 },
        { k: 'government', label: 'Government', t: 'text', story: 1 },
        { k: 'ruler', label: 'Ruler', t: 'ref', ref: 'character', story: 1 },
      ] },
      { id: 'culture', label: 'Culture', fields: [
        { k: 'culture', label: 'Culture & customs', t: 'long', story: 1 },
        { k: 'economy', label: 'Economy', t: 'long', story: 1 },
        { k: 'history', label: 'History', t: 'long', story: 1 },
        { k: 'tensions', label: 'Tensions', t: 'long', story: 1 },
        { k: 'factions', label: 'Factions present', t: 'refs', ref: 'faction', story: 1, create: 1 },
      ] },
      { id: 'ties', label: 'Ties', fields: [
        { k: 'ties', label: 'Ties', t: 'list', story: 1, of: [
          { k: 'target', label: 'Place', t: 'ref', ref: 'location' }, { k: 'is', label: 'Standing', t: 'select', opts: ['Allied', 'At war', 'Rival', 'Uneasy peace', 'Trade', 'Vassal', 'Overlord', 'Neutral'] },
          { k: 'detail', label: 'Detail', t: 'text' }, unlock ] },
      ] },
      { id: 'look', label: 'Look', fields: [
        { k: 'architecture', label: 'Architecture', t: 'long', visual: 1 },
        { k: 'landmarks', label: 'Landmarks', t: 'list', visual: 1, story: 1, of: [
          { k: 'name', label: 'Name', t: 'text' }, { k: 'detail', label: 'Detail', t: 'long' } ] },
        { k: 'palette', label: 'Palette', t: 'colors', visual: 1 },
        { k: 'images', label: 'Gallery', t: 'images', visual: 1 },
      ] },
      { id: 'scenes', label: 'Scenes', fields: [
        { k: 'scenes', label: 'Scenes', t: 'list', story: 1, of: [ // spots where the story can play, see world.js
          { k: 'name', label: 'Name', t: 'text' }, { k: 'view', label: 'View', t: 'select', opts: ['Establishing', 'Street level', 'Interior', 'From above', 'Landmark', 'Edge'] },
          { k: 'time', label: 'Time', t: 'select', opts: ['Day', 'Dawn', 'Dusk', 'Night', 'Rain', 'Snow', 'Fog'] },
          { k: 'look', label: 'What we see', t: 'long' }, { k: 'hook', label: 'What can happen here', t: 'long' }, { k: 'image', label: 'Image', t: 'images' }, unlock ] },
      ] },
      { id: 'traits', label: 'Shared traits', fields: [
      { k: 'gifts', label: 'Special abilities', t: 'refs', ref: 'power', story: 1, create: 1, invent: 1 }, // run in the group, had by some, see gifts.js
      { k: 'sharedTraits', label: 'Shared traits', t: 'list', story: 1, of: [ // every member has these, see kin.js
        { k: 'name', label: 'Trait', t: 'text' }, { k: 'colors', label: 'Allowed colors', t: 'colors' }, { k: 'detail', label: 'Look', t: 'text' } ] },
      ] },
    ],
  },
  character: {
    label: 'Character', plural: 'Characters', icon: 'user',
    sections: [
      { id: 'core', label: 'Profile', fields: [
        { k: 'epithet', label: 'Epithet', t: 'text', story: 1 },
        { k: 'aliases', label: 'Aliases', t: 'tags', story: 1 },
        { k: 'pronunciation', label: 'Pronunciation', t: 'text', voice: 1, auto: 'say', manual: 1 },
        { k: 'role', label: 'Role', t: 'select', story: 1, opts: ['Protagonist', 'Deuteragonist', 'Antagonist', 'Rival', 'Mentor', 'Ally', 'Supporting', 'Minor', 'Background'] },
        { k: 'species', label: 'Species', t: 'text', story: 1, visual: 1 },
        { k: 'gender', label: 'Gender', t: 'select', opts: ['Male', 'Female', 'Non-binary', 'Genderless', 'Unknown'], story: 1, visual: 1, voice: 1 },
        { k: 'age', label: 'Age', t: 'text', story: 1, visual: 1, voice: 1 },
        { k: 'birthday', label: 'Birthday', t: 'text' },
        { k: 'status', label: 'Status', t: 'select', edit: 'Status at the start', story: 1, opts: STATUSES }, // what happens later is in life, see life.js
        { k: 'origin', label: 'Origin', t: 'ref', ref: 'location', story: 1 },
        { k: 'affiliation', label: 'Affiliation', t: 'refs', ref: 'faction', story: 1, create: 1 },
        { k: 'occupation', label: 'Occupation', t: 'text', story: 1 },
        { k: 'summary', label: 'Summary', t: 'long', story: 1 },
      ] },
      { id: 'life', label: 'Timeline', fields: [
        { k: 'entrance', label: 'First introduced', t: 'unlock', manual: 1 }, // stays out of every chapter before it, see casting.js
        { k: 'life', label: 'Events', t: 'list', story: 1, manual: 1, of: [ // see life.js
          { k: 'event', label: 'Event', t: 'select', opts: EVENTS }, { k: 'unlock', label: 'Happens in', t: 'unlock' },
          { k: 'who', label: 'By or with', t: 'ref', ref: 'character' }, { k: 'place', label: 'Where', t: 'ref', ref: 'location' },
          { k: 'group', label: 'Group', t: 'ref', ref: 'faction' }, { k: 'detail', label: 'What happens', t: 'long' } ] },
      ] },
      { id: 'look', label: 'Appearance', fields: [
        { k: 'concept', label: 'Concept', t: 'long', visual: 1 },
        { k: 'likeness', label: 'Likeness photo', t: 'images', source: 1 },
        { k: 'height', label: 'Height', t: 'text', visual: 1, measure: heightText },
        { k: 'build', label: 'Build', t: 'text', visual: 1 },
        { k: 'face', label: 'Face', t: 'text', visual: 1 },
        { k: 'hair', label: 'Hair', t: 'text', visual: 1 },
        { k: 'eyes', label: 'Eyes', t: 'text', visual: 1 },
        { k: 'skin', label: 'Skin', t: 'text', visual: 1 },
        { k: 'marks', label: 'Distinguishing marks', t: 'text', visual: 1 },
        { k: 'palette', label: 'Locked colors', t: 'colors', visual: 1, parts: 1 },
        { k: 'views', label: 'Reference sheet', t: 'images', visual: 1, slots: ['Front', 'Left', 'Right', 'Three-quarter', 'Back', 'Close-up', 'Expressions'], sheet: 1 },
      ] },
      { id: 'outfits', label: 'Outfits', fields: [
        { k: 'outfits', label: 'Outfits', t: 'list', visual: 1, of: [
          { k: 'name', label: 'Name', t: 'text' }, { k: 'description', label: 'Description', t: 'long' },
          { k: 'colors', label: 'Colors', t: 'colors' }, { k: 'image', label: 'Image', t: 'images' }, unlock ] },
        { k: 'wearStyle', label: 'Uniform worn', t: 'text', manual: 1 }, // personal touch on any uniform; data.dress holds the default clothes
      ] },
      { id: 'stats', label: 'Stats', fields: [ // which stats there are is up to the series, see stats.js
        { k: 'stats', label: 'Stats', t: 'stats', story: 1, manual: 1 },
        { k: 'growth', label: 'Growth', t: 'list', manual: 1, of: [ // new values from a chapter or episode on
          { k: 'detail', label: 'What changed', t: 'text' }, { k: 'stats', label: 'Stats', t: 'stats' }, { k: 'unlock', label: 'From', t: 'unlock' } ] },
      ] },
      { id: 'abilities', label: 'Abilities', fields: [
        { k: 'fighting', label: 'Fighting style', t: 'long', story: 1 },
        { k: 'gifts', label: 'Special abilities', t: 'list', story: 1, manual: 1, of: [ // what they reached of an ability that runs in their clan, see gifts.js
          { k: 'power', label: 'Ability', t: 'ref', ref: 'power' }, { k: 'stage', label: 'Stage', t: 'text' }, { k: 'detail', label: 'What awakened it', t: 'text' }, unlock ] },
        { k: 'abilities', label: 'Abilities', t: 'list', story: 1, of: [
          { k: 'name', label: 'Name', t: 'text' },
          { k: 'type', label: 'Type', t: 'select', opts: ['Offensive', 'Defensive', 'Support', 'Movement', 'Sensory', 'Transformation', 'Passive', 'Ultimate', 'Skill'] },
          { k: 'rank', label: 'Rank', t: 'text' },
          { k: 'description', label: 'Effect', t: 'long' },
          { k: 'visual', label: 'Visual effect', t: 'long', visual: 1 },
          { k: 'limits', label: 'Cost & limits', t: 'text' },
          { k: 'chant', label: 'Call-out', t: 'text', voice: 1, quote: 1 }, unlock ] },
      ] },
      { id: 'gear', label: 'Weapons & Tools', fields: [
        { k: 'gear', label: 'Weapons & tools', t: 'refs', ref: 'item', create: 1, story: 1, visual: 1 },
      ] },
      { id: 'forms', label: 'Transformations', fields: [
        { k: 'forms', label: 'Transformations', t: 'list', visual: 1, story: 1, of: [
          { k: 'name', label: 'Name', t: 'text' }, { k: 'trigger', label: 'Trigger', t: 'text' },
          { k: 'appearance', label: 'Appearance changes', t: 'long', visual: 1 },
          { k: 'effects', label: 'Power changes', t: 'long' }, { k: 'cost', label: 'Duration & cost', t: 'text' },
          { k: 'image', label: 'Image', t: 'images' }, unlock ] },
      ] },
      { id: 'mind', label: 'Personality', fields: [
        { k: 'traits', label: 'Traits', t: 'tags', story: 1, voice: 1 },
        { k: 'goals', label: 'Goals', t: 'long', story: 1 },
        { k: 'fears', label: 'Fears', t: 'text', story: 1 },
        { k: 'likes', label: 'Likes', t: 'tags', story: 1 },
        { k: 'dislikes', label: 'Dislikes', t: 'tags', story: 1 },
        { k: 'speech', label: 'Speech style', t: 'text', story: 1, voice: 1 },
        { k: 'catchphrases', label: 'Catchphrases', t: 'tags', story: 1, voice: 1, quote: 1 },
      ] },
      { id: 'bonds', label: 'Relationships', fields: [
        { k: 'relations', label: 'Relationships', t: 'list', story: 1, of: [
          { k: 'target', label: 'Character', t: 'ref', ref: 'character' },
          { k: 'is', label: 'Is', t: 'select', opts: RELATION_KINDS }, // what this character is to the other; the user's own words are in series.data.relationTypes
          { k: 'they', label: 'Other side', t: 'text', manual: 1 }, // the other side's words, for relationships of the user's own
          { k: 'detail', label: 'Detail', t: 'text' }, unlock ] },
      ] },
      { id: 'story', label: 'History', fields: [
        { k: 'backstory', label: 'Backstory', t: 'long', story: 1 },
        { k: 'arcs', label: 'Story arcs', t: 'list', story: 1, of: [
          { k: 'name', label: 'Arc', t: 'text' }, { k: 'detail', label: 'What happens', t: 'long' }, unlock ] },
        { k: 'trivia', label: 'Trivia', t: 'list', of: [{ k: 'fact', label: 'Fact', t: 'text' }] },
      ] },
      { id: 'voice', label: 'Voice', fields: [
        { k: 'voiceGender', label: 'Voice gender', t: 'select', opts: GENDERS, voice: 1 },
        { k: 'voiceAge', label: 'Voice age', t: 'select', opts: AGES, voice: 1 },
        { k: 'voicePitch', label: 'Pitch', t: 'select', opts: PITCHES, voice: 1 },
        { k: 'voicePace', label: 'Pace', t: 'select', opts: PACES, voice: 1 },
        { k: 'voiceAccent', label: 'Accent', t: 'text', voice: 1 },
        { k: 'voiceLang', label: 'Language', t: 'select', opts: Object.values(LANGS), voice: 1, manual: 1 },
        { k: 'voiceTone', label: 'Tone', t: 'tags', voice: 1 },
        { k: 'voiceDesc', label: 'Manner', t: 'long', voice: 1 },
      ] },
    ],
  },
  faction: {
    label: 'Faction', plural: 'Factions', icon: 'flag',
    sections: [{ id: 'core', label: 'Overview', fields: [
      { k: 'kind', label: 'Kind', t: 'select', story: 1, opts: ['Nation', 'Clan', 'Guild', 'Order', 'Army', 'Crew', 'Cult', 'Company', 'School', 'Family', 'Other'] },
      { k: 'status', label: 'Status', t: 'select', story: 1, opts: ['Active', 'Hidden', 'Declining', 'Fallen', 'Disbanded', 'Legendary'] },
      { k: 'motto', label: 'Motto', t: 'text', story: 1, quote: 1 },
      { k: 'summary', label: 'Summary', t: 'long', story: 1 },
      { k: 'crest', label: 'Emblem', t: 'images', visual: 1, emblem: 1 }, // one mark on a transparent background, see emblem.js
      { k: 'leader', label: 'Leader', t: 'ref', ref: 'character', story: 1 },
      { k: 'parent', label: 'Part of', t: 'ref', ref: 'faction', story: 1 },
      { k: 'base', label: 'Base', t: 'ref', ref: 'location', story: 1 },
      { k: 'territory', label: 'Territory', t: 'refs', ref: 'location', story: 1 },
      { k: 'powers', label: 'Known for', t: 'refs', ref: 'power', story: 1, create: 1, invent: 1 },
      { k: 'allies', label: 'Allies', t: 'refs', ref: 'faction', story: 1 },
      { k: 'rivals', label: 'Rivals', t: 'refs', ref: 'faction', story: 1 },
      { k: 'goals', label: 'Goals', t: 'long', story: 1 },
      { k: 'emblem', label: 'Emblem & colors', t: 'text', visual: 1 },
      { k: 'palette', label: 'Palette', t: 'colors', visual: 1 },
      { k: 'images', label: 'Gallery', t: 'images', visual: 1 },
    ] },
    { id: 'ranks', label: 'Ranks', tab: 'Ranks & uniforms', fields: [
      { k: 'ranks', label: 'Ranks', t: 'list', story: 1, of: [ // highest first
        { k: 'name', label: 'Rank', t: 'text' }, { k: 'insignia', label: 'Insignia', t: 'text' }, { k: 'duties', label: 'Duties', t: 'long' } ] },
    ] },
    { id: 'traits', label: 'Shared traits', fields: [
      { k: 'gifts', label: 'Special abilities', t: 'refs', ref: 'power', story: 1, create: 1, invent: 1 }, // run in the group, had by some, see gifts.js
      { k: 'sharedTraits', label: 'Shared traits', t: 'list', story: 1, of: [ // every member has these, see kin.js
        { k: 'name', label: 'Trait', t: 'text' }, { k: 'colors', label: 'Allowed colors', t: 'colors' }, { k: 'detail', label: 'Look', t: 'text' } ] },
    ] },
    { id: 'history', label: 'History & culture', fields: [
      { k: 'founded', label: 'Founded', t: 'text', story: 1 },
      { k: 'founders', label: 'Founders', t: 'tags', story: 1 },
      { k: 'history', label: 'History', t: 'long', story: 1 },
      { k: 'culture', label: 'Culture & customs', t: 'long', story: 1 },
      { k: 'structure', label: 'How it is run', t: 'long', story: 1 },
      { k: 'notable', label: 'Notable members', t: 'tags', story: 1 },
    ] }],
  },
  uniform: {
    label: 'Uniform', plural: 'Uniforms', icon: 'shirt',
    sections: [
      { id: 'core', label: 'Who wears it', fields: [
        { k: 'occasion', label: 'Worn', t: 'select', story: 1, opts: ['Everyday', 'On duty', 'Battle', 'Training', 'Ceremony', 'Formal', 'Travel', 'Cold weather', 'Undercover'] },
        { k: 'factions', label: 'Affiliations', t: 'refs', ref: 'faction', story: 1, create: 1 },
        { k: 'places', label: 'Nations & places', t: 'refs', ref: 'location', story: 1 },
        { k: 'ranks', label: 'Ranks', t: 'tags', story: 1, ranks: 1 },
        { k: 'wearers', label: 'Also issued to', t: 'refs', ref: 'character', story: 1, manual: 1 },
        { k: 'summary', label: 'Meaning & rules', t: 'long', story: 1 }, unlock,
      ] },
      { id: 'look', label: 'Design', fields: [
        { k: 'description', label: 'Garments', t: 'long', visual: 1 },
        { k: 'accessories', label: 'Headwear & accessories', t: 'text', visual: 1 },
        { k: 'insignia', label: 'Emblem & where it sits', t: 'text', visual: 1 },
        { k: 'materials', label: 'Materials', t: 'text', visual: 1 },
        { k: 'palette', label: 'Colors', t: 'colors', visual: 1 },
        { k: 'images', label: 'Images', t: 'images', visual: 1 },
      ] },
    ],
  },
  power: {
    label: 'Power', plural: 'Powers', icon: 'zap',
    sections: [
      { id: 'core', label: 'Overview', fields: [
        { k: 'kind', label: 'Kind', t: 'select', story: 1, opts: ['Technique', 'Bloodline', 'Element', 'Fighting style', 'Spell', 'Seal', 'Summoning', 'Blessing', 'Curse', 'Other'] },
        { k: 'factions', label: 'Belongs to', t: 'refs', ref: 'faction', story: 1 },
        { k: 'users', label: 'Users', t: 'refs', ref: 'character', story: 1 },
        { k: 'parent', label: 'Form of', t: 'ref', ref: 'power', story: 1 },
        { k: 'rank', label: 'Level', t: 'text', story: 1 },
        { k: 'summary', label: 'Summary', t: 'long', story: 1 }, unlock,
      ] },
      { id: 'rules', label: 'Rules', fields: [
        { k: 'effect', label: 'What it does', t: 'long', story: 1 },
        { k: 'gained', label: 'How it is gained', t: 'long', story: 1 },
        { k: 'limits', label: 'Cost & limits', t: 'long', story: 1 },
        { k: 'counters', label: 'Weak against', t: 'text', story: 1 },
        { k: 'boosts', label: 'Stats while in use', t: 'stats', story: 1 }, // points added, see gifts.js
        { k: 'stages', label: 'Stages', t: 'list', story: 1, of: [ // weakest first
          { k: 'name', label: 'Name', t: 'text' }, { k: 'description', label: 'Effect', t: 'long' }, { k: 'visual', label: 'Look', t: 'text', visual: 1 }, { k: 'boosts', label: 'Stats while in use', t: 'stats' }, unlock ] },
      ] },
      { id: 'look', label: 'Look', fields: [
        { k: 'visual', label: 'What it looks like', t: 'long', visual: 1 },
        { k: 'palette', label: 'Colors', t: 'colors', visual: 1 },
        { k: 'images', label: 'Gallery', t: 'images', visual: 1 },
      ] },
    ],
  },
  creature: {
    label: 'Creature', plural: 'Creatures', icon: 'paw',
    sections: [
      { id: 'core', label: 'Overview', fields: [
        { k: 'kind', label: 'Kind', t: 'select', story: 1, opts: ['Beast', 'Mythical beast', 'Spirit', 'Demon', 'Dragon', 'Summon', 'Undead', 'Machine', 'People', 'Other'] },
        { k: 'places', label: 'Found in', t: 'refs', ref: 'location', story: 1 },
        { k: 'factions', label: 'Tied to', t: 'refs', ref: 'faction', story: 1 },
        { k: 'partners', label: 'Partners', t: 'refs', ref: 'character', story: 1 },
        { k: 'danger', label: 'Danger', t: 'select', story: 1, opts: ['Harmless', 'Wary', 'Dangerous', 'Deadly', 'World-ending'] },
        { k: 'summary', label: 'Summary', t: 'long', story: 1 }, unlock,
      ] },
      { id: 'nature', label: 'Nature', fields: [
        { k: 'behavior', label: 'Behavior', t: 'long', story: 1 },
        { k: 'speech', label: 'Speech', t: 'text', story: 1 },
        { k: 'weakness', label: 'Weakness', t: 'text', story: 1 },
        { k: 'origin', label: 'Origin', t: 'long', story: 1 },
        { k: 'abilities', label: 'Abilities', t: 'list', story: 1, of: [
          { k: 'name', label: 'Name', t: 'text' }, { k: 'description', label: 'Effect', t: 'long' }, { k: 'visual', label: 'Visual effect', t: 'long', visual: 1 }, { k: 'limits', label: 'Cost & limits', t: 'text' }, unlock ] },
      ] },
      { id: 'look', label: 'Design', fields: [
        { k: 'appearance', label: 'Appearance', t: 'long', visual: 1 },
        { k: 'size', label: 'Size', t: 'text', visual: 1 },
        { k: 'palette', label: 'Colors', t: 'colors', visual: 1 },
        { k: 'images', label: 'Gallery', t: 'images', visual: 1 },
      ] },
    ],
  },
  item: {
    label: 'Item', plural: 'Items', icon: 'gem',
    sections: [
      { id: 'core', label: 'Overview', fields: [
        { k: 'kind', label: 'Kind', t: 'select', story: 1, opts: ['Weapon', 'Tool', 'Armor', 'Artifact', 'Relic', 'Vehicle', 'Consumable', 'Document', 'Other'] },
        { k: 'owner', label: 'Owner', t: 'ref', ref: 'character', story: 1 },
        { k: 'summary', label: 'Summary', t: 'long', story: 1 },
        { k: 'description', label: 'Description', t: 'long', story: 1 },
        { k: 'powers', label: 'History & lore', t: 'long', story: 1 }, unlock,
      ] },
      { id: 'abilities', label: 'Abilities', fields: [
        { k: 'abilities', label: 'Abilities', t: 'list', story: 1, of: [
          { k: 'name', label: 'Name', t: 'text' }, { k: 'description', label: 'Effect', t: 'long' },
          { k: 'visual', label: 'Visual effect', t: 'long', visual: 1 }, { k: 'limits', label: 'Cost & limits', t: 'text' }, unlock ] },
      ] },
      { id: 'look', label: 'Design', fields: [
        { k: 'appearance', label: 'Appearance', t: 'long', visual: 1 },
        { k: 'materials', label: 'Materials', t: 'text', visual: 1 },
        { k: 'size', label: 'Size', t: 'text', visual: 1 },
        { k: 'palette', label: 'Colors', t: 'colors', visual: 1 },
        { k: 'images', label: 'Gallery', t: 'images', visual: 1 },
      ] },
    ],
  },
  lore: {
    label: 'Lore', plural: 'Lore', icon: 'scroll',
    sections: [{ id: 'core', label: 'Entry', fields: [
      { k: 'category', label: 'Category', t: 'select', story: 1, opts: ['History', 'Myth', 'Religion', 'Technology', 'Magic', 'Species', 'Language', 'Custom', 'Event', 'Parameter', 'Other'] },
      { k: 'topic', label: 'Topic', t: 'text', story: 1 },
      { k: 'world', label: 'World', t: 'ref', ref: 'world', story: 1 },
      { k: 'summary', label: 'Summary', t: 'long', story: 1 },
      { k: 'body', label: 'Full entry', t: 'long', story: 1 },
      { k: 'images', label: 'Gallery', t: 'images' }, unlock,
    ] }],
  },
};

// How long AI-written values should be. Picks and labels are a word or two; only prose fields get sentences.
const KIN = { gifts: '0-1 items, 1-4 words each, only where this world has powers: the one ability that runs in the blood or teaching of this group and awakens in some of its members, never something everybody can learn', sharedTraits: '2-5 items', 'sharedTraits.name': '1-2 words, a body part or feature: Hair, Eyes, Skin, Marks, Ears, Face, Build...', 'sharedTraits.detail': '2-8 words, shape or feature, no color' };
const LEN = {
  character: {
    epithet: '2-4 words', aliases: '0-3 items, 1-3 words each', species: '1-2 words', age: '1-2 words, a number', birthday: '1-3 words, month and day', occupation: '1-3 words', summary: '2-3 sentences',
    concept: '1 sentence', height: '1-3 words, always a number, never a word like tall, e.g. 178 cm (5\'10")', build: '1-4 words', face: '2-8 words', hair: '2-8 words', eyes: '1-4 words', skin: '1-3 words', marks: '1-8 words',
    traits: '4-6 items, 1-2 words each', goals: '1-2 words, e.g. Avenge Father', fears: '1-2 words, e.g. Deep water', likes: '3-5 items, 1-2 words each', dislikes: '3-5 items, 1-2 words each', speech: '1-2 words, e.g. Blunt', catchphrases: '1-2 lines, 2-5 words each',
    backstory: '4-8 sentences in 1-2 short paragraphs', voiceAccent: '1-3 words, e.g. British RP, Kansai, Neutral American', voiceTone: '2-4 items, 1-2 words each, from Warm, Rich, Gravelly, Husky, Breathy, Soft, Bright, Nasal, Crisp, Sharp, with Slightly or Very in front where it fits', voiceDesc: '8-18 words on texture, rhythm and habits; no gender, age, pitch or accent, they have their own fields',
    outfits: '1 item', fighting: '1-2 sentences on stance, range, rhythm and what they do under pressure; for someone who does not fight, how they handle danger', abilities: '1-4 items, only what their part in the story needs: powers or fighting techniques where this world has them, else trained skills that decide a scene, never chores, hobbies or everyday tasks', forms: '1 item', arcs: '2-3 items', trivia: '2-3 items', relations: '1-4 items',
    'outfits.name': '2-4 words', 'outfits.description': '1-2 sentences',
    'abilities.name': '1-4 words', 'abilities.rank': '1 word, e.g. S', 'abilities.description': '1 sentence', 'abilities.visual': '1 sentence', 'abilities.limits': '2-6 words', 'abilities.chant': '1-5 words',
    'forms.name': '1-4 words', 'forms.trigger': '1-5 words', 'forms.appearance': '1-2 sentences', 'forms.effects': '1 sentence', 'forms.cost': '1-5 words',
    'relations.detail': '2-6 words', 'life.detail': '1 sentence', 'arcs.name': '2-5 words', 'arcs.detail': '1-2 sentences', 'trivia.fact': '1 sentence',
  },
  world: { tone: '2-5 words', era: '1-4 words', genre: '2-4 items, 1-2 words each', 'laws.rule': '3-8 words', 'laws.detail': '1-2 sentences' },
  location: { ...KIN, climate: '2-6 words', population: 'a number or 1-3 words', government: '1-4 words', 'landmarks.name': '1-4 words', 'landmarks.detail': '1-2 sentences', tensions: '1-2 sentences', ties: '1-4 items', 'ties.detail': '3-10 words', scenes: '3-4 items', 'scenes.name': '2-5 words', 'scenes.look': '1-2 sentences, what is visible, no people', 'scenes.hook': '1 sentence' },
  faction: { ...KIN, motto: '3-8 words', powers: '0-4 items, 1-4 words each, signature techniques or bloodlines', founded: '1-5 words', founders: '1-3 names', notable: '3-8 names', history: '3-6 sentences', emblem: '1 sentence', palette: '2-4 colors', ranks: '4-8 items, highest first', 'ranks.name': '1-3 words', 'ranks.insignia': '3-10 words, what shows it on clothing', 'ranks.duties': '1 sentence' },
  uniform: { summary: '1-2 sentences', description: '2-3 sentences, garments from head to shoes', accessories: '2-12 words', insignia: '3-12 words', materials: '2-6 words', palette: '2-5 colors', ranks: '0-4 items, empty when every rank wears it' },
  power: { rank: '1-2 words', counters: '2-8 words', stages: '0-4 items, weakest first', 'stages.name': '1-4 words', 'stages.description': '1 sentence', 'stages.visual': '3-10 words' },
  creature: { speech: '1-4 words', weakness: '2-8 words', size: '1-5 words', abilities: '0-3 items, what makes it a danger or a wonder in the story', 'abilities.name': '1-4 words', 'abilities.description': '1 sentence', 'abilities.visual': '1 sentence', 'abilities.limits': '2-8 words' },
  item: { materials: '2-6 words', size: '1-4 words', abilities: '0-2 items, none for an ordinary object', 'abilities.name': '1-4 words', 'abilities.limits': '3-10 words' },
  lore: { topic: '1-3 words', body: '1-3 paragraphs' },
};
const LEN_DEFAULT = { text: 'short phrase, under 10 words', long: '2-4 sentences', tags: '1-3 words each' };
// key: field key, or "list.sub" for a field inside a list item.
export const lenOf = (type, key, f) => LEN[type]?.[key] || LEN_DEFAULT[f?.t] || '';

export const CANON = ['world', 'location', 'character', 'faction', 'uniform', 'power', 'creature', 'item', 'lore'];
export const CODEX = ['faction', 'uniform', 'power', 'item', 'creature', 'lore'];
export const PRODUCTION = { chapter: 'Manga chapter', episode: 'Anime episode' };

export const fieldsOf = (type) => (TYPES[type]?.sections || []).flatMap((s) => s.fields);
export const fieldOf = (type, k) => fieldsOf(type).find((f) => f.k === k);

// A record created from a typed name gets its kind from the name ("Uchiha Clan" -> Clan).
export function kindFromName(type, name) {
  const opts = fieldOf(type, 'kind')?.opts || [];
  const words = String(name || '').toLowerCase().split(/[^\p{L}]+/u);
  return opts.find((o) => words.includes(o.toLowerCase())) || '';
}

// Ref values are ids; a typed name that was never created stays as text until it is.
export const isId = (v) => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);

export function isEmpty(v) {
  if (v == null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.values(v).every(isEmpty);
  return false;
}

// "Revealed at" check: is this fact canon at a given story point?
// unlock = { manga: chapterNo, anime: episodeNo }; point = { track: 'manga'|'anime', at: n }
export function revealed(unlockVal, point) {
  if (!point || !unlockVal) return true;
  const n = Number(unlockVal[point.track]);
  return !n || n <= point.at;
}

export const SHOT_TYPES = ['Extreme wide', 'Wide', 'Full', 'Medium', 'Medium close-up', 'Close-up', 'Extreme close-up', 'Over-the-shoulder', 'POV', 'Insert'];
export const ANGLES = ['Eye level', 'Low angle', 'High angle', "Bird's eye", "Worm's eye", 'Dutch'];
export const MOVES = MOVE_NAMES;

// ---------- Production pipeline ----------
// Every chapter / episode moves through these stages. Each stage is approved against a
// signature of its content; editing an approved stage re-opens it and marks later stages stale.
export const STAGES = [
  { id: 'script', label: 'Script' },
  { id: 'board', label: 'Storyboard' },
  { id: 'production', label: 'Production' },
  { id: 'delivery', label: 'Delivery' },
];

// Delivery formats. The director plans different jobs for each.
// picture: image | video (every shot) | key (video only for key shots, stills elsewhere)
export const FORMATS = {
  manga: [
    { id: 'studio', label: 'Studio manga', picture: 'image', note: 'Inked pages, full lettering' },
    { id: 'stills', label: 'Still-image manga', picture: 'image', note: 'One illustration per panel' },
    { id: 'webtoon', label: 'Vertical webtoon', picture: 'image', color: true, vertical: true, note: 'Full color, vertical scroll' },
  ],
  anime: [
    { id: 'full', label: 'Full animation', picture: 'video', audio: true, note: 'Video clip for every shot' },
    { id: 'limited', label: 'Limited animation', picture: 'key', audio: true, note: 'Animated key shots, camera moves on stills' },
    { id: 'motion', label: 'Motion comic', picture: 'image', audio: true, note: 'Stills with pans, a narrator, music and SFX' },
  ],
};
export const formatOf = (medium, id) => FORMATS[medium].find((f) => f.id === id) || FORMATS[medium][medium === 'manga' ? 0 : 1];
export const BEAT_KINDS = ['action', 'line', 'thought', 'caption', 'sfx', 'music', 'transition'];
export const CUE_KINDS = ['music', 'sfx', 'ambience'];

// Coerce record data to the shapes its fields expect. AI drafts and old saves can
// hold a string where a list belongs (or an object where text belongs); the UI
// assumes schema shapes, so everything is normalized on read and on AI write.
const str = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(str).filter(Boolean).join(', ');
  if (typeof v === 'object') return Object.values(v).map(str).filter(Boolean).join('; ');
  return '';
};
const idOf = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.id === 'string' ? v.id : '');
const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const nid = () => Math.random().toString(36).slice(2, 10);

// A hex written inside the name ("Charcoal (#242429) – haori") becomes the swatch when none was picked.
const HEX_IN = /\s*\(?\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b\s*\)?/i;
function colorOf(c) {
  const m = c.name.match(HEX_IN), unset = typeof c.hex !== 'string' || !c.hex || c.hex.toLowerCase() === '#888888';
  if (m && unset) return { ...c, hex: m[1].toLowerCase(), name: c.name.replace(HEX_IN, '').replace(/\s+/g, ' ').trim() };
  return { ...c, hex: typeof c.hex === 'string' && c.hex ? c.hex : '#888888' };
}

function coerce(f, v) {
  switch (f.t) {
    case 'text': case 'long': case 'select': return f.measure ? f.measure(str(v)) : str(v);
    case 'num': { const n = Number(v); return v === '' || v == null || Number.isNaN(n) ? '' : n; }
    case 'tags': return (typeof v === 'string' ? v.split(/[,;\n]/) : arr(v)).map((x) => str(x).trim()).filter(Boolean);
    case 'ref': return idOf(v);
    case 'refs': return arr(v).map(idOf).filter(Boolean);
    case 'colors': return arr(v).map((c) => {
      if (typeof c === 'string') return /^#[0-9a-f]{3,8}$/i.test(c.trim()) ? { hex: c.trim(), name: '' } : colorOf({ name: c });
      return c && typeof c === 'object' ? colorOf({ ...c, name: str(c.name) }) : null;
    }).filter(Boolean);
    case 'images': return arr(v).filter((x) => x && typeof x === 'object');
    case 'stats': return cleanStats(v);
    case 'unlock': return v && typeof v === 'object' && !Array.isArray(v) ? v : undefined;
    case 'list': {
      const first = f.of.find((s) => s.t === 'text' || s.t === 'long' || s.t === 'ref')?.k;
      return arr(v).map((it) => {
        if (it == null) return null;
        const o = typeof it === 'object' && !Array.isArray(it) ? it : { [first]: str(it) };
        const out = { ...o, id: typeof o.id === 'string' && o.id ? o.id : nid() };
        for (const s of f.of) if (s.k in o) { const c = coerce(s, o[s.k]); if (c === undefined) delete out[s.k]; else out[s.k] = c; }
        return out;
      }).filter(Boolean);
    }
    default: return v;
  }
}

export function normalizeData(type, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  if (type === 'param') return normalizeParam(data);
  // A file or folder the user added on the Story page (shared/files.js).
  if (type === 'note') return { ...data, folder: !!data.folder, parent: idOf(data.parent), text: str(data.text) };
  if (type === 'chapter' || type === 'episode') {
    const out = { ...data };
    if ('synopsis' in out) out.synopsis = str(out.synopsis);
    if ('hook' in out) out.hook = str(out.hook);
    if ('moments' in out) out.moments = (typeof out.moments === 'string' ? out.moments.split('\n') : arr(out.moments)).map((m) => str(m?.text ?? m));
    if ('cast' in out) out.cast = arr(out.cast).map(idOf).filter(Boolean);
    // What it leaves different for each character: [{ id, who, text }]
    if ('changes' in out) out.changes = arr(out.changes).filter((c) => c && typeof c === 'object').map((c) => ({ id: c.id || nid(), who: idOf(c.who), text: str(c.text), ...(eventOf(c.event) ? { event: eventOf(c.event) } : {}) }));
    return out;
  }
  const fields = fieldsOf(type);
  if (!fields.length) return data;
  const out = { ...data };
  for (const f of fields) {
    if (!(f.k in out) || out[f.k] == null) continue;
    const c = coerce(f, out[f.k]);
    if (c === undefined) delete out[f.k]; else out[f.k] = c;
  }
  if (type === 'character' && out.palette) out.palette = assignParts(out.palette, out);
  if (type === 'character') for (const k of ['uniforms', 'passed', 'traitsOff', 'autoOff']) if (k in out) out[k] = arr(out[k]).map(idOf).filter(Boolean);
  if (type === 'character' && out.relations) out.relations = normalizeRelations(out.relations, out.gender);
  if (type === 'character' && 'standing' in out && (!out.standing || typeof out.standing !== 'object' || Array.isArray(out.standing))) out.standing = {};
  if (['character', 'power'].includes(type) && 'params' in out && (!out.params || typeof out.params !== 'object' || Array.isArray(out.params))) out.params = {};
  return out;
}
