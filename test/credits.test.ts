/** What the public is promised about sources, licences and privacy has to match the code. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { describe as about } from '../src/geo/describe';
import { LANGS, dict, loadLang } from '../src/ui/i18n';
import { linkHash, parseLink } from '../src/ui/trail';

const root = join(__dirname, '..'), read = (p: string) => readFileSync(join(root, p), 'utf8');
const files = (d: string): string[] => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : /\.(ts|css)$/.test(e.name) ? [`${d}/${e.name}`] : []));

describe('privacy', () => {
  it('every server in the code is known and named in the README', () => {
    const readme = read('README.md'), links = /^src\/ui\/(dialogs|index)\.ts$/ /* links to click on, nothing is fetched there */, seen = new Set<string>();
    for (const f of files('src').filter((f) => !links.test(f))) for (const m of read(f).matchAll(/https?:\/\/((?:\$\{\w+\}\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?=[\/'"`])/g)) if (!/^tiles\.invalid$|w3\.org$|^creativecommons\.org$/.test(m[1])) seen.add(m[1].replace(/^\$\{\w+\}/, '<dil>'));
    expect([...seen].sort()).toEqual(['<dil>.wikipedia.org', 'overturemaps-extras-us-west-2.s3.amazonaws.com', 's3.amazonaws.com', 'www.wikidata.org']); for (const s of seen) expect(readme, s).toContain(`\`${s}\``);
  });
  it('the address found by the own position names the neighbourhood, not the house', () => {
    expect(linkHash({ lat: 41.00861, lon: 28.98023, own: true })).toBe('#41.01,28.98'); expect(linkHash({ lat: 41.00861, lon: 28.98023 })).toBe('#41.0086,28.9802');
    expect(parseLink('#41.01,28.98')).toMatchObject({ lat: 41.01, lon: 28.98 });
  });
  it('is said in every language', async () => { for (const [l] of LANGS) { await loadLang(l); const d = dict(l); expect(d.abHosts, l).toMatch(/IP/); expect(new Set([d.abPrivacy, d.abNoTrack, d.abHosts]).size, l).toBe(3); } });
});
describe('licences', () => {
  it('the open data carries its notice and the texts it refers to', () => {
    const t = read('public/world/LICENSE.txt'); for (const w of ['© OpenStreetMap contributors', 'https://opendatacommons.org/licenses/odbl/1-0/', 'Copyright 2024 Foursquare Labs, Inc.', 'tools/worlddata']) expect(t).toContain(w);
    for (const m of t.matchAll(/licences\/[\w.-]+\.txt/g)) expect(existsSync(join(root, 'public/world', m[0])), m[0]).toBe(true);
    for (const f of ['places', 'transit']) expect(read(`public/world/${f}/index.json`).slice(0, 600)).toContain('ODbL 1.0');
    const release = /RELEASE = "([^"]+)"/.exec(read('tools/worlddata/overture.py'))![1]; expect(t).toContain(release);
  });
  it('a text from Wikipedia comes with its article and a link to its licence', async () => {
    const real = globalThis.fetch; globalThis.fetch = (async (u: string) => ({ ok: true, json: async () => (u.includes('wikidata') ? { entities: { Q243: { sitelinks: { enwiki: { title: 'Eiffel Tower' } } } } } : { type: 'standard', title: 'Eiffel Tower', extract: 'The Eiffel Tower is a lattice tower on the Champ de Mars in Paris.' }) })) as never;
    try { expect(await about({ id: 'x', name: 'Tour Eiffel', lon: 2.29, lat: 48.86, wikidata: 'Q243' }, 'en')).toMatchObject({ source: 'Wikipedia: Eiffel Tower', url: 'https://en.wikipedia.org/wiki/Eiffel_Tower', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' }); } finally { globalThis.fetch = real; }
  });
});
