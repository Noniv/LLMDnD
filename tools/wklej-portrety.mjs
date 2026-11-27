// Wkleja art/portraits/<id>.svg do index.html jako <symbol id="p-<id>">. Uruchom: node tools/wklej-portrety.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const KAT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IDS = ['brann', 'mira', 'tadeusz', 'ysolde', 'kasper', 'oskar', 'ewelina', 'bezimienny'];
const plik = join(KAT, 'index.html');
let html = readFileSync(plik, 'utf8');
const A = '<!--PORTRETY-->', B = '<!--/PORTRETY-->';
if (!html.includes(A) || !html.includes(B)) throw new Error('Brak znaczników PORTRETY w index.html');

const symbole = [];
for (const id of IDS) {
  const p = join(KAT, 'art', 'portraits', id + '.svg');
  if (!existsSync(p)) { console.log('brak', id, '— zostaje medalion z inicjałami'); continue; }
  let s = readFileSync(p, 'utf8')
    .replace(/<\?xml[^>]*>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<title>[\s\S]*?<\/title>/g, '');
  const m = /<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(s.trim());
  if (!m) throw new Error('Niepoprawny SVG: ' + id);
  if (/#[0-9a-f]{3,8}\b|rgb\(|<text|<script|<style/i.test(m[2])) throw new Error('Niedozwolona treść w ' + id);
  // atrybuty prezentacji z głównego <svg> (fill, stroke…) przenosimy do <g>, żeby symbol je dziedziczył
  const atr = [...m[1].matchAll(/\s((?:fill|stroke)[\w-]*)="([^"]*)"/g)].map(a => ` ${a[1]}="${a[2]}"`).join('');
  const tresc = m[2].replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
  symbole.push(`<symbol id="p-${id}" viewBox="0 0 512 512"><g${atr}>${tresc}</g></symbol>`);
}
html = html.slice(0, html.indexOf(A) + A.length) + '\n' + symbole.join('\n') + '\n' + html.slice(html.indexOf(B));
writeFileSync(plik, html);
console.log(`Wklejono ${symbole.length} portretów. index.html: ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB`);
