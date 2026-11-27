// Headless DM eval harness. Usage: pnpm dm:eval [--runs 3] [--only 1,2] [--temp 0.85] [--reasoning off|low] [--label v3]
import { readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { produce } from 'immer';
import { buildSystemPrompt, buildUserMessage, describeIntent, estimateTokens, PROMPT_VERSION } from '../src/dm/prompt';
import { callDmWithRetry } from '../src/dm/openrouter';
import { applyEffects, seededRng, isEmptyEffect } from '../src/game/rules';
import { scenarios, campaign, words } from '../tests/dm/scenarios';
import type { DmTurn } from '../src/dm/schema';

const root = join(import.meta.dirname, '..');
const env = readFileSync(join(root, '.env.local'), 'utf8');
const apiKey = env.match(/OPENROUTER_API_KEY=(.+)/)?.[1]?.trim();
if (!apiKey) throw new Error('OPENROUTER_API_KEY missing in .env.local');

const arg = (k: string, d?: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const RUNS = Number(arg('runs', '1'));
const ONLY = arg('only')?.split(',').map(Number);
const TEMP = Number(arg('temp', '0.85'));
const REASONING = (arg('reasoning', 'off') as 'off' | 'low');
const LABEL = arg('label', PROMPT_VERSION)!;
const MODEL = arg('model');
const PROVIDER = arg('provider');
const BUDGET = 0.8;

const msg = (k: string, p?: Record<string, string | number>) => `${k}${p ? JSON.stringify(p) : ''}`;
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };

type Row = { scenario: number; run: number; beat: number; ok: boolean; attempts: number; err?: string; words: number; ttft?: number; total: number; inTok: number; outTok: number; cost: number; rolls: number; illegal: number; effects: number; checkErrors: string[]; narration: string };
const rows: Row[] = [];
let spent = 0;
const outDir = join(root, 'eval-out');
mkdirSync(outDir, { recursive: true });

for (let run = 1; run <= RUNS; run++) {
  for (const sc of scenarios) {
    if (ONLY && !ONLY.includes(sc.id)) continue;
    let s = sc.state();
    const system = buildSystemPrompt(campaign, s.settings, s.heroes.filter((h) => h.playerId).length);
    const turns: DmTurn[] = [];
    for (let b = 0; b < sc.beats.length; b++) {
      if (spent > BUDGET) { console.log('Budget guard hit, stopping.'); break; }
      const beat = sc.beats[b];
      const user = buildUserMessage(campaign, s, { inputs: beat.inputs, xcard: beat.xcard });
      const r = await callDmWithRetry({ apiKey, system, user, temperature: TEMP, reasoning: REASONING, model: MODEL, provider: PROVIDER });
      spent += r.cost;
      const row: Row = { scenario: sc.id, run, beat: b + 1, ok: r.ok, attempts: r.attempts, err: r.error, words: r.turn ? words(r.turn.narration) : 0, ttft: r.ttftMs, total: r.totalMs, inTok: r.usage?.prompt_tokens ?? estimateTokens(system + user), outTok: r.usage?.completion_tokens ?? 0, cost: r.cost, rolls: r.turn?.rolls.length ?? 0, illegal: 0, effects: r.turn?.effects.filter((e) => !isEmptyEffect(e)).length ?? 0, checkErrors: [], narration: r.turn?.narration ?? '' };
      if (r.turn) {
        turns.push(r.turn);
        const errs = beat.check?.(r.turn, s) ?? [];
        row.checkErrors = errs;
        const applied = applyEffects(s, campaign, r.turn.effects, seededRng(run * 100 + b), msg);
        row.illegal = applied.rejected.length;
        if (applied.rejected.length) row.checkErrors.push(...applied.rejected.map((x) => `rejected ${x.effect.type}(${x.effect.target ?? ''},${x.effect.text ?? ''}): ${x.reason}`));
        s = applied.state;
        const turn = r.turn;
        s = produce(s, (d) => {
          d.chronicle.recent.push({ inputs: beat.inputs.map((i) => describeIntent(i, s)).join(' · '), narration: turn.narration });
          for (const m of turn.memory) {
            d.chronicle.memory.push({ fact: m.fact, importance: m.importance, beat: b, npcId: m.npcId ?? undefined });
            if (m.npcId && d.npcs[m.npcId]) d.npcs[m.npcId].notes.push(m.fact);
          }
        });
      }
      rows.push(row);
      writeFileSync(join(outDir, `s${sc.id}-r${run}-b${b + 1}.json`), JSON.stringify({ user, raw: r.turn ?? r.error }, null, 2));
      console.log(`#${sc.id}.${b + 1} run${run} ${r.ok ? 'OK ' : 'ERR'} ${row.words}w ${Math.round(row.total)}ms $${row.cost.toFixed(5)} ${row.checkErrors.length ? '⚠ ' + row.checkErrors.join(' | ') : ''}${r.error ? ' ' + r.error : ''}`);
      if (r.turn) console.log(`   “${r.turn.narration}”`);
    }
    if (sc.final && turns.length === sc.beats.length) {
      const fe = sc.final(turns, s);
      if (fe.length) console.log(`   FINAL ⚠ ${fe.join(' | ')}`);
      const last = rows[rows.length - 1];
      last.checkErrors.push(...fe);
    }
  }
}

// Summary
const valid = rows.filter((r) => r.ok).length;
const scenarioPass = new Map<number, boolean[]>();
for (const r of rows) {
  const arr = scenarioPass.get(r.scenario) ?? [];
  arr.push(r.ok && r.checkErrors.filter((e) => !e.startsWith('rejected')).length === 0);
  scenarioPass.set(r.scenario, arr);
}
const totalEffects = rows.reduce((a, r) => a + r.effects, 0);
const totalIllegal = rows.reduce((a, r) => a + r.illegal, 0);
const summary = {
  label: LABEL,
  date: new Date().toISOString(),
  temp: TEMP,
  reasoning: REASONING,
  beats: rows.length,
  schemaValid: `${((100 * valid) / rows.length).toFixed(1)}%`,
  illegalEffects: `${totalEffects ? ((100 * totalIllegal) / totalEffects).toFixed(1) : '0'}% (${totalIllegal}/${totalEffects})`,
  wordsP95: pct(rows.map((r) => r.words), 95),
  ttftP50: Math.round(pct(rows.filter((r) => r.ttft).map((r) => r.ttft!), 50)),
  totalP95: Math.round(pct(rows.map((r) => r.total), 95)),
  avgIn: Math.round(rows.reduce((a, r) => a + r.inTok, 0) / rows.length),
  avgOut: Math.round(rows.reduce((a, r) => a + r.outTok, 0) / rows.length),
  costPerBeat: (spent / rows.length).toFixed(5),
  spent: spent.toFixed(4),
  rollsPerBeat: (rows.reduce((a, r) => a + r.rolls, 0) / rows.length).toFixed(2),
  scenarios: Object.fromEntries([...scenarioPass].map(([k, v]) => [k, `${v.filter(Boolean).length}/${v.length}`])),
};
console.log('\nSUMMARY', JSON.stringify(summary, null, 2));
writeFileSync(join(outDir, `summary-${LABEL}-${Date.now()}.json`), JSON.stringify({ summary, rows }, null, 2));
const log = join(root, 'notes', 'prompt-log.md');
if (!existsSync(log)) writeFileSync(log, '# Prompt log\n\n| label | date | temp | reasoning | beats | schema-valid | illegal effects | words p95 | TTFT p50 ms | total p95 ms | in tok | out tok | $/beat | rolls/beat | scenarios (pass/runs) |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n');
appendFileSync(log, `| ${summary.label} | ${summary.date.slice(0, 16)} | ${TEMP} | ${REASONING} | ${summary.beats} | ${summary.schemaValid} | ${summary.illegalEffects} | ${summary.wordsP95} | ${summary.ttftP50} | ${summary.totalP95} | ${summary.avgIn} | ${summary.avgOut} | ${summary.costPerBeat} | ${summary.rollsPerBeat} | ${Object.entries(summary.scenarios).map(([k, v]) => `${k}:${v}`).join(' ')} |\n`);
