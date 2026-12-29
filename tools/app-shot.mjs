#!/usr/bin/env node
/**
 * Drives the real app in headless Chromium and stops at the first fatal error instead of waiting.
 *   node tools/app-shot.mjs <outPrefix> "<url>" [--w 1100 --h 620 --max 55 --steps "js || js || ..." | --steps @file]
 * After the city is ready each step (an async function body with `app` and `wait(ms)`) runs and is followed by a screenshot <outPrefix>-<n>.png.
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const args = process.argv.slice(2), opt = { w: 1100, h: 620, max: 55, steps: '', dpr: 1 }, pos = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else pos.push(args[i]);
if (opt.steps.startsWith('@')) opt.steps = readFileSync(opt.steps.slice(1), 'utf8');
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's', left = () => opt.max * 1000 - (Date.now() - t0);
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: +opt.w, height: +opt.h }, deviceScaleFactor: +opt.dpr }), errs = new Map(); let fatal = '';
const note = (m, kill) => { m = m.slice(0, 700); errs.set(m, (errs.get(m) ?? 0) + 1); if (kill) fatal ||= m; };
page.on('console', (m) => { if (/GPU stall|Automatic fallback/.test(m.text())) return; if (m.type() === 'error' || m.type() === 'warning') note(`${m.type()}: ${m.text()}`, false); });
page.on('pageerror', (e) => note('PAGEERROR ' + (e.stack ?? e.message), true));
page.on('response', (r) => { if (r.status() >= 500) note(`HTTP ${r.status()} ${r.url()}`, true); });
const shot = async (n) => { await page.screenshot({ path: `${pos[0]}-${n}.png`, timeout: 40000 }); console.log(`${at()}  ${pos[0]}-${n}.png`); };
let code = 0;
try {
  await page.goto(pos[1], { waitUntil: 'commit' }); let last = '';
  for (;;) {
    if (fatal) throw new Error('stopped at the first fatal error'); if (left() < 0) throw new Error('time is up');
    const s = await page.evaluate(() => { const a = window.app; if (!a) return 'boot'; return a.booted ? 'ready' : 'loading ' + (a.stage ?? ''); }).catch(() => 'boot');
    if (s !== last) { console.log(`${at()}  ${s}`); last = s; } if (s === 'ready') break; await new Promise((r) => setTimeout(r, 150));
  }
  await shot(0); let n = 1;
  for (const js of opt.steps.split('||').map((x) => x.trim()).filter(Boolean)) { const r = await page.evaluate(`(async()=>{const app=window.app,wait=(ms)=>new Promise(r=>setTimeout(r,ms));${js}})()`); if (r !== undefined) console.log(`${at()}  step ${n}:`, JSON.stringify(r)?.slice(0, 1800)); await shot(n++); if (fatal) throw new Error('fatal error during a step'); }
} catch (e) { code = 1; console.log(`${at()}  FAILED ${e.message.slice(0, 400)}`); await shot('fail').catch(() => {}); }
for (const [m, n] of [...errs].slice(0, 12)) console.log(`  ! x${n} ${m}`);
await b.close(); process.exit(code);
