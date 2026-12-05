# Commander Forge

A Magic: The Gathering **Commander deckbuilder** you host yourself. Pick a commander, a gameplan, a bracket and a budget, and it recommends cards with a write-up on why each one fits, using live data from Scryfall, EDHREC, Commander Spellbook and MTGJSON. Then export straight to Archidekt or Moxfield.

## What it does

- **New deck or import.** Start from a commander (with type-ahead search of all 3,500 legal commanders), paste a Moxfield or Archidekt list, or load any of 200 official precons.
- **Gameplans** come from EDHREC's real themes for your commander, with deck counts and descriptions. When you import a deck, each gameplan also says how much your deck already plays that way.
- **Brackets 1–5.** Game Changer limits, mass land denial, extra turns and two-card combos are enforced, with a live bracket check.
- **Budget.** Recommendations aim at your budget, and every card has an upgrade and a budget alternative. Cards you own don't count toward the budget.
- **Synergy write-ups** for every card, plus EDHREC inclusion and synergy numbers, live prices and rules text.
- **Combos** from Commander Spellbook: combos already in your deck and ones you're one card away from.
- **Playtest:** plays turns 1–6 of up to 5,000 games, scores the deck, and suggests specific swaps.
- **Mana check:** compares your spells' colors to your mana sources.
- **"Anything you'd like to see added?"** Ask in plain words ("more ramp", "a couple of expensive upgrades") and review the adds and cuts before applying.
- **Deck checkup** (top of the Workshop): exact grades for legality, mana, card draw, interaction, curve, plan fit, consistency and bracket, worst first, each with *Fix this*. Fixes can be tried with **Test first, keep if better**, which replays the same shuffled games with and without the swaps. A *Game night* card checks legality, the table's bracket and which cards you need to pull from other decks.
- **Workshop deck** (My collection → a deck → *Workshop deck*): describe how the deck should work, log your real games (what went wrong, from a list), have the AI check every card against your plan, get exact odds from 3,000 shuffles (keepable hands, key pieces by turn 3/5, finisher by your target turn), and play AI-narrated 4-player games against three opponents at your table's bracket. Opponents can be built-in archetypes, your other decks, any precon, or your playgroup's decks (name and commander, plus an optional pasted list). Your cards are shuffled by the app, so the AI can't pick lucky draws. *Tune until it wins* repeats rounds of games, letting Claude make 1-for-1 swaps between rounds until the deck hits a win-rate target (30/40/50%), then lists every change with an Undo all. A report ranks where the deck falls flat (real games count double), *Fix these weak spots* picks swaps aimed at those problems, and a history shows whether the changes are working.
- **My collection:** upload an Excel or CSV export of your cards, add and remove cards over time, and the builder marks what you own and gives you a shopping list for the rest.

## Install on Unraid

1. In Unraid, open **Docker → Add Container**.
2. In **Template**, paste this URL into the template box (or choose *commander-forge* if it's already listed under user templates):
   `https://raw.githubusercontent.com/YSLBoatBoy/commander-forge/main/unraid/commander-forge.xml`
3. Leave the defaults (port **8790**, app data in `/mnt/user/appdata/commander-forge`) and click **Apply**.
4. Open `http://YOUR-SERVER-IP:8790`.
5. In the right-hand column, open **AI engine**, choose **Google Gemini** or **Claude (API key)**, paste your key and click **Save and test**.
   - Free Gemini key: <https://aistudio.google.com/apikey>
   - Anthropic key (pay per use): <https://console.anthropic.com/settings/keys>

### Without Unraid

```sh
docker run -d --name commander-forge -p 8790:8790 \
  -v /path/to/data:/data --restart unless-stopped \
  ghcr.io/yslboatboy/commander-forge:latest
```

Or with Node 22.13+ and no Docker: `npm start` (data goes in `./data`).

## Settings

| Setting | What it does |
|---|---|
| `GEMINI_API_KEY` | Google Gemini key. Optional; you can paste it in the app instead. |
| `ANTHROPIC_API_KEY` | Anthropic key, to use Claude instead. Optional. |
| `AI_PROVIDER` | `gemini` or `anthropic`. Optional; you can switch in the app. |
| `APP_PASSWORD` | Optional. Asks for this password before opening the app. |
| `PORT` | Port inside the container. Default `8790`. |
| `DATA_DIR` | Where the database lives. Default `/data`. |

Keys set as environment variables take priority over keys saved in the app. Keys are only ever stored on your server; the page shows the last four characters at most.

## Your data

Everything lives in one SQLite file: `/mnt/user/appdata/commander-forge/commander-forge.db`. It holds your collection, saved builds, AI settings and a cache of card data. It's included in normal appdata backups, and updates never touch it.

## Data snapshot

Under **Backup & sync → Data snapshot**, the server gathers what the upgrade advice needs: EDHREC numbers (synergy and how many decks run each card) for every deck's commander and its top three themes, card details and prices from Scryfall's daily bulk file (kept only for the cards that matter), and Commander Spellbook combos for each deck, including combos one card away. It runs weekly by default (change it there, or click **Make snapshot now**). EDHREC requests are spaced out to stay gentle on their free data feed. Backups include the snapshot, so the Claude version gets the same data.

## Updating

Every push to `main` is tested and published as `ghcr.io/yslboatboy/commander-forge:latest`. On Unraid, go to **Docker**, click **Check for updates**, then **Apply update**. (Or install Watchtower to do it automatically.)

## Privacy and network

The server only contacts: `api.scryfall.com` (and `data.scryfall.io` for the snapshot's bulk file), `json.edhrec.com`, `backend.commanderspellbook.com`, `mtgjson.com`, and whichever AI service you choose. Card data requests from the page are limited to those hosts and cached, so the server can't be used to reach anything else on your network.

## Development

```sh
npm test                 # server and deck-logic tests
npm start                # http://localhost:8790
npm run build:artifact   # single-file version that runs inside Claude
```

See `CLAUDE.md` for how the code is organized.

Card data © Wizards of the Coast. Commander Forge isn't affiliated with Wizards of the Coast, Scryfall, EDHREC, Commander Spellbook or MTGJSON.
