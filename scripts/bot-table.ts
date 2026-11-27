// Bot-table soak: 4 scripted bots play a campaign end-to-end against the real model, headless.
// Usage: npx tsx scripts/bot-table.ts <campaignId> <en|pl> [maxBeats=90]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { HostEngine } from '../src/host/engine';
import { callDmWithRetry, callText } from '../src/dm/openrouter';
import { campaignById } from '../src/content';
import { L } from '../src/game/rules';
import { buildSystemPrompt, buildUserMessage, estimateTokens } from '../src/dm/prompt';
import en from '../src/locales/en.json';
import pl from '../src/locales/pl.json';
import type { GameState, Lang } from '../src/game/types';

const root = join(import.meta.dirname, '..');
const apiKey = readFileSync(join(root, '.env.local'), 'utf8').match(/OPENROUTER_API_KEY=(.+)/)![1].trim();
const campaignId = process.argv[2] ?? 'drowned-bell';
const lang = (process.argv[3] ?? 'en') as Lang;
const MAX = Number(process.argv[4] ?? 90);
const BEAT_MIN = 1.4; // table minutes per beat (talk + typing + reading)
const c = campaignById(campaignId)!;

const dict = lang === 'pl' ? pl : en;
const msg = (k: string, p?: Record<string, string | number>) => {
  let v: unknown = k.split('.').reduce((o: any, x) => o?.[x], dict) ?? k;
  if (typeof v !== 'string') v = k;
  return (v as string).replace(/\{\{(\w+)\}\}/g, (_, n) => String(p?.[n] ?? ''));
};

const engine = new HostEngine({
  campaign: c,
  settings: { narrationLang: lang, tone: 'humour', gore: 'medium', veils: [], model: '', provider: '' },
  dm: async (x) => {
    const r = await callDmWithRetry({ apiKey, system: x.system, user: x.user, model: process.env.GT_MODEL, provider: process.env.GT_PROVIDER, temperature: Number(process.env.GT_TEMP ?? 0.7) });
    if (process.env.GT_RAW) {
      const npc = r.turn?.npc_lines.map((l) => `${l.npcId}: ${l.line}`).join(' | ') ?? '';
      console.log(`RAW ${r.ok ? '' : 'ERR ' + r.error} | ${(r.turn?.narration ?? '').replace(/\s+/g, ' ')}${npc ? ' || ' + npc : ''}`);
    }
    return r;
  },
  text: (x) => callText({ apiKey, model: process.env.GT_MODEL, provider: process.env.GT_PROVIDER, ...x }),
  msg,
  hostPlayerId: 'bot-0',
  timing: { BEAT_WINDOW_MS: 30, COMBAT_WINDOW_MS: 30, ALL_IN_DEBOUNCE_MS: 5, ROLL_TIMEOUT_MS: 10 },
  log: (...a) => console.warn('[engine]', ...a),
});
const bots = c.heroes.slice(0, 4).map((h, i) => ({ playerId: `bot-${i}`, heroId: h.id }));
engine.mutate((d) => {
  for (const b of bots) {
    d.players.push({ playerId: b.playerId, name: `Bot${b.playerId.slice(-1)}`, heroId: b.heroId, ready: true, conn: 'local', isHost: b.playerId === 'bot-0' });
    const h = d.heroes.find((x) => x.id === b.heroId)!;
    h.playerId = b.playerId;
    h.playerName = `Bot${b.playerId.slice(-1)}`;
  }
});

const T = lang === 'pl'
  ? { look: 'Rozglądam się uważnie po okolicy.', ask: 'Pytam najbliższą osobę, co wie o tej sprawie.', go: (n: string) => `Ruszajmy dalej, do miejsca: ${n}.`, help: 'Pomagam rannym towarzyszom.', joke: 'Opowiadam ponury żart, żeby rozładować napięcie.' }
  : { look: 'I look around carefully.', ask: 'I ask the nearest person what they know about all this.', go: (n: string) => `Let's move on to ${n}.`, help: 'I help whoever is hurt.', joke: 'I crack a grim joke to ease the tension.' };

let rng = 7;
const rnd = (n: number) => ((rng = (rng * 1103515245 + 12345) % 2147483648), rng % n);
const issues: string[] = [];
function check(s: GameState, beat: number) {
  for (const h of s.heroes) {
    if (h.hp.cur < 0 || h.hp.cur > h.hp.max) issues.push(`b${beat} ${h.id} hp ${h.hp.cur}/${h.hp.max}`);
    if (h.gold < 0) issues.push(`b${beat} ${h.id} gold<0`);
    if (h.inventory.length > 10) issues.push(`b${beat} ${h.id} inv>10`);
    if (h.abilities.some((a) => a.uses < 0)) issues.push(`b${beat} ${h.id} uses<0`);
  }
  if (!c.nodes.some((n) => n.id === s.scene.locationId)) issues.push(`b${beat} bad location`);
  for (const n of Object.values(s.npcs)) if (n.disposition < -3 || n.disposition > 3 || n.patience < 0 || n.patience > 3) issues.push(`b${beat} npc ${n.id} out of range`);
}

const wait = async () => { for (let i = 0; i < 600 && (engine.state.beat.status !== 'collecting' || (engine as any).running); i++) await new Promise((r) => setTimeout(r, 100)); };
const t0 = Date.now();
let maxTokens = 0;
await engine.begin();
await wait();
for (let b = 0; b < MAX && engine.state.phase === 'play'; b++) {
  const s = engine.state;
  const node = c.nodes.find((n) => n.id === s.scene.locationId)!;
  const nextAct = c.acts.find((a) => a.n === s.clock.act + 1);
  const forward = node.exits.map((id) => c.nodes.find((n) => n.id === id)!).filter((n) => !s.scene.visited.includes(n.id) || n.act > node.act);
  const enemies = s.enemies.filter((e) => e.status === 'active');
  for (const [i, bot] of bots.entries()) {
    const h = engine.state.heroes.find((x) => x.id === bot.heroId)!;
    if (h.dead) continue;
    if (s.combat.active && enemies.length && !h.conditions.includes('downed')) {
      const ab = h.abilities.find((a) => a.uses > 0 && a.mech.kind === 'damage');
      if (ab && rnd(3) === 0) engine.submitIntent(h.id, { t: 'intent', v: 1, kind: 'ability', text: '', abilityId: ab.id, targetId: enemies[rnd(enemies.length)].id });
      else engine.submitIntent(h.id, { t: 'intent', v: 1, kind: 'attack', text: '', targetId: enemies[rnd(enemies.length)].id });
      continue;
    }
    const sug = s.suggestions[h.id] ?? [];
    const roll = rnd(10);
    let text: string;
    if (i === b % 4 && forward.length && b % 3 === 2) text = T.go(L((nextAct && forward.find((n) => n.act > node.act)) ? forward.find((n) => n.act > node.act)!.name : forward[rnd(forward.length)].name, lang));
    else if (sug.length && roll < 6) text = sug[rnd(sug.length)];
    else text = [T.look, T.ask, T.help, T.joke][rnd(4)];
    engine.submitIntent(h.id, { t: 'intent', v: 1, kind: roll === 9 ? 'say' : 'do', text });
  }
  engine.closeBeat();
  await wait();
  engine.advanceClock(BEAT_MIN * 60000);
  check(engine.state, engine.state.beat.n);
  const tok = estimateTokens(buildSystemPrompt(c, engine.state.settings, 4) + buildUserMessage(c, engine.state, { inputs: [] }));
  maxTokens = Math.max(maxTokens, tok);
  const last = engine.state.feed.filter((f) => f.kind === 'beat').at(-1);
  console.log(`[${campaignId}/${lang}] beat ${engine.state.beat.n} act ${engine.state.clock.act} ${Math.round(engine.state.clock.playMs / 60000)}′ @${engine.state.scene.locationId}${engine.state.combat.active ? ' ⚔' : ''} $${engine.state.cost.toFixed(4)} | ${last?.kind === 'beat' ? last.narration.slice(0, 110).replace(/\n/g, ' ') : ''}`);
  if (engine.state.cost > 0.12) { issues.push('cost guard hit'); break; }
}
if (engine.state.phase === 'play' && engine.state.clock.act === 4) {
  // force a resolution like a host would
  engine.mutate((d) => { d.flags['ending:' + c.endings[0].id] = true; });
  await engine.endGame(c.endings[0].id);
  issues.push('ending forced by harness at max beats');
}
const s = engine.state;
const summary = {
  campaignId, lang, phase: s.phase, ending: s.ending?.id, beats: s.beat.n, act: s.clock.act, playMin: Math.round(s.clock.playMs / 60000),
  acts: s.chronicle.actSummaries.length, visited: s.scene.visited, clues: s.clues.length, cost: s.cost.toFixed(4), maxPromptTokens: maxTokens,
  rejectedEffects: engine.rejectedLog.length, issues, wallMin: ((Date.now() - t0) / 60000).toFixed(1),
};
console.log('\nSOAK', JSON.stringify(summary, null, 1));
mkdirSync(join(root, 'eval-out'), { recursive: true });
writeFileSync(join(root, 'eval-out', `soak-${campaignId}-${lang}.json`), JSON.stringify({ summary, rejected: engine.rejectedLog, feed: s.feed }, null, 1));
engine.dispose();
process.exit(0);
