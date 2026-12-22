import { Globe, MapPin, User, Flag, Gem, ScrollText, BookOpen, Clapperboard, Map as MapIcon, Mic, Images, Settings, Home, Library, Feather, Shirt, StickyNote } from 'lucide-react';
const M = { world: Globe, location: MapPin, character: User, faction: Flag, uniform: Shirt, item: Gem, lore: ScrollText, chapter: BookOpen, episode: Clapperboard, map: MapIcon, voice: Mic, assets: Images, settings: Settings, home: Home, story: Feather, note: StickyNote, codex: Library };
export function TypeIcon({ type, size = 16, ...p }) { const I = M[type] || ScrollText; return <I size={size} {...p} />; }
