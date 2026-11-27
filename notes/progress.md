# Progress — 27 Nov 2026

Status of each phase from the build plan, with what was verified and what was not.

## Phase 1 — DM core (headless) ✅
- `src/dm/schema.ts` (Zod `DmTurn` + strict JSON Schema), `src/dm/prompt.ts` (system prompt v3 + layered user message), `src/dm/openrouter.ts` (SSE streaming, partial-JSON narration, one retry with the error appended, placeholder narration rejected).
- Eval harness `scripts/dm-eval.ts` with the 14 scenarios in `tests/dm/scenarios.ts`.
- **Result (v4, 3 runs, 48 beats):** schema-valid 100%; illegal effects 5.3% (all dropped by the engine; target < 3% not quite met); narration p95 77 words; TTFT p50 1.2 s; total p95 6.1 s; ~$0.0003/beat. Prompt v5 (3 runs): all scenarios 3/3 except 13 and 14, which were then fixed (engine-side stabilise, stricter X-card) and pass 3/3 in a targeted rerun. Full table in `notes/prompt-log.md`.
- Key only in `.env.local` (gitignored); `grep -r sk-or-v1` finds it nowhere else.

## Phase 2 — Rules engine, content format, saves ✅
- `src/game/rules.ts`: dice, checks with three tiers + crit/fumble, advantage, conditions, attacks, damage clamps, downed/death marks, short rest, every effect type with validation and normalisation of common model mistakes.
- `src/game/pacing.ts` + enforced pacing in `src/host/engine.ts` (hint → explicit order at +5 min → engine moves the scene at +10 min; finale push past 115 min; forced ending at 135 min).
- Versioned saves (`src/app/saves.ts`), "Where we left off" recap, export/import.
- `pnpm test`: 21 tests — every effect type, a scripted 30-beat headless game stays valid, prompt < 8k tokens at beat 150 with 8 heroes, a mid-combat save reloads identically, pacing enforcement.

## Phase 3 — Design system, i18n, art ✅
- Tokens + Cinzel / Cormorant Garamond / Inter with Latin Extended subsets, ornament kit (`src/ui/kit.tsx`), `/#/kit` and `/#/kit/art` contact sheet.
- i18next with `en`/`pl` incl. Polish plural forms; `pnpm i18n:check` fails on any missing key (362 keys).
- Art: three art subagents delivered 153 SVGs (art-check: all OK, every artId in the art list resolves). Three malformed mirrored paths were fixed by hand afterwards.
- Not done: Lighthouse accessibility audit.

## Phase 4 — Networking, lobby, resume ✅ (browser-tested, not on real phones)
- Trystero Nostr + MQTT fallback, 4-letter room code (no look-alike letters), snapshot/patch sync with `seq`, host loopback player, reconnect by `playerId`, IndexedDB autosave, Continue a table, wake lock.
- `scripts/multi.mjs`: host + 2 player contexts join over real public relays in < 4 s, and play through a combat.
- `scripts/resume.mjs`: player reload rejoins their hero automatically; host reload restores the table and the player reconnects; Save and end → Continue → new room code → hero reclaimed, "Previously…" card shown.
- Not done: 8 simultaneous contexts; two real phones on the same Wi-Fi.

## Phase 5 — Game UI ✅
- Game screen (scene plate with mood tint + tokens, story feed with typewriter, NPC lines, roll chips, effect toasts), composer (Say/Do/Ask, chips, combat actions, target picker), roll modal with shake-to-roll, Hero/Party/Map/Journal tabs, GM panel, X-card, epilogue with shareable chronicle image, table/spectator screen with read-aloud.
- Screenshots: `node scripts/shots.mjs en 0`, Polish at 360 px (`GT_W=360 node scripts/shots.mjs pl 2`) — no horizontal overflow.

## Phase 6 — Content ✅ / soak see below
- Three complete bilingual campaigns (4 acts, 8 heroes, NPC cards, enemies, items, endings each).
- Bot-table soak `scripts/bot-table.ts` (4 bots, real model, 1.4 table-minutes per beat), once per campaign per language:

| Campaign | Lang | Ending | Beats | Play min | Max prompt tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| Ashen Apothecary | en | shared | 82 | 121 | 6,112 | $0.048 |
| Ashen Apothecary | pl | shared | 85 | 127 | 6,044 | $0.054 |
| Drowned Bell | en | silenced | 84 | 124 | 6,404 | $0.053 |
| Drowned Bell | pl | voice | 69 | 102 | 5,709 | $0.042 |
| Hollow King | en | heir | 82 | 121 | 6,347 | $0.046 |
| Hollow King | pl | heir | 68 | 102 | 6,634 | $0.048 |

  Every run reached an ending chosen by the DM (none forced), every simulated clock landed in 100–130 min, and state stayed valid every beat. The engine dropped 33–54 proposed effects per game, mostly improvised flags and clues; after these runs more of those are normalised or kept as journal notes.

## Phase 7 — Polish and ship (partly)
- PWA manifest + service worker (app shell offline), About screen with SRD 5.2.1 attribution.
- Not done: deploying to Cloudflare Pages (needs your account), real 4-player playtest.
