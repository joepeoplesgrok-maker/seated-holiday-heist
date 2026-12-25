# The Peoples Seated Holiday Heist 🎄

**Version 1.4.3**

An offline-first PWA for running a family Christmas gift exchange. The game master runs it from a laptop or phone, and a TV shows the big screen. Dice, chips, whiteboards and gifts all stay physical. The app keeps the round, a huge timer, the questions and clues, an optional chip ledger, the gift board and the rules.

No build step, no CDN, no dependencies at runtime. Just static files.

## Run it
```bash
python3 -m http.server 8080      # from this folder
# open http://localhost:8080/            (host controls)
# click "Launch TV Display" → opens ?view=tv; drag it onto the TV and full-screen it (F11)
```
Host on GitHub Pages: push this folder to a repo, then Settings → Pages → deploy from branch (root). After the first load it works with no network (the service worker caches `holiday-heist-v1-4-3`). You can also install it as an app.

**Single screen?** Click **TV Mode (Single Screen)** on the host, or open `?view=tv`. The controls are part of the presentation itself, so there is no separate control bar:
- **Top left:** a round pill next to the title. Click it to jump to any round.
- **Top right:** **? Rules** and **⚙** sit beside the timer ring, with Start/Pause, +15s, Reset and **⏱ Set** (type `75` or `1:15`, or pick 30/45/60/90). Clicking the **timer ring** also starts or pauses it.
- **Bottom action rail:** a consistent Next → / Back bar on every round, with the current step label (Deal Question, Reveal, Score, etc.). Secondary actions live under **⋯ More** or in ⚙. A slim chip ribbon can sit at the top or bottom (⚙). Lobby photos can play behind the title.
- **⚙ menu:** round lengths, era and decade filters, every round, Setup (players, teams & gifts), Sound, Snow, Scenes, **Hide On-Screen Controls** (`H`, a pure display for a second-screen TV), Undo, Export/Import Backup, and Host Console.

Presentation Mode (`P`) on the host uses the same controls. Two screens still work exactly as before and stay in sync both ways.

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
| `Space` / `PageDown` / `→` / `Enter` | Master Next — walk the script one step (a presenter clicker works) |
| `PageUp` / `←` | Back (undo one step, or skip a transition card) |
| Click the **timer ring** | Start / pause the timer |
| `H` | Hide / show the on-screen controls (pure display) |
| `R` | Rules Card for this round |
| `Esc` | Close the popover, drawer or overlay (or click ✕ / outside it) |

Timer: click **⏱ Set**, type `75`, `1:15` or `2m`, and press Enter or Set. Use Start/Pause, Reset, +15s and −10s, or the 30/45/60/90 presets.

## Round lengths (v1.1.1)
Set how many **trivia questions** (default 6) and **Price Is Right items** (default 6) make up a round. You can set them in the host **Lobby**, the TV **Setup** drawer, or the **⚙** menu: pick a preset (5 / 6 / 10 / 15 / 20 or 5 / 6 / 8 / 10 / 15, or All (300)), type any number from 1 to 300, or choose **No limit**.
- The TV shows **"Question 3 of 6"** / **"Item 2 of 6"**, and flags the last one in the round.
- Once the final one is revealed, the TV shows **"Round Complete! → Next Round"**. The main button moves on to the next round, and **Play 1 More** adds a bonus question or item.
- Next → at the limit shows a toast; it is never silently ignored. Prev still walks back through the round.
- Round lengths are saved in localStorage, JSON backups and Undo, and are synced Host ↔ TV. Older saves pick up the defaults.

## Game flow
Welcome → Lobby (roster, 5 chips each, cross-generational teams, gifts with 3-word clues and $40 / 2×$20 badges) → **L1 Holiday Dice** (one trip around the circle, 3 rolls per player, Center Pot → award it or roll it into the Trivia Bonus Pot, then the **Update Chip Totals** prompt) → **L2** team wagers of 1–5 chips (0-chip teams get a free 1-chip house wager): Trivia (6), Vintage Price Is Right (6), Two Truths & a Holiday Lie (fool the majority; +1 per team that spots the lie) → **L3** Blind Auction (optional Lock at Auction, 3 chips) → Part 2, lowest chips first: Steal (4 chips to the victim, no instant steal-back) / Shield (5 chips to the bank, Frozen) / Pass → Last Call (6+ chips, highest first: All-In Steal of every chip, or the victim pays 5 to Counter-Shield) → Recap with superlatives.

## Spoiler safety
The TV renders **only** `publicView(state)`, which is synced via BroadcastChannel `holiday_heist_sync` with a localStorage fallback. Answers, prices, sources, the lie and gift contents are stripped from it until the host clicks Reveal. The Playwright suite checks the TV DOM for leaks.

## Decks (300 + 300 + 16, every fact and price sourced)
- **Christmas Trivia: 300 questions**, 100 in each category: **1950s–70s Classics**, **Holiday Movies** and **Modern Hits**. Every question has a `source` and an `https://` `sourceUrl`. The host sees the source and its link; the TV shows the source only on Reveal. Each answer was checked against its cited page.
- **Vintage Price Is Right: 300 items** from 1950–1989. The decades are 1950s 58, 1960s 87, 1970s 84 and 1980s 71 (the 1950s are the thinnest because the archived catalogs run out). Each item lists its original US price (`price`), a clue that doesn't give the price away, and a `source` and `sourceUrl`. The sources are:
  - Launch prices quoted on Wikipedia, plus maker press releases and news archives.
  - Sears, Penney's, Wards, Woolworth's and Kmart Christmas catalog pages and newspaper ads from 1950–79, as transcribed by Storefront Memories.
  - 1985 Sears Wish Book pages (archived copies).
  - Every one of the 600 items has a primary source URL that was fetched and checked this release: the key phrases (trivia) or the exact price (Price Is Right) appear on the page. The full table is in `tests/sources_v1_4_0.json` (and `SOURCES_v1_4_0.md` in the QA folder). A unit test keeps the manifest and the decks in sync. Secondary sources are listed there as an empty field for a second reviewer to fill in.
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
node --test tests/engine.test.js           # engine + deck-integrity unit tests (300/300 catalog checks, superlatives, house rules, rehearsal)
npm i -D @playwright/test && npx playwright install chromium
npx playwright test                        # UI: sync/no-leak, timer, rules cards, full playthrough, viewports, 300-item pickers, offline, v1.0.1 regressions (seat ring, live labels, chip conservation, phone layout), v1.1.0 single-screen TV dock, Jeopardy stages, scenes
```

## Changelog
- **1.4.3**
  - **Games tonight checklist** in setup (Welcome, Lobby, wizard, TV setup drawer and ⚙): Dice, Trivia, Price Is Right, Two Truths, Gift Auction, Steal & Shield. Unchecked games are skipped everywhere. Steal & Shield needs the Auction. Default: Dice, Trivia, Price, Auction.
  - **← Back to Setup** button above the single-screen TV; Reset Whole Game and New Game there return to setup.
  - **One music source:** only one window plays music and sound effects (TV first). The Clicker never does.
  - **Rules cards** and overlays fit short laptop screens; long cards scroll with ✕ and Close pinned.
  - **One gift per person** in the auction is marked on TV, Host and Clicker and enforced by the engine.
- **v1.4.2**: Trivia Only (Side Quest), plus two layout fixes from the v1.4.1 QA report.
  - **Trivia Only (Side Quest):** a stand-alone trivia mode for passing the time, outside the game. No roster, teams, chips, wagers, scoring or winners. Start it from the host Welcome panel (**Trivia Only · side quest**), the host **Backup ▾** menu, the TV Welcome rail and dock (**🎲 Trivia Only**), or the TV ⚙ menu.
  - **How it plays:** the TV shows a big question with an era / topic / difficulty badge. **Space** (or the big button, or the Clicker) does *Start → Reveal Answer → Next Question*. **Back** steps back (answer → question, question → the previous one). **Skip**, **Shuffle** (a new shuffled round), **Filters**, **Full Screen** (`F`) and **Exit Trivia** are always on screen. It draws at random from all 300 questions with no repeats in a session, and offers Play Again when a set is used up.
  - **Filters:** Era (All / Classics / Movies / Modern, plus Family when you have your own questions), Difficulty (All / Easy / Medium / Hard), Topic, a Timer on/off switch and a Family Questions switch. Changing a filter replaces an on-screen question that no longer fits.
  - **Timer:** the v1.4.1 rule. Hidden before the first question, resets to full and plays on every question that appears, pauses on the reveal, and can be turned off.
  - **Safe by design:** like Rehearsal, your real game is copied to its own storage key and read back first; **Exit Trivia** restores it exactly (roster, chips, gifts, family questions, phase, undo history). Trivia Only never writes the saved game, the family roster, the last-year used-question memory or the spare backup, and a reload mid-quest resumes it. Rounds, Rehearsal, Reset and Import are refused until you exit.
  - **Every view:** TV (1080p, 720p, 4K), the Host console (a quest panel, no ledger or chip tools), the Clicker (Skip / Shuffle / Exit) and phones at 320 to 915 px, with 44 px touch targets and no overflow.
  - **Fix (Welcome):** the "Click to start music" hint and the music chip now share one row below the Level cards, so the hint can no longer cover the *Auction & Final Swap* card at 1280×720 or 1920×1080.
  - **Fix (recap poster, 16:9):** the awards block uses variable-height cards. Long titles, such as a two-gift *Most Stolen Gift* tie, wrap onto a second line, the steal-chain detail wraps instead of being cut, and spacing between cards is kept. The square poster is unchanged.
  - Service-worker cache is `holiday-heist-v1-4-3`.
- **v1.4.1**: Full Screen on every view, and a more game-like control layout.
  - **Full Screen button (`⤢ Full Screen` / `⤡ Exit Full Screen`, also the `F` key):** on every TV round, in TV overlays (Rules card, chip prompt, Pause for Pie), on the TV with on-screen controls hidden, on the Host console (every round, plus a floating copy over the wizard, sheets and modals) and on the Clicker. It uses the Fullscreen API (with the `webkit` prefix), listens for `fullscreenchange` so every button shows the real state (`aria-pressed`, tooltip, label), and on browsers with no fullscreen support (iPhone Safari) shows a hint: Share → Add to Home Screen. A blocked request shows a message instead of failing silently. It is at least 44×44 px on touch.
  - **TV controls:** the top-right corner is now a tidy cluster: `? Rules`, `Full Screen`, `⚙` in one row and Start / +15s / Reset / Set as one segmented timer pill. Long titles shrink to fit their column, which fixes the 1280×720 lobby title running under the timer buttons. The "Click to start music" prompt sits above the music chip instead of over the cards.
  - **Host console:** the header is grouped: brand and a Display & sound cluster (spare-backup chip, Full Screen, Sound, Snow, Scenes, Clicker, Backup) on top, then *Open the game* (Launch TV hero button, TV Mode, Presentation) and *Game aids* (Rules, Pause for Pie, Late arrival, Sit out, Undo, Chip Totals) groups. Phones get full-width stretched rows with no orphan buttons.
  - **Feel:** bevelled buttons with an edge and a real press, clear keyboard focus rings, and a gentle glow on the main gold action button on the TV (off with reduced motion). Button ids and data attributes are unchanged.
  - **Fix:** *Most Stolen Gift* now lists every tied gift (`Gift #1 & Gift #2`, "each stolen 3×" with each chain).
  - **Timer only on questions:** the countdown (TV ring, TV timer controls, Host timer panel, Clicker timer line) is no longer drawn on Welcome, Lobby, Dice, Rules, transition cards, the Recap, Pause for Pie, or the Trivia subject / wager screen, and it is stopped and cleared there (Space does not start one). The moment a Trivia question, a Price item or a Two Truths prompt appears, it resets to the full round time and starts by itself; the Answer Reveal pauses it as before. Fix: a stale Trivia id used to stop every new Price item from re-arming the timer.
  - **Catalog fixes from the v1.4.0 source audit (6):** Yugo GV is now **$3,990** (the advertised starting price); Hayes Smartmodem 300 is now **$279**; Hot Wheels Sweet 16 keeps 59¢ but its note says no official record exists and NPR reports 69–89¢; Motorola MicroTAC keeps $2,495 and its note shows the $2,495–$3,495 range; `m22` (Ovaltine) now cites Quotes.net, which prints the line; `h95` (A Garfield Christmas) now answers "The Arbuckle family farm (Jon's family — Grandma's farm)". Jerry's `secondary_sources` are kept in `tests/sources_v1_4_0.json`.
  - Service-worker cache is `holiday-heist-v1-4-1`.
- **v1.4.0**: Recap awards and poster, house rules, Rehearsal mode, Pause for Pie, late arrivals, question lanes and last-year memory, spare backup, accessibility, and 300-item decks.
  - **Recap awards (data-backed, shown only if they happened):** Biggest Thief (most steals), Most Targeted (stolen from most), Most Shielded, Closest to Last Call (most chips under 6 when Last Call began), Best Trivia Team and Best Trivia Streak (3+ right in a row counts from 2), and Sharpest Price Guesser (closest winning under-bid; an exact price beats everything). Ties list every name. Awards are derived from saved results, so a v1.3.5 save simply shows the old awards.
  - **House rules (⚙, Lobby and the Setup drawer; OFF by default):** *Last Look*: gift holders on 4–5 chips who missed Last Call each get one optional 4-chip steal after regular Last Call (paid to the victim, no Counter-Shield, frozen gifts stay safe). It shows on the TV (banner, queue marks, "Last Look" kicker), the Host panel, the Rules Card, the footer tip and the printed cheat sheet. *Enforce minimum raise*: an auction bid below current bid + the raise step is rejected with a message, a shake cue and a short error tone; the TV shows the minimum next bid. The −1 correction and clearing to 0 are always allowed.
  - **Rehearsal mode (Welcome, Lobby/Setup, ⚙):** a 5-minute dry run on the 12-player sample family with short rounds. Your real game is copied to its own storage key first and read back to prove it saved; the app refuses to start if it cannot. A `REHEARSAL` badge with a countdown shows on the TV and Host, and **Exit Rehearsal** restores the roster, gifts, chips, phase and undo history exactly. Reset and Import are blocked during a rehearsal, and a rehearsal's roster is never saved as next year's roster.
  - **Seats:** the `.seat[role=button]` 36px floor was a raw px that the stage zoom shrank (24.5px at 320x568, 32px at 390x664). It is now `calc(36px / var(--fz, 1))`, so it is 36px on screen. Crowded 16-seat tables fall back to name-only tiles and then to two-letter initial tiles lined up along the table's long edges, with no overlap and no sideways scroll.
  - **Catalogs:** 300 trivia (100 per category) and 300 price items, each with a fetched, verified source URL (`tests/sources_v1_4_0.json`). Round-length max is now 300. Service-worker cache is `holiday-heist-v1-4-0`.
  - **Questions that fit the room:** every trivia question has a difficulty (easy / medium / hard) and a topic; 36 chart-date music items were swapped for verified Traditions & History and Pop Culture questions. *Family mix* leans easy and favors Traditions and Pop Culture; *Trivia night* is harder and flatter (⚙, Setup step 6, trivia panel). Price items are tagged *Stocking stuffer* (under $100, the default) or *Showcase* ($100 and up); the default round never pairs a 98¢ toy with a $25,000 item unless the host picks Showcase or Mixed. The decade filter still works.
  - **Last-year memory:** question and item ids used in earlier games are put at the back of the next shuffle (a Host *Forget last year* button overrides it). Your own family questions and Price items (name, year, price, fun fact) are always eligible and weighted up; both editors are on the panels, in the wizard and one click from ⚙.
  - **Pause for Pie:** a TV intermission from the host header or ⚙. It pauses the timer, blurs and dims the card, runs music and the photo slideshow, and shows a big *back at* time you can edit or nudge by 5 minutes. Resume restores the exact card and timer; nothing is spoiled and no undo step is used.
  - **Late arrivals and sit-outs:** *Late arrival* seats a new player with chips, a team and either a seat on the dice (with 1 to 3 chips in front) or *Watch until next level*, plus an optional leftover gift. Totals stay balanced. *Sit out turn* works on dice, steal and Last Call and keeps the gift, seat and chips. Removing a gift holder asks first, returns the gift under the tree and moves their chips to the bank, and fixes every turn order.
  - **Steal chain and recap poster:** each gift tile and the Most Stolen Gift award show who held it ("Mike → Ana → Chris"). The recap makes a downloadable PNG poster (16:9 or square, optional family-photo frame) of leaders, teams, awards and gifts.
  - **Spare backup:** a spare copy of scores, gifts and questions is saved on this computer at every round change (and optionally every 5 or 10 minutes). The host header says *Spare backup is current as of …*; the sheet downloads or restores it. Photos and music stay on this one laptop and are not in the JSON.
  - **Accessibility and ergonomics:** *High contrast + team icons* adds an icon and stripe pattern beside every team color and a bigger objective line; *Larger host text* is host-only. Soft whoosh and fanfare stings (and an optional dice tick) respect Mute and reduced motion. The Game Log filters to Gifts only or the last 20 steals; Backup and Family questions are in the host Backup menu and ⚙ in every round.
  - **Left out on purpose:** phone integration, the QR companion, the cross-device remote and a static rules QR. An auction tie cue is not built.
- **v1.3.5**: Real 44px touch targets in the TV stage on upright phones (CSS-rotated stage). The phone team-strip scale (.86) was making scoreable team cards 37.8px (320x568) / 42.7px (360x800) on screen; the 44px minimum is now divided by both the fit zoom and the strip scale. TV header/timer buttons, the music button and every control in the zoomed main area are 44px on touch; the in-stage pot -1/+1/+3 (duplicated by the rail) are hidden on compact touch stages; crowded-table seats become display-only on touch when they cannot reach 44px. Tests: every visible TV control measured on screen in 14 phases/overlays at 320x568, 360x800, 390x844, 412x915 on Chromium, WebKit and Firefox.
- **v1.3.4**: Tiny screens (320x568 upright, 568x320, 640x360, 667x375). Ribbon chips are `flex: 0 0 auto`, so the one-row player ribbon scrolls sideways and chips never overlap or crush each other. Stages under 400px tall (`data-tiny`) get a one-row scrolling action rail, a wider objective line and smaller timer buttons, so the team strip and main content are no longer squeezed out. The TV Re-count Chips grid reflows to as many 232px columns as fit. A crowded table (16+ players on a phone) falls back to name-only seats so seats never overlap. The sticky host timer dock now sits exactly under the sticky header at any header height. Music button is a 44px icon above the rail, host timer dock is no longer sticky on phones, team scoring cards are 44px. Tests: chip non-overlap, controls-overlap and clip checks on Chromium, WebKit and Firefox across the full matrix plus the four tiny sizes.
- **v1.3.3**: TV price keypad on touch + short screens (upright phone's rotated stage, short landscape phones): every key, team picker, Clear and Next Team is a real 44px target (sizes are 44px divided by the stage zoom, so `fitTV`'s shrinking never reduces them), laid out as a team row over a 7x2 key block beside the item. If 44px keys cannot fit (very small screens, e.g. 320x568), the keypad is replaced by "Enter prices on the Host keypad". Desktop and TV layouts are unchanged. Tests run on Chromium, WebKit and Firefox.
- **v1.3.2**: Scaling fixed on every device. **TV page:** the stage now fills the whole screen at any aspect ratio (no letterbox, no wasted side margins) and scales with the screen (a 4K TV renders everything 2x a 1080p one) via one fluid unit instead of stage-width units; the Final-Jeopardy category card can no longer spill over the ribbon or the team bar at any size. Short landscape screens (phones with the browser bar showing, under about 520px tall) get a compact header, a one-row scrolling player ribbon and a collapsed footer tip, so the card, team bar and "Lock in your wagers" pill never overlap. An upright phone shows the TV page as a full-screen sideways stage (rotate the phone for the same view natively). The action rail is 44px touch-sized on touch screens and reserves exactly the room it needs if it wraps. **Host / clicker / modals:** `text-size-adjust`, `dvh` heights, safe-area insets, 44px tap targets, wider roster buttons, chip +/- buttons. New Playwright suite `tests/scale.spec.js`: mobile emulation (isMobile, hasTouch, DPR) at 17 sizes x TV / Host / clicker, plus the exact 1024x459 case, 4K and rotation.
- **v1.3.1**: Chip totals on the Host laptop in every round: a **Chip Totals…** button in the Host header, a **Re-count Chips…** button on the Chip Ledger (it reads **Update Chip Totals…** during Holiday Dice) and the **C** key all open the chip modal in any phase, not only via the TV ⚙ menu. The TV leaderboard ribbon now shows every seat without scrolling: up to 8 players in one wrapping row, 9–16 in two even rows with compact chips (names ellipsize only if they are very long); the portrait-phone ribbon still scrolls sideways. The service worker cache is `holiday-heist-v1-3-1`.
- **v1.3.0**: UX pass from the v1.2.2 review. **TV:** one large "what to do now" objective line in every phase (plain words, no spoilers, never changes the layout height); Holiday Dice shows a huge "Now rolling" name, "Up next", and a 3-second "Pass the dice to …" beat; a +N / −N score burst appears when marks apply (click-through, cleared by Next); team cards read WIN +N / MISS −N and the rules say "win your wager (+N)" instead of "double"; Swap and Last Call name the players who are one or two chips short of Last Call ("on the bubble"); round pill and level names use plain words. **Dice:** one leftover-pot rule everywhere (footer, Rules Card, chip modal, cheat sheet): count chips, save totals, pour any Center Pot into the Trivia Bonus Pot (alternate: award it to the last player holding chips); ⚙ → Pace has Short dice (1, 2 or 3 rolls each). **Auction:** the timer is labelled "Bidding" and a suggested raise (+1 / +2 / +5, ⚙ → Pace) is shown on the TV. **Chip modal:** the recommended action is highlighted, the expected total is shown, edited rows flag when the total is off, and ⚙ → Pace → Re-count Chips works in any phase. **Remote:** renamed honestly to "Clicker on this computer" with a plain-English note, an Open-TV button and an HDMI / Extend / F11 how-to. **Host:** a "Say this" coach line with the next press and the Undo line; the Run of Show wizard has word step labels, a "do this before people sit down" lead, a "start from last year's roster" button, a red warning for single-generation teams and an optional photo-folder picker on the Print step. **Cheat sheet:** now 2 pages (page 1 reference with real length-at-a-glance counts, page 2 a host script of Say this / Next lines plus the Undo line). **Accessibility:** prefers-reduced-motion calms snow, glow and slideshow; Large TV type option; a friendly chime after the time's-up buzzer (toggle in ⚙). Not done: a true cross-device remote (needs a relay server) and a "last look" house rule at 4–5 chips (would change game balance). The service worker cache is `holiday-heist-v1-3-0`.
- **v1.2.2**: Print the GM cheat sheet with `display: none` on the Host UI (the sheet is a direct child of `body`) so only the needed white pages print — no leftover Host pagination or dark band. The TV leaderboard ribbon keeps a 24px minimum height and can scroll sideways on a portrait-phone letterbox, so names and chips stay readable and it does not overlap the action rail. The service worker cache is `holiday-heist-v1-2-2`.
- **v1.2.1**: Polish pass. The Lobby shows family photos in a large Polaroid-style frame (with a soft full-bleed behind the title), so the slideshow is clearly visible. Trivia team cards are themselves the one-tap score targets (the duplicate “ONE-TAP SCORING” row is gone). Revealing an answer in Trivia, Price Is Right, or Two Truths auto-pauses the stage timer; the next stage arms its own. The service worker cache is `holiday-heist-v1-2-1`.
- **v1.2.0**: The Peoples Seated Holiday Heist. Master Next (and a presenter clicker: Space, Page Down, Right arrow) walks the whole night; Back undoes a step. Auto-timers per stage, one-tap Trivia scoring, a Price Is Right keypad, Level 3 auto flow, a consistent action rail and chip ribbon, festive transition cards, a Run of Show wizard with a printable GM cheat sheet, and a same-device phone remote (`?view=remote`). The Lobby cycles family photos (pick a local folder — including a synced Dropbox folder — first; drag-and-drop; pasted links are secondary) and can play gentle built-in public-domain carols or your own tracks. Photos and songs are stored in IndexedDB on this device so they work offline.
  - **Lobby photos:** ⚙ → Lobby Photos, or the Lobby setup screen. **Pick photo folder** is the main control (`webkitdirectory`). Replace folder / Add more, a photo count, and skipped non-images (`.ini`, `.DS_Store`, undecodable `.heic`) are shown. A shared Dropbox *folder* link cannot be listed in the browser without the Dropbox API — paste individual file links or use the local folder instead. Direct `www.dropbox.com` / `scl/fi` links (including `rlkey`) are converted automatically.
  - **Lobby music:** ⚙ → Lobby Music, plus a 🎵 toggle on the Lobby. Built-in music-box arrangements of Jingle Bells, Deck the Halls, We Wish You a Merry Christmas, O Christmas Tree and Silent Night are synthesized with Web Audio (no recordings, no downloads). Your own mp3 / m4a / ogg / wav files can be stored and shuffled. Music fades out when you leave the Lobby for Level 1, fades back in on the Lobby or Recap, never plays during question timers, and respects Sound On/Off. If the browser blocks autoplay, click **Click to start music**.
  - **Clicker on this computer (formerly “phone remote”):** `?view=remote` is a compact Next/Back/Right/Wrong/timer clicker. It only works in another tab or window of the *same browser on the same computer* as the TV (BroadcastChannel + localStorage); it will not control the game from a different phone. Cross-device control would need a relay server; this app stays offline-first and does not add one.
  - **TV keys:** Space / Page Down / Right / Enter = Master Next. Page Up / Left = Back. Click the timer ring to start or pause (Space is no longer a timer toggle on the TV).
  - The service worker cache is `holiday-heist-v1-2-0`.
- **v1.1.4**: single-circle Holiday Dice, Update Chip Totals, Reset, Shuffle, and five balance fixes
  - **Holiday Dice** is one trip around the circle: 3 rolls per player, then pass. The TV shows "Player X of 12 · Roll 2 of 3" with roll dots and a ✓ on finished seats. The Round 1/2/3 pills are gone. The last player's 3rd roll shows **Finish Holiday Dice →**. Prev / Undo / Skip Player / seat jump / Award Pot still work. v1.1.3 saves mid-"Round 3" load as the single circle.
  - **Update Chip Totals** prompt opens automatically when the dice finish (TV, Presentation Mode and Host, synced), and again from **Update Chips**. It has −1 / +1 / type-in counts per player, a live total with a gentle note versus the starting total, and closes with ✕ / Esc / click-outside. The pot bar offers **Award Pot to Player** or **Roll Pot into Trivia Bonus**. **Save Chip Totals & Go to Trivia →** is one undoable step; **Save & Stay** keeps you on the dice.
  - **Trivia Bonus Pot** badge on the Trivia screen; award it to one team or split it (winners or everyone), from the TV pop or the Host.
  - **TV ⚙ Reset**: **Reset This Round** (2-click "Confirm Reset Round?") restores the chips/bank/gifts from when the round started; **Reset Whole Game** ("Confirm Reset Game?") goes back to the Lobby with 5 chips each, keeps the roster, teams and gifts, and reshuffles both decks. Both are undoable and work in Presentation Mode.
  - **🔀 Shuffle Trivia / 🔀 Shuffle Price Items** in the TV ⚙ drawer, plus **Shuffle Questions / Shuffle Items** on the Host panels: a Fisher-Yates order stored in state (synced, saved, undoable). Shuffling goes back to item 1 and keeps era/decade filters and round caps.
  - **Balance**: default rounds are 6 trivia + 6 price; 0-chip teams wager a free house chip (a miss costs nothing); Steal is 4 chips to the victim; **Lock at Auction** (3 chips to the bank) right after a sale; Part 2 runs lowest chips first (toggle: seat order) with no immediate steal-back (host override); Last Call runs highest first with an **All-In Steal** (all the thief's chips to the victim) or the victim's **Counter-Shield (5)**; Two Truths pays the presenter when they fool the majority, and **+1 Spotted Lie** for each team that finds it.
  - All 7 Rules Cards and the footer tips match these numbers. The service worker cache is `holiday-heist-v1-1-4`.
- **v1.1.3**: Holiday Dice turns and a dismissable TIME'S UP!
  - **3 rolls per player.** Each player rolls 3 times, then the dice pass to the next seat with chips in front.
    - The TV shows **Roll X of 3** with progress pips, under "Now rolling" and on the active seat. The Host shows the same.
    - The main button steps `Next Roll (2/3) →` → `Next Roll (3/3) →` → `Next Player →`. Keys: `→` / `Enter` step forward, `←` / **Prev** step back, and Undo reverses a step.
    - When the dice come back around the circle, the round moves on (1 → 2 → 3, and the pot carries over). After Round 3 the TV shows "Round 3 of 3 complete" with **Award the Center Pot**.
    - **Skip Player** passes the dice right away. Clicking any seat on the TV makes that person the roller at Roll 1 of 3. On the Host, **Apply roll** counts as one of the 3 rolls.
  - **TIME'S UP! ✕.** The banner on the TV, Presentation Mode and Host preview has a big ✕ (`aria-label="Dismiss time's up"`), and the Host timer shows a TIME'S UP! pill with its own ✕.
    - `Esc` or a click anywhere on the TV also dismisses it. Start, +15s, Reset, Set, Next Question/Item/Roll and changing rounds clear it automatically. Once dismissed, the ring stops flashing red.
  - The service worker cache is `holiday-heist-v1-1-3`.
- **v1.1.2**: You can't get stuck in an overlay any more.
  - The TV Rules card has a big **✕** in its top-right corner, a **Close Rules** button next to the 7 rule-card tabs (Overview, Holiday Dice, Trivia, Price Is Right, Two Truths, Blind Auction, Steal & Shield), and closes when you click the dark backdrop. `Esc` and `R` still work. This also works with the controls hidden (`H`) and in Presentation Mode. The leaderboard overlay works the same way.
  - Every TV popover (⚙, rounds, timer, wagers, guesses, labels, award, steal) and the Setup drawer has a ✕ and closes on `Esc` or a click outside. The Host Rules modal also has a ✕.
  - The service worker cache is `holiday-heist-v1-1-2`.
- **v1.1.1**: Integrated single-screen controls and round lengths.
  - The bottom control bar is gone. Controls are now part of the presentation: a round pill, Rules + ⚙ + timer pills beside a clickable timer ring, a centered action strip for each round, pot buttons on the dice Center Pot, and STEAL/SHIELD/PASS inside the active player's card. Everything else is in a ⚙ slide-over. `H` gives a pure display.
  - Configurable round lengths (`settings.triviaTotal` / `settings.priceTotal`, 1–300 or no limit), with "Question X of N" / "Item X of N", a last-in-round flag, a Round Complete banner, and Play 1 More.
  - Re-renders no longer swallow clicks or keystrokes on stage controls.
  - The service worker cache is `holiday-heist-v1-1-1`.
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
- **v1.0.0**: First release, with 150 trivia questions and 150 vintage prices, all sourced. (v1.4.0 grew both decks to 300.)
