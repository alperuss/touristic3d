/** The European landmarks by id, for models.ts. */
import type { Builder } from '../shrines/kit';
import type { EuroId } from './table';
import { notredame, sacrecoeur } from './europe';
import { towerbridge, westminster } from './europeLondon';
import { pantheon, stpeter, stpetersq } from './europeRome';
import { campanile, doge, florence, pisabap, pisadom, sanmarco } from './europeItaly';
import { rialto } from './europeVenice';
import { bridgetower, cologne, vitus } from './europeNorth';

export const EUROPE: Partial<Record<EuroId, (b: Builder) => void>> = { notredame, sacrecoeur, towerbridge, westminster, stpeter, stpetersq, pantheon, florence, sanmarco, doge, campanile, pisadom, pisabap, rialto, vitus, bridgetower, cologne };
