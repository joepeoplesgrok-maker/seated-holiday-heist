# The Seated Holiday Heist 🎄

**Version 1.1.0**

An offline-first PWA for running a family Christmas gift exchange. The game master runs it from a laptop or phone, and a TV shows the big screen. Dice, chips, whiteboards and gifts all stay physical. The app keeps the round, a huge timer, the questions and clues, an optional chip ledger, the gift board and the rules.

No build step, no CDN, no dependencies at runtime. Just static files.

## Run it
```bash
python3 -m http.server 8080      # from this folder
# open http://localhost:8080/            (host controls)
# click "Launch TV Display" → opens ?view=tv; drag it onto the TV and full-screen it (F11)
```
Host on GitHub Pages: push this folder to a repo, then Settings → Pages → deploy from branch (root). After the first load it works with no network (the service worker caches `holiday-heist-v1-1-0`). You can also install it as an app.

**Single screen?** Click **TV Mode (Single Screen)** on the host, or open `?view=tv`. The TV view has its own **TV Control Dock** along the bottom, so you can run the whole game from one screen. Use it for the round switcher, a type-in timer, Prev/Next and Reveal, plus per-round buttons. **Hide Bar** (or `H`) collapses the dock to a small tab. **Host Console** switches back to the full host page. Presentation Mode (`P`) on the host uses the same dock. Two screens still work exactly as before, and both windows stay in sync both ways.

## Shortcuts (host)
| Key | Action |
|---|---|
| `R` | Rules Cards: shows the overlay on the host **and** the TV. Round and timer keep going |
| `Esc` | Close the overlay or modal |
| `Space` | Start / pause the timer |
| `P` | Presentation Mode |
| `Ctrl/⌘+Z` | Undo |

## Shortcuts (TV view / dock)
Shortcuts are ignored while you're typing in a field.
| Key | Action |
|---|---|
| `Space` | Start / pause the timer |
| `←` / `→` | Previous / next question, item, presenter, gift or turn |
| `Enter` | Primary step: Show Question → Reveal Answer (Trivia), Reveal (Price), Set (in the time box) |
| `H` | Hide / show the control bar |
| `R` | Rules Card for this round |
| `Esc` | Close the popover, drawer or overlay |

Timer: type `75`, `1:15` or `2m` and press Enter/Set. Use Start/Pause, Reset, +15s and −10s, or the 30/45/60/90 presets.

## Game flow
Welcome → Lobby (roster, 5 chips each, cross-generational teams, gifts with 3-word clues and $40 / 2×$20 badges) → **L1 LCR** (3 rounds, Center Pot) → **L2** team wagers of 1–5 chips: Trivia, Vintage Price Is Right, Two Truths & a Holiday Lie → **L3** Blind Auction → Steal (3 chips to the victim) / Shield (5 chips to the bank, Frozen) / Pass → Last Call (6+ chips) → Recap with superlatives.

## Spoiler safety
The TV renders **only** `publicView(state)`, which is synced via BroadcastChannel `holiday_heist_sync` with a localStorage fallback. Answers, prices, sources, the lie and gift contents are stripped from it until the host clicks Reveal. The Playwright suite checks the TV DOM for leaks.

## Decks (150 + 150 + 16, every fact and price sourced)
- **Christmas Trivia: 150 questions**, 50 in each category: **1950s–70s Classics**, **Holiday Movies** and **Modern Hits**. Every question has a `source` and an `https://` `sourceUrl`. The host sees the source and its link; the TV shows the source only on Reveal. Each answer was checked against its cited page.
- **Vintage Price Is Right: 150 items** from 1950–1989. The decades are 1950s 37, 1960s 38, 1970s 38 and 1980s 37. Each item lists its original US price (`price`), a clue that doesn't give the price away, and a `source` and `sourceUrl`. The sources are:
  - Launch prices quoted on Wikipedia, plus maker press releases and news archives.
  - Sears, Penney's, Wards, Woolworth's and Kmart Christmas catalog pages and newspaper ads from 1950–79, as transcribed by Storefront Memories.
  - 1985 Sears Wish Book pages (archived copies).
  Catalog and sale prices are labeled as such in `note`. A few approximate or estimated prices are flagged in `note` so the host can be lenient (e.g. the aluminum tree, Cabbage Patch Kids, Teddy Ruxpin, Jenga).
- **Two Truths & a Holiday Lie:** 16 prompt cards.
- **Picking from big decks (host):**
  - **Deal next question** rotates the three categories evenly. It can also stay in one category.
  - **Next item** rotates the four decades evenly, picking at random within a decade. Use "1950s only" (etc.) to stay in one decade.
  - Both pickers are grouped by category or decade, with a live search box and "N left" counts. Used cards are marked ✓.
  - On the TV, long cards shrink a little to fit, so nothing gets cut off.

Edit `decks.js` to change any deck. `TRIVIA_DECK` and `PRICE_DECK` are exported aliases of the same arrays.

## Data
- State autosaves to `localStorage["holiday_heist_v1"]`.
- Backup menu: Export or Import JSON, and Reset (asks for confirmation).

## Files
```
index.html  styles.css  app.js (UI)  engine.js (pure game logic)  decks.js
sw.js  manifest.webmanifest  icon.svg
tests/engine.test.js  tests/ui.spec.js  playwright.config.js
```

## Tests
```bash
node --test tests/engine.test.js           # engine + deck-integrity unit tests (150/150 checks)
npm i -D @playwright/test && npx playwright install chromium
npx playwright test                        # UI: sync/no-leak, timer, rules cards, full playthrough, viewports, 150-item pickers, offline, v1.0.1 regressions (seat ring, live labels, chip conservation, phone layout), v1.1.0 single-screen TV dock, Jeopardy stages, scenes
```

## Changelog
- **v1.1.0**: One screen does everything.
  - **TV Control Dock** on `?view=tv` and in Presentation Mode. It has a phase switcher, a type-in timer with presets, Prev/Next/Reveal, Rules, Sound, Snow, Scenes, Undo and Host Console.
  - **Context controls for each round:**
    - LCR: round 1/2/3, pot −1/+1/+3, next roller, award the pot.
    - Trivia and Price: era/decade filters, wager and guess popovers, Closest/BUST.
    - Truths: draw prompt, story labels, Reveal Lie #1/#2/#3, Fooled/Caught.
    - Auction: bid +1/+2/+5, leader, SOLD! with gift name, free leftovers.
    - Steal/Shield/Pass: target picker.
    - Recap: New Game, Export Backup, Back to Board.
    - A Setup drawer edits players, teams and gifts without leaving the TV.
  - **Jeopardy-style trivia** runs in three stages:
    1. Era + category banner while teams lock in a 1–5 chip wager. The question is hidden.
    2. The question appears and a 45 s timer is readied. The answer stays hidden.
    3. Answer, fact and source.
    Every question now has a category, and the Trivia Rules Card has been updated to match.
  - **Prev/Next history** for trivia and price items. Each price item's team guesses are kept when you step back.
  - **Festive scenes**, all inline SVG and offline: pines with ornaments, a snowman meadow, a cozy hearth with stockings, a starry cabin and sleigh, candy canes with a holly wreath, and northern lights. Scenes change with each round and each question or item. A dark scrim keeps text readable, and you can turn them on or off with the Scenes button.
  - The spoiler guarantee is unchanged: the TV only ever renders `publicView`.
  - The service worker cache is `holiday-heist-v1-1-0`.
- **v1.0.1**: Fixes from QA.
  - LCR TV seat ring is measured, so no seat labels overlap at 12–16 players.
  - Two Truths labels save while you type and never swallow the next click. Focused fields survive re-renders.
  - Host-override Steal and Shield move only the chips the player actually has, and the shortfall is logged. The chip total is never inflated.
  - On phones, all phase tabs wrap into a visible pill grid, and each roster row fits on two tidy lines.
  - Timer labels wrap to two lines.
  - The service worker cache is `holiday-heist-v1-0-1`.
- **v1.0.0**: First release, with 150 trivia questions and 150 vintage prices, all sourced.
