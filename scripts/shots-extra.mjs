// Roll modal, token sheet, X-card, epilogue — states that are hard to reach by chance.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(import.meta.dirname, '..');
const key = readFileSync(join(root, '.env.local'), 'utf8').match(/OPENROUTER_API_KEY=(.+)/)[1].trim();
const lang = process.argv[2] ?? 'en';
const out = join(root, 'test-results', 'shots', lang);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await page.goto('http://localhost:5173/');
await page.evaluate((l) => { localStorage.setItem('gt.uiLang', l); localStorage.setItem('gt.name', 'Ola'); localStorage.setItem('gt.sound', 'off'); }, lang);
await page.goto('http://localhost:5173/#/host');
await page.locator('.pick-card').first().click();
await page.fill('#key', key);
await page.locator('.settings-body .btn').first().click();
await page.waitForSelector('.settings .verdigris');
await page.locator('.hero-card .btn.primary').first().click();
await page.locator('.begin-bar .btn').click();
await page.waitForFunction(() => document.querySelectorAll('.beat').length >= 1 && !document.querySelector('.beat.live'), null, { timeout: 60000 });
await page.waitForTimeout(3000);
const shot = (n) => page.screenshot({ path: join(out, `${n}.png`) });
// roll request
await page.evaluate(() => window.__store.getState().onHost({ t: 'rollReq', v: 1, roll: { id: 'r-x', heroId: 'brann', skill: 'persuasion', dc: 13, reason: 'Persuade Father Odo — he is terrified', adv: 'none', hidden: false, group: false, purpose: 'check' } }));
await page.waitForTimeout(600);
await shot('20-roll-request');
await page.evaluate(() => window.__store.getState().onHost({ t: 'rollRes', v: 1, roll: { id: 'r-x', heroId: 'brann', skill: 'persuasion', dc: 13, faces: [14], kept: 14, mod: 0, total: 14, adv: 'none', outcome: 'success', reason: 'Persuade Father Odo — he is terrified', hidden: false } }));
await page.waitForTimeout(1700);
await shot('21-roll-result');
await page.waitForTimeout(3000);
// token sheet
await page.locator('.band-tokens button').first().click();
await page.waitForTimeout(700);
await shot('22-token-sheet');
await page.mouse.click(195, 100);
await page.locator('.band-btn:not(.gold)').click();
await page.waitForTimeout(600);
await shot('23-xcard');
await page.mouse.click(195, 100);
// epilogue
await page.evaluate(() => window.__gt.endGame('silenced'));
await page.waitForSelector('.epilogue', { timeout: 60000 });
await page.waitForTimeout(1500);
await shot('24-epilogue');
await page.locator('.epilogue').evaluate((el) => (el.scrollTop = 600));
await shot('25-epilogue-2');
await b.close();
