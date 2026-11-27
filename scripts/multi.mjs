// Host + N players in separate browser contexts joining over real Trystero (Nostr) signalling.
// Usage: node scripts/multi.mjs [players=2] [campaignIndex=2] [lang=en]
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const key = readFileSync(join(root, '.env.local'), 'utf8').match(/OPENROUTER_API_KEY=(.+)/)[1].trim();
const N = Number(process.argv[2] ?? 2);
const campaign = Number(process.argv[3] ?? 2);
const lang = process.argv[4] ?? 'en';
const out = join(root, 'test-results', 'multi');
mkdirSync(out, { recursive: true });
const URL = process.env.GT_URL ?? 'http://localhost:5173/';
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

const browser = await chromium.launch({ channel: 'chrome' });
async function phone(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: lang === 'pl' ? 'pl-PL' : 'en-GB' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log(name, 'PAGEERROR', String(e)));
  await page.goto(URL);
  await page.evaluate(([n, l]) => { localStorage.setItem('gt.uiLang', l); localStorage.setItem('gt.name', n); localStorage.setItem('gt.sound', 'off'); }, [name, lang]);
  return page;
}
const shot = (p, n) => p.screenshot({ path: join(out, `${n}.png`) });

const host = await phone('Ola');
await host.reload();
await host.locator('.landing-actions .btn').first().click();
await host.locator('.pick-card').nth(campaign).click();
await host.waitForSelector('#key');
await host.fill('#key', key);
await host.locator('.settings-body .btn').first().click();
await host.locator('.hero-card .btn.primary').first().click();
const code = await host.locator('.room-code-big').innerText().then((s) => s.replace(/\s/g, ''));
log('room code', code);

const players = [];
for (let i = 0; i < N; i++) {
  const p = await phone(['Kuba', 'Zosia', 'Marek', 'Ewa', 'Tomek', 'Ala', 'Piotr'][i]);
  // the real flow: landing → Join a table → type the code
  await p.reload();
  await p.locator('.landing-actions .btn').last().click();
  await p.fill('#code', code);
  await p.waitForSelector('#name');
  await p.locator('.btn.primary').click();
  players.push(p);
}
for (const [i, p] of players.entries()) {
  await p.waitForSelector('.hero-card', { timeout: 60000 });
  log(`player ${i} connected`);
  await p.locator('.hero-card:not(.taken):not(.mine) .btn.primary').nth(i + 1).click();
  await p.waitForTimeout(800);
}
await host.waitForTimeout(1500);
await shot(host, 'host-lobby');
await shot(players[0], 'p1-lobby');
await host.locator('.begin-bar .btn').click();
log('begin');
for (const p of [host, ...players]) await p.waitForSelector('.game', { timeout: 30000 });
const waitBeat = async (n) => {
  await host.waitForFunction((k) => document.querySelectorAll('.beat-card-wrap').length >= k && !document.querySelector('.streaming'), n, { timeout: 120000 });
  await host.waitForTimeout(1500);
};
await waitBeat(2);
log('opening done');
await shot(players[0], 'p1-opening');

// play up to 6 beats: in combat everyone attacks; otherwise everyone acts
for (let b = 0; b < 6; b++) {
  const all = [host, ...players];
  const inCombat = await host.evaluate(() => !!document.querySelector('.in-combat'));
  log(`beat ${b + 3} combat=${inCombat}`);
  for (const [i, p] of all.entries()) {
    // answer any roll requests
    if (await p.locator('.roll-modal .btn.primary').count()) await p.locator('.roll-modal .btn.primary').click().catch(() => {});
    if (inCombat && (await p.locator('.combat-actions .act-btn.primary:not([disabled])').count())) {
      await p.locator('.combat-actions .act-btn.primary').click();
      if (await p.locator('.target-row .target').count()) await p.locator('.target-row .target').first().click();
    } else if (await p.locator('.composer textarea').count()) {
      const lines = ['I draw my weapon and charge the nearest ghoul!', 'I shoot at the ghoul dragging the chest.', 'I kneel by Maud and press on her wound.', 'I look around for more of them in the trees.'];
      await p.fill('.composer textarea', lines[(i + b) % lines.length]).catch(() => {});
      await p.locator('.composer .send').click().catch(() => {});
    }
  }
  // roll requests may arrive mid-beat
  const deadline = Date.now() + 120000;
  const before = await host.locator('.beat-card-wrap').count();
  while (Date.now() < deadline) {
    for (const p of all) if (await p.locator('.roll-modal .btn.primary').count()) { await p.locator('.roll-modal .btn.primary').click().catch(() => {}); log('rolled'); }
    const done = await host.evaluate((k) => document.querySelectorAll('.beat-card-wrap').length > k && !document.querySelector('.streaming'), before);
    if (done) break;
    await host.waitForTimeout(700);
  }
  await host.waitForTimeout(2500);
  await shot(players[0], `p1-beat${b + 3}`);
  await shot(host, `host-beat${b + 3}`);
  if (b === 1) await shot(players[1] ?? players[0], `p2-beat${b + 3}`);
}
const state = await host.evaluate(() => { const s = window.__gt.state; return { beat: s.beat.n, act: s.clock.act, combat: s.combat, enemies: s.enemies.map((e) => `${e.id}:${e.hp.cur}/${e.hp.max}:${e.status}`), heroes: s.heroes.filter((h) => h.playerId).map((h) => `${h.name} ${h.hp.cur}/${h.hp.max} ${h.conditions.join(',')}`), cost: s.cost, rejected: window.__gt.rejectedLog.length, seq: s.seq }; });
const p1seq = await players[0].evaluate(() => 1);
log('final', JSON.stringify(state, null, 1), p1seq);
await browser.close();
