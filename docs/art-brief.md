# Grimtable — Art brief (for the art subagents)

All v1 art is hand-made SVG in a **dark alchemy** style: thin gold line art on a near-black navy ground, like an engraved occult manuscript. Every file is inlined into the page, so CSS variables and `currentColor` work.

## Style rules

- **Line, not fill.** Thin gold strokes (`stroke-width` 1.5–3 at the file's viewBox scale; plates and covers may go to 4 for silhouettes). Solid fills only for dark silhouettes and very subtle washes.
- **Motifs**: circles with rune rings (use short tick marks and tiny glyph-like strokes, never real letters), crescents, eye-and-triangle glyphs, cross-and-circle finials, notched corners, dotted orbit lines, small stars.
- **Colours: only via CSS variables with fallbacks**, so the app can tint by mood:
  - `var(--gold,#E2B66E)` main lines · `var(--gold-dim,#8C7146)` secondary lines and ornaments
  - `var(--ink,#070B16)` / `var(--night,#0E1630)` / `var(--night-2,#16213F)` grounds and silhouettes
  - `var(--parchment,#EDE3CF)` rare highlights (eyes, moon)
  - `var(--ember,#C8452F)` danger accents only · `var(--verdigris,#4FA38A)` healing/sea-green accents · `var(--arcane,#4C7BE0)` magic glows
  - `var(--tint,#4C7BE0)` mood tint used for plate sky glows (the app sets it per scene mood)
  - Do NOT hard-code any other colours. Gradients are fine if every stop colour is one of the variables above (with `stop-color="var(--x,#hex)"` inside a `style` attribute: `style="stop-color:var(--arcane,#4C7BE0)"`).
- **No text** inside art, no letters, no numbers (must work in English and Polish).
- Original work only. No real people, no existing characters, logos, or published artwork, no trademarked symbols.
- No external references, no `<image>`, no raster data, no `<script>`, no `<foreignObject>`, no `<style>` blocks (use attributes / inline `style`), no event attributes.
- Every `id` inside a file must be prefixed with the file's artId (e.g. `db-plate-chapel-sky`, `db-plate-chapel-glow1`) so many SVGs can live inline on one page.
- Root element: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" fill="none">` — no width/height attributes.
- Hard limit **40 KB per file** (aim for 4–15 KB). Use paths, `<use>`, `<circle>`, `<line>`, and repeated groups. Round coordinates to 1 decimal.

## Per asset type

| Type | viewBox | Notes |
| --- | --- | --- |
| Cover | `0 0 1080 1350` | Portrait poster. Big central sigil/scene, layered. Background filled `var(--ink)` with a faint `var(--tint)` radial glow. |
| Location plate | `0 0 1080 720` | Must contain five layer groups in back-to-front order: `<g id="{artId}-sky" data-layer="sky">`, `-far`, `-mid`, `-near`, `-fx` (fx = particles, stars, mist, glints). Background filled dark. Leave the bottom 30% darker / less busy: UI overlays the plate there. |
| NPC portrait | `0 0 512 512` | Circular bust: the figure is framed so it reads inside a circle (the app clips to a circle with an extra frame). Head and shoulders, three-quarter or frontal, line-engraved, one distinctive prop or silhouette feature. Dark background filled. |
| Hero portrait | `0 0 512 512` | Same as NPC portrait. Each role must read at 48 px: give each a strong silhouette (hood, helm, horns of a hat, staff, bow, etc.). |
| Enemy token | `0 0 256 256` | Circular token: a monster/foe head or full-figure silhouette, slightly more `--ember` accents allowed (eyes). Dark background filled. |
| Ending plate | `0 0 1080 720` | Same layer rule as location plates. Emotional, symbolic. |
| Item icon | `0 0 128 128` | Single object, centred, transparent background, gold line. |
| Glyph (role, condition) | `0 0 64 64` | Transparent background, single-colour: use `stroke="currentColor"` / `fill="currentColor"` only, so the app tints them. Strong and simple, readable at 20 px. |

## Delivery

- Write files to `src/assets/art/<campaign>/<artId>.svg` (campaign folder: `drowned-bell`, `ashen-apothecary`, `hollow-king`, or `shared`).
- Register every file in `src/assets/art/<campaign>/assets.json` as an array of `{ "id": "<artId>", "type": "cover|plate|npc|hero|enemy|ending|item|glyph", "alt": { "en": "...", "pl": "..." }, "tags": ["..."] }`. Polish alt text must be correct Polish with diacritics.
- Run `node scripts/art-check.mjs <campaign>` when you finish a batch; it validates size, forbidden elements, id prefixes and colours. Fix every reported issue.
- The app has a contact-sheet route at `/#/kit/art` that shows everything; you do not need to run the app.
