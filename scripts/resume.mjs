// Reconnect + resume checks over real signalling:
// 1) player reload rebinds their hero  2) host reload restores the table, player reconnects
// 3) Save and end for tonight → Continue → new room words → player reclaims hero automatically.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const key = readFileSync(join(root, '.env.local'), 'utf8').match(/OPENROUTER_API_KEY=(.+)/)[1].trim();
const out = join(root, 'test-results', 'resume');
mkdirSync(out, { recursive: true });
const URL = 'http://localhost:5173/';
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const results = {};

const browser = await chromium.launch({ channel: 'chrome' });
const mk = async (name) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log(name, 'PAGEERROR', String(e)));
  await p.goto(URL);
  await p.evaluate((n) => { localStorage.setItem('gt.name', n); localStorage.setItem('gt.sound', 'off'); localStorage.setItem('gt.uiLang', 'en'); }, name);
  return p;
};
const linkOf = (h) => h.evaluate(() => { const ah = JSON.parse(localStorage.getItem('gt.activeHost')); return `/#j=${ah.words}.${ah.secret}`; });
const beats = (p) => p.locator('.beat-card-wrap').count();
const waitIdle = (p, n) => p.waitForFunction((k) => document.querySelectorAll('.beat-card-wrap').length >= k && !document.querySelector('.streaming'), n, { timeout: 90000 });

const host = await mk('Host');
await host.goto(URL + '#/host');
await host.locator('.pick-card').first().click();
await host.fill('#key', key);
await host.locator('.settings-body .btn').first().click();
await host.waitForSelector('.settings .verdigris', { timeout: 20000 });
await host.locator('.hero-card .btn.primary').first().click();
const link1 = await linkOf(host);
const pl = await mk('Kuba');
await pl.goto(URL + link1.slice(1));
await pl.reload();
await pl.locator('.btn.primary').click();
await pl.waitForSelector('.hero-card', { timeout: 60000 });
await pl.locator('.hero-card:not(.mine) .btn.primary').nth(1).click();
await host.waitForTimeout(800);
await host.locator('.begin-bar .btn').click();
await pl.waitForSelector('.game', { timeout: 30000 });
await waitIdle(host, 2);
const heroName = await pl.locator('.hero-strip .smallcaps').first().textContent();
log('player hero', heroName);

// 1) player reload
await pl.reload(); // lands on #/game → redirected to the join link → auto-rejoins
for (let i = 0; i < 12; i++) {
  if (await pl.locator('.game').count()) break;
  await pl.waitForTimeout(3000);
  const st = await pl.evaluate(() => { const cr = window.__rt?.clientRoom; return { host: !!cr?.hostPeer, peers: cr?.rooms?.map((r) => Object.keys(r.getPeers()).length), html: document.querySelector('main')?.className }; });
  const hs = await host.evaluate(() => ({ peers: window.__rt.hostRoom.rooms.map((r) => Object.keys(r.getPeers()).length), players: window.__gt.state.players.map((p) => p.name + ':' + p.conn + ':' + p.heroId) }));
  log('wait', JSON.stringify(st), JSON.stringify(hs));
}
await pl.screenshot({ path: join(out, 'player-reload.png') });
await pl.waitForSelector('.game', { timeout: 5000 });
const heroAfter = await pl.locator('.hero-strip .smallcaps').first().textContent();
results.playerReload = heroAfter === heroName;
log('1) player reload rebinds hero:', results.playerReload);

// play one beat so there is something to save
await pl.fill('.composer textarea', 'I keep watch on the crowd.');
await pl.locator('.composer .send').click();
await host.fill('.composer textarea', 'I ask the priest what he fears.');
await host.locator('.composer .send').click();
await waitIdle(host, 3);
await host.waitForTimeout(1500);
const beatsBefore = await beats(host);

// 2) host reload → restore
await host.reload();
await host.waitForTimeout(1200);
await host.locator('.btn.primary').first().click(); // "Restore the last table"
await host.waitForSelector('.game', { timeout: 20000 });
await host.waitForTimeout(1500);
const restoredBeats = await beats(host);
for (let i = 0; i < 15; i++) {
  const st = await pl.evaluate(() => { const cr = window.__rt?.clientRoom; return { host: cr?.hostPeer?.peer?.slice(0, 6), peers: cr?.rooms?.map((r) => Object.keys(r.getPeers()).map((x) => x.slice(0, 6))) }; });
  const hp = await host.evaluate(() => window.__rt.hostRoom?.rooms.map((r) => Object.keys(r.getPeers()).length));
  log('after host reload', JSON.stringify(st), JSON.stringify(hp));
  if (await pl.evaluate(() => window.__rt?.clientRoom?.hostPeer && !document.querySelector('.overlay'))) break;
  await pl.waitForTimeout(4000);
}
const plConn = await pl.evaluate(() => window.__rt && !!window.__rt.clientRoom?.hostPeer);
results.hostReload = restoredBeats >= beatsBefore && plConn;
log(`2) host reload restored ${restoredBeats}/${beatsBefore} cards; player reconnected: ${plConn}`);
await host.screenshot({ path: join(out, 'host-restored.png') });
await pl.screenshot({ path: join(out, 'player-after-host-reload.png') });

// 3) save and end → continue → new words
await waitIdle(host, restoredBeats);
await host.locator('.crown').click();
await host.locator('.gm-grid ~ .row-gap .btn').nth(1).click(); // Save and end for tonight
await host.waitForSelector('.landing', { timeout: 60000 });
await host.locator('.landing-actions .btn').nth(1).click(); // Continue a table
await host.waitForSelector('.save-card');
await host.screenshot({ path: join(out, 'continue.png') });
await host.locator('.save-card .btn.primary').first().click();
await host.waitForSelector('.qr-block');
const link2 = await linkOf(host);
results.newWords = link2 !== link1;
await pl.goto(URL + link2.slice(1));
await pl.reload();
await pl.locator('.btn.primary').click();
await pl.waitForSelector('.game, .hero-card', { timeout: 60000 });
await pl.waitForTimeout(2000);
const reclaimed = await pl.evaluate(() => !!document.querySelector('.game') || !!document.querySelector('.hero-card.mine'));
results.reclaimed = reclaimed;
log(`3) new words ${link2} (different: ${results.newWords}); hero reclaimed: ${reclaimed}`);
const prevCard = await host.evaluate(() => window.__gt.state.feed.some((f) => f.kind === 'previously'));
results.previously = prevCard;
log('previously card present:', prevCard);
await pl.screenshot({ path: join(out, 'player-rejoined.png') });
console.log('RESULTS', JSON.stringify(results));
await browser.close();
