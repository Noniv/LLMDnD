// Validates SVG art against notes/art-brief.md. Usage: node scripts/art-check.mjs [campaign|all]
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const root = join(import.meta.dirname, '..', 'src', 'assets', 'art');
const which = process.argv[2] ?? 'all';
const folders = which === 'all' ? readdirSync(root).filter((f) => statSync(join(root, f)).isDirectory()) : [which];
const listMd = readFileSync(join(import.meta.dirname, '..', 'notes', 'art-list.md'), 'utf8');
const expected = [...listMd.matchAll(/^\s*- `([a-z0-9-]+)` —/gm)].map((m) => m[1]);
const VB = { cover: '0 0 1080 1350', plate: '0 0 1080 720', ending: '0 0 1080 720', npc: '0 0 512 512', hero: '0 0 512 512', enemy: '0 0 256 256', item: '0 0 128 128', glyph: '0 0 64 64' };
const typeOf = (id) =>
  id.endsWith('-cover') ? 'cover' : id.includes('-plate-') ? 'plate' : id.includes('-end-') ? 'ending' : id.includes('-npc-') ? 'npc' : id.includes('-hero-') ? 'hero' : id.includes('-enemy-') ? 'enemy' : id.includes('-item-') ? 'item' : 'glyph';
const allowedColour = /^(none|currentColor|var\(--(gold|gold-dim|ink|night|night-2|parchment|ember|verdigris|arcane|tint|mist),\s*#[0-9A-Fa-f]{3,8}\)|url\(#[^)]+\)|transparent)$/;

let problems = 0;
const report = (f, msg) => { problems++; console.log(`✗ ${f}: ${msg}`); };
let total = 0;
for (const folder of folders) {
  const dir = join(root, folder);
  if (!existsSync(dir)) { console.log(`(no folder ${folder})`); continue; }
  const files = readdirSync(dir).filter((f) => f.endsWith('.svg'));
  let manifest = [];
  try { manifest = JSON.parse(readFileSync(join(dir, 'assets.json'), 'utf8')); } catch { report(folder, 'assets.json missing or invalid'); }
  const inManifest = new Set(manifest.map((m) => m.id));
  let bytes = 0;
  for (const f of files) {
    const id = basename(f, '.svg');
    const s = readFileSync(join(dir, f), 'utf8');
    bytes += s.length;
    total++;
    if (s.length > 40 * 1024) report(f, `too big: ${(s.length / 1024).toFixed(1)} KB`);
    if (!/^\s*<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(s)) report(f, 'must start with <svg xmlns=...>');
    const vb = s.match(/<svg[^>]*viewBox="([^"]+)"/)?.[1];
    const t = typeOf(id);
    if (vb !== VB[t]) report(f, `viewBox "${vb}" should be "${VB[t]}" for ${t}`);
    if (/<svg[^>]*\s(width|height)=/.test(s.match(/<svg[^>]*>/)?.[0] ?? '')) report(f, 'root svg must not have width/height');
    for (const bad of ['<image', '<script', '<foreignObject', '<style', 'href="http', "href='http", 'data:image', '<text', '<tspan']) if (s.includes(bad)) report(f, `forbidden: ${bad}`);
    if (/\son[a-z]+=/.test(s)) report(f, 'event attributes forbidden');
    for (const m of s.matchAll(/\sid="([^"]+)"/g)) if (!m[1].startsWith(id)) { report(f, `id "${m[1]}" not prefixed with ${id}`); break; }
    for (const m of s.matchAll(/\s(fill|stroke|stop-color|flood-color)="([^"]+)"/g)) if (!allowedColour.test(m[2].trim())) { report(f, `colour ${m[1]}="${m[2]}" not a token var`); break; }
    for (const m of s.matchAll(/(fill|stroke|stop-color):\s*([^;"]+)/g)) if (!allowedColour.test(m[2].trim())) { report(f, `style colour ${m[1]}:${m[2]} not a token var`); break; }
    if ((t === 'plate' || t === 'ending') && !['sky', 'far', 'mid', 'near', 'fx'].every((l) => s.includes(`data-layer="${l}"`))) report(f, 'plate needs data-layer groups sky/far/mid/near/fx');
    if (t === 'glyph' && /var\(--/.test(s)) report(f, 'glyphs must use currentColor only');
    if (!inManifest.has(id)) report(f, 'not registered in assets.json');
  }
  for (const m of manifest) {
    if (!files.includes(`${m.id}.svg`)) report(folder, `manifest lists missing file ${m.id}`);
    if (!m.alt?.en || !m.alt?.pl) report(folder, `${m.id} missing alt en/pl`);
  }
  const prefix = { 'drowned-bell': 'db-', 'ashen-apothecary': 'aa-', 'hollow-king': 'hk-', shared: 'sh-' }[folder];
  const missing = expected.filter((e) => e.startsWith(prefix) && !files.includes(`${e}.svg`));
  console.log(`${folder}: ${files.length} files, ${(bytes / 1024).toFixed(0)} KB${bytes > 1.5 * 1024 * 1024 ? ' ✗ OVER 1.5 MB' : ''}; missing from art-list: ${missing.length ? missing.join(', ') : 'none'}`);
}
console.log(problems ? `\n${problems} problem(s)` : `\nAll ${total} files OK`);
process.exit(problems ? 1 : 0);
