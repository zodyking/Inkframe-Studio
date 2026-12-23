// STUB until the read aloud branch lands
import { useState } from 'react';
export const level = () => 0;
export function useAloud() { const [auto, setAuto] = useState(true); return { speak: async () => 'done', stop() {}, pause() {}, resume() {}, prepare() {}, warm() {}, auto, setAuto, phase: 'idle', key: '', setup: true }; }
