// Drives the host flow in a 390×844 viewport and saves screenshots. Usage: node scripts/shots.mjs [lang] [campaignIndex]
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const key = readFileSync(join(root, '.env.local'), 'utf8').match(/OPENROUTER_API_KEY=(.+)/)[1].trim();
const lang = process.argv[2] ?? 'en';
const campaign = Number(process.argv[3] ?? 0);
const out = join(root, 'test-results', 'shots', lang);
mkdirSync(out, { recursive: true });
const URL = process.env.GT_URL ?? 'http://localhost:5173/';

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: Number(process.env.GT_W ?? 390), height: 844 }, deviceScaleFactor: 1, locale: lang === 'pl' ? 'pl-PL' : 'en-GB' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const shot = async (n) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `${n}.png`) });
  // overflow check: any element wider than the viewport, or text clipped horizontally
  const over = await page.evaluate(() => [...document.querySelectorAll('.stage-col *')].filter((el) => { const r = el.getBoundingClientRect(); return !(el instanceof SVGElement) && !el.closest('.art') && r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && !el.closest('.hero-carousel,.chips,.tokens,.target-row,.waiting-medals'); }).slice(0, 5).map((el) => `${el.tagName}.${el.className}`.slice(0, 60)));
  console.log('shot', n, over.length ? `OVERFLOW ${over.join(' | ')}` : '');
};

await page.goto(URL);
await page.evaluate((l) => { localStorage.setItem('gt.uiLang', l); localStorage.setItem('gt.name', 'Ola'); localStorage.setItem('gt.sound', 'off'); }, lang);
await page.reload();
await page.waitForTimeout(2200);
await shot('01-landing');
await page.locator('.landing-actions .btn').first().click();
await page.waitForTimeout(800);
await shot('02-pick');
await page.locator('.pick-card').nth(campaign).click();
await page.waitForTimeout(1500);
await shot('03-lobby');
await page.fill('#key', key);
await page.locator('.settings-body .btn').first().click();
await page.waitForTimeout(2500);
await shot('04-lobby-settings');
await page.locator('.hero-card .btn.primary').first().click();
await page.waitForTimeout(800);
await page.locator('.hero-carousel').evaluate((el) => (el.scrollLeft = 0));
await shot('05-lobby-hero');
await page.locator('.begin-bar .btn').click();
await page.waitForSelector('.game');
await shot('06-game-start');
await page.waitForFunction(() => document.querySelectorAll('.beat').length >= 1 && !document.querySelector('.beat.live'), null, { timeout: 60000 });
await page.waitForTimeout(3500);
await shot('07-game-opening');
const action = lang === 'pl' ? 'Podchodzę do trumny i pytam księdza, co tu się dzieje.' : 'I step up to the coffin and ask the priest what is going on.';
await page.fill('.composer textarea', action);
await page.click('.composer .send');
await page.waitForTimeout(1500);
await shot('08-thinking');
// the beat finishes, or the DM asks for a roll: the setup stays readable and the player taps Roll
await page.waitForFunction(() => document.querySelector('.roll-bar') || (document.querySelectorAll('.beat').length >= 2 && !document.querySelector('.beat.live')), null, { timeout: 90000 });
if (await page.locator('.roll-bar').count()) {
  await shot('09-roll-request');
  await page.locator('.roll-bar-btn').click();
  await page.waitForTimeout(1600);
  await shot('09b-roll-result');
  await page.waitForFunction(() => !document.querySelector('.beat.live'), null, { timeout: 90000 });
}
await page.waitForTimeout(4000);
await shot('10-after-beat');
for (const [i, tab] of ['hero', 'party', 'map', 'journal'].entries()) {
  await page.locator('.tabs button').nth(i + 1).click();
  await shot(`11-tab-${tab}`);
}
await page.locator('.tabs button').first().click();
await page.locator('.band-btn.gold').click();
await shot('12-gm');
await page.keyboard.press('Escape');
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
