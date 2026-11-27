// Screenshots of the roll flow (setup → Roll button → die → result in the story) with a scripted DM, no API calls.
// Usage: node scripts/roll-shot.mjs [lang]   (dev server on :5173)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const lang = process.argv[2] ?? 'pl';
const key = readFileSync(join(root, '.env.local'), 'utf8').match(/OPENROUTER_API_KEY=(.+)/)[1].trim(); // only for the lobby's key check
const out = join(root, 'test-results', 'shots', `roll-${lang}`);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: lang === 'pl' ? 'pl-PL' : 'en-GB' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: join(out, `${n}.png`) }); console.log('shot', n); };

await page.goto('http://localhost:5173/');
await page.evaluate((l) => { localStorage.setItem('gt.uiLang', l); localStorage.setItem('gt.name', 'Ola'); localStorage.setItem('gt.sound', 'off'); }, lang);
await page.reload();
await page.waitForTimeout(1500);
await page.locator('.landing-actions .btn').first().click();
await page.waitForTimeout(600);
await page.locator('.pick-card').first().click();
await page.waitForTimeout(1200);
await page.fill('#key', key);
await page.locator('.settings-body .btn').first().click();
await page.waitForTimeout(2500);
await page.locator('.hero-card .btn.primary').first().click();
await page.waitForTimeout(500);
await page.locator('.begin-bar .btn').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1500);

// scripted DM: first call asks for a roll, second narrates the result with an NPC line between two paragraphs
await page.evaluate(() => {
  const eng = window.__gt;
  const me = window.__store.getState().you.heroId;
  let n = 0;
  const base = { effects: [], private_notes: [], suggestions: [], memory: [], pacing: { beatDone: true, nextHook: null } };
  eng.o.dm = async ({ onStory }) => {
    n++;
    const turn = n % 2 === 1
      ? { ...base, narration: 'Brann podchodzi do krawędzi klifu i nasłuchuje. Wiatr szarpie mu płaszcz.', npc_lines: [], rolls: [{ heroId: me, skill: 'perception', dc: 13, reason: 'Usłyszeć, skąd dochodzi dzwon', hidden: false, group: false, adv: 'none' }], scene: { mood: 'tense', threat: 1, at: '', now: 'Brann stoi na krawędzi klifu.' } }
      : { ...base, narration: 'Z dołu, spod półki skalnej, dochodzi głuchy dźwięk dzwonu.', npc_lines: [{ npcId: 'odo', line: 'Wracaj, dziecko! Woda cię usłyszy.', mood: 'afraid', at: 1 }, { npcId: 'widow', line: 'Niech słucha. Ja chcę wiedzieć, gdzie jest mój syn.', mood: 'annoyed', at: 2 }], rolls: [], scene: { mood: 'tense', threat: 1, at: '', now: 'Brann na klifie, Odo i wdowa za nim.' } };
    if (n % 2 === 0) turn.narration += '\n\nOjciec Odo łapie Branna za rękaw, a Wdowa Marsh staje obok, z nożem przy pasie.';
    onStory?.([{ speaker: 'DM', text: turn.narration.split('\n\n')[0] }]);
    await new Promise((r) => setTimeout(r, 600));
    return { ok: true, turn, raw: '', totalMs: 600, cost: 0, attempts: 1 };
  };
});
await page.fill('.composer textarea', 'Podchodzę ostrożnie do klifu i nasłuchuję');
await page.click('.composer .send');
await page.waitForSelector('.roll-bar', { timeout: 20000 });
await shot('01-roll-bar');
await page.locator('.roll-bar-btn').click();
await page.waitForTimeout(500);
await shot('02-die-tumble');
await page.waitForTimeout(1200);
await shot('03-die-result');
await page.waitForFunction(() => !document.querySelector('.roll-modal') && !document.querySelector('.beat.live'), null, { timeout: 20000 });
await shot('04-story-after');
console.log('errors:', errors.length ? errors : 'none');
await browser.close();
