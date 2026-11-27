import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8');
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage();
for (const s of [192, 512]) {
  await p.setViewportSize({ width: s, height: s });
  await p.setContent(`<style>body{margin:0;background:#070B16}svg{width:${s}px;height:${s}px;display:block}</style>${svg}`);
  await p.screenshot({ path: new URL(`../public/icon-${s}.png`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1') });
}
await b.close();
