# Grimtable

A dark-fantasy tabletop one-shot for 1–8 friends in one room. One device hosts, everyone joins with a 4-letter room code, and an LLM on OpenRouter is the game master. The engine owns every number (HP, dice, items, clues); the LLM only writes words and proposes changes, which the rules engine validates.

## Run it

```powershell
pnpm install
pnpm dev            # http://localhost:5173 (also on your LAN IP for phones)
```

Phones must open the app over HTTPS: the room encryption (`crypto.subtle`), player ids (`crypto.randomUUID`), wake lock, install and share only work on secure pages, and `http://<LAN-IP>` is not one.

## Deploy (GitHub Pages)

The built site is committed in `docs/`, so GitHub Pages serves it straight from the branch with no Actions:

1. `pnpm build` (typechecks, then writes the static site to `docs/`).
2. Commit `docs/` together with the source change, and push.
3. One-time setup: **Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `/docs`**.

The app uses relative paths, so it works under `https://<user>.github.io/<repo>/`. Rebuild before every push that changes the app, or the site serves the old build.

## How a table works

1. **Host a table** → pick a tale → paste an OpenRouter key in *Table settings* (stays on that device) → pick your own hero.
2. Friends open the same site, tap **Join a table**, type the 4-letter code shown on the host's screen, type a name and pick a hero.
3. **Begin.** Everyone types what their hero says or does; the DM answers the whole group in one beat. Rolls appear as a die on the roller's phone.
4. Host tools sit behind the crown: pause, resolve now, reroll the last beat, extend/skip an act, edit values, export, and **Save and end for tonight**, which writes a "Where we left off" recap. **Continue a table** resumes it later under a new room code; returning players get their heroes back automatically.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm test` | Rules engine + headless host engine tests (every effect type, 30-beat game, prompt budget, mid-combat save/load) |
| `pnpm i18n:check` | Fails if any UI key is missing in `en.json` or `pl.json` |
| `node scripts/art-check.mjs all` | Validates all SVG art (size, ids, colours, layers, manifest) |
| `pnpm dm:eval --runs 3` | Runs the 14 DM scenarios against the real model (needs `OPENROUTER_API_KEY` in `.env.local`), logs to `notes/prompt-log.md` |
| `node scripts/shots.mjs en 0` | Drives the host flow in a 390×844 viewport and saves screenshots to `test-results/shots/` |
| `node scripts/multi.mjs 2 2 en` | Host + 2 player browser contexts join by room code over real WebRTC signalling |

## Layout

`src/game` rules engine and pacing · `src/dm` prompt, schema, OpenRouter client · `src/host` host-authoritative engine (beat loop) · `src/net` Trystero rooms and protocol · `src/content` three bilingual campaigns · `src/screens` + `src/ui` interface · `src/assets/art` 153 hand-made SVGs · `notes/` art brief, model notes, prompt log, progress · `docs/` the built site that GitHub Pages serves (generated, don't edit).

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd, licensed under CC-BY-4.0.
