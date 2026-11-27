# Grimtable

Przeglądarkowa gra fabularna dla 1–8 osób. Mistrzem Gry jest model językowy (OpenRouter, `deepseek/deepseek-v4.1-flash-1017` u dostawcy Wafer US). Cała gra to jeden plik [`index.html`](index.html): bez budowania, bez npm, bez frameworków.

## Jak grać

1. Gospodarz otwiera stronę i klika **Utwórz grę**. Dostaje 4-literowy kod.
2. Pozostali wpisują kod na ekranie startowym albo otwierają link `…/#KOD`.
3. Każdy wybiera postać. Gospodarz wkleja klucz API OpenRouter, wybiera przygodę i klika **Zacznij**.

Klucz API zostaje tylko w przeglądarce gospodarza (localStorage). Do innych graczy nie trafia.

## Wdrożenie na GitHub Pages

GitHub Pages serwuje katalog główny gałęzi `main` (Settings → Pages → Deploy from a branch → main, / (root)). Wystarczy wypchnąć zmiany. Strona ładuje z zewnątrz tylko czcionki Google i Trystero 0.27.0 (esm.run).

Gra: https://noniv.github.io/LLMDnD/

## Pliki

| Plik | Co to jest |
| --- | --- |
| `index.html` | Cała gra. Fragment między `// ==RDZEN==` a `// ==/RDZEN==` (prompt, kampanie, postacie, budowanie kontekstu, schemat) jest wspólny ze skryptem testowym. |
| `art/portraits/*.svg` | Źródła 8 portretów. Do `index.html` wkleja je `node tools/wklej-portrety.mjs`. |
| `tools/test-mg.mjs` | Testy Mistrza Gry przez prawdziwe API (Node 18+, bez zależności). |

## Testy promptu

Klucz trzymaj w `.env.local` (jest w `.gitignore`):

```
OPENROUTER_API_KEY=sk-or-...
```

```
node tools/test-mg.mjs                    # wszystkie scenariusze
node tools/test-mg.mjs obelgi pamiec      # wybrane
node tools/test-mg.mjs --rozumowanie low --temp 0.7
```

Scenariusze: `start`, `obelgi`, `absurd`, `sprzeczne`, `brak`, `wlamanie`, `pamiec`, `kronika`, `final`, `wiesniak`, `rzut`. Skrypt kończy pracę po wydaniu $0,80 (`--limit`), a wyniki zapisuje w `tools/wyniki/` (poza gitem).

## Testy na jednym komputerze

Karty jednej przeglądarki dzielą identyfikator gracza. Żeby udawać kilku graczy, dopisz do adresu `?gracz=2`, `?gracz=3` itd. albo użyj okna prywatnego.
