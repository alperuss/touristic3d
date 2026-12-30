/** Which generator builds which hero. */
import { Builder } from '../shrines/kit';
import { HEROES, type HeroId } from './table';
import { eiffel } from './eiffel';
import { blueMosque, galata, hagiaSophia, maiden, suleymaniye } from './istanbul';
import { colosseum, khafre, khufu, menkaure, parthenon, pisa, taj } from './ancient';
import { arc, brandenburg, carrousel, constantine, elizabethTower, severus } from './classics';

export const MAKE: Partial<Record<HeroId, (b: Builder) => void>> = { eiffel, hagiasophia: hagiaSophia, bluemosque: blueMosque, suleymaniye, galata, maiden, colosseum, parthenon, pisa, taj, khufu, khafre, menkaure, arc, brandenburg, bigben: elizabethTower, constantine, severus, carrousel };
export function buildHero(id: HeroId, lod: 0 | 1): Builder | null { const make = MAKE[id], h = HEROES.find((q) => q.id === id); if (!make || !h) return null; const b = new Builder(lod === 0); make(b); b.finish(0, 0, h.height); return b; }
