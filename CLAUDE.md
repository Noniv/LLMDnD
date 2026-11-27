# Grimtable — notes for Claude

Mobile-first web game: a dark-fantasy tabletop one-shot for 1–8 friends in one room. One phone hosts, others join with a 4-letter room code, an LLM on OpenRouter is the game master (DM). Original brief: `../Grimtable — LLM Dungeon Master Build Plan for Claude Code.md` (outside the repo). Status by phase: `notes/progress.md`.

The owner (Maks) talks in Polish and mostly plays in Polish. Reply in the language he writes in.

## Golden rules

- **The engine owns every number.** The LLM only writes words and proposes `effects`; `src/game/rules.ts` validates, normalises and applies them. Never let the DM set HP, gold or items directly.
- **Host-authoritative.** The host's browser runs `HostEngine` (`src/host/engine.ts`), holds the API key and talks to OpenRouter. Players' phones are thin clients that send intents and mirror state via Immer patches. All game-state changes go through `engine.mutate()`.
- **Every UI string goes through i18next** (`src/locales/en.json` + `pl.json`). `pnpm i18n:check` fails on a missing key. Polish needs plural forms (`_one/_few/_many/_other`).
- **Campaign text is bilingual** `{ en, pl }`. NPC/hero names with titles have `namePl`; `localizeCampaign()` swaps them for Polish tables.
- **The OpenRouter key never goes into git, saves, URLs or messages.** It lives in `.env.local` (`OPENROUTER_API_KEY=…`, gitignored) for scripts, and in host memory/localStorage in the app.
- **Plain language.** The owner asked repeatedly for clear, non-cryptic narration and a minimal UI. Keep scene texts, hero blurbs and DM rules simple and concrete; no riddles unless it is a real mystery.

## Commands (pnpm 11, Node 24)

| Command | What |
| --- | --- |
| `pnpm dev` | Dev server on http://localhost:5173 (Playwright scripts expect it running) |
| `pnpm check` | Typecheck + unit tests + i18n check + art check — run before every commit |
| `pnpm build` | Typecheck, then build into **`docs/`** (committed; GitHub Pages serves `main:/docs`) |
| `pnpm dm:eval [--runs 3] [--only 1,4] [--temp 0.7] [--model x --provider y]` | 14 DM scenarios against the real model; `EVAL_LANG=pl` for Polish; appends to `notes/prompt-log.md`, raw replies in `eval-out/` |
| `npx tsx scripts/replay.ts <campaign> <en\|pl> <heroId> <movesFile>` | Plays a fixed list of one hero's moves (`say: …`, `ask: …`, plain = do) against the real model and prints what the table reads, in order, plus `scene.now`. Best tool for checking a reported conversation (answers differ run to run: judge patterns, not exact text) |
| `GT_RAW=1 npx tsx scripts/bot-table.ts <campaign> <en\|pl> <beats>` | Bots play a campaign headless against the real model; `GT_MODEL`, `GT_PROVIDER`, `GT_TEMP`; `GT_RAW=1` prints raw model narration (read it when judging prompt quality) |
| `node scripts/shots.mjs <en\|pl> <campaignIdx>` | Host flow screenshots at 390×844 (`GT_W=360` for narrow) into `test-results/shots/` |
| `node scripts/roll-shot.mjs [pl\|en]` | Roll flow screenshots with a scripted DM (no API spend): setup → Roll button → die → story |
| `node scripts/multi.mjs <players> <campaignIdx> <lang>` | Host + N player browser contexts over real WebRTC |
| `node scripts/resume.mjs` | Player reload, host reload, save → continue under a new code |
| `node scripts/art-check.mjs all` | Validates the 153 SVGs against `notes/art-brief.md` |

Playwright uses the system Chrome (`channel: 'chrome'`); its bundled Chromium is not installed.

## Shipping

Commit and push to `main` after changes (the owner asks for it each time). Before pushing: `pnpm check`, then `pnpm build` so `docs/` matches the source, then commit `docs/` with the change. No GitHub Actions; Pages is set to "Deploy from a branch → main /docs". Repo: https://github.com/Noniv/LLMDnD. No attribution lines in commit messages.

## Layout

- `src/game/` — `types.ts` (GameState, Hero, Intent…), `rules.ts` (dice, checks, combat, `applyEffects` + `normaliseEffect`), `pacing.ts`
- `src/host/engine.ts` — beat loop: collect intents → pre-resolve attacks/abilities/items → DM call(s) → scrub/tidy → apply effects → feed. Also pacing enforcement, saves, recap, epilogue, GM tools.
- `src/dm/` — `prompt.ts` (system prompt, `PROMPT_VERSION`, layered user message: CANON/STATE/CHRONICLE/RECENT/PACING/INPUTS), `schema.ts` (Zod + strict JSON schema `DmTurn`), `openrouter.ts` (streaming client, retries), `scrub.ts` (strips internal ids from player text), `tidy.ts` (safety length cap, drops refusals, de-duplicates quoted NPC speech)
- `src/net/` — Trystero rooms (Nostr + MQTT fallback), room code + password `gt-<CODE>`, protocol types
- `src/app/` — client store (zustand), runtime (wires engine/rooms/store), saves (IndexedDB), i18n, sfx
- `src/screens/` + `src/screens/game/` — UI. `src/ui/` — ornament kit, `Art.tsx` (inline SVG by artId), CSS
- `src/content/` — three campaigns (`drowned-bell`, `ashen-apothecary`, `hollow-king`), role kits, shared items, `localize.ts`
- `src/assets/art/<campaign>/` — hand-made SVGs + `assets.json` (made by art subagents; ids listed in `notes/art-list.md`)
- `tests/` — Vitest (`rules.test.ts`, `engine.test.ts`) and DM scenario fixtures (`tests/dm/scenarios.ts`)
- `notes/` — art brief/list, model notes, prompt log, progress

## DM / model findings (so you don't repeat the experiments)

- **Default: `deepseek/deepseek-v4.1-flash-1017` via `wafer/us`, temperature 0.7.** Best Polish of those tested; ~$0.0003/turn.
- `xiaomi/mimo-v2.6-flash` via `makora/fp8`: works and makes sense, faster, ~2× cost, small Polish inflection slips.
- `z-ai/glm-5.3-flash` via `wafer/us`: **unusable in Polish** (word salad, invented words, leaked tokens). Also requires reasoning; the client auto-retries with low reasoning when an endpoint rejects "reasoning off".
- The DM writes a beat as ordered `story` parts (`speaker: "DM"` = narration, or an NPC id = that NPC's words). `parseDmTurn` turns them into `narration` paragraphs + `npc_lines` with `at` (paragraph index); the feed shows `parts` in reading order. Speech never goes inside narration; the engine can only cut obvious repeats (quotes/dash lines), not reported speech.
- Rolls: the first call only sets up the attempt (engine keeps 2 sentences); the player taps **Rzuć** in the composer (host can "Rzuć za nich"; auto-roll after 120 s); the second call gets the setup as `[ALREADY SHOWN]` and narrates only the result. The big die shows only for a roll the player tapped.
- `scene.now` (one-line current situation) and `scene.at` (place id) come back every beat: NOW overrides the node's opening text in the prompt (stops "back at the coffin" drift); `at` moves the scene if the DM forgot `moveScene`. Entering the next act is blocked until an act exit flag is set or the act's time is nearly up (`nextActOpen`).
- Prompt is ~6–9k tokens (12 recent beats, 8 remembered lines per NPC); the owner is fine with up to ~20k if it helps quality.
- A failed DM call shows a plain error line and keeps the players' moves; it never invents filler story.
- Prompt history and what each version fixed: `notes/prompt-log.md` and git log (v9 = fixes from reading ~90 Polish turns: no roll-call narration, party stays in one place, no secret names in suggestions, canon facts exact, mute NPCs, items follow story, private notes only for ASK/hero-only info; v10 = story parts, roll button flow, NOW/at, act gate, repeat guards).
- When changing the prompt: bump `PROMPT_VERSION`, run `EVAL_LANG=pl pnpm dm:eval` and a `bot-table` run with `GT_RAW=1`, and actually read the replies. Watch the test key's budget (`curl https://openrouter.ai/api/v1/key`).

## Gotchas

- pnpm 11 refuses to run scripts until build scripts are approved: `pnpm-workspace.yaml` has `allowBuilds: esbuild: true`.
- TypeScript 7 (`tsc -p .`), Vite 8, Zod 4, Trystero 0.27 (`identity: 'none'` so a reloaded host is found again quickly).
- React StrictMode double-runs effects: `runtime.join()` guards against joining the same room twice.
- The feed scrolls to the **start** of a new turn, never chases the bottom; the scene band has a fixed height (a collapsing band caused scroll oscillation).
- `docs/` is build output — never edit it by hand.
- Windows + Git Bash: line-ending warnings on commit are harmless.
