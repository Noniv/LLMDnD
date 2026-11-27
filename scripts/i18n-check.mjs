// Fails if a key used in source is missing in en.json or pl.json, or if the two files differ.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|mjs)$/.test(f) ? [p] : []; });
const used = new Set();
const dynamic = [];
for (const f of walk(join(root, 'src')).filter((f) => !f.includes('content'))) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\b(?:t|msg|this\.o\.msg|o\.msg)\(\s*['"]([a-zA-Z][\w.]*)['"]/g)) used.add(m[1]);
  for (const m of s.matchAll(/\bt\(`([a-zA-Z][\w.]*)\.\$\{/g)) dynamic.push(m[1]);
  for (const m of s.matchAll(/reject\([^,]+,\s*'([a-zA-Z][\w.]*)'/g)) used.add(m[1]);
  for (const m of s.matchAll(/'((?:toast|reject|note)\.\w+)'/g)) used.add(m[1]);
}
// keys produced via template literals: expand the known families
const families = {
  role: ['Brute', 'Sneak', 'Mystic', 'Face', 'Warden', 'Alchemist', 'Hunter', 'Zealot'],
  stat: ['str', 'dex', 'con', 'int', 'wis', 'cha'],
  skill: ['athletics', 'acrobatics', 'stealth', 'sleight', 'arcana', 'history', 'investigation', 'religion', 'nature', 'perception', 'insight', 'survival', 'medicine', 'animals', 'persuasion', 'deception', 'intimidation', 'performance', 'str', 'dex', 'con', 'int', 'wis', 'cha'],
  cond: ['poisoned', 'frightened', 'restrained', 'blinded', 'prone', 'downed', 'charmed'],
  kind: ['say', 'do', 'ask', 'attack', 'ability', 'item', 'defend', 'whisper', 'rest'],
  mood: ['calm', 'amused', 'annoyed', 'furious', 'afraid', 'sly', 'grieving'],
  outcome: ['crit', 'success', 'cost', 'fail', 'fumble', 'hit', 'miss'],
  hp: ['unhurt', 'wounded', 'bloodied', 'neardeath', 'down'],
  tier: ['Minion', 'Soldier', 'Elite', 'Boss'],
  disp: ['-3', '-2', '-1', '0', '1', '2', '3'],
  tab: ['story', 'hero', 'party', 'map', 'journal'],
  refresh: ['scene', 'session'],
  veil: ['children', 'sexual', 'animals', 'torture', 'spiders', 'drowning'],
  'settings.gore_': ['low', 'medium', 'high'],
  'composer.ph_': ['say', 'do', 'ask'],
  'composer': ['say', 'do', 'ask'],
  'gm.pace_': ['ok', 'wrap', 'over', 'finale'],
  roll: ['adv', 'dis'],
  'toast.enemy_': ['dead', 'fled', 'surrendered'],
};
for (const [fam, vals] of Object.entries(families)) for (const v of vals) used.add(fam.endsWith('_') ? fam + v : `${fam}.${v}`);
// engine reason keys
for (const k of ['lobby.hostMustPick', 'lobby.needHero']) used.add(k);

const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const base = (k) => k.replace(/_(one|few|many|other)$/, '');
let bad = 0;
const files = {};
for (const l of ['en', 'pl']) files[l] = new Set(flat(JSON.parse(readFileSync(join(root, 'src', 'locales', `${l}.json`), 'utf8'))).map(base));
for (const l of ['en', 'pl']) {
  const missing = [...used].filter((k) => !files[l].has(k)).sort();
  if (missing.length) { bad += missing.length; console.log(`${l}: missing ${missing.length}\n  ${missing.join('\n  ')}`); }
}
const onlyEn = [...files.en].filter((k) => !files.pl.has(k));
const onlyPl = [...files.pl].filter((k) => !files.en.has(k));
if (onlyEn.length || onlyPl.length) { bad++; console.log('mismatch en-only:', onlyEn, 'pl-only:', onlyPl); }
console.log(bad ? `\n✗ i18n check failed` : `✓ i18n: ${used.size} keys present in en and pl`);
process.exit(bad ? 1 : 0);
