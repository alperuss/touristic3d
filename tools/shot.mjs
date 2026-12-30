#!/usr/bin/env node
/**
 * Screenshot one or more pages of the dev server in headless Chromium (software WebGL).
 *   node tools/shot.mjs out.png "http://127.0.0.1:5173/dev/bus.html?cam=8,3,9" [out2.png url2 ...] [--w 1280 --h 720 --timeout 120 --eval "js" --wait 0]
 * Waits for window.__ready === true. Prints console errors and the time per page. All pages share one browser.
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const args = process.argv.slice(2), opt = { w: 1280, h: 720, timeout: 120, wait: 0, eval: '', dpr: 1 }, pos = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else pos.push(args[i]);
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
for (let i = 0; i < pos.length; i += 2) {
  const page = await browser.newPage({ viewport: { width: +opt.w, height: +opt.h }, deviceScaleFactor: +opt.dpr });
  const t = Date.now(), errs = [];
  page.on('console', (m) => { if (!/GPU stall/.test(m.text()) && (m.type() === 'error' || m.type() === 'warning' && /THREE|shader|WebGL/i.test(m.text()))) errs.push(m.text().slice(0, 1500)); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + (e.stack ?? e.message).slice(0, 1500)));
  try {
    await page.goto(pos[i + 1], { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', null, { timeout: opt.timeout * 1000, polling: 200 });
    if (opt.eval) { const r = await page.evaluate(opt.eval); if (r !== undefined) console.log('eval:', JSON.stringify(r)); }
    if (+opt.wait) await page.waitForTimeout(+opt.wait);
    await page.screenshot({ path: pos[i], timeout: 120000 });
    console.log(`${pos[i]}  ${Date.now() - t} ms`);
  } catch (e) { bad++; console.log(`FAILED ${pos[i + 1]}: ${e.message.slice(0, 300)}`); }
  for (const e of [...new Set(errs)].slice(0, 8)) console.log('  !', e);
  await page.close();
}
await browser.close(); process.exit(bad ? 1 : 0);
