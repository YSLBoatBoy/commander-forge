# Commander Forge – project notes

Self-hosted MTG Commander deck upgrade workshop: import a deck, set bracket and budget, get better cards. Owner runs it on Unraid via the Docker image `ghcr.io/yslboatboy/commander-forge:latest`, built by `.github/workflows/docker.yml` on every push to `main`.

## Layout

```
public/            the page (no build step)
  index.html       markup only
  css/app.css      all styles; color tokens on :root with dark-mode overrides
  js/app.js        all page logic, one IIFE, ~2,000 lines (sections marked "// ===== name =====")
  data/            commanders.json (Scryfall is:commander list, "name|ci|edhrecRank" lines in one JSON string)
                   precons.json (MTGJSON Commander decks: {n:[names], d:[[name,set,year,[cmdIdx],[mainIdx|[idx,qty]]]]})
server/
  server.js        node:http server: static files + JSON API (see routes below)
  db.js            node:sqlite, one file at $DATA_DIR/commander-forge.db
  proxy.js         whitelisted, cached GET proxy for Scryfall/EDHREC/Spellbook/MTGJSON
  ai.js            Gemini + Anthropic streaming; keys stay server-side
  snapshot.js      scheduled data snapshot: EDHREC per commander (+3 themes), Scryfall Oracle bulk (trimmed), Spellbook find-my-combos
test/              node:test. frontend.test.js runs app.js in a vm with a fake DOM.
tools/build-artifact.js   inlines everything into dist/commander-forge.html for the Claude artifact
unraid/            Unraid template XML + icon
```

No npm dependencies on purpose. Node ≥ 22.13 (Docker uses node:24-alpine).

## Two runtimes, one app.js

`app.js` must keep working in both:

1. **Self-hosted** (`SERVER === true`, detected by `GET api/health` at boot): live data via `api/proxy`, AI via `api/ai` (`serverSample`), collection/builds/state via the API, downloads via Blob links.
2. **Claude artifact** (`window.claude` present): live data via the Claude desktop browser (`host:claude_browser` MCP: `preview_start`, `navigate`, `get_page_text`), AI via `claude.use("sample")`, collection via `claude.use("db")` under `data/users/<id>/coll-<letter>`. Published artifact: https://claude.ai/artifact/MjjxP5LCQx3EHdaLjxVsxD (republish `dist/commander-forge.html` after `npm run build:artifact`, capabilities: sample, downloads, db, user, mcp host:claude_browser [preview_start, navigate, get_page_text]).

Claude version speed: every live lookup drives the desktop browser page by page, so in Claude `scryNames` never refreshes stale cards (`keepStale` forced), My collection only looks up missing cards after a click (`COLL_LOOKUP_OK`, `#collLookup`), and live combo checks are skipped (`deckBracket` uses `SNAP.combos`). On the deck page, EDHREC data is looked up only when the player clicks "Look up EDHREC data" (or opens Better options) unless the snapshot has it. `cmdInfo` uses an index (`CMDINDEX`): a linear scan of ~3,000 commanders per call made My collection take ~13 s.

Claude storage (`claude.use("db")`) returns frozen objects: anything kept and edited later goes through `plainCopy()` (DECKMETA, card details).

Key indirections: `browserGet(url)` (data), `sample(input, opts)` / `sample.json` (AI; same contract in both modes: `onText({text,delta})`, `signal`, `modelTier: "quick"|"default"`), `buildsAll/buildsPut/buildsDel`, `flushColl/initCollectionStore`.

## API

| Route | |
|---|---|
| `GET /api/health` | `{ok, mode:"server", version}`; never needs the password |
| `GET /api/proxy?url=` | allowed hosts only; `X-Cache: HIT/MISS/STALE` |
| `GET/PUT /api/settings/ai` | keys are write-only; GET returns `hasKey` + `keyHint` |
| `POST /api/ai` `{prompt, tier, json}` | streams text; a late error is appended as `\u0000ERR{json}` |
| `GET /api/ai/models?provider=` | live model list for the dropdowns (falls back to `ORDER` in ai.js) |
| `GET/PUT /api/collection` | `{items:[[name,qty,addedMs,loc]]}`; `loc` is a deck name or `""` for the general collection (PUT replaces all) |
| `GET /api/cards`, `POST /api/cards` `{cards:[[key,card,updatedMs]]}` | card details kept between visits (upsert) |
| `GET /api/snapshot`, `GET /api/snapshot/data`, `POST /api/snapshot/run`, `PUT /api/snapshot/settings {days}` | data snapshot status / full data / start / schedule (default 7 days; 0 = manual) |
| `GET /api/builds`, `GET/PUT/DELETE /api/builds/:name` | saved builds |
| `GET/PUT /api/decks` | `{decks:{<deck name>:{commanders, desc, descSig, sugg, suggSig, ...}}}` extras for decks in the collection |
| `GET/PUT /api/state` | unused since 1.1 (the working deck is no longer kept between visits); kept for compatibility |

## The app (remade Dec 2026)

The owner's brief: bring a deck, pick a bracket and a price range, and get card suggestions, cuts and upgrades that keep the deck at that bracket and budget, with the collection showing what's owned and where. The old deck builder (new-deck drafting, Surprise me, playtests) and the Workshop (AI game sims, tuning, odds, checkup, game night) were removed on purpose; they are in git history before the remake commit. Don't bring them back unless asked.

Tabs: **My decks** (default, `#decksView`), **My collection** (`#collectionView`), **Settings & backup** (`#syncView`: AI engine, backup, snapshot). `showView("decks"|"collection"|"sync")`.

## Conventions

- Plain, user-facing copy; errors say what happened and what to do.
- Run `npm test` before pushing; CI blocks the image if tests fail.
- Default AI models: `server/ai.js` `DEFAULTS` and `GEM_DEFAULT` in app.js. Check current model IDs before changing.
- JSON AI requests (`json:true`) are buffered in `runAi` until complete and valid (`looksLikeJson`); a cut-short answer (Gemini finishReason other than STOP) is error `cut` and retried: first model twice, then the fallback list. Text requests stream; a cut ending is flagged with `\u0000ERR{code:"cut"}`.
- Model fallback: `runAi` tries the chosen model, then `ORDER[provider]` on overloaded/rate-limit/timeout/unknown-model errors, only before any text streamed. `X-AI-Model` / `X-AI-Skipped` headers tell the page which model answered. Toggle: `autoFallback` setting.
- Bracket rules live in `BRACKETS`; the Game Changers list in `GAME_CHANGERS` (keep in sync with Scryfall `is:gamechanger`; matched the official 53-card list, last change Feb 2026, on 2026-11-17).
- **Card names are always clickable.** Render any card name with `cardLink(n)` (a `.cl` button with `data-card`); a document-level click handler opens `#cardPop` (`openCard` → `renderCardPop`: `cardBlock` with cost pips, type, rules text, price, owned ×N and where, EDHREC numbers for the open deck, "Better options for this card", Scryfall link). AI text goes through `linkNames(text, loc)`, which links names from the deck, suggestions, Ask changes and the EDHREC pool (everything else escaped). `cardBlock(n)` looks up missing details once (`lookupCards`, batched `scryNames(..., keepStale)`).
- Decks are collection places: each entry is one card in one place (`COLL` keyed by `ckey(name, loc)`). `owned(name)` sums every place and lists them in `.locs`; `ownedWhere()` makes the "in Vivi Storm" label. Replace only empties the chosen place.
- Add a deck (`#addDeck`, tile `data-adddeck`): `adParse()` reads Moxfield/Archidekt text with `parseList` (sideboard/maybeboard/tokens dropped; commander from a Commander section or `[Commander]` tag, else a first line that `isCommanderName`); `addDeckFromText()` creates the place, sets `commanders`, and with `#adTake` moves copies out of the general collection so they aren't counted twice. Precons fill the textarea (`loadPrecon`). Builds saved by the old builder show under "Saved in the old deck builder" (`renderOldBuilds`, `buildToList(state)`: selected cards, commanders, `basics` or basics split to `landTarget`).
- The deck page re-renders often (background card lookups, storage syncs, `renderCollection` → `renderDecks`), so `renderDeckDetail` paints through `keepFocus(root, paint)`, which puts focus, typed text and the cursor back in the field the player was typing in (matched by its first `data-` attribute). Give every input on the page a unique `data-` attribute.
- Deck page (`renderDeckDetail`, panels in this order): header (commander pickers, stats, bracket badge, Print PDF, Copy for Moxfield/Archidekt, rename/move/delete) → `planPanel` + upgrade settings (`settingsPanel`, `healthPanel`) → `suggPanel` → `deckListPanel` → `picksPanel` → `askPanel`.
- Gameplan: `DECKMETA[loc].plan = {text, theme, themeName}`; `deckPlan(loc)` falls back to the AI write-up (`desc`, from `describeDeck`). EDHREC theme chips come from the digest's `themes`; a chosen theme's cards (`themeList`: snapshot `themeLists`, else live `commanders/<slug>/<theme>`, cached in `EDHLIVE`) join the add pool with +20 and `theme:true`. Every suggestion prompt and Ask carry `planPromptText(loc)`.
- Upgrade settings: `upOpts(loc)` = `{bracket (0 = current level), maxPrice per card, budget (total for adds; owned cards cost 0, `cardCost`), owned: prefer|any|only}` in `DECKMETA[loc].upOpts`. Bracket buttons `data-upb`; selects `data-upo`.
- Upgrade engine: `edhFor(loc)` (snapshot, else live → `EDHLIVE`), `loadUpgradeData(loc)` (deck + pool + theme card details), `cardRoles(n)` (rules-text regex), `deckHealth(loc)` vs `ROLE_TARGETS`, `upgradeCandidates(loc, edh, extra)` → cuts (lowest EDHREC inclusion/synergy, never commander/locked/needed lands) and adds (EDHREC pool filtered by colors, legality, price, ownership, bracket incl. Game Changer room, MLD/extra turns, and below bracket 3 no card that completes a two-card combo from `SNAP.combos[loc].almost`). `extra`: `theme`, `themeListData`, `limit`, `cutLimit`, `cutFirst`, `needRoles`, `protect`, `avoidAdd`. `candidatesNow(loc)` caches it (`UPC`) for the code-only panels.
- AI suggestions (`suggestDeck(loc,{focus})`, focus chips `data-focus`): prompt has gameplan, bracket, per-card price and total budget, deck list with roles/EDHREC/text (`deckListText` + `deckFacts`), health, and the candidate lists; reply `{summary, swaps:[{add,cut,role,why,better}]}`. Every swap is validated against the lists, Game Changer room and the running total budget (drops in `sugg.dropped`). `suggPanel` shows each swap with **both cards' text open by default** (`SWCMP` = the ones the player hid), "Why" and "Why it plays better", tick boxes (`SWAPOFF`), cost of ticked buys, **Make these changes** (`applySwaps` → `applyDeckChanges(loc,cuts,adds,back)`; cut cards go back to the general collection if `SWAPBACK`, adds come out of it when there's a copy; Undo).
- Better options for one card (no AI): `altsFor(loc,n)` = candidate adds sharing a role with the card (lands for lands; same card type when the card has no role), with code-written reasons (same job, EDHREC % vs yours, synergy, mana difference, theme, owned). `ALTOPEN[loc]` opens the panel under the row in `deckListPanel`; **Swap in** → `swapOne(loc,cut,add)` with Undo. "Never cut" = `DECKMETA[loc].locked`; "Not interested" = `noadd`.
- Your list (`deckListPanel`): Archidekt-style type groups (`typeGroup`, `TYPE_GROUPS`) or "Weak spots first" (`LISTVIEW[loc]`); weak spot = in the lowest cuts with EDHREC inclusion under 30%. Top cards you're not running (`picksPanel`): best adds by role filter (`PICKROLE`), each with a "Replacing" select defaulting to the weakest card sharing a role.
- Deck bracket (`deckBracket(loc)`, `bracketBadge`): rules floor from Game Changers (1–3 → 3, 4+ → 4), mass land denial (`MLD_CARDS`/`MLD_RE` → 4), extra turns (`XTURN_RE`; 1–2 → 2, 3+ → 4), two-card combos from Commander Spellbook (`checkDeckCombos`, server only; Claude uses `SNAP.combos`) → 3; level = max(floor, current AI write-up estimate, 2).
- Ask about this deck (`askPanel`/`askDeck`): free-form Q&A per deck, answers in `DECKMETA[loc].asks` (newest first, max 8), names linked. The matching precon is found in code (`preconMatches`, override `DECKMETA[loc].precon`) and `preconDiff` gives exact cut/added lists. Answers can end with `CHANGES: {"cut":[],"add":[]}`; `splitChanges` (falls back to "remove…:"/"add…:" lists), `askChangesUi` tick boxes (`ASKOFF`), `applyAskChanges`.
- Collection: sort A–Z, card type (`.tgrid/.tsec/.trow`), copies, recent, color (`colorGroup`, filter bar `COLLCF`). Hover picture (`peek`, self-hosted only). `loadCollColors()` looks up the whole collection once (Claude: only after the `#collLookup` click).
- Card details (`CARDDB`): self-hosted keeps them in the `cards` table (`loadKeptCards`, `rememberCard` → `keepCard` → `flushCards`); Claude keeps imported ones in db docs `cards-<letter>`. Other `scryNames` calls refresh entries older than `CARD_STALE_MS` (3 days); `SCRY_MISS` stops repeat lookups.
- Backup & sync (`renderSync`): `downloadBackup()` writes `{app:"commander-forge",v:1,from,collection,decks:DECKMETA,builds,cards,snapshot}`; `importBackup` replaces COLL and DECKMETA, adds builds, merges card details. Used to move data between Unraid and the Claude page.
- Print decklist (`printDeck` → `deckPdf(loc)`): plain-ASCII PDF built in code (`makePdf`, Helvetica/WinAnsi via `pdfStr`, `HELV`/`helvW`), 2 columns, drawn mana pips (`pdfPips`), `ownNote()`; groups from `deckPrintGroups`.
- Copying: always `copyText(t)` (navigator.clipboard only on https; the Unraid page is http, so it falls back to execCommand, then `showCopyBox`).
- Data snapshot (`server/snapshot.js`): targets = commanders set on collection decks (`deck_meta`) and saved builds; EDHREC pages (+3 theme lists) with `SNAPSHOT_DELAY_MS` spacing, Spellbook `find-my-combos`, Scryfall `bulk-data/oracle_cards`. Page: `SNAP` (server `api/snapshot/data`; Claude db docs `snap-meta` + `snap-edh-<slug>`), loaded in `initCollectionStore`. UI: Settings & backup `#snapCard`.
- Mana symbols: `manaSym(t)` inline SVG pips; `pips(cost)`; `colorPips(ci)`.
- Old server routes `/api/builds` and `/api/state` stay for compatibility and migration; the page only reads builds.
