// Replay a fixed list of one hero's moves against the real model and print what the table would read.
// Usage: npx tsx scripts/replay.ts <campaignId> <en|pl> <heroId> <movesFile>
// movesFile: one move per line, "say: …", "ask: …" or plain text (= do). Env: GT_MODEL, GT_PROVIDER, GT_TEMP, GT_RAW.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HostEngine } from '../src/host/engine';
import { callDmWithRetry, callText } from '../src/dm/openrouter';
import { campaignById } from '../src/content';
import en from '../src/locales/en.json';
import pl from '../src/locales/pl.json';
import type { Intent, Lang } from '../src/game/types';

const root = join(import.meta.dirname, '..');
const apiKey = readFileSync(join(root, '.env.local'), 'utf8').match(/OPENROUTER_API_KEY=(.+)/)![1].trim();
const [campaignId = 'drowned-bell', langArg = 'pl', heroId = 'brann', file] = process.argv.slice(2);
const lang = langArg as Lang;
const moves = readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const c = campaignById(campaignId, lang)!;
const dict = lang === 'pl' ? pl : en;
const msg = (k: string, p?: Record<string, string | number>) => {
  let v: unknown = k.split('.').reduce((o: any, x) => o?.[x], dict) ?? k;
  if (typeof v !== 'string') v = k;
  return (v as string).replace(/\{\{(\w+)\}\}/g, (_, n) => String(p?.[n] ?? ''));
};
let cost = 0;
let maxTok = 0;
const engine = new HostEngine({
  campaign: c,
  settings: { narrationLang: lang, tone: 'humour', gore: 'medium', veils: [], model: '', provider: '' },
  dm: async (x) => {
    const r = await callDmWithRetry({ apiKey, system: x.system, user: x.user, model: process.env.GT_MODEL, provider: process.env.GT_PROVIDER, temperature: Number(process.env.GT_TEMP ?? 0.7) });
    cost += r.cost;
    maxTok = Math.max(maxTok, Math.ceil((x.system.length + x.user.length) / 3.6));
    if (process.env.GT_RAW) console.log(`   RAW${r.turn?.rolls.length ? ' (asks roll)' : ''}: ${(r.turn?.narration ?? r.error ?? '').replace(/\s+/g, ' ')}${r.turn?.npc_lines.length ? ' || ' + r.turn.npc_lines.map((l) => `${l.npcId}: ${l.line}`).join(' | ') : ''}`);
    return r;
  },
  text: (x) => callText({ apiKey, model: process.env.GT_MODEL, provider: process.env.GT_PROVIDER, ...x }),
  msg,
  hostPlayerId: 'p0',
  timing: { BEAT_WINDOW_MS: 30, COMBAT_WINDOW_MS: 30, ALL_IN_DEBOUNCE_MS: 5, ROLL_TIMEOUT_MS: 10 },
  log: (...a) => console.warn('[engine]', ...a),
});
engine.mutate((d) => {
  d.players.push({ playerId: 'p0', name: 'Gracz', heroId, ready: true, conn: 'local', isHost: true });
  const h = d.heroes.find((x) => x.id === heroId)!;
  h.playerId = 'p0';
  h.playerName = 'Gracz';
});
const name = (id: string) => c.npcs.find((n) => n.id === id)?.name ?? id;
const wait = async () => {
  for (let i = 0; i < 900 && (engine.state.beat.status !== 'collecting' || (engine as unknown as { running: boolean }).running); i++) await new Promise((r) => setTimeout(r, 100));
};
let shownPriv = 0;
const print = () => {
  const b = engine.state.feed.filter((f) => f.kind === 'beat').at(-1);
  if (b?.kind !== 'beat') return;
  const rolls = b.rolls.map((r) => `   [roll ${r.skill} ${r.total}/${r.dc} ${r.outcome}]`).join('\n');
  for (const p of b.parts ?? []) console.log(p.kind === 'n' ? p.text : p.kind === 'npc' ? `   ${name(p.npcId)}: ${p.line}` : rolls);
  if (!b.parts?.some((p) => p.kind === 'rolls') && rolls) console.log(rolls);
  for (const t of b.toasts) console.log(`   (${t.text})`);
  const notes = (engine as unknown as { priv: Record<string, { notes: { text: string }[] }> }).priv[heroId].notes;
  for (const n of notes.slice(shownPriv)) console.log(`   [only you] ${n.text}`);
  shownPriv = notes.length;
  console.log(`   @ ${engine.state.scene.locationId} | NOW: ${engine.state.scene.now ?? '-'}`);
};
await engine.begin();
await wait();
print();
for (const m of moves) {
  const hit = m.match(/^(say|do|ask):\s*(.*)$/);
  const kind = (hit?.[1] ?? 'do') as Intent['kind'];
  const text = hit?.[2] ?? m;
  console.log(`\n>> ${kind.toUpperCase()}: ${text}`);
  engine.submitIntent(heroId, { t: 'intent', v: 1, kind: kind as 'do', text });
  engine.closeBeat();
  await wait();
  print();
  engine.advanceClock(90_000);
}
console.log(`\ncost $${cost.toFixed(4)}, largest prompt ~${maxTok} tokens`);
process.exit(0);
