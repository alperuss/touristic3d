/** Country dependent facts used all over the app. Extended by the style profiles in src/core/style.ts. */
const LEFT = new Set('AG AU BB BD BM BN BS BT BW CK CY DM FJ FK GB GD GG GY HK ID IE IM IN JE JM JP KE KI KN KY LC LK LS MO MS MT MU MV MW MY MZ NA NF NP NR NU NZ PG PK PN SB SC SG SH SR SZ TC TH TK TL TO TT TV TZ UG VC VG VI WS ZA ZM ZW'.split(' '));
export const driveLeft = (country: string) => LEFT.has(country);
/** carriageway width factor against the European default */
export const roadScale = (country: string) => ({ US: 1.22, CA: 1.2, AU: 1.12, AE: 1.15, SA: 1.15, KW: 1.15, QA: 1.15, JP: 0.86, IT: 0.94, GR: 0.94, NL: 0.96, GB: 0.95 })[country] ?? 1;
/** colour of centre lines on two-way roads */
export const yellowCentre = (country: string) => ['US', 'CA', 'MX', 'BR', 'CO', 'PE', 'CL', 'AR', 'JP', 'KR', 'CN', 'TW', 'PH', 'NO', 'ZA'].includes(country);
