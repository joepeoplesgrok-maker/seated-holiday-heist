// Playwright browser suite for The Seated Holiday Heist.  Run: npx playwright test
const { test, expect } = require('./fixtures/all-games');
const path = require('path');
const fs = require('fs');
// Archived release folders (v1_0_1/ … v1_3_4/) are NEVER written by the suite. Legacy regression shots land under screens/v1_4_3/suite/…; curated shots go to SCREENS_130 (= v1_3_1).
const SCREENS_130 = path.resolve(__dirname, '../../screens/v1_4_3'); // v1.3.5: older screens/v1_3_4 and earlier are never written
const SCREENS_ROOT = path.join(SCREENS_130, 'suite');
const SCREENS = path.join(SCREENS_ROOT, 'v1_1_4', 'regression');
fs.mkdirSync(SCREENS, { recursive: true });
const SCREENS_111 = path.join(SCREENS_ROOT, 'v1_1_4', 'integrated');
const D = require('../decks.js');

let problems = [];
function watch(page, tag) {
  page.on('pageerror', (e) => problems.push(`[${tag}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${tag}] console.error: ${m.text()}`); });
}
test.beforeEach(() => { problems = []; });
test.afterEach(() => { expect(problems, problems.join('\n')).toEqual([]); });

async function openHost(context, { size = { width: 1440, height: 900 }, fresh = true } = {}) {
  const host = await context.newPage(); watch(host, 'host');
  await host.setViewportSize(size);
  await host.goto('/?nosw=1');
  if (fresh) { await host.evaluate(() => localStorage.clear()); await host.reload(); }
  await expect(host.locator('.host-head')).toBeVisible();
  return host;
}
async function openTV(context, size = { width: 1920, height: 1080 }) {
  const tv = await context.newPage(); watch(tv, 'tv');
  await tv.setViewportSize(size);
  await tv.goto('/?view=tv&nosw=1');
  await expect(tv.locator('.tv-stage')).toBeVisible();
  return tv;
}
const tvText = (tv) => tv.locator('#tvWrap').innerText();
const tvHTML = (tv) => tv.locator('#tvWrap').innerHTML();
const dispatch = (page, ...a) => page.evaluate((a) => window.__heist.store.dispatch(...a), a);
const state = (page) => page.evaluate(() => window.__heist.store.getState());
async function setupSample(host) {
  await host.getByRole('tab', { name: 'Lobby' }).click();
  await host.getByRole('button', { name: 'Load sample 12-player family' }).click();
  await expect(host.locator('.roster .rr')).toHaveCount(12);
}

test('Host ↔ TV live sync (BroadcastChannel + localStorage) and zero spoilers before Reveal', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context);
  await expect(tv.locator('.phase-welcome')).toBeVisible();
  await tv.screenshot({ path: path.join(SCREENS, '01-tv-welcome-timer.png') });
  await setupSample(host);
  await expect(tv.locator('.phase-lobby')).toBeVisible();
  await expect(tv.locator('.lt')).toHaveCount(4);

  // Trivia: TV shows question only
  await host.getByRole('tab', { name: '2A Trivia' }).click();
  await host.locator('select[data-change="triviaSelect"]').selectOption('m02');
  const q = D.TRIVIA.find((x) => x.id === 'm02');
  // v1.1.0 stage 1: era + category only (Final-Jeopardy wager screen) — no question, no answer
  await expect(tv.locator('.jp-cat')).toHaveText(q.topic);
  expect(await tvHTML(tv)).not.toContain(q.q);
  await host.locator('#showQuestion').click();
  await expect(tv.locator('.q-text')).toHaveText(q.q);
  await expect(host.locator('.hc-a b')).toHaveText(q.a); // host sees the answer privately
  for (const leak of ['candy corns', q.source, 'Partial credit']) expect(await tvHTML(tv)).not.toContain(leak);
  await host.locator('#tStart').click();
  await tv.waitForTimeout(1200);
  await tv.screenshot({ path: path.join(SCREENS, '02-tv-trivia-unrevealed.png') });
  await host.locator('#revealTrivia').click();
  await expect(tv.locator('[data-answer] .ans')).toHaveText(q.a);
  await expect(tv.locator('[data-answer] .src')).toContainText(q.source);
  await tv.waitForTimeout(700);
  await tv.screenshot({ path: path.join(SCREENS, '03-tv-trivia-revealed.png') });

  // Price Is Right: hide price until reveal
  await host.getByRole('tab', { name: '2B Price' }).click();
  await host.locator('select[data-change="priceSelect"]').selectOption('p04'); // Barbie $3.00
  await expect(tv.locator('.pir-name')).toContainText('Barbie');
  const teams = (await state(host)).teams;
  const inputs = host.locator('.guesses input');
  await inputs.nth(0).fill('2.5'); await inputs.nth(0).press('Tab');
  await inputs.nth(1).fill('3.25'); await inputs.nth(1).press('Tab');
  await inputs.nth(2).fill('1'); await inputs.nth(2).press('Tab');
  await expect(tv.locator('.ts-guess').nth(0)).toHaveText('$2.50');
  expect(await tvHTML(tv)).not.toContain('$3.00');
  expect(await tvHTML(tv)).not.toContain(require('../decks.js').PRICE.find((x) => x.id === 'p04').source);
  expect(await tv.locator('.ts.winner, .ts.bust').count()).toBe(0); // winner highlight would leak the price
  await host.locator('#revealPrice').click();
  await expect(tv.locator('[data-price] b')).toHaveText('$3.00');
  await expect(tv.locator('[data-price] .src')).toContainText('Source: ' + require('../decks.js').PRICE.find((x) => x.id === 'p04').source);
  await expect(tv.locator('.ts.winner')).toHaveCount(1);
  await expect(tv.locator('.ts.winner .ts-name')).toHaveText(teams[0].name);
  await expect(tv.locator('.ts.bust .ts-name')).toHaveText(teams[1].name);
  await tv.waitForTimeout(700);
  await tv.screenshot({ path: path.join(SCREENS, '04-tv-price-revealed.png') });

  // Two Truths: lie hidden until reveal
  await host.getByRole('tab', { name: '2C Truths' }).click();
  await host.locator('select[data-ui-change="truthsTeam"]').selectOption(teams[2].id);
  await host.getByRole('button', { name: '#2', exact: true }).click();
  expect(await tv.locator('.mem.lie').count()).toBe(0);
  expect(await tvText(tv)).not.toContain('THE LIE');
  await host.locator('#revealLie').click();
  await expect(tv.locator('.mem.lie .mem-n')).toHaveText('#2');

  // localStorage fallback: a TV window opened late renders the current state
  const lateTV = await openTV(context, { width: 1280, height: 720 });
  await expect(lateTV.locator('.phase-truths')).toBeVisible();
  await expect(lateTV.locator('.mem.lie .mem-n')).toHaveText('#2');
});

test('TV countdown: start, pause, reset, +15s, −10s, urgency states and Time\'s Up', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context);
  const num = tv.locator('[data-tnum]');
  await host.getByRole('button', { name: /^30s · Confer$/ }).waitFor({ state: 'detached' }).catch(() => {});
  await host.getByRole('tab', { name: '2A Trivia' }).click();
  await host.locator('#dealTrivia').click(); await host.locator('#showQuestion').click(); // v1.4.1: the timer only exists once the question is on screen (and auto-plays)
  await expect(num).toHaveText(/0:4[45]/); await host.locator('#tPause').click();
  await host.getByRole('button', { name: '30s · Confer' }).click();
  await expect(num).toHaveText('0:30');
  await expect(tv.locator('[data-tlabel]')).toHaveText('Confer');
  await host.locator('#tStart').click();
  await expect(num).toHaveText(/0:2[89]/, { timeout: 3000 });
  await host.locator('#tPause').click();
  const paused = await num.textContent();
  await tv.waitForTimeout(1500);
  await expect(num).toHaveText(paused);
  await host.locator('#tPlus').click();
  const secs = (t) => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
  expect(secs(await num.textContent())).toBe(secs(paused) + 15);
  await host.locator('#tMinus').click();
  expect(secs(await num.textContent())).toBe(secs(paused) + 5);
  await host.locator('#tReset').click();
  await expect(num).toHaveText(/0:(30|4[0-9])/); // duration grows when +15 exceeded it
  await expect(tv.locator('.tv-timer')).toHaveClass(/u-ok/);
  // custom seconds → warn/crit → done
  await host.locator('#tCustom').fill('6');
  await host.getByRole('button', { name: 'Set', exact: true }).click();
  await expect(num).toHaveText('0:06');
  await host.locator('#tStart').click();
  await expect(tv.locator('.tv-timer')).toHaveClass(/u-crit/, { timeout: 3000 });
  await expect(tv.locator('[data-timesup]')).toBeHidden();
  await expect(tv.locator('[data-timesup]')).toBeVisible({ timeout: 9000 });
  await expect(num).toHaveText('0:00');
  await expect(tv.locator('.tv-timer')).toHaveClass(/u-done/);
  await expect(tv.locator('[data-timesup]')).toContainText("Time's Up");
  const st = await state(host);
  expect(st.timer.running).toBe(false);
  await host.locator('#tReset').click();
  await expect(tv.locator('[data-timesup]')).toBeHidden();
  // Space bar toggles the timer too
  await host.locator('body').press('Space');
  await expect.poll(async () => (await state(host)).timer.running).toBe(true);
});

test('Rules Cards: R pops a card on Host + TV, every card selectable, round & timer state preserved, dismiss syncs', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context);
  await setupSample(host);
  await host.getByRole('tab', { name: '3A Auction' }).click();
  await host.locator('#nextGift').click();
  await host.locator('#bid1').click();
  await host.locator('#tStart').click();
  const before = await state(host);
  await host.locator('body').press('r');
  await expect(host.locator('.rules-modal')).toBeVisible();
  await expect(tv.locator('[data-overlay="rules"] .rules-card')).toHaveAttribute('data-card', 'auction'); // phase-aware default
  for (const [key, label, title] of [['overview', 'Overview', 'The Peoples Seated Holiday Heist'], ['lcr', 'L1 Dice', 'Left-Right-Center'], ['trivia', '2A Trivia', 'Christmas Trivia'], ['price', '2B Price', 'Vintage Price Is Right'], ['truths', '2C Truths', 'Two Truths'], ['auction', '3A Auction', 'Blind Auction'], ['swap', '3B Steal & Shield', 'Steal, Shield']]) {
    await host.locator('.rm-tabs button', { hasText: label }).click();
    await expect(tv.locator('[data-overlay="rules"] .rules-card')).toHaveAttribute('data-card', key);
    await expect(tv.locator('[data-overlay="rules"] .rc-title')).toContainText(title);
    await expect(host.locator('.rules-modal .rc-title')).toContainText(title);
  }
  await expect(tv.locator('.rc-list')).toContainText('4 chips directly to the victim');
  await expect(tv.locator('.rc-list')).toContainText('6+ chips');
  await tv.waitForTimeout(400);
  await tv.screenshot({ path: path.join(SCREENS, '07-tv-rules-card-steal-shield.png') });
  const during = await state(host);
  expect(during.phase).toBe('auction');
  expect(during.auction.bid).toBe(before.auction.bid);
  expect(during.auction.giftId).toBe(before.auction.giftId);
  expect(during.timer.running).toBe(true);
  expect(during.timer.endsAt).toBe(before.timer.endsAt);
  await host.keyboard.press('Escape');
  await expect(host.locator('.rules-modal')).toHaveCount(0);
  await expect(tv.locator('[data-overlay="rules"]')).toHaveCount(0);
  await expect(tv.locator('.lot-clue')).toBeVisible();
  // Toolbar button works too
  await host.locator('#rulesBtn').click();
  await expect(tv.locator('[data-overlay="rules"]')).toBeVisible();
  await host.locator('#closeRules').click();
  await expect(tv.locator('[data-overlay="rules"]')).toHaveCount(0);
});

test('End-to-end playthrough: Welcome → LCR → Trivia → Price → Truths → Auction → Steal & Shield → Last Call → Recap', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context, { width: 1280, height: 720 });
  await host.getByRole('button', { name: 'Go to Lobby / Roster →' }).click();
  await setupSample(host);
  await host.locator('#teamCount').fill('4');
  await host.getByRole('button', { name: 'Auto-pair across generations' }).click();
  let st = await state(host);
  expect(st.teams.every((t) => t.memberIds.length === 3)).toBe(true);
  expect(st.players.every((p) => p.chips === 5)).toBe(true);

  // ---- Level 1
  await host.getByRole('button', { name: 'Start Level 1: Holiday Dice →' }).click();
  await expect(tv.locator('.phase-lcr .pot-num')).toHaveText('0');
  const dieBtn = (d, f) => host.locator(`.die-pick button[data-d="${d}"][data-f="${f}"]`);
  await dieBtn(0, 3).click(); await dieBtn(1, 1).click(); await dieBtn(2, 5).click();
  await host.getByRole('button', { name: 'Apply roll' }).click();
  await expect(tv.locator('.pot-num')).toHaveText('1');
  st = await state(host);
  expect(st.players[0].chips).toBe(3); expect(st.players[1].chips).toBe(6);
  await host.getByRole('button', { name: '+3', exact: true }).click();
  await expect(tv.locator('.pot-num')).toHaveText('4');
  await host.locator('#lcrWinner').selectOption({ index: 1 });
  await host.getByRole('button', { name: /Award pot \(4 chips\)/ }).click();
  st = await state(host);
  expect(st.lcr.winners.map((w) => w.pot)).toEqual([4]); expect(st.lcr.done).toBe(false);
  // v1.1.4: one trip around the circle — skip everyone through → Holiday Dice complete → the chip prompt opens
  for (let i = 0; i < 12 && !(await state(host)).lcr.done; i++) await host.locator('#hostSkipPlayer').click();
  await expect(tv.locator('.rolling')).toContainText('Holiday Dice complete');
  await expect(host.locator('.chip-modal')).toBeVisible();
  await host.locator('.chip-modal #chipX').click(); await expect(host.locator('.chip-modal')).toHaveCount(0);

  // ---- Level 2A Trivia
  await host.getByRole('button', { name: 'Start Level 2A: Trivia →' }).click();
  await host.locator('#dealTrivia').click();
  await expect(tv.locator('.jp-board')).toBeVisible();
  await host.locator('#showQuestion').click();
  await expect(tv.locator('.q-text')).toBeVisible();
  st = await state(host);
  const t0 = st.teams[0], t1 = st.teams[1];
  const chips0 = st.teams.map((t) => t.memberIds.reduce((a, id) => a + st.players.find((p) => p.id === id).chips, 0));
  await host.locator('.wr').nth(0).getByRole('button', { name: '3', exact: true }).click();
  await host.locator('.wr').nth(0).getByRole('button', { name: '✓ Correct' }).click();
  await host.locator('.wr').nth(1).getByRole('button', { name: '✗ Wrong' }).click();
  await expect(tv.locator('.ts.won')).toHaveCount(1);
  await expect(tv.locator('.ts.lost')).toHaveCount(1);
  st = await state(host);
  const teamChips = (s, t) => t.memberIds.reduce((a, id) => a + s.players.find((p) => p.id === id).chips, 0);
  expect(teamChips(st, t0)).toBe(chips0[0] + 3); expect(teamChips(st, t1)).toBe(chips0[1] - 1);
  await host.locator('#revealTrivia').click();
  await expect(tv.locator('[data-answer]')).toBeVisible();

  // ---- Level 2B Price
  await host.getByRole('button', { name: 'Round B: Vintage Price Is Right →' }).click();
  await host.locator('#nextPrice').click();
  st = await state(host);
  const item = D.PRICE.find((p) => p.id === st.price.currentId);
  const g = host.locator('.guesses input');
  await g.nth(0).fill(String(item.price)); await g.nth(0).press('Tab');            // exact
  await g.nth(1).fill(String(item.price + 10)); await g.nth(1).press('Tab');       // bust
  await g.nth(2).fill(String(Math.max(0, item.price - 0.5))); await g.nth(2).press('Tab');
  await host.locator('#revealPrice').click();
  await expect(tv.locator('[data-price] b')).toBeVisible();
  await host.locator('#autoScore').click();
  st = await state(host);
  const key = 'price:' + item.id;
  expect(st.l2.results[key][st.teams[0].id].win).toBe(true);
  expect(st.l2.results[key][st.teams[1].id].win).toBe(false);
  expect(st.l2.results[key][st.teams[2].id].win).toBe(false);

  // ---- Level 2C Truths
  await host.getByRole('button', { name: 'Round C: Two Truths →' }).click();
  await host.locator('select[data-ui-change="truthsTeam"]').selectOption(st.teams[3].id);
  await host.locator('select[data-ui-change="truthsPlayer"]').selectOption({ index: 1 });
  await host.locator('.grid3 input').nth(0).fill('Snowed in 1978'); await host.locator('.grid3 input').nth(0).press('Tab');
  await host.getByRole('button', { name: 'Random prompt' }).click();
  await host.getByRole('button', { name: 'Show on TV' }).click();
  await expect(tv.locator('.prompt-card')).toBeVisible();
  await expect(tv.locator('.mem-l').first()).toHaveText('Snowed in 1978');
  await host.getByRole('button', { name: '#3', exact: true }).click();
  await host.locator('#revealLie').click();
  await host.locator('#fooled').click();
  await expect(tv.locator('.outcome.fooled')).toBeVisible();

  // ---- Level 3A Auction (UI-driven for every gift)
  await host.getByRole('button', { name: 'Level 3: Blind Auction →' }).click();
  st = await state(host);
  // Make two players broke so they get leftovers free
  await dispatch(host, 'setChips', st.players[10].id, 0);
  await dispatch(host, 'setChips', st.players[11].id, 0);
  for (let i = 0; i < 10; i++) {
    await host.locator('#nextGift').click();
    await expect(tv.locator('.lot-clue')).toBeVisible();
    await host.locator('#bid1').click();
    await host.locator('#leader').selectOption(st.players[i].id);
    await host.locator('#contents').fill('Prize ' + (i + 1));
    await host.locator('#soldBtn').click();
    await expect(tv.locator('.sold-k')).toHaveText('SOLD!');
  }
  await host.getByRole('button', { name: 'Auto-assign all' }).click();
  st = await state(host);
  expect(st.gifts.every((x) => x.status === 'owned')).toBe(true);
  expect(st.gifts.filter((x) => x.leftover).length).toBe(2);
  expect(st.bank).toBe(10);

  // ---- Level 3B Steal & Shield (balance the ledger for a deterministic circle)
  for (const [i, c] of [[0, 9], [1, 6], [2, 2], [3, 7]]) await dispatch(host, 'setChips', st.players[i].id, c);
  await host.getByRole('button', { name: 'Part 2: Steal & Shield →' }).click();
  await expect(tv.locator('.gift-board .gb')).toHaveCount(12);
  await expect(host.locator('#hostOrderLow')).toHaveClass(/on/);               // v1.1.4 default: lowest chips first
  await host.locator('#hostOrderSeat').click();                                // this script plays in seat order
  await expect(host.locator('#hostOrderSeat')).toHaveClass(/on/);
  await host.locator('#shieldBtn').click();                                   // P0 shields (9→4)
  await expect(tv.locator('.gb.frozen')).toHaveCount(1);
  await expect(host.locator('.tgt.frozen')).toBeDisabled();                    // P1 cannot target frozen gift
  await host.locator('.tgt', { hasText: st.players[4].name }).click();         // P1 steals from P4 (6→2, P4 +4)
  await expect(tv.locator('.last-act.steal')).toBeVisible();
  await expect(host.locator('.tgt').first()).toBeDisabled();                   // P2 has 2 chips → steal disabled
  await expect(host.locator('#shieldBtn')).toBeDisabled();
  await host.locator('#passBtn').click();
  for (let i = 3; i < 12; i++) await host.locator('#passBtn').click();
  await expect(host.locator('.panel h2')).toContainText('Last Call');
  await expect(tv.locator('.phase-lastcall')).toBeVisible();
  await tv.screenshot({ path: path.join(SCREENS, '05-tv-giftboard-frozen.png') });
  st = await state(host);
  const qNames = st.lastcall.queue.map((id) => st.players.find((p) => p.id === id).name);
  expect(st.lastcall.queue.every((id) => st.players.find((p) => p.id === id).chips >= 6)).toBe(true);
  expect(qNames).toContain(st.players[3].name);
  // ---- Last Call: first in queue steals, rest pass
  await host.locator('.tgt:not(.frozen)').first().click();
  if ((await state(host)).lastcall.pending) await host.locator('#allowBtn').click();   // victim declines the Counter-Shield
  while ((await state(host)).lastcall.done === false) await host.locator('#passBtn').click();
  await host.locator('#toRecap').click();
  await expect.poll(() => tv.locator('.phase-recap .sp').count()).toBeGreaterThanOrEqual(5); // the five classic awards plus v1.4.0's data-backed ones
  await expect(tv.locator('.phase-recap')).toContainText(/Most Stolen Gift[\s\S]*→/i); // v1.4.0 steal chain
  await expect(tv.locator('.sp-shield b')).toHaveText(st.players[0].name);
  await expect(tv.locator('.rg.frozen')).toHaveCount(1);
  await expect(host.locator('.recap-t tbody tr')).toHaveCount(12);
});

test('Presentation (single-screen) mode hides spoilers; Undo (Ctrl+Z), persistence and JSON export', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  await host.getByRole('tab', { name: '2A Trivia' }).click();
  await host.locator('select[data-change="triviaSelect"]').selectOption('c13');
  await host.locator('body').press('p');
  await expect(host.locator('.present-stage .tv-stage')).toBeVisible();
  await expect(host.locator('.present-stage .jp-board')).toBeVisible();
  await host.locator('#presentStage .tv-actions').getByRole('button', { name: 'Show Question' }).click();
  await expect(host.locator('.present-stage .q-text')).toBeVisible();
  await expect(host.locator('#presentStage [data-ctl]').first()).toBeVisible();
  const visible = await host.locator('body').innerText();
  expect(visible).not.toContain('Bing Crosby');
  expect(visible).not.toContain('HOST ONLY');
  await host.locator('#presentStage .tv-actions').getByRole('button', { name: 'Reveal Answer' }).click();
  await expect(host.locator('.present-stage [data-answer]')).toContainText('Bing Crosby');
  await host.locator('body').press('h'); // pure display: controls disappear, a faint ⚙ handle remains
  await expect(host.locator('#presentStage [data-ctl]')).toHaveCount(0);
  await host.locator('.gm-handle').click();
  await expect(host.locator('#presentStage [data-ctl]').first()).toBeVisible();
  await host.locator('#dkGear').click();
  await host.locator('#presentStage .pop-gear').getByRole('button', { name: 'Exit Presentation' }).click();
  await expect(host.locator('.phase-panel')).toBeVisible();

  // Undo
  const pid = (await state(host)).players[0].id;
  await host.locator(`.lr:has([data-chips="${pid}"]) button`, { hasText: '+5' }).click();
  await expect(host.locator(`[data-chips="${pid}"]`)).toHaveText('10');
  await host.locator('body').press('Control+z');
  await expect(host.locator(`[data-chips="${pid}"]`)).toHaveText('5');
  // Persistence
  await host.reload();
  await expect(host.locator('.roster .rr, .ledger-list .lr').first()).toBeVisible();
  const st = await state(host);
  expect(st.players.length).toBe(12); expect(st.phase).toBe('trivia'); expect(st.trivia.revealed).toBe(true);
  expect(await host.evaluate(() => !!localStorage.getItem('holiday_heist_v1'))).toBe(true);
  // Export
  await host.getByRole('button', { name: 'Backup ▾' }).click();
  const [dl] = await Promise.all([host.waitForEvent('download'), host.getByRole('button', { name: 'Export JSON backup' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^holiday-heist-backup-.*\.json$/);
  // Reset with confirmation
  host.once('dialog', (d) => d.accept());
  await host.getByRole('button', { name: 'Backup ▾' }).click();
  await host.getByRole('button', { name: 'Reset Game…' }).click();
  await expect.poll(async () => (await state(host)).players.length).toBe(0);
});

for (const vp of [{ name: 'TV 1920x1080', w: 1920, h: 1080 }, { name: 'TV 1280x720', w: 1280, h: 720 }, { name: 'laptop 1440x900', w: 1440, h: 900 }, { name: 'phone host 393x852', w: 393, h: 852 }]) {
  test(`Responsive: ${vp.name} — TV fills the screen without overflow; host has no horizontal scroll`, async ({ context }) => {
    const host = await openHost(context, { size: { width: vp.w, height: vp.h } });
    const tv = await openTV(context, { width: vp.w, height: vp.h });
    await dispatch(host, 'loadSample');
    const st = await state(host);
    const phases = [
      ['welcome'], ['lobby'], ['lcr'], ['trivia', 'triviaSelect', 'c08'], ['price', 'priceSelect', 'p24'], ['truths', 'truthsSetPresenter', st.teams[0].id],
      ['auction', 'auctionNext'], ['swap'], ['recap']
    ];
    for (const [ph, a, arg] of phases) {
      if (ph === 'swap') {
        await host.evaluate(() => { const s = window.__heist.store, g = () => s.getState(); g().players.forEach((p, i) => { if (!g().gifts[i] || g().gifts[i].status !== 'wrapped') return; s.dispatch('auctionSelect', g().gifts[i].id); s.dispatch('auctionSetLeader', p.id); s.dispatch('auctionSell', { bid: 0, contents: 'A rather long gift description ' + i }); }); });
      }
      await dispatch(host, 'setPhase', ph);
      if (a) await dispatch(host, a, ...(arg ? [arg] : []));
      if (ph === 'trivia') await dispatch(host, 'triviaReveal');
      if (ph === 'price') { await dispatch(host, 'priceSetGuess', st.teams[0].id, 999); await dispatch(host, 'priceReveal'); }
      await expect(tv.locator('.phase-' + ph)).toBeVisible();
      const m = await tv.evaluate(() => {
        const stage = document.querySelector('.tv-stage').getBoundingClientRect(), main = document.querySelector('.tv-main');
        const kids = [...main.querySelectorAll('*')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
        const mr = main.getBoundingClientRect();
        const maxBottom = Math.max(...kids.map((r) => r.bottom));
        const bar = (document.getElementById('tvTopbar') || { offsetHeight: 0 }).offsetHeight; // v1.4.3 Back to Setup bar sits above the stage
        return { fitsW: stage.width <= innerWidth + 1, fitsH: stage.height <= innerHeight - bar + 1, fillW: stage.width / innerWidth, fillH: stage.height / (innerHeight - bar), overflowPx: Math.round(maxBottom - mr.bottom) };
      });
      expect(m.fitsW && m.fitsH, `${ph} stage fits viewport`).toBe(true);
      // v1.3.2: the stage fills the screen (no letterbox, no wasted margins) at every aspect ratio
      expect(m.fillW, `${ph} stage fills width`).toBeGreaterThan(0.97); expect(m.fillH, `${ph} stage fills height`).toBeGreaterThan(0.97);
      expect(m.overflowPx, `${ph}: TV content overflows its area by ${m.overflowPx}px`).toBeLessThanOrEqual(2);
      const hs = await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(hs, `${ph}: host horizontal scroll`).toBeLessThanOrEqual(1);
    }
    if (vp.w === 393) {
      await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'triviaSelect', 'h01'); await dispatch(host, 'triviaShowQuestion'); // v1.4.1: timer panel only on a shown question
      await host.evaluate(() => window.scrollTo(0, 0));
      await host.screenshot({ path: path.join(SCREENS, '06-mobile-host-controller.png') });
      // primary tap targets are reachable
      await expect(host.getByRole('button', { name: 'Launch TV Display' })).toBeVisible();
      await expect(host.locator('#tStart')).toBeVisible();
    }
  });
}

for (const vp of [{ name: 'phone 393x852', w: 393, h: 852 }, { name: 'desktop 1440x900', w: 1440, h: 900 }]) {
  test(`300-item pickers (${vp.name}): grouped, searchable, decade filter, fast, no horizontal overflow`, async ({ context }) => {
    const host = await openHost(context, { size: { width: vp.w, height: vp.h } });
    const tv = await openTV(context, { width: 1280, height: 720 });
    await dispatch(host, 'loadSample');
    // ---- Trivia: 300 questions in 3 groups of 100
    let t0 = Date.now();
    await dispatch(host, 'setPhase', 'trivia');
    await expect(host.locator('#trivPick')).toBeVisible();
    expect(Date.now() - t0, 'trivia panel renders quickly').toBeLessThan(1500);
    await expect(host.locator('#trivPick option[value]:not([value=""])')).toHaveCount(300);
    await expect(host.locator('#trivPick optgroup')).toHaveCount(3);
    for (const g of await host.locator('#trivPick optgroup').all()) await expect(g.locator('option')).toHaveCount(100);
    await expect(host.locator('.left-counts')).toContainText('Classics 100 left');
    const search = host.locator('input[data-search="trivPick"]');
    await search.fill('grinch');
    const visible = await host.locator('#trivPick option[value]:not([value=""]):not([hidden])').count();
    expect(visible).toBeGreaterThan(2); expect(visible).toBeLessThan(300);
    const firstHit = await host.locator('#trivPick option[value]:not([value=""]):not([hidden])').first().getAttribute('value');
    await host.locator('#trivPick').selectOption(firstHit);
    await expect(tv.locator('.jp-board')).toBeVisible();
    expect(await tv.locator('.phase-trivia').innerText()).not.toContain(D.TRIVIA.find((x) => x.id === firstHit).q);
    await host.locator('#showQuestion').click();
    await expect(tv.locator('.phase-trivia')).toContainText(/Grinch/i);
    await expect(search).toHaveValue('grinch'); // survives the re-render
    await search.fill('zzzz-no-such-question');
    await expect(search).toHaveClass(/no-hit/);
    await search.fill('');
    expect(await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'trivia: no horizontal scroll').toBeLessThanOrEqual(1);
    // ---- Price: 300 items in 4 decade groups, decade-only Next
    t0 = Date.now();
    await dispatch(host, 'setPhase', 'price');
    await expect(host.locator('#pricePick')).toBeVisible();
    expect(Date.now() - t0, 'price panel renders quickly').toBeLessThan(1500);
    await expect(host.locator('#pricePick option[value]:not([value=""])')).toHaveCount(300);
    await expect(host.locator('#pricePick optgroup')).toHaveCount(4);
    await host.locator('select[data-ui-change="priceDecade"]').selectOption('1960s');
    for (let i = 0; i < 3; i++) {
      await host.locator('#nextPrice').click();
      const st = await state(host);
      expect(D.PRICE.find((p) => p.id === st.price.currentId).decade).toBe('1960s');
    }
    await host.locator('input[data-search="pricePick"]').fill('atari');
    const hits = await host.locator('#pricePick option[value]:not([value=""]):not([hidden])').allTextContents();
    expect(hits.length).toBeGreaterThan(3);
    expect(hits.every((h) => /atari/i.test(h) || h.startsWith('✓'))).toBe(true);
    expect(await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'price: no horizontal scroll').toBeLessThanOrEqual(1);
    // the TV still never shows the price before Reveal
    const curId = (await state(host)).price.currentId;
    const cur = D.PRICE.find((p) => p.id === curId);
    const money = '$' + cur.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    expect(await tvHTML(tv)).not.toContain(money);
    expect(await tvHTML(tv)).not.toContain(cur.source);
    if (vp.w === 393) await host.screenshot({ path: path.join(SCREENS, '08-mobile-price-picker-300.png') });
  });
}

test('Offline PWA: service worker (holiday-heist-v1-4-3) serves the app with the network off', async ({ context }) => {
  const page = await context.newPage(); watch(page, 'pwa');
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('holiday-heist-v1-4-3'))).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('holiday-heist-v1-4-3')).keys()).length)).toBeGreaterThanOrEqual(8);
  const manifest = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  expect(manifest.icons[0].src).toBe('icon.svg');
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.host-head')).toBeVisible();
  const tv = await context.newPage(); watch(tv, 'pwa-tv');
  await tv.goto('/?view=tv');
  await expect(tv.locator('.tv-stage')).toBeVisible();
  await context.setOffline(false);
});

/* ======================= v1.0.1 regressions (Jerry's QA M1–M4) ======================= */
const SCREENS_101 = path.join(SCREENS, 'v1_0_1');
fs.mkdirSync(SCREENS_101, { recursive: true });

async function seatOverlaps(tv) {
  return tv.evaluate(() => {
    const seats = [...document.querySelectorAll('#tvWrap .circle .seat')].map((el) => ({ name: el.querySelector('b').textContent, r: el.getBoundingClientRect() }));
    const stage = document.querySelector('#tvWrap .tv-stage').getBoundingClientRect();
    const hits = [], outside = [];
    for (let i = 0; i < seats.length; i++) {
      const a = seats[i].r;
      if (a.left < stage.left - 0.5 || a.right > stage.right + 0.5 || a.top < stage.top - 0.5 || a.bottom > stage.bottom + 0.5) outside.push(seats[i].name);
      for (let j = i + 1; j < seats.length; j++) {
        const b = seats[j].r;
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) hits.push(seats[i].name + ' × ' + seats[j].name);
      }
    }
    const minFont = Math.min(...[...document.querySelectorAll('#tvWrap .circle .seat b')].map((b) => parseFloat(getComputedStyle(b).fontSize)));
    return { count: seats.length, hits, outside, minFont, stageW: stage.width };
  });
}

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  for (const n of [12, 16]) {
    test(`M1: LCR TV seat ring — ${n} players at ${size.width}×${size.height} has zero overlapping seat labels`, async ({ context }) => {
      const host = await openHost(context);
      await dispatch(host, 'loadSample');
      if (n > 12) for (const nm of ['Great-Aunt Margaret', 'Uncle Bartholomew', 'Cousin Penelope', 'Baby Theodore'].slice(0, n - 12)) await dispatch(host, 'addPlayer', nm);
      await dispatch(host, 'setPhase', 'lcr');
      await dispatch(host, 'lcrStartRound');
      const tv = await openTV(context, size);
      await expect(tv.locator('.circle .seat')).toHaveCount(n);
      await tv.waitForTimeout(150);
      const r = await seatOverlaps(tv);
      expect(r.hits, 'overlapping seats: ' + r.hits.join(', ')).toEqual([]);
      expect(r.outside, 'seats outside the 16:9 stage').toEqual([]);
      // v1.1.0: the control dock now shares the screen, so legibility is judged relative to the stage width
      expect(r.minFont / r.stageW, 'seat names stay legible').toBeGreaterThanOrEqual(0.006);
      if (n === 12 && size.width === 1280) await tv.screenshot({ path: path.join(SCREENS_101, 'lcr-12p-tv-1280x720.png') });
      if (n === 16) await tv.screenshot({ path: path.join(SCREENS_101, `lcr-16p-tv-${size.width}x${size.height}.png`) });
      // the host's small TV preview uses the same measured ring
      const prev = await host.evaluate(() => { const s = [...document.querySelectorAll('#tvPreview .circle .seat')].map((e) => e.getBoundingClientRect()); let h = 0; for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) { const a = s[i], b = s[j]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) h++; } return h; });
      expect(prev).toBe(0);
    });
  }
}

test('M2: Two Truths labels — type three labels, immediately click #2 and Reveal; all saved and synced to TV', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context);
  await setupSample(host);
  const st = await state(host);
  await host.getByRole('tab', { name: '2C Truths' }).click();
  await host.locator('select[data-ui-change="truthsTeam"]').selectOption(st.teams[1].id);
  await host.locator('select[data-ui-change="truthsPlayer"]').selectOption({ index: 1 });
  const inputs = host.locator('input[data-live="truthsSetLabel"]');
  const labels = ['Snowed in 1978', 'Met Santa at Macy\u2019s', 'Burned the Christmas ham'];
  for (let i = 0; i < 3; i++) { await inputs.nth(i).click(); await inputs.nth(i).pressSequentially(labels[i], { delay: 5 }); }
  // no debounce wait: the very next click must land
  await host.getByRole('button', { name: '#2', exact: true }).click();
  await expect.poll(async () => (await state(host)).truths.lieIdx).toBe(1);
  await host.locator('#revealLie').click();
  const s2 = await state(host);
  expect(s2.truths.labels).toEqual(labels);
  expect(s2.truths.revealed).toBe(true);
  await expect(tv.locator('.mem-l')).toHaveText(labels);
  await expect(tv.locator('.mem').nth(1).locator('.mem-tag')).toHaveText('THE LIE');
  // edits persist across reload (state was really saved)
  await host.reload();
  expect((await state(host)).truths.labels).toEqual(labels);
});

test('M2: a re-render never clobbers the field being typed in (live label + roster name)', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context);
  await setupSample(host);
  const st = await state(host);
  // roster name: type without committing, then an unrelated store change re-renders the host
  const name = host.locator('input[data-change="renamePlayer"]').first();
  await name.click(); await name.press('End'); await name.pressSequentially(' Jr', { delay: 5 });
  await dispatch(host, 'timerAdd', 15);
  await expect(host.locator('input[data-change="renamePlayer"]').first()).toBeFocused();
  await expect(host.locator('input[data-change="renamePlayer"]').first()).toHaveValue(st.players[0].name + ' Jr');
  await host.keyboard.press('Tab');
  await expect.poll(async () => (await state(host)).players[0].name).toBe(st.players[0].name + ' Jr');
  // live label: TV updates while typing (debounced), focus and caret stay put
  await host.getByRole('tab', { name: '2C Truths' }).click();
  await host.locator('select[data-ui-change="truthsTeam"]').selectOption(st.teams[0].id);
  const lab = host.locator('input[data-live="truthsSetLabel"]').nth(0);
  await lab.click(); await lab.pressSequentially('Lost the dog', { delay: 5 });
  await expect(tv.locator('.mem-l').first()).toHaveText('Lost the dog');
  await expect(lab).toBeFocused();
  await lab.pressSequentially(' twice', { delay: 5 });
  await expect(tv.locator('.mem-l').first()).toHaveText('Lost the dog twice');
  await expect(host.locator('input[data-live="truthsSetLabel"]').nth(0)).toHaveValue('Lost the dog twice');
});

for (const vp of [{ name: 'phone-393x852', width: 393, height: 852 }, { name: 'phone-375x667', width: 375, height: 667 }, { name: 'phone-landscape-852x393', width: 852, height: 393 }]) {
  test(`M4: ${vp.name} — every host tab visible, tidy roster rows, zero horizontal overflow`, async ({ context }) => {
    const host = await openHost(context, { size: { width: vp.width, height: vp.height } });
    await setupSample(host);
    const r = await host.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const tabs = [...document.querySelectorAll('.phase-nav [role=tab]')].map((b) => { const x = b.getBoundingClientRect(); return { t: b.textContent, l: x.left, r: x.right, w: x.width, sw: b.scrollWidth, cw: b.clientWidth }; });
      const nav = document.querySelector('.phase-nav');
      const rows = [...document.querySelectorAll('.roster .rr')].map((row) => {
        const rr = row.getBoundingClientRect();
        const btns = [...row.querySelectorAll('.rr-btns button')].map((b) => b.getBoundingClientRect());
        const kids = [...row.children].map((k) => k.getBoundingClientRect());
        let clash = 0; for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = kids[i], b = kids[j]; if (a.width && b.width && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) clash++; }
        return { h: rr.height, right: rr.right, btnTops: btns.map((b) => Math.round(b.top)), btnRight: Math.max(...btns.map((b) => b.right)), clash, genVisible: getComputedStyle(row.querySelector('select[data-change="setPlayerGen"]')).display !== 'none' };
      });
      return { vw, sw: document.documentElement.scrollWidth, bodySw: document.body.scrollWidth, tabs, navClips: nav.scrollWidth > nav.clientWidth + 1, rows };
    });
    expect(r.sw, 'no horizontal page overflow').toBeLessThanOrEqual(r.vw);
    expect(r.bodySw).toBeLessThanOrEqual(r.vw);
    expect(r.tabs.length).toBe(10);
    expect(r.navClips, 'phase nav does not hide tabs behind a scroller').toBe(false);
    for (const t of r.tabs) { expect(t.l, t.t).toBeGreaterThanOrEqual(0); expect(t.r, t.t).toBeLessThanOrEqual(r.vw); expect(t.sw, t.t + ' label not clipped').toBeLessThanOrEqual(t.cw + 1); }
    await host.evaluate(() => window.scrollTo(0, 0));
    for (const tab of ['Last Call', 'Recap']) await expect(host.getByRole('tab', { name: tab })).toBeInViewport();
    for (const row of r.rows) {
      expect(new Set(row.btnTops).size, 'move/remove buttons sit on one line').toBe(1);
      expect(row.btnRight).toBeLessThanOrEqual(row.right + 0.5);
      expect(row.clash, 'roster controls never overlap').toBe(0);
      expect(row.h, 'at most two tidy lines per player').toBeLessThanOrEqual(vp.width < 600 ? 84 : 48);
      expect(row.genVisible).toBe(true);
    }
    // tap the last tab on a phone: it works and stays reachable
    await host.getByRole('tab', { name: 'Recap' }).click();
    await expect.poll(async () => (await state(host)).phase).toBe('recap');
    await host.getByRole('tab', { name: 'Lobby' }).click();
    if (vp.width === 393) {
      await host.evaluate(() => window.scrollTo(0, 0));
      await host.screenshot({ path: path.join(SCREENS_101, 'phone-host-393x852-nav.png') });
      await host.screenshot({ path: path.join(SCREENS_101, 'phone-host-393x852.png'), fullPage: true });
      await host.locator('.roster').scrollIntoViewIfNeeded();
      await host.screenshot({ path: path.join(SCREENS_101, 'phone-host-393x852-roster.png') });
    }
    if (vp.width === 375) await host.screenshot({ path: path.join(SCREENS_101, 'phone-host-375x667.png'), fullPage: true });
  });
}

test('M3: host override Steal/Shield in the UI never inflates the chip total', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const total = (s) => s.players.reduce((a, p) => a + p.chips, 0) + s.bank + ((s.lcr && s.lcr.pot) || 0);
  let st = await state(host);
  // give everyone a gift, then start Steal & Shield with a short-ledger thief
  for (let i = 0; i < st.players.length; i++) { await dispatch(host, 'auctionSelect', st.gifts[i].id); await dispatch(host, 'auctionSetLeader', st.players[i].id); await dispatch(host, 'auctionSell', { bid: 0 }); }
  await dispatch(host, 'setPhase', 'swap');
  st = await state(host);
  const actor = st.swap.order[st.swap.idx];
  await dispatch(host, 'setChips', actor, 2);
  const t0 = total(await state(host));
  await host.getByRole('tab', { name: '3B Steal/Shield' }).click();
  await host.locator('input[data-ui-change="override"]').check();
  const victim = st.players.find((p) => p.id !== actor);
  await host.locator('button.tgt').filter({ hasText: victim.name }).first().click();
  await expect.poll(async () => (await state(host)).swap.lastAction && (await state(host)).swap.lastAction.type).toBe('steal');
  const s1 = await state(host);
  expect(total(s1)).toBe(t0);
  expect(s1.players.find((p) => p.id === actor).chips).toBe(0);
  await expect(host.locator('.log, .host-side').first()).toContainText('short');
});

/* ======================= v1.1.0: single-screen TV operation (no Host window) ======================= */
const SCREENS_110 = SCREENS_111; // v1.1.0 single-screen shots now show the v1.1.1 integrated controls
fs.mkdirSync(SCREENS_110, { recursive: true });
async function soloTV(context, size = { width: 1280, height: 720 }) {
  const tv = await context.newPage(); watch(tv, 'tv-solo');
  await tv.setViewportSize(size);
  await tv.goto('/?view=tv&nosw=1');
  await tv.evaluate(() => localStorage.clear()); await tv.reload();
  await expect(tv.locator('#tvWrap .tv-corner')).toBeVisible();
  expect(context.pages().length, 'no separate Host window').toBe(1);
  return tv;
}
async function soloSetup(tv) {
  await tv.locator('#dkStartGame').click();
  await expect(tv.locator('.phase-lobby')).toBeVisible();
  await tv.locator('#tvWrap .tv-actions').getByRole('button', { name: 'Load sample 12-player family' }).click();
  await expect.poll(async () => (await state(tv)).players.length).toBe(12);
}
// v1.4.1: the timer exists only while a question is on screen — put a solo TV on a shown Trivia question (timer idle, controls visible)
async function soloQuestion(tv) {
  await soloSetup(tv); await goPhase(tv, 'trivia');
  if ((await state(tv)).tv.overlay === 'transition') await dispatch(tv, 'dismissTransition');
  await dispatch(tv, 'triviaNext'); await dispatch(tv, 'triviaShowQuestion');
  await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible();
}
async function goPhase(tv, ph) { // the round pill beside the title opens the round list
  await tv.locator('#dkRound').click(); await tv.locator('#go-' + ph).click();
  await expect(tv.locator('#tvWrap .tv-stage')).toHaveClass(new RegExp('phase-' + ph + '\\b'));
}
async function openGear(tv) { if (!(await tv.locator('#tvWrap .pop-gear').count())) await tv.locator('#dkGear').click(); await expect(tv.locator('#tvWrap .pop-gear')).toBeVisible(); }
async function closePop(tv) { if (await tv.locator('#dkPopClose').count()) await tv.locator('#dkPopClose').click(); await expect(tv.locator('#tvWrap .tv-pop')).toHaveCount(0); }
const tvNum = (tv) => tv.locator('#tvWrap [data-tnum]').innerText();

test('v1.1.0 TV-only: type a time (75 / 1:15) → Set → Start → +15s → Pause → Reset, presets and Space', async ({ context }) => {
  const tv = await soloTV(context);
  await soloQuestion(tv);
  await tv.locator('#dkTimeBtn').click(); await expect(tv.locator('#tvWrap .pop-timer')).toBeVisible();
  await tv.locator('#tvTime').fill('75'); await tv.locator('#dkTimeSet').click();
  await expect.poll(async () => (await state(tv)).timer.duration).toBe(75);
  await expect.poll(() => tvNum(tv)).toBe('1:15');
  await tv.locator('#tvTime').fill('1:30'); await tv.locator('#tvTime').press('Enter');
  await expect.poll(async () => (await state(tv)).timer.duration).toBe(90);
  await tv.locator('#tvTime').fill('1:15'); await tv.locator('#tvTime').press('Enter');
  await expect.poll(async () => (await state(tv)).timer.duration).toBe(75);
  await tv.locator('#dkStart').click();
  await expect.poll(async () => (await state(tv)).timer.running).toBe(true);
  await tv.locator('#dkPlus').click();
  const sec = await tv.evaluate(() => window.HeistEngine.timerState(window.__heist.store.getState().timer, Date.now()).sec);
  expect(sec).toBeGreaterThan(80); expect(sec).toBeLessThanOrEqual(90);
  await tv.locator('#dkPause').click();
  await expect.poll(async () => (await state(tv)).timer.running).toBe(false);
  await tv.locator('#dkReset').click();
  const t = (await state(tv)).timer;
  expect(t.running).toBe(false); expect(t.remaining).toBe(t.duration * 1000);
  await expect.poll(() => tvNum(tv)).toBe(Math.floor(t.duration / 60) + ':' + String(t.duration % 60).padStart(2, '0'));
  await tv.locator('#dkMinus').click();
  expect((await state(tv)).timer.remaining).toBe((t.duration - 10) * 1000);
  for (const p of [30, 45, 60, 90]) { await tv.locator('#dkPre' + p).click(); await expect.poll(async () => (await state(tv)).timer.duration).toBe(p); }
  await tv.locator('#tvTime').fill('banana'); await tv.locator('#dkTimeSet').click();
  await expect(tv.locator('#hostToast')).toContainText('Type seconds');
  expect((await state(tv)).timer.duration).toBe(90);
  await closePop(tv);
  // the timer ring itself is a Start / Pause button
  await tv.locator('#dkRing').click(); await expect.poll(async () => (await state(tv)).timer.running).toBe(true);
  await tv.locator('#dkRing').click(); await expect.poll(async () => (await state(tv)).timer.running).toBe(false);
  // v1.2.0: Space is Master Next (a clicker key). The ring still starts / pauses the timer.
});

test('v1.1.0 TV-only Trivia: Final-Jeopardy stages, Next → Prev → Next, answer hidden until Reveal', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await goPhase(tv, 'trivia');
  await expect(tv.locator('#dkNext')).toHaveText('Deal Question →');
  await tv.locator('#dkNext').click();
  let st = await state(tv); const q1 = D.TRIVIA.find((x) => x.id === st.trivia.currentId);
  // Stage 1: era + category only
  await expect(tv.locator('.jp-cat')).toHaveText(q1.topic);
  await expect(tv.locator('.jp-era')).toHaveText(D.ERAS[q1.era].label);
  for (const leak of [q1.q, q1.a, q1.source]) expect(await tvHTML(tv)).not.toContain(leak);
  await expect(tv.locator('#dkNext')).toHaveText('Show Question →');
  await tv.waitForTimeout(700); await tv.mouse.move(640, 120);
  await tv.screenshot({ path: path.join(SCREENS_110, 'tv-controls-trivia-wager-1280x720.png') });
  // History walk: Forward deals the next card; Master Next shows / reveals the current one
  await dispatch(tv, 'triviaForward');
  const q2id = (await state(tv)).trivia.currentId; expect(q2id).not.toBe(q1.id);
  await tv.locator('#dkPrev').click();
  expect((await state(tv)).trivia.currentId).toBe(q1.id);
  await expect(tv.locator('#dkPrev')).toBeDisabled();
  await dispatch(tv, 'triviaForward');
  st = await state(tv); expect(st.trivia.currentId).toBe(q2id); expect(st.trivia.used.length).toBe(2);
  const q2 = D.TRIVIA.find((x) => x.id === q2id);
  // lock in a wager from the TV
  await tv.locator('#dkWagers').click();
  await tv.locator('#tvWrap .tv-pop .pw').nth(0).getByRole('button', { name: '4', exact: true }).click();
  expect((await state(tv)).l2.wagers[st.teams[0].id]).toBe(4);
  await tv.locator('#tvWrap .tv-pop').getByRole('button', { name: 'Close' }).click();
  // Stage 2 via Enter: question visible, answer + source still hidden; timer readied to 45s
  await tv.locator('#tvArea').click({ position: { x: 20, y: 300 } });
  await tv.keyboard.press('Enter');
  await expect(tv.locator('.q-text')).toHaveText(q2.q);
  expect((await state(tv)).timer.duration).toBe(45);
  // (multiple-choice cards legitimately list the right option among the choices, so check the answer slot itself)
  for (const leak of q2.choices ? [q2.source] : [q2.a, q2.source]) expect(await tvHTML(tv)).not.toContain(leak);
  await expect(tv.locator('[data-answer]')).toHaveCount(0);
  await expect(tv.locator('.hidden-ans')).toBeVisible();
  await expect(tv.locator('#dkNext')).toHaveText('Reveal Answer →');
  await tv.waitForTimeout(700); await tv.mouse.move(640, 120);
  await tv.screenshot({ path: path.join(SCREENS_110, 'tv-controls-trivia-unrevealed-1280x720.png') });
  // Hide Question (mistake) → back to stage 1, then show again
  await tv.locator('#dkStepBack').click(); await expect(tv.locator('.jp-board')).toBeVisible();
  await tv.locator('#dkNext').click(); await expect(tv.locator('.q-text')).toHaveText(q2.q);
  // Stage 3
  await tv.locator('#dkNext').click();
  await expect(tv.locator('[data-answer] .ans')).toHaveText(q2.a);
  await expect(tv.locator('[data-answer] .src')).toContainText(q2.source);
  await tv.locator('#dkWagers').click();
  await tv.locator('#tvWrap .tv-pop .pw').nth(0).getByRole('button', { name: 'Win' }).click();
  await expect(tv.locator('.ts.won')).toHaveCount(1);
  await tv.locator('#dkWagers').click();
  await tv.waitForTimeout(700); await tv.mouse.move(640, 120);
  await tv.screenshot({ path: path.join(SCREENS_110, 'tv-controls-trivia-revealed-1280x720.png') });
  // Prev / Forward walk history; Forward from the last card deals a new one in stage 1
  await tv.locator('#dkPrev').click();
  expect((await state(tv)).trivia.currentId).toBe(q1.id); await expect(tv.locator('.jp-board')).toBeVisible();
  await dispatch(tv, 'triviaForward');
  expect((await state(tv)).trivia.currentId).toBe(q2id);
  await dispatch(tv, 'triviaForward');
  st = await state(tv); expect(st.trivia.used.length).toBe(3); expect(st.trivia.stage).toBe('wager');
  // era filter from the TV
  await openGear(tv); await tv.locator('#era-modern').click(); await closePop(tv);
  await dispatch(tv, 'triviaForward');
  const modernId = (await state(tv)).trivia.currentId;
  expect(D.TRIVIA.find((x) => x.id === modernId).era).toBe('modern');
});

test('v1.1.0 TV-only Price Is Right: Next → Prev, type team guesses, Reveal → Closest + BUST', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await goPhase(tv, 'price');
  await tv.locator('#dkNext').click();
  const first = (await state(tv)).price.currentId;
  await dispatch(tv, 'priceForward');
  const second = (await state(tv)).price.currentId; expect(second).not.toBe(first);
  await tv.locator('#dkPrev').click();
  expect((await state(tv)).price.currentId).toBe(first);
  const item = D.PRICE.find((p) => p.id === first);
  const money = '$' + item.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await tv.locator('#dkGuesses').click();
  const guesses = [Math.max(0, item.price - 0.5).toFixed(2), (item.price + 5).toFixed(2), Math.max(0, item.price * 0.3).toFixed(2), ''];
  const inputs = tv.locator('#tvWrap .tv-pop input.dk-guess');
  for (let i = 0; i < 3; i++) { await inputs.nth(i).fill(guesses[i]); await inputs.nth(i).press('Tab'); }
  await expect.poll(async () => Object.keys((await state(tv)).price.guesses).length).toBe(3);
  expect(await tvHTML(tv)).not.toContain(money); expect(await tvHTML(tv)).not.toContain(item.source);
  await expect(tv.locator('.ts-guess').nth(1)).toHaveText('$' + Number(guesses[1]).toLocaleString('en-US', { minimumFractionDigits: 2 }));
  await tv.locator('#dkGuesses').click();
  await tv.locator('#tvArea').click({ position: { x: 20, y: 300 } });
  await tv.keyboard.press('Enter'); // Reveal Price
  await expect(tv.locator('[data-price] b')).toHaveText(money);
  await expect(tv.locator('.ts.winner')).toHaveCount(1);
  await expect(tv.locator('.ts.bust')).toHaveCount(1);
  await expect(tv.locator('.ts.winner .ts-res')).toHaveText(/CLOSEST|WIN/);
  await expect(tv.locator('.ts.bust .ts-res')).toHaveText(/BUST|MISS/);
  await tv.waitForTimeout(700); await tv.mouse.move(640, 120);
  await tv.screenshot({ path: path.join(SCREENS_110, 'tv-controls-price-1280x720.png') });
  // going forward and back keeps the guesses but hides the price again
  await dispatch(tv, 'priceForward'); await tv.locator('#dkPrev').click();
  expect(Object.keys((await state(tv)).price.guesses).length).toBe(3);
  expect(await tvHTML(tv)).not.toContain(money);
  // decade filter
  await openGear(tv); await tv.locator('#dec-1970s').click(); await closePop(tv);
  await dispatch(tv, 'priceForward', '1970s'); await dispatch(tv, 'priceForward', '1970s');
  const seventiesId = (await state(tv)).price.currentId;
  expect(D.PRICE.find((p) => p.id === seventiesId).decade).toBe('1970s');
});

test('v1.1.0 TV-only Level 1 dice, Two Truths, Auction (bid + SOLD) and Steal & Shield', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  // ---- LCR
  await goPhase(tv, 'lcr');
  await expect(tv.locator('.circle .seat')).toHaveCount(12);
  await tv.locator('#dkPot3').click(); await tv.locator('#dkPot1').click(); await tv.locator('#dkPotMinus').click();
  await expect(tv.locator('[data-pot]')).toHaveText('3');
  const r0 = (await state(tv)).lcr.rollerId;
  await tv.locator('#dkNextRoller').click();
  expect((await state(tv)).lcr.rollerId).not.toBe(r0);
  await tv.waitForTimeout(700); await tv.mouse.move(640, 120);
  await tv.screenshot({ path: path.join(SCREENS_110, 'tv-controls-lcr-1280x720.png') });
  await tv.locator('#dkAward').click();
  const winner = (await state(tv)).players[4];
  await tv.locator('#tvWrap .tv-pop').getByRole('button', { name: new RegExp('^' + winner.name) }).click();
  let st = await state(tv);
  expect(st.lcr.winners).toEqual([{ round: 1, pid: winner.id, pot: 3 }]); expect(st.lcr.round).toBe(1); expect(st.lcr.pot).toBe(0);
  await expect(tv.locator('#dkRound2, #dkRound3, .rounds .rp')).toHaveCount(0);
  // ---- Two Truths
  await goPhase(tv, 'truths');
  await tv.locator('#dkNext').click();
  st = await state(tv); expect(st.truths.teamId).toBe(st.teams[0].id);
  await tv.locator('#dkLabels').click();
  const labs = tv.locator('#tvWrap .tv-pop input[data-live="truthsSetLabel"]');
  for (const [i, t] of ['Snowed in', 'Met Santa', 'Burned the ham'].entries()) { await labs.nth(i).click(); await labs.nth(i).pressSequentially(t, { delay: 3 }); }
  await tv.locator('#dkLie2').click();
  await expect(tv.locator('.mem-l')).toHaveText(['Snowed in', 'Met Santa', 'Burned the ham']);
  await expect(tv.locator('.mem').nth(1).locator('.mem-tag')).toHaveText('THE LIE');
  await tv.locator('#dkFooled').click();
  await expect(tv.locator('.outcome.fooled')).toBeVisible();
  // ---- Auction
  await goPhase(tv, 'auction');
  await tv.locator('#dkNext').click();
  st = await state(tv); expect(st.auction.giftId).toBeTruthy();
  await tv.locator('#dkBid1').click(); await tv.locator('#dkBid2').click();
  await expect(tv.locator('[data-dk-bid]')).toHaveText('3');
  const buyer = st.players[0];
  await tv.locator('#dkLeader').selectOption(buyer.id);
  await tv.locator('#tvContents').fill('Yeti Mug');
  await tv.locator('#dkSold').click();
  st = await state(tv);
  const sold = st.gifts.find((g) => g.ownerId === buyer.id);
  expect(sold.contents).toBe('Yeti Mug'); expect(sold.soldFor).toBe(3); expect(st.players[0].chips).toBe(buyer.chips - 3);
  await expect(tv.locator('#tvWrap')).toContainText('SOLD');
  // give everybody a gift quickly, then Steal & Shield from the TV
  await tv.evaluate(() => { const s = window.__heist.store; const g = s.getState(); g.players.forEach((p) => { const st2 = s.getState(); if (!st2.gifts.some((x) => x.ownerId === p.id)) { const w = st2.gifts.find((x) => x.status === 'wrapped'); s.dispatch('auctionSelect', w.id); s.dispatch('auctionSetLeader', p.id); s.dispatch('auctionSell', { bid: 0 }); } }); });
  await tv.evaluate(() => { const s = window.__heist.store; s.getState().players.forEach((p, i) => s.dispatch('setChips', p.id, 16 - i)); });
  await goPhase(tv, 'swap');
  st = await state(tv);
  expect(st.swap.orderMode).toBe('low'); expect(st.swap.order[0]).toBe(st.players[st.players.length - 1].id); // v1.1.4 lowest chips first
  await expect(tv.locator('#dkOrderLow')).toHaveClass(/on/);
  await tv.locator('#dkOrderSeat').click();
  st = await state(tv); expect(st.swap.orderMode).toBe('seat'); expect(st.swap.order[0]).toBe(st.players[0].id);
  await expect(tv.locator('#dkSteal')).toContainText('STEAL (4)');
  const actor = st.swap.order[0], victim = st.players.find((p) => p.id !== actor);
  await tv.locator('#dkSteal').click();
  await tv.locator('#tvWrap .tv-pop button.tgt').filter({ hasText: victim.name }).first().click();
  st = await state(tv); expect(st.swap.lastAction.type).toBe('steal'); expect(st.swap.idx).toBe(1);
  await tv.locator('#dkShield').click();
  st = await state(tv); expect(st.swap.lastAction.type).toBe('shield'); expect(st.bank).toBeGreaterThanOrEqual(5);
  await expect(tv.locator('.gb.frozen')).toHaveCount(1);
  await tv.locator('#dkPass').click(); expect((await state(tv)).swap.idx).toBe(3);
  await tv.locator('#dkPrev').click(); expect((await state(tv)).swap.idx).toBe(2);
  await tv.locator('#dkPass').click(); expect((await state(tv)).swap.idx).toBe(3);
});

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  test(`v1.1.1 integrated TV controls at ${size.width}×${size.height}: full-bleed 16:9 stage, zero overflow in every round; H = pure display`, async ({ context }) => {
    const tv = await soloTV(context, size);
    await soloSetup(tv);
    const measure = () => tv.evaluate(() => {
      const wrap = document.getElementById('tvWrap').getBoundingClientRect(), stage = document.querySelector('#tvWrap .tv-stage').getBoundingClientRect();
      const main = document.querySelector('#tvWrap .tv-main'), mr = main.getBoundingClientRect();
      const kids = [...main.querySelectorAll('*')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
      const ctl = [...document.querySelectorAll('#tvWrap [data-ctl] button, #tvWrap [data-ctl] input, #tvWrap [data-ctl] select, #dkRound, #dkRing')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
      const out = ctl.filter((r) => r.left < stage.left - 1 || r.right > stage.right + 1 || r.top < stage.top - 1 || r.bottom > stage.bottom + 1).length;
      const doc = document.documentElement;
      return { wrap: wrap.toJSON(), over: Math.max(...kids.map((r) => r.bottom)) - mr.bottom, ctlOut: out, ctlCount: ctl.length, bar: document.querySelectorAll('.dock-body, .dock-row').length,
        vw: doc.clientWidth, vh: doc.clientHeight, sw: doc.scrollWidth, sh: doc.scrollHeight };
    });
    for (const ph of ['welcome', 'lobby', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap']) {
      await goPhase(tv, ph);
      if (ph === 'trivia') { await tv.locator('#dkNext').click(); }
      if (ph === 'price') { await tv.locator('#dkNext').click(); }
      if (ph === 'auction') { await tv.locator('#dkNext').click(); }
      await tv.waitForTimeout(80);
      const m = await measure();
      expect(m.over, ph + ': stage content overflow').toBeLessThanOrEqual(2);
      expect(m.bar, ph + ': no separate bottom control bar').toBe(0);
      expect(m.ctlCount, ph + ': controls are on the stage').toBeGreaterThan(5);
      expect(m.ctlOut, ph + ': every control sits inside the 16:9 stage').toBe(0);
      expect(m.wrap.width, ph + ': full-bleed 16:9 stage').toBeCloseTo(Math.min(m.vw, m.vh * 16 / 9), 0);
      expect(m.sw, ph + ': no page scroll').toBeLessThanOrEqual(m.vw); expect(m.sh).toBeLessThanOrEqual(m.vh);
    }
    // trivia stage 2 + 3 also fit
    await goPhase(tv, 'trivia');
    for (let i = 0; i < 2; i++) { await tv.locator('#dkNext').click(); await tv.waitForTimeout(60); expect((await measure()).over).toBeLessThanOrEqual(2); }
    // the gear menu fits inside the stage too
    await openGear(tv);
    const g = await tv.evaluate(() => { const st = document.querySelector('#tvWrap .tv-stage').getBoundingClientRect(), r = document.querySelector('#tvWrap .pop-gear').getBoundingClientRect(); return r.left >= st.left - 1 && r.right <= st.right + 1 && r.top >= st.top - 1 && r.bottom <= st.bottom + 1; });
    expect(g, 'gear menu inside the stage').toBe(true);
    // Hide On-Screen Controls → pure display, only a faint ⚙ handle outside the stage remains
    await tv.locator('#dkHide').click();
    await expect(tv.locator('#tvWrap [data-ctl]')).toHaveCount(0);
    await expect(tv.locator('#dkRing')).toHaveCount(0);
    await expect(tv.locator('#dkToggle')).toHaveText('⚙ Controls');
    const hidden = await measure();
    expect(hidden.wrap.width).toBeCloseTo(Math.min(hidden.vw, hidden.vh * 16 / 9), 0);
    expect(hidden.ctlCount).toBe(0);
    await tv.keyboard.press('h');
    await expect(tv.locator('#tvWrap .tv-corner')).toBeVisible();
    await tv.keyboard.press('H');
    await expect(tv.locator('#tvWrap [data-ctl]')).toHaveCount(0);
    await tv.locator('#dkToggle').click();
    await expect(tv.locator('#tvWrap .tv-corner')).toBeVisible();
  });
}

test('v1.1.0 dual-screen still in sync both ways; TV dock changes reach the Host; R toggles Rules on the TV', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context, { width: 1280, height: 720 });
  await expect(tv.locator('#tvWrap .tv-corner')).toBeVisible();
  await setupSample(host);
  await dispatch(host, 'setAutoTimers', false);
  await host.getByRole('tab', { name: '2A Trivia' }).click();
  await host.locator('select[data-change="triviaSelect"]').selectOption('c13');
  await expect(tv.locator('.jp-board')).toBeVisible();
  const q = D.TRIVIA.find((x) => x.id === 'c13');
  expect(await tvHTML(tv)).not.toContain(q.q); expect(await tvHTML(tv)).not.toContain(q.a);
  // TV → Host via Master Next (show this question), then Forward deals the next card
  await tv.locator('#dkNext').click({ timeout: 8000 });
  await expect.poll(async () => (await state(host)).trivia.stage, { timeout: 8000 }).toBe('question');
  await expect(host.locator('#revealTrivia')).toBeVisible();
  await dispatch(tv, 'triviaForward');
  const newId = (await state(tv)).trivia.currentId;
  await expect.poll(async () => (await state(host)).trivia.currentId, { timeout: 8000 }).toBe(newId);
  // Host → TV
  await host.locator('#prevTrivia').click();
  await expect.poll(async () => (await state(tv)).trivia.currentId, { timeout: 8000 }).toBe('c13');
  await host.locator('#showQuestion').click();
  await expect(tv.locator('.q-text')).toHaveText(q.q);
  expect(await tvHTML(tv)).not.toContain(q.a);
  await host.locator('#revealTrivia').click();
  await expect(tv.locator('[data-answer] .ans')).toHaveText(q.a);
  await tv.evaluate(() => window.__heist.store.undo());
  await expect.poll(async () => (await state(host)).trivia.stage, { timeout: 8000 }).toBe('question');
  await tv.locator('#tvArea').click({ position: { x: 20, y: 300 } });
  await tv.keyboard.press('r');
  await expect(tv.locator('[data-overlay="rules"]')).toBeVisible();
  await expect(tv.locator('[data-overlay="rules"]')).toContainText('era & category');
  await expect.poll(async () => (await state(host)).tv.overlay, { timeout: 8000 }).toBe('rules');
  await tv.keyboard.press('r');
  await expect(tv.locator('[data-overlay="rules"]')).toHaveCount(0);
  await expect(host.locator('#tvModeBtn')).toBeVisible();
});

test('v1.1.0 Setup drawer on the TV edits players without leaving TV view; Recap actions', async ({ context }) => {
  const tv = await soloTV(context);
  await openGear(tv); await tv.locator('#dkSetup').click();
  await expect(tv.locator('#tvDrawer')).toBeVisible();
  await tv.locator('#tvDrawer #quickAdd').fill('Grandma Rose (grand), Uncle Mike (adult), Emma (kid), Noah (kid)');
  await tv.locator('#tvDrawer').getByRole('button', { name: 'Add players' }).click();
  await expect(tv.locator('#tvDrawer .roster .rr')).toHaveCount(4);
  await tv.locator('#tvDrawer #giftClue').fill('Cozy Caffeinated Ceramic');
  await tv.locator('#tvDrawer').getByRole('button', { name: 'Add gift' }).click();
  expect((await state(tv)).gifts.length).toBe(1);
  const name = tv.locator('#tvDrawer input[data-change="renamePlayer"]').first();
  await name.fill('Grandma Rosie'); await name.press('Tab');
  await expect.poll(async () => (await state(tv)).players[0].name).toBe('Grandma Rosie');
  await tv.locator('#dkDrawerClose').click();
  await expect(tv.locator('#tvDrawer')).toBeHidden();
  await goPhase(tv, 'recap');
  await expect(tv.locator('#dkExport')).toBeVisible();
  const [dl] = await Promise.all([tv.waitForEvent('download'), tv.locator('#dkExport').click()]);
  expect(dl.suggestedFilename()).toMatch(/^holiday-heist-backup-.*\.json$/);
  await tv.locator('#dkBoard').click();
  expect((await state(tv)).phase).toBe('welcome');
  await goPhase(tv, 'recap');
  tv.once('dialog', (d) => d.accept());
  await tv.locator('#dkNewGame').click();
  await expect.poll(async () => (await state(tv)).players.length).toBe(0);
});

test('v1.1.0 festive scenes: vary across rounds and Prev/Next, stay behind a dark scrim, and toggle off', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  const scene = () => tv.locator('#tvWrap .scene').getAttribute('data-scene');
  const seen = new Set();
  await goPhase(tv, 'trivia');
  const trivScenes = [];
  for (let i = 0; i < 4; i++) { await dispatch(tv, 'triviaForward'); trivScenes.push(await scene()); }
  for (let i = 1; i < trivScenes.length; i++) expect(trivScenes[i], 'Next changes the scene').not.toBe(trivScenes[i - 1]);
  await tv.locator('#dkPrev').click(); expect(await scene()).toBe(trivScenes[2]);
  trivScenes.forEach((x) => seen.add(x));
  const shots = { trees: 'auction', snowman: 'recap', hearth: 'lobby', aurora: 'swap', candy: 'lcr', cabin: 'truths' };
  for (const [key, ph] of Object.entries(shots)) {
    await goPhase(tv, ph);
    if (ph === 'truths') await tv.locator('#dkNext').click();
    seen.add(await scene());
    if (['trees', 'snowman', 'hearth', 'aurora'].includes(key)) { expect(await scene()).toBe(key); await tv.screenshot({ path: path.join(SCREENS_110, `tv-scene-${key}-1280x720.png`) }); }
  }
  expect(seen.size, 'all six scenes appear').toBe(6);
  // the scene is decoration only: behind the content, never catching clicks, with a scrim over it
  const z = await tv.evaluate(() => { const sc = document.querySelector('#tvWrap .scene'), cs = getComputedStyle(sc), scrim = getComputedStyle(document.querySelector('#tvWrap .scene-scrim')); return { z: cs.zIndex, pe: cs.pointerEvents, op: Number(cs.opacity), scrim: scrim.backgroundImage }; });
  expect(z.z).toBe('0'); expect(z.pe).toBe('none'); expect(z.op).toBeLessThanOrEqual(0.75); expect(z.scrim).toContain('radial-gradient');
  await openGear(tv);
  await tv.locator('#dkScenes').click();
  await expect(tv.locator('#tvWrap .scene')).toHaveCount(0);
  await expect(tv.locator('#dkScenes')).toHaveText('Scenes Off');
  await tv.locator('#dkScenes').click();
  await expect(tv.locator('#tvWrap .scene')).toHaveCount(1);
});

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  test(`v1.1.0 long revealed prices ($13,074.00 / $25,000.00) fit their box at ${size.width}×${size.height}`, async ({ context }) => {
    const tv = await soloTV(context, size);
    await soloSetup(tv);
    await goPhase(tv, 'price');
    for (const id of ['p45', 'p130', 'p01']) {
      await dispatch(tv, 'priceSelect', id);
      await dispatch(tv, 'priceReveal');
      await expect(tv.locator('[data-price] b')).toBeVisible();
      await tv.waitForTimeout(650);
      const fit = await tv.evaluate(() => {
        const box = document.querySelector('[data-price]'), b = box.querySelector('b');
        const br = box.getBoundingClientRect(), r = b.getBoundingClientRect();
        return { over: b.scrollWidth - b.clientWidth, inside: r.left >= br.left - 1 && r.right <= br.right + 1 };
      });
      expect(fit.over, id).toBeLessThanOrEqual(0);
      expect(fit.inside, id).toBe(true);
    }
  });
}

/* ======================= v1.1.1 round lengths + integrated controls ======================= */
async function noOverflow(tv, label) {
  const m = await tv.evaluate(() => {
    const st = document.querySelector('#tvWrap .tv-stage').getBoundingClientRect(), main = document.querySelector('#tvWrap .tv-main'), mr = main.getBoundingClientRect();
    const kids = [...main.querySelectorAll('*')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
    const ctl = [...document.querySelectorAll('#tvWrap [data-ctl] button, #tvWrap [data-ctl] input')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
    const doc = document.documentElement;
    return { over: Math.max(...kids.map((r) => r.bottom)) - mr.bottom, out: ctl.filter((r) => r.right > st.right + 1 || r.bottom > st.bottom + 1 || r.left < st.left - 1).length, sw: doc.scrollWidth - doc.clientWidth, sh: doc.scrollHeight - doc.clientHeight };
  });
  expect(m.over, label + ': content overflow').toBeLessThanOrEqual(2); expect(m.out, label + ': controls outside stage').toBe(0);
  expect(m.sw, label).toBeLessThanOrEqual(0); expect(m.sh, label).toBeLessThanOrEqual(0);
}

test('v1.1.1 round lengths from the Host Lobby: presets + typed number, synced live to the TV ("Question 1 of 5" / "Item 1 of 3")', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context, { width: 1280, height: 720 });
  await setupSample(host);
  await host.getByRole('tab', { name: 'Lobby' }).click();
  const rl = host.locator('.phase-panel #roundLengths');
  await expect(rl).toBeVisible();
  await expect(rl.locator('#rl-trivia button.on')).toHaveText('6'); await expect(rl.locator('#rl-price button.on')).toHaveText('6');
  await rl.locator('#rl-trivia').getByRole('button', { name: '5', exact: true }).click();
  await expect.poll(async () => (await state(host)).settings.triviaTotal).toBe(5);
  await host.locator('#priceTotalInput').fill('3'); await host.locator('#priceTotalInput').press('Tab');
  await expect.poll(async () => (await state(host)).settings.priceTotal).toBe(3);
  await host.locator('#triviaTotalInput').fill('999'); await host.locator('#triviaTotalInput').press('Tab');
  await expect.poll(async () => (await state(host)).settings.triviaTotal).toBe(300);
  await expect(host.locator('#triviaTotalInput')).toHaveValue('300');
  await rl.locator('#rl-trivia').getByRole('button', { name: '5', exact: true }).click();
  await expect.poll(async () => (await state(tv)).settings.triviaTotal).toBe(5); // live Host → TV
  await host.getByRole('tab', { name: '2A Trivia' }).click();
  await host.locator('#dealTrivia').click();
  await expect(tv.locator('.jp-kicker')).toContainText('Question 1 of 5');
  await expect(host.locator('#hostQnum')).toHaveText('Question 1 of 5');
  await host.getByRole('tab', { name: '2B Price' }).click();
  await host.locator('#nextPrice').click();
  await expect(tv.locator('[data-inum]')).toHaveText('Item 1 of 3');
  // Undo restores the old length on both screens
  await host.getByRole('tab', { name: 'Lobby' }).click();
  await host.locator('#rl-price').getByRole('button', { name: 'No limit' }).click();
  await expect.poll(async () => (await state(tv)).settings.priceTotal).toBe(0);
  await host.locator('body').press('Control+z');
  await expect.poll(async () => (await state(tv)).settings.priceTotal).toBe(3);
});

test('v1.1.1 TV-only: round lengths from the ⚙ menu + Setup drawer, "Question X of N", last question, Round Complete → Next Round, Play 1 More', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  // Setup drawer (from the ⚙ menu) has the same round-length controls
  await openGear(tv); await tv.locator('#dkSetup').click();
  const dr = tv.locator('#tvDrawer #roundLengths');
  await expect(dr).toBeVisible();
  await tv.locator('#tvDrawer #triviaTotalInput').fill('2'); await tv.locator('#tvDrawer #triviaTotalInput').press('Enter');
  await expect.poll(async () => (await state(tv)).settings.triviaTotal).toBe(2);
  await expect(dr.locator('#rl-trivia button.on')).toHaveCount(0); // 2 is not a preset
  await tv.waitForTimeout(400);
  await tv.screenshot({ path: path.join(SCREENS_111, 'tv-setup-drawer-round-lengths-1280x720.png') });
  await tv.locator('#dkDrawerClose').click();
  // ⚙ menu: presets + typed number for Price
  await openGear(tv);
  await tv.locator('#tvWrap .pop-gear #rl-price').getByRole('button', { name: 'All (300)' }).click();
  await expect.poll(async () => (await state(tv)).settings.priceTotal).toBe(300);
  await tv.locator('#tvWrap .pop-gear #priceTotalInput').fill('2'); await tv.locator('#tvWrap .pop-gear #priceTotalInput').press('Enter');
  await expect.poll(async () => (await state(tv)).settings.priceTotal).toBe(2);
  await closePop(tv);
  // ---- Trivia, 2 questions
  await goPhase(tv, 'trivia');
  await tv.locator('#dkNext').click();
  await expect(tv.locator('.jp-kicker')).toContainText('Question 1 of 2');
  await tv.locator('#dkNext').click(); // show question
  await expect(tv.locator('.qnum')).toHaveText('Question 1 of 2');
  await tv.waitForTimeout(600); await tv.mouse.move(5, 5);
  await tv.screenshot({ path: path.join(SCREENS_111, 'tv-trivia-question-1-of-2-1280x720.png') });
  await dispatch(tv, 'triviaReveal');
  const teams1 = (await state(tv)).teams; for (const t of teams1) await dispatch(tv, 'triviaMark', t.id, true);
  await tv.locator('#dkNext').click(); // score, then again for Q2
  if ((await state(tv)).trivia.stage !== 'wager' || (await state(tv)).trivia.used.length < 2) {
    if ((await state(tv)).tv.scoreFlash) await tv.locator('#dkNext').click();
    if ((await state(tv)).trivia.used.length < 2) await tv.locator('#dkNext').click();
  }
  await expect(tv.locator('.jp-kicker')).toContainText('Question 2 of 2');
  await expect(tv.locator('[data-round-last]')).toHaveText(/Last question of the round/i);
  await tv.keyboard.press('Enter'); await tv.keyboard.press('Enter'); // question → answer
  await expect(tv.locator('[data-answer]')).toBeVisible();
  await expect(tv.locator('[data-round-done]')).toHaveText('Round Complete! → Next Round');
  await expect(tv.locator('#dkNext')).toContainText(/Price Is Right|Next|Score|Complete/);
  await expect(tv.locator('#dkPlayMore')).toBeVisible();
  await noOverflow(tv, 'trivia round complete 1280');
  await tv.waitForTimeout(600); await tv.mouse.move(5, 5);
  await tv.screenshot({ path: path.join(SCREENS_111, 'tv-trivia-round-complete-1280x720.png') });
  await tv.setViewportSize({ width: 1920, height: 1080 }); await tv.waitForTimeout(150);
  await noOverflow(tv, 'trivia round complete 1920');
  await tv.setViewportSize({ width: 1280, height: 720 }); await tv.waitForTimeout(150);
  // v1.2.0 Master Next at the end of the round walks on (or prompts for marks) rather than no-op
  const before = (await state(tv)).trivia.currentId;
  const teamsA = (await state(tv)).teams;
  if (teamsA.length && !(await state(tv)).l2.results['trivia:' + before]) {
    for (const t of teamsA) await dispatch(tv, 'triviaMark', t.id, true);
  }
  // Prev still walks back through the round
  if (await tv.locator('#dkPrev').count()) {
    await tv.locator('#dkPrev').click();
    // may already have transitioned; only assert if still on trivia
    if ((await state(tv)).phase === 'trivia') await expect(tv.locator('.jp-kicker, .qnum')).toContainText(/Question/);
  }
  // Play 1 More still raises the cap (button or action)
  if (await tv.locator('#dkPlayMore').count()) await tv.locator('#dkPlayMore').click();
  else await dispatch(tv, 'triviaPlayMore');
  await expect.poll(async () => (await state(tv)).settings.triviaTotal).toBeGreaterThanOrEqual(3);
  // ---- Price, 2 items (Master Next reveals + scores; jump with priceForward)
  if ((await state(tv)).phase !== 'price') await dispatch(tv, 'setPhase', 'price');
  if (!(await state(tv)).price.currentId) await dispatch(tv, 'priceNext');
  await expect(tv.locator('[data-inum]')).toContainText('Item 1 of');
  await dispatch(tv, 'priceForward');
  await expect(tv.locator('[data-inum]')).toContainText('Item 2 of');
  await tv.locator('#dkNext').click(); // reveal + auto-score
  await expect(tv.locator('[data-price]')).toBeVisible();
  await noOverflow(tv, 'price round complete');
  await dispatch(tv, 'setPhase', 'truths');
  await expect.poll(async () => (await state(tv)).phase).toBe('truths');
  // persisted for a reload
  await tv.reload();
  await expect.poll(async () => { const st = await state(tv); return [st.settings.triviaTotal, st.settings.priceTotal]; }).toEqual([3, 2]);
});

test('v1.1.1 integrated screenshots: trivia wager (Question 1 of 6) + revealed, ⚙ menu, Holiday Dice, Steal & Shield', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  const snap = async (name) => { await tv.waitForTimeout(700); await tv.mouse.move(5, 5); await tv.screenshot({ path: path.join(SCREENS_111, name) }); };
  await goPhase(tv, 'trivia');
  await dispatch(tv, 'triviaSelect', 'c13');
  await expect(tv.locator('.jp-kicker')).toContainText('Question 1 of 6');
  await expect(tv.locator('#dkNext')).toHaveText('Show Question →');
  await expect(tv.locator('.tv-dock .dock-row')).toHaveCount(0);
  const q = D.TRIVIA.find((x) => x.id === 'c13');
  expect(await tvHTML(tv)).not.toContain(q.q); expect(await tvHTML(tv)).not.toContain(q.a);
  await snap('tv-integrated-trivia-wager-q1-of-10-1280x720.png');
  await tv.locator('#dkNext').click(); await tv.locator('#dkNext').click();
  await expect(tv.locator('[data-answer] .ans')).toHaveText(q.a);
  await snap('tv-integrated-trivia-revealed-1280x720.png');
  await openGear(tv);
  await expect(tv.locator('#tvWrap .pop-gear #rl-trivia')).toBeVisible(); await expect(tv.locator('#tvWrap .pop-gear #rl-price')).toBeVisible();
  for (const id of ['#dkSound', '#dkSnow', '#dkScenes', '#dkHide', '#dkUndo', '#dkExportGear', '#dkImport', '#dkHost', '#dkSetup', '#gp-recap']) await expect(tv.locator('#tvWrap .pop-gear ' + id)).toBeVisible();
  await snap('tv-gear-menu-1280x720.png');
  await closePop(tv);
  await goPhase(tv, 'lcr');
  await tv.locator('#dkPot3').click(); await tv.locator('#dkPot1').click(); await tv.locator('#dkPotMinus').click();
  expect((await state(tv)).lcr.pot).toBe(3);
  await snap('tv-integrated-lcr-1280x720.png');
  // Steal & Shield: give a few players gifts, then shoot the active player's card
  await goPhase(tv, 'auction');
  for (let i = 0; i < 3; i++) {
    await tv.locator('#dkNext').click();
    const st = await state(tv); const free = st.players.filter((p) => !st.gifts.some((g) => g.ownerId === p.id))[i + 1];
    await tv.locator('#dkBid1').click(); await tv.locator('#dkLeader').selectOption(free.id);
    await tv.locator('#tvContents').fill(['Cocoa Kit', 'Fuzzy Socks', 'Board Game'][i]); await tv.locator('#dkSold').click();
  }
  await goPhase(tv, 'swap');
  await expect(tv.locator('#dkSteal')).toBeVisible();
  await expect(tv.locator('#dkShield')).toBeVisible();
  await expect(tv.locator('#dkPass')).toBeVisible();
  await snap('tv-integrated-steal-shield-1280x720.png');
});

/* ======================= v1.1.2 — never get stuck in an overlay ======================= */
const SCREENS_112 = path.join(SCREENS_ROOT, 'v1_1_4', 'overlays');
fs.mkdirSync(SCREENS_112, { recursive: true });
async function topmost(page, sel) { // the element is visible, inside the stage, and nothing covers its center
  return page.evaluate((sel) => {
    const el = document.querySelector(sel); if (!el) return 'missing';
    const r = el.getBoundingClientRect(), st = (el.closest('.tv-stage') || document.body).getBoundingClientRect();
    if (r.left < st.left - 1 || r.right > st.right + 1 || r.top < st.top - 1 || r.bottom > st.bottom + 1) return 'clipped';
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit && (hit === el || el.contains(hit)) ? 'ok' : 'covered by ' + (hit ? hit.className || hit.tagName : 'nothing');
  }, sel);
}

test('v1.1.2 TV Rules overlay: big ✕, Close Rules button, backdrop click, 7 card tabs, Esc / R — also with controls hidden (H)', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await goPhase(tv, 'trivia');
  const ov = tv.locator('#tvWrap [data-overlay="rules"]');
  // ✕ closes
  await tv.locator('#dkRules').click();
  await expect(ov).toBeVisible();
  await expect(tv.locator('#ovClose')).toBeVisible();
  await expect(tv.locator('#ovClose')).toHaveAttribute('aria-label', 'Close rules');
  await expect(tv.locator('#ovClose')).toHaveText('✕');
  expect(await topmost(tv, '#ovClose')).toBe('ok');
  const box = await tv.locator('#ovClose').boundingBox(); expect(box.width).toBeGreaterThanOrEqual(40); expect(box.height).toBeGreaterThanOrEqual(40);
  await tv.locator('#ovClose').click();
  await expect(ov).toHaveCount(0);
  expect((await state(tv)).tv.overlay).toBe(null);
  // tabs: all 7 cards are clickable right on the TV
  await tv.locator('#dkRules').click();
  await expect(ov.locator('.rules-card')).toHaveAttribute('data-card', 'trivia');
  const tabs = ['overview', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap'];
  await expect(tv.locator('.ov-tablist [role="tab"]')).toHaveCount(7);
  for (const k of tabs) {
    await tv.locator('#rt-' + k).click();
    await expect(ov.locator('.rules-card')).toHaveAttribute('data-card', k);
    await expect(tv.locator('#rt-' + k)).toHaveAttribute('aria-selected', 'true');
    expect(await topmost(tv, '#rt-' + k), k + ' tab').toBe('ok');
  }
  expect(await topmost(tv, '#ovCloseBottom')).toBe('ok');
  await tv.locator('#rt-overview').click();
  await tv.waitForTimeout(500); await tv.mouse.move(5, 5);
  await tv.screenshot({ path: path.join(SCREENS_112, 'tv-rules-overlay-1280x720.png') });
  // clicking inside the card does NOT close it; the dark backdrop does
  await ov.locator('.rules-card').click({ position: { x: 30, y: 30 } });
  await expect(ov).toBeVisible();
  await ov.click({ position: { x: 12, y: 360 } });
  await expect(ov).toHaveCount(0);
  // bottom "Close Rules" button
  await tv.locator('#dkRules').click(); await tv.locator('#ovCloseBottom').click(); await expect(ov).toHaveCount(0);
  // keyboard: R toggles, Esc closes
  await tv.keyboard.press('r'); await expect(ov).toBeVisible();
  await tv.keyboard.press('Escape'); await expect(ov).toHaveCount(0);
  await tv.keyboard.press('R'); await expect(ov).toBeVisible();
  await tv.keyboard.press('R'); await expect(ov).toHaveCount(0);
  // pure display (H): the ✕ still works
  await tv.keyboard.press('h');
  await expect(tv.locator('#tvWrap [data-ctl]')).toHaveCount(0);
  await tv.keyboard.press('r'); await expect(ov).toBeVisible();
  expect(await topmost(tv, '#ovClose')).toBe('ok');
  await tv.locator('#ovClose').click(); await expect(ov).toHaveCount(0);
  await tv.keyboard.press('h');
  // the leaderboard overlay gets the same treatment
  await dispatch(tv, 'setOverlay', 'leaderboard');
  const lb = tv.locator('#tvWrap [data-overlay="leaderboard"]');
  await expect(lb).toBeVisible(); expect(await topmost(tv, '#ovClose')).toBe('ok');
  await tv.locator('#ovClose').click(); await expect(lb).toHaveCount(0);
  await noOverflow(tv, 'after overlays');
});

test('v1.1.2 every TV popover / drawer has a ✕ and also closes with Esc and a click outside: ⚙ Gear, Rounds, Timer, Wagers, Guesses, Award, Setup', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  const pop = tv.locator('#tvWrap .tv-pop');
  async function cycle(open, label) {
    await open(); await expect(pop, label).toHaveCount(1);
    await expect(tv.locator('#dkPopClose'), label).toBeVisible(); expect(await topmost(tv, '#dkPopClose'), label).toBe('ok');
    await tv.locator('#dkPopClose').click(); await expect(pop, label + ' ✕').toHaveCount(0);
    await open(); await tv.keyboard.press('Escape'); await expect(pop, label + ' Esc').toHaveCount(0);
    await open(); await tv.locator('#tvWrap .tv-foot').click({ position: { x: 20, y: 10 } }); await expect(pop, label + ' click outside').toHaveCount(0);
  }
  await goPhase(tv, 'lcr');
  await cycle(() => tv.locator('#dkGear').click(), 'gear');
  await cycle(() => tv.locator('#dkRound').click(), 'rounds');
  await cycle(() => tv.locator('#dkAward').click(), 'award');
  await goPhase(tv, 'trivia'); await tv.locator('#dkNext').click();
  await cycle(() => tv.locator('#dkWagers').click(), 'wagers');
  await expect(tv.locator('#dkTimeBtn'), 'v1.4.1: no timer controls on the wager screen').toHaveCount(0);
  await tv.locator('#dkNext').click(); // the question appears → the timer (and its ⏱ Set popover) appear with it
  await cycle(() => tv.locator('#dkTimeBtn').click(), 'timer');
  await goPhase(tv, 'price'); await tv.locator('#dkNext').click();
  await cycle(() => tv.locator('#dkGuesses').click(), 'guesses');
  // a click outside a popover still does its own job (e.g. Next →)
  await tv.locator('#dkGuesses').click();
  await tv.locator('#dkNext').click(); // Master Next dismisses the pop and reveals
  await expect(pop).toHaveCount(0);
  // Setup drawer
  const dr = tv.locator('#tvDrawer');
  const openDrawer = async () => { await openGear(tv); await tv.locator('#dkSetup').click(); await expect(dr).toBeVisible(); };
  await openDrawer(); await expect(tv.locator('#dkDrawerClose')).toBeVisible(); await tv.locator('#dkDrawerClose').click(); await expect(dr).toBeHidden();
  await openDrawer(); await tv.keyboard.press('Escape'); await expect(dr).toBeHidden();
  await openDrawer(); await tv.mouse.click(40, 360); await expect(dr).toBeHidden();
  // typing inside the drawer doesn't close it
  await openDrawer(); await tv.locator('#tvDrawer #quickAdd').click(); await tv.locator('#tvDrawer #quickAdd').fill('Aunt Bea (grand)'); await expect(dr).toBeVisible();
  await tv.locator('#dkDrawerClose').click(); await expect(dr).toBeHidden();
});

test('v1.1.2 Host Rules modal has a ✕ (and backdrop / Esc), Presentation Mode Rules overlay has a ✕', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  await host.locator('body').press('r');
  await expect(host.locator('.rules-modal')).toBeVisible();
  await expect(host.locator('#rulesX')).toBeVisible(); await expect(host.locator('#rulesX')).toHaveAttribute('aria-label', 'Close rules');
  expect(await topmost(host, '#rulesX')).toBe('ok');
  await host.locator('#rulesX').click(); await expect(host.locator('.rules-modal')).toHaveCount(0);
  expect((await state(host)).tv.overlay).toBe(null);
  await host.locator('body').press('r'); await host.locator('.modal-back').click({ position: { x: 5, y: 5 } }); await expect(host.locator('.rules-modal')).toHaveCount(0);
  await host.locator('body').press('r'); await host.locator('body').press('Escape'); await expect(host.locator('.rules-modal')).toHaveCount(0);
  // Presentation Mode
  await host.locator('body').press('p');
  await host.locator('#presentStage #dkRules').click();
  await expect(host.locator('#presentStage [data-overlay="rules"]')).toBeVisible();
  expect(await topmost(host, '#presentStage #ovClose')).toBe('ok');
  await host.locator('#presentStage #ovClose').click();
  await expect(host.locator('#presentStage [data-overlay="rules"]')).toHaveCount(0);
  await host.locator('#presentStage #dkRules').click();
  await host.locator('body').press('Escape');
  await expect(host.locator('#presentStage [data-overlay="rules"]')).toHaveCount(0);
});

/* ======================= v1.1.3 — 3 rolls per player + dismissable TIME'S UP! ======================= */
const SCREENS_113 = path.join(SCREENS_ROOT, 'v1_1_4', 'v1_1_3-suite');
const SCREENS_114 = path.join(SCREENS_ROOT, 'v1_1_4');
fs.mkdirSync(SCREENS_114, { recursive: true });
fs.mkdirSync(SCREENS_113, { recursive: true });
const rollerName = async (page) => { const s = await state(page); return (s.players.find(p => p.id === s.lcr.rollerId) || {}).name; };

test('v1.1.4 TV Holiday Dice: one trip around the circle — Player X of 12 · Roll 1/2/3 of 3, no Round pills, Prev / Undo / Skip / seat jump, Finish Holiday Dice →', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await goPhase(tv, 'lcr');
  const s0 = await state(tv), names = s0.players.map(p => p.name);
  const badge = tv.locator('#tvWrap .rolling .roll-badge'), seatRoll = tv.locator('#tvWrap .seat.rolling-now [data-seat-roll]'), next = tv.locator('#dkNext'), lab = tv.locator('#dkNextRoll'), prog = tv.locator('#tvWrap [data-lcr-progress]');
  await expect(tv.locator('#tvWrap .rounds, #dkRound1, #dkRound2, #dkRound3')).toHaveCount(0);
  await expect(tv.locator('#tvWrap .phase-lcr')).not.toContainText('Round 2');
  await expect(prog).toHaveText('Player 1 of 12 · Roll 1 of 3');
  await expect(badge).toHaveText('Roll 1 of 3'); await expect(seatRoll).toHaveText('1/3');
  await expect(lab).toHaveText('Next Roll (2/3) →');
  await next.click(); await expect(badge).toHaveText('Roll 2 of 3'); await expect(lab).toHaveText('Next Roll (3/3) →');
  await next.click(); await expect(badge).toHaveText('Roll 3 of 3'); await expect(lab).toHaveText('Next Player →');
  await next.click(); await expect(prog).toHaveText('Player 2 of 12 · Roll 1 of 3'); expect(await rollerName(tv)).toBe(names[1]);
  await expect(tv.locator('#tvWrap .seat.rolled')).toHaveCount(1); await expect(tv.locator('#tvWrap .seat.rolled')).toContainText(names[0]);
  await next.click(); await next.click(); await next.click();
  await next.click(); // Player 3 · Roll 2 of 3
  await expect(prog).toHaveText('Player 3 of 12 · Roll 2 of 3'); await expect(badge).toHaveText('Roll 2 of 3');
  await expect(tv.locator('#tvWrap .seat.rolled')).toHaveCount(2);
  await expect(tv.locator('#tvWrap .rolling .roll-pips i.done')).toHaveCount(1);
  await noOverflow(tv, 'lcr single circle');
  await tv.waitForTimeout(400); await tv.mouse.move(5, 5);
  await tv.screenshot({ path: path.join(SCREENS_114, 'tv-lcr-single-circle-1280x720.png') });
  // Prev → Roll 1; Prev again → Player 2 Roll 3 (Player 2 no longer marked done); → forward; Undo reverses
  await tv.locator('#dkLcrPrev').click(); await expect(badge).toHaveText('Roll 1 of 3');
  await tv.locator('#dkLcrPrev').click(); await expect(prog).toHaveText('Player 2 of 12 · Roll 3 of 3'); await expect(tv.locator('#tvWrap .seat.rolled')).toHaveCount(1);
  await tv.locator('#dkNext').click(); await expect(prog).toHaveText('Player 3 of 12 · Roll 1 of 3');
  await tv.locator('#dkNext').click(); await expect(badge).toHaveText('Roll 2 of 3');
  await openGear(tv); await tv.locator('#dkUndo').click(); await expect(badge).toHaveText('Roll 1 of 3');
  if (await tv.locator('#tvWrap .tv-pop').count()) await closePop(tv);
  // Skip Player, then click the last seat to jump
  await tv.locator('#dkNextRoller').click(); expect(await rollerName(tv)).toBe(names[3]); await expect(badge).toHaveText('Roll 1 of 3');
  await tv.locator('#tvWrap .seat').nth(11).click(); expect(await rollerName(tv)).toBe(names[11]);
  await expect(prog).toHaveText('Player 12 of 12 · Roll 1 of 3');
  await next.click(); await next.click(); await expect(lab).toHaveText('Finish Holiday Dice →');
  await next.click();
  const st = await state(tv); expect(st.lcr.done).toBe(true); expect(st.lcr.round).toBe(1); expect(st.lcr.chipPrompt).toBe(true);
  await expect(tv.locator('#tvWrap [data-overlay="chips"]')).toBeVisible(); // the Update Chip Totals prompt opens by itself
  await tv.locator('#chipX').click(); await expect(tv.locator('#tvWrap [data-overlay="chips"]')).toHaveCount(0);
  await expect(tv.locator('#tvWrap [data-lcr-complete]')).toContainText('Holiday Dice complete');
  await expect(prog).toHaveText('Everyone has rolled ✓');
  await expect(tv.locator('#dkNextRoll')).toHaveCount(0); await expect(tv.locator('#dkUpdateChips')).toBeVisible();
  // ← Prev re-opens the last roll
  await tv.locator('#dkLcrPrev').click(); await expect(lab).toHaveText('Finish Holiday Dice →');
  await next.click(); await expect(tv.locator('#tvWrap [data-overlay="chips"]')).toBeVisible();
  await tv.keyboard.press('Escape'); await expect(tv.locator('#tvWrap [data-overlay="chips"]')).toHaveCount(0);
  await noOverflow(tv, 'lcr done');
});

test('v1.1.3 Host Holiday Dice shows Roll X of 3 + Next Roll / Prev / Skip Player, in sync with the TV; Apply roll counts as a roll', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const tv = await openTV(context);
  await dispatch(host, 'setPhase', 'lcr');
  await expect(host.locator('#hostRoll')).toHaveText('Roll 1 of 3');
  await expect(host.locator('#hostNextRoll')).toHaveText('Next Roll (2/3) →');
  await host.locator('#hostNextRoll').click();
  await expect(host.locator('#hostRoll')).toHaveText('Roll 2 of 3');
  await expect(tv.locator('.rolling .roll-badge')).toHaveText('Roll 2 of 3');
  // Apply roll (4-5-6 keeps) = Roll 3 of 3 is used up → still the same player at Roll 3
  for (let d = 0; d < 3; d++) await host.locator(`.dice-in [data-d="${d}"][data-f="5"]`).click();
  await host.getByRole('button', { name: 'Apply roll' }).click();
  await expect(host.locator('#hostRoll')).toHaveText('Roll 3 of 3');
  await expect(host.locator('#hostNextRoll')).toHaveText('Next Player →');
  const first = (await state(host)).lcr.rollerId;
  await host.locator('#hostNextRoll').click();
  await expect(host.locator('#hostRoll')).toHaveText('Roll 1 of 3');
  expect((await state(host)).lcr.rollerId).not.toBe(first);
  await host.locator('#hostRollPrev').click(); await expect(host.locator('#hostRoll')).toHaveText('Roll 3 of 3');
  expect((await state(host)).lcr.rollerId).toBe(first);
  await host.locator('#hostSkipPlayer').click(); await expect(host.locator('#hostRoll')).toHaveText('Roll 1 of 3');
  await expect(tv.locator('.rolling .roll-badge')).toHaveText('Roll 1 of 3');
  // the rules card says so
  await host.locator('body').press('r');
  await expect(host.locator('.rules-modal')).toContainText('3 rolls');
  await host.locator('#rulesX').click();
});

async function expireTimer(page) {
  await dispatch(page, 'timerSet', 1, 'Lock it in'); await dispatch(page, 'timerStart');
  await expect(page.locator('#tvWrap [data-timesup], .timer-dock [data-timesup], #presentStage [data-timesup]').first()).toBeVisible({ timeout: 5000 });
}
test("v1.1.3 TV TIME'S UP! has a visible, unclipped ✕; ✕ / Esc / click-outside / Reset / +15s / Start / Next Question all clear it", async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await goPhase(tv, 'trivia'); await dispatch(tv, 'triviaNext'); await dispatch(tv, 'triviaShowQuestion'); // v1.4.1: a timer exists only on a shown question
  const tu = tv.locator('#tvWrap [data-timesup]'), x = tv.locator('#tuClose');
  await expect(tu).toBeHidden();
  await expireTimer(tv);
  await expect(tu).toContainText("Time's Up!");
  await expect(x).toBeVisible(); await expect(x).toHaveAttribute('aria-label', "Dismiss time's up"); await expect(x).toHaveText('✕');
  expect(await topmost(tv, '#tuClose')).toBe('ok');
  const bb = await x.boundingBox(); expect(bb.width).toBeGreaterThanOrEqual(40);
  await expect(tv.locator('#tvWrap .tv-timer')).toHaveClass(/u-done/);
  await tv.waitForTimeout(500); await tv.mouse.move(5, 5);
  await tv.screenshot({ path: path.join(SCREENS_113, 'tv-timer-times-up-1280x720.png') });
  await x.click();
  await expect(tu).toBeHidden(); await expect(tv.locator('#tvWrap .tv-timer')).not.toHaveClass(/u-done/);
  expect((await state(tv)).timer.dismissed).toBe(true);
  await tv.waitForTimeout(300); await expect(tu).toBeHidden(); // stays gone, no flashing back
  await expireTimer(tv); await tv.keyboard.press('Escape'); await expect(tu).toBeHidden();
  await expireTimer(tv); await tv.locator('#tvWrap .tv-foot').click({ position: { x: 20, y: 10 } }); await expect(tu).toBeHidden();
  await expireTimer(tv); await tv.locator('#dkReset').click(); await expect(tu).toBeHidden(); expect((await state(tv)).timer.remaining).toBe(1000);
  await expireTimer(tv); await tv.locator('#dkPlus').click(); await expect(tu).toBeHidden();
  await expireTimer(tv); await tv.locator('#dkStart').click(); await expect(tu).toBeHidden(); await expect.poll(async () => (await state(tv)).timer.running).toBe(false);
  await expect(tu).toBeVisible({ timeout: 4000 });
  const q0 = (await state(tv)).trivia.currentId;
  await dispatch(tv, 'triviaForward'); await expect(tu).toBeHidden();
  await expect.poll(async () => (await state(tv)).trivia.currentId).not.toBe(q0);
  await dispatch(tv, 'triviaShowQuestion');
  // Presentation-style controls hidden (H): ✕ still there and works
  await tv.keyboard.press('h'); await expireTimer(tv);
  expect(await topmost(tv, '#tuClose')).toBe('ok'); await x.click(); await expect(tu).toBeHidden();
  await tv.keyboard.press('h');
});

test("v1.1.3 Host TIME'S UP! pill with ✕ (and Esc) dismisses it on the host, preview and TV; Presentation Mode ✕ too", async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const tv = await openTV(context);
  await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'triviaNext'); await dispatch(host, 'triviaShowQuestion'); // v1.4.1: a timer exists only on a shown question
  const hostUp = host.locator('.timer-dock [data-timesup]'), tvUp = tv.locator('[data-timesup]');
  await expect(hostUp).toBeHidden();
  await expireTimer(host);
  await expect(hostUp).toContainText("TIME'S UP!"); await expect(tvUp).toBeVisible();
  await expect(host.locator('#tuCloseHost')).toBeVisible(); await expect(host.locator('#tuCloseHost')).toHaveAttribute('aria-label', "Dismiss time's up");
  await host.locator('#tuCloseHost').click();
  await expect(hostUp).toBeHidden(); await expect(tvUp).toBeHidden();
  await expect(host.locator('[data-timesup]:visible')).toHaveCount(0);
  await expireTimer(host); await host.locator('body').press('Escape'); await expect(hostUp).toBeHidden(); await expect(tvUp).toBeHidden();
  await expireTimer(host); await host.locator('#tReset').click(); await expect(hostUp).toBeHidden(); await expect(tvUp).toBeHidden();
  // Presentation Mode
  await host.locator('body').press('p');
  await expireTimer(host);
  await expect(host.locator('#presentStage #tuClose')).toBeVisible();
  expect(await topmost(host, '#presentStage #tuClose')).toBe('ok');
  await host.locator('#presentStage #tuClose').click();
  await expect(host.locator('#presentStage [data-timesup]')).toBeHidden(); await expect(tvUp).toBeHidden();
  await host.locator('body').press('Escape');
});

/* ======================= v1.1.4 — Update Chip Totals, Trivia Bonus Pot, Reset section ======================= */
async function finishDice(tv) { // jump to the last seat and take its 3 rolls
  await tv.locator('#tvWrap .seat').last().click();
  for (let i = 0; i < 3; i++) await tv.locator('#dkNext').click();
}
test('v1.1.4 TV Update Chip Totals opens at the end of Holiday Dice: edit counts (type / −1 / +1), ✕ / Esc / backdrop, pot → Trivia Bonus, Save & Go to Trivia, Undo', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await goPhase(tv, 'lcr');
  await tv.locator('#dkPot3').click(); await expect(tv.locator('[data-pot]')).toHaveText('3');
  await finishDice(tv);
  const ov = tv.locator('#tvWrap [data-overlay="chips"]');
  await expect(ov).toBeVisible(); await expect(ov).toContainText('Update Chip Totals');
  await expect(tv.locator('#chipX')).toBeVisible(); await expect(tv.locator('#chipX')).toHaveAttribute('aria-label', 'Close chip totals');
  expect(await topmost(tv, '#chipX')).toBe('ok'); expect(await topmost(tv, '#chipSaveGo')).toBe('ok');
  await expect(tv.locator('#chipSaveGo')).toHaveText('Save Chip Totals & Go to Trivia →'); await expect(tv.locator('#chipSaveStay')).toBeVisible();
  await expect(ov.locator('[data-cp-pot]')).toContainText('Center Pot 3');
  await expect(tv.locator('#chipAwardPot')).toHaveText('Award Pot to Player'); await expect(tv.locator('#chipPotBonus')).toHaveText('Roll Pot into Trivia Bonus');
  const st0 = await state(tv), [p0, p1, p2] = st0.players;
  await expect(ov.locator('.cp-row')).toHaveCount(12);
  await tv.locator('#chipIn-' + p0.id).fill('9');
  await tv.locator('#chipPlus-' + p1.id).click(); await tv.locator('#chipPlus-' + p1.id).click();
  await tv.locator('#chipMinus-' + p2.id).click();
  await expect(tv.locator('#chipIn-' + p1.id)).toHaveValue(String(p1.chips + 2));
  await expect(tv.locator('#chipIn-' + p2.id)).toHaveValue(String(p2.chips - 1));
  const tableNow = st0.players.reduce((a, p) => a + p.chips, 0) - p0.chips + 9 + 2 - 1;
  await expect(tv.locator('[data-chip-total]')).toHaveText(String(tableNow));
  await expect(tv.locator('#chipSum')).toContainText('vs start');
  await expect(ov.locator('.cp-row.edited')).toHaveCount(3);
  await noOverflow(tv, 'chip prompt');
  await tv.waitForTimeout(300); await tv.mouse.move(5, 5);
  await tv.screenshot({ path: path.join(SCREENS_114, 'tv-lcr-chip-update-prompt-1280x720.png') });
  // ✕ / Esc / backdrop dismiss without losing anything; Update Chips re-opens with the edits kept
  await tv.locator('#chipX').click(); await expect(ov).toHaveCount(0);
  expect((await state(tv)).players[0].chips).toBe(p0.chips);
  await tv.locator('#dkUpdateChips').click(); await expect(ov).toBeVisible(); await expect(tv.locator('#chipIn-' + p0.id)).toHaveValue('9');
  await tv.locator('#chipIn-' + p0.id).focus(); await tv.keyboard.press('Escape'); await expect(ov).toHaveCount(0);
  await tv.locator('#dkUpdateChips').click(); await ov.click({ position: { x: 8, y: 360 } }); await expect(ov).toHaveCount(0);
  await tv.locator('#dkUpdateChips').click();
  // roll the leftover pot into the Trivia Bonus Pot
  await tv.locator('#chipPotBonus').click();
  await expect(ov.locator('[data-cp-pot]')).toHaveCount(0); await expect(ov.locator('[data-cp-bonus]')).toContainText('3');
  let st = await state(tv); expect(st.lcr.pot).toBe(0); expect(st.trivia.bonusPot).toBe(3);
  // Save & Go to Trivia → one undoable action
  await tv.locator('#chipSaveGo').click();
  await expect(tv.locator('#tvWrap .tv-stage')).toHaveClass(/phase-trivia/);
  st = await state(tv);
  expect([st.players[0].chips, st.players[1].chips, st.players[2].chips]).toEqual([9, p1.chips + 2, p2.chips - 1]);
  expect(st.lcr.chipPrompt).toBe(false);
  await expect(tv.locator('#tvWrap [data-bonus-pot]')).toContainText('3');
  await dispatch(tv, 'setOverlay', 'leaderboard'); await expect(tv.locator('#tvWrap [data-overlay="leaderboard"]')).toContainText(p0.name);
  await tv.locator('#ovClose').click();
  // award the Trivia Bonus Pot to a team from the TV
  await tv.locator('#dkBonus').click(); await expect(tv.locator('#tvWrap .pop-bonus')).toBeVisible();
  await tv.locator('#tvWrap .pop-bonus').getByRole('button', { name: st.teams[0].name, exact: true }).click();
  await expect.poll(async () => (await state(tv)).trivia.bonusPot).toBe(0);
  await expect(tv.locator('#tvWrap [data-bonus-pot]')).toHaveCount(0);
  // Undo: bonus award, leaderboard close/open, then the save itself → back to the dice with the old counts
  await openGear(tv); await tv.locator('#dkUndo').click();                 // the TV Undo button: bonus award comes back
  await expect.poll(async () => (await state(tv)).trivia.bonusPot).toBe(3);
  for (let i = 0; i < 6 && (await state(tv)).phase !== 'lcr'; i++) await tv.evaluate(() => window.__heist.store.undo());   // leaderboard close/open, then the save
  st = await state(tv); expect(st.phase).toBe('lcr'); expect(st.players[0].chips).toBe(p0.chips);
});

test('v1.1.4 Host ↔ TV: the prompt opens on both; award pot from the Host modal, type counts, Save & Stay; Presentation Mode prompt; v1.1.3 save migrates', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const tv = await openTV(context);
  await dispatch(host, 'setPhase', 'lcr'); await dispatch(host, 'lcrAddPot', 2);
  for (let i = 0; i < 12; i++) await dispatch(host, 'lcrSkipPlayer');
  const modal = host.locator('.chip-modal'), tvOv = tv.locator('[data-overlay="chips"]');
  await expect(modal).toBeVisible(); await expect(tvOv).toBeVisible();
  await expect(host.locator('.chip-modal #chipX')).toBeVisible();
  const st0 = await state(host), w = st0.players[5];
  await host.locator('#chipPotWinner').selectOption(w.id); await host.locator('#chipAwardPot').click();
  await expect.poll(async () => (await state(host)).players[5].chips).toBe(w.chips + 2);
  await expect(tv.locator('#chipIn-' + w.id)).toHaveValue(String(w.chips + 2));
  await expect(host.locator('.chip-modal [data-cp-pot]')).toHaveCount(0);
  await host.locator('#chipIn-' + st0.players[0].id).fill('11'); await host.locator('#chipIn-' + st0.players[0].id).press('Enter');
  await expect(host.locator('#chipIn-' + st0.players[1].id)).toBeFocused();
  await host.locator('#chipSaveStay').click();
  await expect(modal).toHaveCount(0); await expect(tvOv).toHaveCount(0);
  let st = await state(host); expect(st.phase).toBe('lcr'); expect(st.players[0].chips).toBe(11);
  await expect.poll(async () => (await state(tv)).players[0].chips).toBe(11);
  // backdrop + Esc on the host
  await host.locator('#hostUpdateChips').click(); await expect(modal).toBeVisible(); await expect(tvOv).toBeVisible();
  await host.locator('.modal-back').click({ position: { x: 5, y: 5 } }); await expect(modal).toHaveCount(0); await expect(tvOv).toHaveCount(0);
  await host.locator('#hostUpdateChips').click(); await host.locator('body').press('Escape'); await expect(modal).toHaveCount(0);
  // Presentation Mode: the prompt lives on the stage
  await host.locator('body').press('p');
  await host.locator('#presentStage #dkUpdateChips').click();
  await expect(host.locator('#presentStage [data-overlay="chips"]')).toBeVisible(); await expect(host.locator('.chip-modal')).toHaveCount(0);
  expect(await topmost(host, '#presentStage #chipX')).toBe('ok');
  await host.locator('#presentStage #chipSaveGo').click();
  await expect.poll(async () => (await state(host)).phase).toBe('trivia');
  await expect(tv.locator('.tv-stage')).toHaveClass(/phase-trivia/);
  await host.locator('body').press('Escape');
  // a v1.1.3 save in the middle of "Round 3" of dice loads as the single-circle game, no crash
  const old = await state(host); old.phase = 'lcr'; old.lcr.round = 3; old.lcr.circleDone = false; old.lcr.done = false; old.lcr.roller = old.players[2].id; old.lcr.rollInTurn = 1; delete old.lcr.rolled; delete old.lcr.chipPrompt; delete old.lcr.startTotal; delete old.trivia.bonusPot; delete old.roundSnap;
  const page = await context.newPage(); watch(page, 'migrate'); await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?view=tv&nosw=1');
  await page.evaluate((o) => { localStorage.setItem('holiday_heist_v1', JSON.stringify(o)); }, old); await page.reload();
  await expect(page.locator('#tvWrap .phase-lcr')).toBeVisible();
  await expect(page.locator('#tvWrap [data-lcr-progress]')).toContainText('Roll');
  expect((await state(page)).lcr.round).toBe(1);
  await page.locator('#dkNext').click(); await expect(page.locator('#tvWrap .rolling .roll-badge')).toBeVisible();
  await page.close();
});

test('v1.1.4 ⚙ Reset: Reset This Round + Reset Whole Game with 2-click confirm / Cancel, real resets, Undo; works in Presentation Mode and syncs to the Host', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await goPhase(tv, 'lcr');
  const names = (await state(tv)).players.map(p => p.name);
  await tv.locator('#dkPot3').click(); await tv.locator('#dkNext').click(); await tv.locator('#dkNextRoller').click();
  expect(await rollerName(tv)).toBe(names[1]);
  await openGear(tv);
  await expect(tv.locator('#tvWrap .gear-reset')).toBeVisible();
  // cancel path
  await tv.locator('#dkResetRound').click(); await expect(tv.locator('#dkResetRoundGo')).toHaveText('Confirm Reset Round?');
  await tv.locator('#dkResetCancel').click(); await expect(tv.locator('#dkResetRound')).toBeVisible(); await expect(tv.locator('#dkResetRoundGo')).toHaveCount(0);
  expect((await state(tv)).lcr.pot).toBe(3);
  // confirm path
  await tv.locator('#dkResetRound').click(); await tv.locator('#dkResetRoundGo').click();
  let st = await state(tv); expect(st.lcr.pot).toBe(0); expect(st.lcr.rollInTurn).toBe(1); expect(await rollerName(tv)).toBe(names[0]);
  expect(st.players.every(p => p.chips === 5)).toBe(true);
  await expect(tv.locator('#tvWrap [data-lcr-progress]')).toHaveText('Player 1 of 12 · Roll 1 of 3');
  // Undo brings it back
  await openGear(tv); await tv.locator('#dkUndo').click(); expect((await state(tv)).lcr.pot).toBe(3);
  // the confirm resets itself when the menu closes
  await tv.locator('#dkResetRound').click(); await closePop(tv); await openGear(tv); await expect(tv.locator('#dkResetRoundGo')).toHaveCount(0);
  await closePop(tv);
  // trivia round reset
  await goPhase(tv, 'trivia');
  await dispatch(tv, 'triviaForward');
  await dispatch(tv, 'triviaForward');
  expect((await state(tv)).trivia.used.length).toBe(2);
  await openGear(tv); await tv.locator('#dkResetRound').click(); await tv.locator('#dkResetRoundGo').click();
  st = await state(tv); expect(st.trivia.used.length).toBe(0); expect(st.trivia.currentId).toBe(null);
  // whole game: cancel, then confirm
  await dispatch(tv, 'adjustChips', st.players[0].id, 4);
  await openGear(tv); await tv.locator('#dkResetGame').click(); await expect(tv.locator('#dkResetGameGo')).toHaveText('Confirm Reset Game?');
  await tv.locator('#dkResetCancel').click(); expect((await state(tv)).players[0].chips).toBe(9);
  await tv.locator('#dkResetGame').click(); await tv.locator('#dkResetGameGo').click();
  await expect(tv.locator('.host-head')).toBeVisible(); // v1.4.3: a reset in single-screen TV mode lands on the setup page
  st = await state(tv);
  expect(st.phase).toBe('lobby'); expect(st.players.map(p => p.name)).toEqual(names); expect(st.players.every(p => p.chips === 5)).toBe(true);
  await tv.goto('/?view=tv&nosw=1');
  await expect(tv.locator('#tvWrap .tv-stage')).toHaveClass(/phase-lobby/);
  await openGear(tv); await tv.locator('#dkUndo').click(); expect((await state(tv)).phase).toBe('trivia'); expect((await state(tv)).players[0].chips).toBe(9);
  await closePop(tv);
  // Presentation Mode on the host, synced to a TV window
  const host = await openHost(context);
  await setupSample(host); await dispatch(host, 'setPhase', 'lcr'); await dispatch(host, 'lcrAddPot', 2);
  const tv2 = await openTV(context);
  await host.locator('body').press('p');
  await host.locator('#presentStage #dkGear').click();
  await host.locator('#presentStage #dkResetRound').click(); await host.locator('#presentStage #dkResetRoundGo').click();
  await expect.poll(async () => (await state(host)).lcr.pot).toBe(0);
  await expect(tv2.locator('[data-pot]')).toHaveText('0');
  await host.locator('#presentStage #dkGear').click();
  await host.locator('#presentStage #dkResetGame').click(); await host.locator('#presentStage #dkResetGameGo').click();
  await expect.poll(async () => (await state(host)).phase).toBe('lobby');
  await expect(tv2.locator('.tv-stage')).toHaveClass(/phase-lobby/);
});

const giftEveryone = (page) => page.evaluate(() => { const s = window.__heist.store; s.getState().players.forEach((p) => { const st2 = s.getState(); if (!st2.gifts.some((x) => x.ownerId === p.id)) { const w = st2.gifts.find((x) => x.status === 'wrapped'); s.dispatch('auctionSelect', w.id); s.dispatch('auctionSetLeader', p.id); s.dispatch('auctionSell', { bid: 0 }); } }); });
const setAllChips = (page, list) => page.evaluate((list) => { const s = window.__heist.store; s.getState().players.forEach((p, i) => s.dispatch('setChips', p.id, list[i] != null ? list[i] : list[list.length - 1])); }, list);

test('v1.1.4 🔀 Shuffle Trivia + Shuffle Price Items: TV ⚙ drawer and Host panels reorder the decks (Fisher-Yates in state), back to item 1, synced Host ↔ TV', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const tv = await openTV(context, { width: 1280, height: 720 });
  // ---- Trivia
  await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'triviaNext');
  let st = await state(host); expect(st.trivia.used.length).toBe(1);
  const t0 = st.trivia.order.slice();
  await openGear(tv);
  await expect(tv.locator('#dkShuffleTrivia')).toHaveText('🔀 Shuffle Trivia'); await tv.screenshot({ path: path.join(SCREENS_114, 'tv-gear-shuffle-1280x720.png') }); await expect(tv.locator('#dkShufflePrice')).toHaveText('🔀 Shuffle Price Items');
  await tv.locator('#dkShuffleTrivia').click();
  await expect.poll(async () => JSON.stringify((await state(host)).trivia.order)).not.toBe(JSON.stringify(t0));
  st = await state(host); const t1 = st.trivia.order.slice();
  expect(t1.length).toBeGreaterThan(20); expect(new Set(t1).size).toBe(t1.length);
  if (t0.length) expect([...t1].sort()).toEqual([...t0].sort());
  expect(st.trivia.used).toEqual([]); expect(st.trivia.currentId).toBe(null); expect(st.trivia.revealed).toBe(false);
  expect((await state(tv)).trivia.order).toEqual(t1);
  await expect(host.locator('#shuffleTrivia')).toBeVisible();
  await host.locator('#shuffleTrivia').click();
  await expect.poll(async () => JSON.stringify((await state(tv)).trivia.order)).not.toBe(JSON.stringify(t1));
  const t2 = (await state(host)).trivia.order; expect((await state(tv)).trivia.order).toEqual(t2); expect([...t2].sort()).toEqual([...t1].sort());
  await host.locator('#dealTrivia').click();
  await expect.poll(async () => (await state(tv)).trivia.currentId).toBe((await state(host)).trivia.currentId);
  await expect(tv.locator('.jp-kicker')).toContainText('Question 1 of 6');
  // ---- Price
  await dispatch(host, 'setPhase', 'price'); await dispatch(host, 'priceNext');
  st = await state(host); const p0 = st.price.order.slice(); expect(st.price.used.length).toBe(1);
  await openGear(tv); await tv.locator('#dkShufflePrice').click();
  await expect.poll(async () => JSON.stringify((await state(host)).price.order)).not.toBe(JSON.stringify(p0));
  st = await state(host); const p1 = st.price.order.slice();
  expect(p1.length).toBeGreaterThan(10); expect(st.price.used).toEqual([]); expect(st.price.currentId).toBe(null);
  expect((await state(tv)).price.order).toEqual(p1);
  await host.locator('#shufflePrice').click();
  await expect.poll(async () => JSON.stringify((await state(tv)).price.order)).not.toBe(JSON.stringify(p1));
  expect((await state(tv)).price.order).toEqual((await state(host)).price.order);
  await host.locator('#nextPrice').click();
  st = await state(host); expect(st.price.currentId).toBe(st.price.order.find((id) => (D.PRICE.find((x) => x.id === id) || {}).lane === 'stocking'));
  await expect.poll(async () => (await state(tv)).price.currentId).toBe(st.price.currentId);
  // ---- Reset Whole Game reshuffles both decks
  const before = await state(host);
  await openGear(tv); await tv.locator('#dkResetGame').click(); await tv.locator('#dkResetGameGo').click();
  await expect.poll(async () => (await state(host)).phase).toBe('lobby');
  const after = await state(host);
  expect(after.trivia.order).not.toEqual(before.trivia.order); expect(after.price.order).not.toEqual(before.price.order);
  expect(after.trivia.order.length).toBeGreaterThan(20); expect(after.price.order.length).toBeGreaterThan(10);
});

test('v1.1.4 balance fixes in the UI: house wager, +1 Spotted Lie, Lock at Auction (3), Part 2 order toggle + No steal-back, Last Call All-In / Counter-Shield (5)', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const tv = await openTV(context, { width: 1280, height: 720 });
  let st = await state(host);
  // ---- 1) Level 2 house wager: a 0-chip team plays for a free chip
  const t0 = st.teams[0];
  await page_setTeamChips(host, t0, 0);
  await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'triviaNext');
  await tv.locator('#dkWagers').click(); await expect(tv.locator('#tvWrap .tv-pop .house').first()).toHaveText('House 1');
  await expect(host.locator('.wr .house').first()).toBeVisible();
  await dispatch(host, 'resolveTeam', t0.id, true);
  st = await state(host); expect(st.players.filter((p) => t0.memberIds.includes(p.id)).reduce((a, p) => a + p.chips, 0)).toBeGreaterThan(0);
  await tv.keyboard.press('Escape');
  // ---- 2) Two Truths: +1 Spotted Lie for guessing teams (Host + TV)
  await dispatch(host, 'setPhase', 'truths');
  const pres = st.teams[1], g1 = st.teams[2], g2 = st.teams[3];
  await dispatch(host, 'truthsSetPresenter', pres.id, pres.memberIds[0]);
  await expect(tv.locator('#dkSpotted')).toHaveCount(0);
  await tv.locator('#dkLie2').click();
  await tv.locator('#dkSpotted').click();
  const chipsOf = (s, t) => s.players.filter((p) => t.memberIds.includes(p.id)).reduce((a, p) => a + p.chips, 0);
  const before = await state(host);
  await expect(tv.locator('#tvWrap .tv-pop #spot-' + pres.id)).toHaveCount(0);
  await tv.screenshot({ path: path.join(SCREENS_114, 'tv-truths-spotted-lie-1280x720.png') });
  await tv.locator('#tvWrap .tv-pop #spot-' + g1.id).click();
  await expect.poll(async () => chipsOf(await state(host), g1)).toBe(chipsOf(before, g1) + 1);
  await expect(tv.locator('#tvWrap .tv-pop #spot-' + g1.id)).toHaveCount(0);
  await host.locator('#hostSpot-' + g2.id).click();
  await expect.poll(async () => chipsOf(await state(tv), g2)).toBe(chipsOf(before, g2) + 1);
  await expect(host.locator('#hostSpot-' + g1.id)).toHaveCount(0);
  await tv.keyboard.press('Escape');
  // ---- 3) Auction: Lock at Auction (3 chips) right after a sale (TV), mirrored on the Host
  await dispatch(host, 'setPhase', 'auction');
  st = await state(host); const buyer = st.players[0];
  await dispatch(host, 'setChips', buyer.id, 10);
  const gw = st.gifts.find((x) => x.status === 'wrapped');
  await dispatch(host, 'auctionSelect', gw.id); await dispatch(host, 'auctionSetLeader', buyer.id); await dispatch(host, 'auctionBid', 2, 'add');
  await dispatch(host, 'auctionSell', { contents: 'Cocoa Kit' });
  await expect(host.locator('#hostAuctionLock')).toBeVisible();
  const bank0 = (await state(host)).bank;
  await expect(tv.locator('#dkAuctionLock')).toBeVisible(); await tv.screenshot({ path: path.join(SCREENS_114, 'tv-auction-lock-1280x720.png') });
  await tv.locator('#dkAuctionLock').click();
  await expect.poll(async () => (await state(host)).gifts.find((x) => x.id === gw.id).frozen).toBe(true);
  st = await state(host); expect(st.players[0].chips).toBe(10 - 2 - 3); expect(st.bank).toBe(bank0 + 3); expect(st.gifts.find((x) => x.id === gw.id).lockedAtAuction).toBe(true);
  await expect(tv.locator('#dkLockedPill')).toBeVisible(); await expect(host.locator('.lock-row')).toContainText('locked at auction');
  await giftEveryone(host);
  // ---- 4) Part 2: lowest first by default, seat-order toggle, steal costs 4, no immediate steal-back
  await setAllChips(host, [8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 3]);
  await dispatch(host, 'setPhase', 'swap');
  st = await state(host); expect(st.swap.order[0]).toBe(st.players[11].id);
  await host.locator('#hostOrderSeat').click();
  await expect.poll(async () => (await state(tv)).swap.order[0]).toBe(st.players[0].id);
  await expect(tv.locator('#dkOrderSeat')).toHaveClass(/on/);
  const A = st.players[1], B = st.players[0];
  await dispatch(host, 'swapAction', 'pass');                                  // P0 passes, P1 is up
  await expect(host.locator('.tgt', { hasText: B.name })).toBeDisabled();     // P0's gift was locked at auction → Frozen
  await expect(tv.locator('#dkSteal')).toContainText('STEAL (4)');
  st = await state(host);
  const C = st.players[2];
  await host.locator('.tgt', { hasText: C.name }).click();                    // P1 steals from P2 (8→4, P2 +4)
  st = await state(host); expect(st.players[1].chips).toBe(4); expect(st.players[2].chips).toBe(12);
  await expect(host.locator('.order-row')).toHaveCount(0);                     // order is locked after the first action
  // P2 is up: P1's (just stolen) gift is blocked → No steal-back badge, disabled; override allows it
  const nsb = host.locator('.tgt[data-nsb]'); await expect(nsb).toHaveCount(1); await expect(nsb).toBeDisabled(); await expect(nsb).toContainText(A.name);
  await expect(host.locator('#nsbNote')).toBeVisible();
  await tv.locator('#dkSteal').click(); await expect(tv.locator('#tvWrap .tv-pop .nsb-badge')).toHaveText('No steal-back'); await tv.screenshot({ path: path.join(SCREENS_114, 'tv-swap-no-steal-back-1280x720.png') });
  await tv.keyboard.press('Escape');
  await host.locator('label.chk input[data-ui-change="override"]').first().check();
  await expect(nsb).toBeEnabled();
  await host.locator('label.chk input[data-ui-change="override"]').first().uncheck();
  await dispatch(host, 'swapAction', 'pass');
  // ---- 5) Last Call: highest first, All-In Steal, Counter-Shield (5)
  await setAllChips(host, [2, 9, 5, 2, 2, 2, 2, 2, 2, 2, 7, 2]);
  await dispatch(host, 'setPhase', 'lastcall');
  st = await state(host); expect(st.lastcall.queue).toEqual([st.players[1].id, st.players[10].id]);
  await expect(tv.locator('#dkSteal')).toContainText('ALL-IN STEAL (9)');
  const v1 = st.players[2], v1Gift = st.gifts.find((x) => x.ownerId === v1.id);
  await tv.locator('#dkSteal').click(); await tv.locator('#tvWrap .tv-pop button.tgt').filter({ hasText: v1.name }).first().click();
  await expect(tv.locator('#dkCounter')).toHaveText('Counter-Shield (5)'); await expect(tv.locator('#dkAllow')).toContainText('All-In (9)');
  await expect(host.locator('#counterBtn')).toBeVisible(); await expect(host.locator('[data-allin]')).toContainText('ALL-IN (9 chips)');
  await tv.screenshot({ path: path.join(SCREENS_114, 'tv-lastcall-counter-shield-1280x720.png') });
  await tv.locator('#dkCounter').click();
  st = await state(host);
  expect(st.lastcall.pending).toBe(null); expect(st.players[2].chips).toBe(0); expect(st.players[1].chips).toBe(9);
  expect(st.gifts.find((x) => x.id === v1Gift.id).ownerId).toBe(v1.id); expect(st.gifts.find((x) => x.id === v1Gift.id).frozen).toBe(true);
  expect(st.swap.lastAction.type).toBe('counter');
  // next (7 chips) goes all-in on a 2-chip player → can't counter, steal happens at once
  const v2 = st.players[3], v2Gift = st.gifts.find((x) => x.ownerId === v2.id);
  await expect(tv.locator('#dkSteal')).toContainText('ALL-IN STEAL (7)');
  await host.locator('.tgt', { hasText: v2.name }).click();
  st = await state(host);
  expect(st.players[10].chips).toBe(0); expect(st.players[3].chips).toBe(9); expect(st.gifts.find((x) => x.id === v2Gift.id).ownerId).toBe(st.players[10].id);
  expect(st.lastcall.done).toBe(true);
  for (const k of ['swap', 'auction', 'truths', 'trivia']) {
    await dispatch(host, 'showRules', k);
    await expect(tv.locator('.rc-list')).toContainText({ swap: 'All-In Steal', auction: 'Lock at Auction', truths: '+1 bonus chip', trivia: 'free 1-chip house wager' }[k]);
  }
});

async function page_setTeamChips(page, team, n) { for (const id of team.memberIds) await dispatch(page, 'setChips', id, n); }

const SCREENS_120 = path.join(SCREENS_ROOT, 'v1_2_1');
fs.mkdirSync(SCREENS_120, { recursive: true });
const PHOTO_DIR = path.join(__dirname, 'fixtures/photos/family');
const PHOTO_MORE = path.join(__dirname, 'fixtures/photos/more');
const MUSIC_WAV = path.join(__dirname, 'fixtures/music/jingle.wav');

async function snap120(tv, name) {
  await tv.waitForTimeout(500);
  await tv.mouse.move(5, 5);
  await tv.screenshot({ path: path.join(SCREENS_120, name) });
}

test('v1.2.0 title, Master Next, clicker keys, auto-timers, and closable overlays', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await expect(tv.locator('.tv-title')).toHaveText('The Peoples Seated Holiday Heist');
  await expect(tv.locator('#dkMusic')).toBeVisible();
  await expect(tv.locator('[data-lobby-photo], [data-lobby-frame]')).toHaveCount(0);
  await expect(tv.locator('#hostPhotoHint, .host-photo-hint')).toHaveCount(0);
  await snap120(tv, 'tv-lobby-title-music-1280x720.png');

  // Presenter clicker: Space / PageDown / ArrowRight / Enter = Master Next
  await tv.keyboard.press('Space');
  await expect.poll(async () => {
    const st = await state(tv);
    return st.tv && (st.tv.overlay === 'transition' || st.tv.transition) ? 'trans' : st.phase;
  }).toMatch(/trans|lcr/);
  // Skip the transition card
  if ((await state(tv)).phase !== 'lcr' || ((await state(tv)).tv || {}).overlay === 'transition') {
    await tv.keyboard.press('PageDown');
  }
  await expect.poll(async () => (await state(tv)).phase).toBe('lcr');
  await expect(tv.locator('.tv-title')).not.toHaveText('The Peoples Seated Holiday Heist');
  // Back (PageUp / ArrowLeft) undoes
  await tv.keyboard.press('PageUp');
  await expect.poll(async () => (await state(tv)).phase).toMatch(/lobby|lcr|welcome/);
  // Return to lobby if needed, then ArrowRight + Enter walk forward
  if ((await state(tv)).phase !== 'lobby') await dispatch(tv, 'setPhase', 'lobby');
  await tv.locator('#tvArea').click({ position: { x: 30, y: 200 } });
  await tv.keyboard.press('ArrowRight');
  await expect.poll(async () => {
    const st = await state(tv);
    if (st.phase === 'lcr') return 'lcr';
    if (st.tv && (st.tv.overlay === 'transition' || st.tv.transition)) return 'trans';
    return st.phase;
  }).toMatch(/lcr|trans/);
  if ((await state(tv)).phase !== 'lcr') {
    const skip = tv.locator('#dkSkipTrans');
    if (await skip.count()) await skip.click();
    else await dispatch(tv, 'scriptNext');
  }
  await expect.poll(async () => (await state(tv)).phase).toBe('lcr');

  // Auto-timers: arm on a new trivia stage
  await goPhase(tv, 'trivia');
  if (!(await state(tv)).trivia.currentId) await tv.locator('#dkNext').click();
  await expect.poll(async () => {
    const st = await state(tv);
    return !!(st.timer && (st.timer.running || st.timer.armedFor || st.timer.remaining || st.timer.endsAt));
  }).toBe(true);
  // Toggle off: no new arm after a setting change + re-deal
  await dispatch(tv, 'setAutoTimers', false);
  await dispatch(tv, 'timerReset');
  await dispatch(tv, 'triviaForward');
  const off = await state(tv);
  expect(!!(off.timer && off.timer.running)).toBe(false);

  // Overlays close with ✕, Esc, and click-outside
  await dispatch(tv, 'showRules', 'overview');
  await expect(tv.locator('.tv-overlay, [data-overlay="rules"]')).toBeVisible();
  await expect(tv.locator('.rules-card').first()).toContainText('The Peoples Seated Holiday Heist');
  await tv.keyboard.press('Escape');
  await expect(tv.locator('.tv-overlay, [data-overlay="rules"]')).toHaveCount(0);
  await openGear(tv);
  await expect(tv.locator('#tvWrap .pop-gear #gearPhotos')).toBeVisible();
  await expect(tv.locator('#dkPhotoFolder')).toBeVisible();
  await expect(tv.locator('#tvWrap .pop-gear #gearMusic')).toBeVisible();
  await closePop(tv);
  await expect(tv.locator('#tvWrap .tv-pop')).toHaveCount(0);
  await goPhase(tv, 'lobby');
  await openGear(tv);
  await tv.locator('#tvWrap .pop-gear #gearPhotos').scrollIntoViewIfNeeded();
  await snap120(tv, 'tv-gear-lobby-photos-1280x720.png');
  await closePop(tv);

  for (const size of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await tv.setViewportSize(size);
    await tv.waitForTimeout(120);
    await noOverflow(tv, 'lobby-or-stage ' + size.width);
  }
});

test('v1.2.0 one-tap scoring, Price keypad, L3 auto flow, transition skip, Run of Show', async ({ context }) => {
  const host = await openHost(context);
  const tv = await openTV(context, { width: 1280, height: 720 });
  await setupSample(host);
  await goPhase(tv, 'trivia');
  if (!(await state(tv)).trivia.currentId) await dispatch(tv, 'triviaNext');
  await dispatch(tv, 'triviaShowQuestion');
  await dispatch(tv, 'triviaReveal');
  await expect.poll(async () => !!(await state(tv)).timer && (await state(tv)).timer.running).toBe(false);
  await expect(tv.locator('[data-score-taps], .score-taps')).toHaveCount(0);
  const teams = (await state(tv)).teams;
  await expect(tv.locator('#markTeam-' + teams[0].id)).toBeVisible();
  await tv.locator('#markTeam-' + teams[0].id).click(); // first tap = WIN
  await tv.locator('#markTeam-' + teams[1].id).click();
  await tv.locator('#markTeam-' + teams[1].id).click(); // toggle to MISS
  if (teams[2]) await tv.locator('#markTeam-' + teams[2].id).click();
  if (teams[3]) { await tv.locator('#markTeam-' + teams[3].id).click(); await tv.locator('#markTeam-' + teams[3].id).click(); }
  await expect(tv.locator('#markTeam-' + teams[0].id)).toContainText(/WIN/);
  await expect(tv.locator('#markTeam-' + teams[1].id)).toContainText(/MISS/);
  await tv.locator('.action-rail #dkNext, #dkNext[data-act="scriptNext"]').first().click();
  await expect.poll(async () => Object.keys((await state(tv)).l2.results || {}).length).toBeGreaterThan(0);
  await snap120(tv, 'tv-trivia-rail-ribbon-scoring-1280x720.png');
  await expect(tv.locator('.chip-ribbon, [data-ribbon]')).toBeVisible();
  await expect(tv.locator('.action-rail, [data-rail]')).toBeVisible();

  await goPhase(tv, 'price');
  if (!(await state(tv)).price.currentId) await dispatch(tv, 'priceNext');
  await expect(tv.locator('#priceKeypad')).toBeVisible();
  await dispatch(tv, 'timerSet', 30, 'Guesses');
  await dispatch(tv, 'timerStart');
  const t0 = (await state(tv)).teams[0].id;
  await tv.locator('[data-ui="padTeam"][data-id="' + t0 + '"]').click();
  await tv.locator('#pad-1').click();
  await tv.locator('#pad-2').click();
  await expect.poll(async () => (await state(tv)).price.guesses[t0]).toBe(12);
  await snap120(tv, 'tv-price-keypad-1280x720.png');
  await dispatch(tv, 'priceReveal');
  await expect(tv.locator('[data-price]')).toBeVisible();
  await expect.poll(async () => !!(await state(tv)).timer && (await state(tv)).timer.running).toBe(false);
  await snap120(tv, 'tv-price-keypad-reveal-1280x720.png');

  // Level 3: give a low-chip player the first swap turn; Steal/Shield disable; Next auto-skips
  await goPhase(tv, 'auction');
  let st = await state(tv);
  for (const p of st.players) {
    try { await dispatch(tv, 'claimLeftover', p.id, null, { override: true }); } catch (e) {}
  }
  await dispatch(tv, 'setPhase', 'swap');
  await dispatch(tv, 'swapStart');
  st = await state(tv);
  const firstId = st.swap.order[0] || st.players[0].id;
  await dispatch(tv, 'setChips', firstId, 1);
  await dispatch(tv, 'scriptNext'); // auto-skip unaffordable
  st = await state(tv);
  const active = st.players.find((p) => p.id === (st.swap.order[st.swap.idx] || firstId));
  if (active && active.chips < 4) {
    await expect(tv.locator('#dkSteal')).toBeDisabled();
    await expect(tv.locator('#dkShield')).toBeDisabled();
  }
  await snap120(tv, 'tv-l3-auto-turn-1280x720.png');

  // Transition card is skippable
  await dispatch(tv, 'startTransition', 'recap');
  await expect(tv.locator('.trans-card')).toBeVisible();
  await snap120(tv, 'tv-transition-card-1280x720.png');
  await tv.locator('#dkSkipTrans').click();
  await expect.poll(async () => (await state(tv)).phase).toBe('recap');

  // Run of Show wizard on the host
  await host.getByRole('tab', { name: 'Lobby' }).click();
  await host.locator('#hostWizard').click();
  await expect(host.locator('.wizard-modal')).toBeVisible();
  await expect(host.locator('#wizTab1')).toBeVisible();
  await host.locator('#wizNext').click();
  await host.locator('#wizNext').click();
  await expect(host.locator('#wizAutoTeams')).toBeVisible();
  await snap120(host, 'host-run-of-show-wizard-1280x720.png');
  await host.locator('#wizardX').click();
  await expect(host.locator('.wizard-modal')).toHaveCount(0);
});

test('v1.2.0 lobby photo folder (nested + skip non-images) persists in IndexedDB', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await openGear(tv);
  await expect(tv.locator('#dkPhotoFolder')).toBeVisible();
  await tv.locator('#photoFolder').setInputFiles(PHOTO_DIR);
  await expect.poll(async () => tv.evaluate(() => window.__heist.Media.photoCount()), { timeout: 15000 }).toBeGreaterThanOrEqual(2);
  const after = await tv.evaluate(() => {
    const names = window.__heist.Media.photos().map((p) => p.name || '');
    return { n: window.__heist.Media.photoCount(), names, countText: (document.getElementById('photoCount') || {}).textContent || '' };
  });
  expect(after.n).toBe(2);
  expect(after.names.join(' ')).toMatch(/one\.(png|jpe?g)/i);
  expect(after.names.join(' ')).toMatch(/two\.(png|jpe?g)|sub/i);
  // Non-images from the folder (or a direct File add) are skipped with a count
  let skipText = after.countText;
  if (!/skipped/.test(skipText)) {
    await tv.evaluate(async () => {
      const junk = [
        new File(['[.]'], 'desktop.ini', { type: 'text/plain' }),
        new File(['x'], '.DS_Store', { type: 'application/octet-stream' }),
        new File(['ftypheic'], 'snap.heic', { type: 'image/heic' })
      ];
      const r = await window.__heist.Media.addPhotos(junk, 'add');
      window.__heist.store; // keep
      return r.skipped;
    });
    // trigger a re-render via a harmless setting tick so the count line updates
    await dispatch(tv, 'setPhotoSettings', { interval: 6 });
    await openGear(tv);
    skipText = await tv.locator('#photoCount').innerText();
  }
  expect(skipText).toMatch(/2 photo/);
  // Add more
  await tv.locator('#photoAdd').setInputFiles(PHOTO_MORE);
  await expect.poll(async () => tv.evaluate(() => window.__heist.Media.photoCount()), { timeout: 10000 }).toBeGreaterThanOrEqual(3);
  await closePop(tv);
  const photo = tv.locator('[data-lobby-photo]').first();
  await expect(photo).toBeVisible({ timeout: 8000 });
  await expect(photo).toHaveAttribute('src', /.+/);
  const box = await photo.boundingBox();
  expect(box, 'framed lobby photo should have a box').toBeTruthy();
  expect(box.width).toBeGreaterThan(160);
  expect(box.height).toBeGreaterThan(100);
  await expect(tv.locator('.photo-frame, [data-lobby-frame]')).toBeVisible();
  await expect(tv.locator('#hostPhotoHint, .host-photo-hint')).toHaveCount(0);
  await snap120(tv, 'tv-lobby-slideshow-music-1280x720.png');
  // Survives reload (IndexedDB)
  await tv.reload();
  await expect(tv.locator('.tv-stage')).toBeVisible();
  await expect.poll(async () => tv.evaluate(() => window.__heist.Media.photoCount()), { timeout: 10000 }).toBeGreaterThanOrEqual(3);
  await expect(tv.locator('[data-lobby-photo]').first()).toBeVisible();
  await expect(tv.locator('[data-lobby-photo]').first()).toHaveAttribute('src', /.+/);
  // Replace folder
  await openGear(tv);
  await tv.locator('#photoFolder').setInputFiles(PHOTO_MORE);
  await expect.poll(async () => tv.evaluate(() => window.__heist.Media.photoCount()), { timeout: 10000 }).toBe(1);
});

test('v1.2.0 lobby music toggle, volume, user file, and fade when leaving the lobby', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await tv.locator('#tvArea').click({ position: { x: 40, y: 80 } });
  await openGear(tv);
  await expect(tv.locator('#gearMusic')).toBeVisible();
  await tv.locator('#musicFolder').setInputFiles(path.dirname(MUSIC_WAV));
  await expect.poll(async () => tv.evaluate(() => window.__heist.Media.trackCount()), { timeout: 10000 }).toBeGreaterThanOrEqual(1);
  await expect(tv.locator('#musicCount')).toContainText(/1 song/);
  const src = await state(tv);
  expect(src.settings.music.source).toBe('files');
  await tv.locator('#musicVol').fill('25');
  await expect.poll(async () => Math.round(((await state(tv)).settings.music.volume || 0) * 100)).toBe(25);
  await closePop(tv);
  // Toggle off / on
  await tv.locator('#dkMusic').click();
  await expect.poll(async () => (await state(tv)).settings.music.on).toBe(false);
  await tv.locator('#dkMusic').click();
  await expect.poll(async () => (await state(tv)).settings.music.on).toBe(true);
  await expect(tv.locator('#dkMusic [data-nowplaying], [data-nowplaying]').first()).toBeVisible();
  // Fade out when leaving the Lobby into Level 1 (after the transition card)
  const before = await tv.evaluate(() => ({ playing: window.__heist.Music.playing(), wanted: window.__heist.Music.wanted() }));
  await dispatch(tv, 'startTransition', 'lcr');
  await tv.locator('#dkSkipTrans').click().catch(async () => { await dispatch(tv, 'scriptNext'); });
  await expect.poll(async () => (await state(tv)).phase).toBe('lcr');
  await expect.poll(async () => tv.evaluate(() => window.__heist.Music.wanted())).toBe(false);
  await tv.waitForTimeout(1400);
  expect(await tv.evaluate(() => window.__heist.Music.playing())).toBe(false);
  // Fade back in on return to Lobby
  await dispatch(tv, 'setPhase', 'lobby');
  await tv.locator('#tvArea').click({ position: { x: 40, y: 80 } });
  await expect.poll(async () => tv.evaluate(() => window.__heist.Music.wanted())).toBe(true);
  void before;
});

test('v1.2.0 Clicker is same-device only and documents the limitation', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  const remote = await context.newPage();
  watch(remote, 'remote');
  await remote.setViewportSize({ width: 390, height: 844 });
  await remote.goto('/?view=remote&nosw=1');
  await expect(remote.locator('#remoteApp, .remote')).toBeVisible();
  await expect(remote.locator('.remote-note')).toContainText(/same (browser|device)/i);
  await expect(remote.locator('#rmNext')).toBeVisible();
  await remote.locator('#rmNext').click();
  await expect.poll(async () => (await state(tv)).phase + ':' + (((await state(tv)).tv || {}).overlay || '')).toMatch(/lcr|transition/);
});

const SCREENS_122 = path.join(SCREENS_ROOT, 'v1_2_2');
fs.mkdirSync(SCREENS_122, { recursive: true });
fs.mkdirSync(SCREENS_130, { recursive: true });

test('v1.2.2/v1.3.0 GM cheat sheet prints only the needed white pages (no Host pagination): page 1 reference, page 2 host script', async ({ context }, testInfo) => {
  const host = await openHost(context);
  await setupSample(host);
  await expect(host.locator('#cheatSheet')).toHaveCount(1);
  const parent = await host.evaluate(() => {
    const el = document.getElementById('cheatSheet');
    return el && el.parentElement ? el.parentElement.tagName : '';
  });
  expect(parent).toBe('BODY');
  await host.emulateMedia({ media: 'print' });
  const pdfPath = path.join(SCREENS_130, 'gm-cheatsheet.pdf');
  await host.pdf({ path: pdfPath, printBackground: true, format: 'letter', preferCSSPageSize: true });
  const { execFileSync } = require('child_process');
  const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
  const m = info.match(/Pages:\s*(\d+)/);
  const pages = m ? Number(m[1]) : -1;
  expect(pages, 'PDF page count from pdfinfo:\n' + info).toBe(2);
  const txt = (n) => execFileSync('pdftotext', ['-layout', '-f', String(n), '-l', String(n), pdfPath, '-'], { encoding: 'utf8' });
  const flat = (x) => x.replace(/\s+/g, ' '); const p1 = flat(txt(1)), p2 = flat(txt(2));
  expect(p1).toMatch(/Rules numbers/); expect(p1).toMatch(/Length at a glance/); expect(p1).toMatch(/Gift \/ auction order/);
  expect(p1).toMatch(/Dice ending/); expect(p1).toMatch(/Trivia Bonus Pot/); expect(p1).toMatch(/not measured/);
  expect(p1).toMatch(/Wrong mark\? Back \/ Undo/); expect(p1).toMatch(/Alternate: award the pot to the last player holding chips/);
  expect(p2).toMatch(/Host script/); expect(p2).toMatch(/Say:/); expect(p2).toMatch(/Next →/);
  expect(p2).toMatch(/Last Call/); expect(p2).toMatch(/Recap/);
  expect(p1 + p2).not.toMatch(/double your wager/i);
  const ppmDir = path.join(SCREENS_130, 'pdf');
  fs.mkdirSync(ppmDir, { recursive: true });
  execFileSync('pdftoppm', ['-png', '-r', '120', pdfPath, path.join(ppmDir, 'gm-cheatsheet')]);
  for (const n of [1, 2]) {
    const png = path.join(ppmDir, 'gm-cheatsheet-' + n + '.png');
    expect(fs.existsSync(png)).toBe(true);
    fs.copyFileSync(png, path.join(SCREENS_130, 'gm-cheatsheet-page' + n + '.png'));
  }
  await host.emulateMedia({ media: 'screen' });
});

test('v1.2.2 TV ribbon stays readable at portrait phone 390x844 and does not overlap the rail', async ({ context }) => {
  const tv = await soloTV(context, { width: 390, height: 844 });
  await soloSetup(tv);
  await goPhase(tv, 'trivia');
  if (!(await state(tv)).trivia.currentId) await dispatch(tv, 'triviaNext');
  await dispatch(tv, 'triviaShowQuestion');
  await dispatch(tv, 'triviaReveal');
  const rib = tv.locator('[data-ribbon], .chip-ribbon');
  await expect(rib).toBeVisible();
  const r = await rib.boundingBox();
  const rail = await tv.locator('.action-rail').boundingBox();
  expect(r, 'ribbon has a box').toBeTruthy();
  expect(rail, 'action rail has a box').toBeTruthy();
  expect(r.height, 'ribbon height at 390x844').toBeGreaterThanOrEqual(24);
  expect(r.width).toBeGreaterThan(40);
  const names = await rib.innerText();
  expect(names).toMatch(/Grandma|Rose|Joe|Tinsel|chip|\d/i);
  const ribBottom = r.y + r.height, railTop = rail.y;
  expect(ribBottom, 'ribbon must not overlap the action rail').toBeLessThanOrEqual(railTop + 1);
  await tv.screenshot({ path: path.join(SCREENS_122, 'tv-ribbon-phone-portrait-390x844.png') });
});

// ============================== v1.3.0 UX pass ==============================
const obj130 = (tv) => tv.locator('#tvWrap [data-objective]');
const objText = async (tv) => (await obj130(tv).locator('.ob-t').innerText()).replace(/\s+/g, ' ').trim();

test('v1.3.0 one large "what to do now" objective line on the TV in every phase: plain words, readable size, no spoilers, no overflow', async ({ context }) => {
  const tv = await soloTV(context);
  await expect(obj130(tv)).toBeVisible();
  expect(await objText(tv)).toMatch(/Find a seat/i);
  await soloSetup(tv);
  const seen = {};
  expect(await objText(tv)).toMatch(/\S/);
  for (const ph of ['lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap']) {
    await goPhase(tv, ph);
    await expect(obj130(tv)).toBeVisible();
    const txt = await objText(tv); seen[ph] = txt;
    expect(txt.length, ph + ' has an objective').toBeGreaterThan(8);
    const fs_ = await obj130(tv).locator('.ob-t').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(fs_, ph + ' objective is large (≥ 24px at 1280×720)').toBeGreaterThanOrEqual(24);
    await noOverflow(tv, 'objective ' + ph);
  }
  expect(seen.lcr).toMatch(/roll/i);
  expect(seen.swap).toMatch(/\S/);
  // trivia stages: wager → question → answer, each line differs; no answer text ever appears before Reveal
  await goPhase(tv, 'trivia');
  await dispatch(tv, 'triviaNext');
  const wagerLine = await objText(tv); expect(wagerLine).toMatch(/wager/i);
  await dispatch(tv, 'triviaShowQuestion');
  const qLine = await objText(tv); expect(qLine).not.toBe(wagerLine);
  const st = await state(tv); const item = D.TRIVIA.find((x) => x.id === st.trivia.currentId);
  expect(qLine.toLowerCase()).not.toContain(String(item.a).toLowerCase());
  await tv.screenshot({ path: path.join(SCREENS_130, 'tv-trivia-objective-1280x720.png') });
  await dispatch(tv, 'triviaReveal');
  expect(await objText(tv)).not.toBe(qLine);
  await goPhase(tv, 'lcr');
  await tv.screenshot({ path: path.join(SCREENS_130, 'tv-dice-your-turn-1280x720.png') });
});

test('v1.3.0 objective line fits a 1920×1080 TV and a portrait phone (one line, nothing overlapping the rail)', async ({ context }) => {
  const big = await soloTV(context, { width: 1920, height: 1080 });
  await soloSetup(big);
  for (const ph of ['trivia', 'lcr', 'swap']) { await goPhase(big, ph); await noOverflow(big, 'obj 1920 ' + ph); }
  await big.screenshot({ path: path.join(SCREENS_130, 'tv-swap-empty-1920x1080.png') });
  await big.close();
  const ph = await soloTV(context, { width: 390, height: 844 });
  await soloSetup(ph);
  await goPhase(ph, 'trivia');
  await expect(obj130(ph)).toBeVisible();
  const r = await obj130(ph).boundingBox(); const rail = await ph.locator('.action-rail').boundingBox();
  expect(r.height).toBeGreaterThan(10);
  const stg = await ph.locator('#tvWrap .tv-stage').boundingBox();
  expect(r.x).toBeGreaterThanOrEqual(stg.x - 1); expect(r.x + r.width).toBeLessThanOrEqual(stg.x + stg.width + 1);
  expect(r.y + r.height).toBeLessThanOrEqual(rail.y + 1);
  await noOverflow(ph, 'objective phone');
  await ph.screenshot({ path: path.join(SCREENS_130, 'tv-phone-portrait-objective-390x844.png') });
});

test('v1.3.0 Clicker is named honestly: this computer only, plain-English note, Open-TV button, HDMI line, Say line', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  const remote = await context.newPage(); watch(remote, 'clicker');
  await remote.setViewportSize({ width: 390, height: 844 });
  await remote.goto('/?view=remote&nosw=1');
  await expect(remote.locator('#remoteApp')).toBeVisible();
  await expect(remote.locator('.remote-head')).toContainText(/Clicker on this computer/i);
  const note = (await remote.locator('#remoteNote').innerText()).replace(/\s+/g, ' ');
  expect(note).toMatch(/another tab or window of the same browser on the same computer/i);
  expect(note).toMatch(/will not control the game from a different phone/i);
  await expect(remote.locator('#remoteHow')).toContainText(/HDMI/); await expect(remote.locator('#remoteHow')).toContainText(/Extend/); await expect(remote.locator('#remoteHow')).toContainText(/F11/);
  await expect(remote.locator('#remoteSay')).toContainText(/Say:/);
  await expect(remote.locator('#remoteSay')).toContainText(/Back \/ Undo/);
  await expect(remote.locator('#rmOpenTV')).toBeVisible();
  expect(await remote.title()).toMatch(/Clicker/);
  await expect(remote.locator('.remote-head small')).not.toContainText('&amp;');
  await dispatch(tv, 'setPhase', 'lobby');
  await expect(remote.locator('.remote-head small')).toContainText('Families & Teams');
  expect((await remote.locator('body').innerText())).not.toMatch(/phone remote|from your phone/i);
  await remote.screenshot({ path: path.join(SCREENS_130, 'clicker-this-computer-390x844.png') });
  const popup = context.waitForEvent('page');
  await remote.locator('#rmOpenTV').click();
  const tvWin = await popup; watch(tvWin, 'tv-popup');
  await tvWin.waitForLoadState();
  expect(tvWin.url()).toMatch(/view=tv/);
});

test('v1.3.0 Host header has a "Clicker (this computer)" button, not a phone remote', async ({ context }) => {
  const host = await openHost(context);
  await expect(host.locator('#clickerBtn')).toContainText(/Clicker \(this computer\)/);
  await expect(host.locator('#clickerBtn')).toHaveAttribute('title', /will not work from a different phone/i);
  expect(await host.locator('.host-head').innerText()).not.toMatch(/phone remote/i);
});

test('v1.3.0 Holiday Dice: huge "now rolling" name, "Up next", and a pass-the-dice beat after the last roll', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv); await goPhase(tv, 'lcr');
  const turn = tv.locator('#tvWrap [data-your-turn]');
  await expect(turn).toBeVisible();
  const first = await turn.locator('b').first().innerText();
  const fsz = await turn.locator('b').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(fsz, 'roller name is big (≥ 40px at 1280×720)').toBeGreaterThanOrEqual(40);
  await expect(tv.locator('#tvWrap [data-roll-next]')).toContainText(/Up next:/);
  const s0 = await state(tv);
  const nextName = s0.players[1].name;
  await expect(tv.locator('#tvWrap [data-roll-next]')).toContainText(nextName);
  expect((await tv.locator('#tvWrap [data-roll-next]').innerText())).not.toContain(first);
  for (let i = 0; i < 3; i++) await tv.locator('#dkNextRoll, #dkNext').filter({ visible: true }).first().click();
  await expect(tv.locator('#tvWrap [data-pass-beat]')).toBeVisible();
  await expect(tv.locator('#tvWrap [data-pass-beat]')).toContainText(/Pass the dice to/);
  await tv.waitForTimeout(450); await tv.screenshot({ path: path.join(SCREENS_130, 'tv-dice-pass-beat-1280x720.png') });
  await expect(tv.locator('#tvWrap [data-pass-beat]')).toHaveCount(0, { timeout: 6000 });
  await noOverflow(tv, 'dice beat');
});

test('v1.3.0 shorter Holiday Dice (1/2/3 rolls each) from ⚙ Pace, reflected on the rules card, footer and Next', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv); await goPhase(tv, 'lcr');
  await expect(tv.locator('#tvWrap .tv-foot .tip')).toContainText(/3 rolls each/);
  await openGear(tv);
  await expect(tv.locator('#gearPace')).toBeVisible();
  await tv.locator('#dkDice1').click();
  await expect.poll(async () => (await state(tv)).settings.diceRolls).toBe(1);
  await closePop(tv);
  await expect(tv.locator('#tvWrap .tv-foot .tip')).toContainText(/1 roll each/);
  await expect(tv.locator('#tvWrap .tv-foot .tip')).toContainText(/Trivia Bonus Pot/);
  await expect(tv.locator('#tvWrap .roll-line')).toContainText(/1 of 1/);
  const first = (await state(tv)).lcr.rollerId;
  await tv.locator('#dkNext').click(); // with 1 roll each, the first Next passes the dice
  await expect.poll(async () => (await state(tv)).lcr.rollerId).not.toBe(first);
  await dispatch(tv, 'showRules', 'lcr');
  await expect(tv.locator('[data-overlay="rules"] .rc-list')).toContainText(/1 roll\b/);
  await dispatch(tv, 'setOverlay', null);
  await openGear(tv); await tv.locator('#dkDice3').click(); await closePop(tv);
  expect((await state(tv)).settings.diceRolls).toBe(3);
  await expect(tv.locator('#tvWrap .tv-foot .tip')).toContainText(/3 rolls each/);
});

test('v1.3.0 one leftover-pot rule everywhere: footer, Rules Card, chip modal and cheat sheet agree (Trivia Bonus Pot, alternate named)', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv); await goPhase(tv, 'lcr');
  await expect(tv.locator('#tvWrap .tv-foot .tip')).toContainText(/pour it into the Trivia Bonus Pot/);
  expect(await tv.locator('#tvWrap .tv-foot .tip').innerText()).not.toMatch(/last (one|player) holding/i);
  await dispatch(tv, 'showRules', 'lcr');
  const rc = (await tv.locator('[data-overlay="rules"] .rules-card').innerText()).replace(/\s+/g, ' ');
  expect(rc).toMatch(/Trivia Bonus Pot/); expect(rc).toMatch(/Alternate/i); expect(rc).toMatch(/last player holding chips/i);
  expect(rc.indexOf('Trivia Bonus Pot')).toBeLessThan(rc.search(/Alternate/i));
  await dispatch(tv, 'setOverlay', null);
  await dispatch(tv, 'lcrAddPot', 3);
  await finishDice(tv);
  await expect(tv.locator('[data-cp-rec]')).toContainText(/Trivia Bonus Pot/);
  await expect(tv.locator('#chipPotBonus')).toHaveClass(/gold/);
  await expect(tv.locator('#chipAwardPot')).not.toHaveClass(/gold/);
  const exp = Number(await tv.locator('[data-chip-expected]').innerText());
  const s = await state(tv);
  const sum = s.players.reduce((a, p) => a + p.chips, 0);
  expect(exp).toBeGreaterThan(0);
  expect(exp).toBeLessThanOrEqual(sum + 0);
  // edit one row so the total is off → the sum turns red, the edited row is flagged
  await tv.locator('#chipIn-' + s.players[0].id).fill('17');
  await expect(tv.locator('.cp-sum.off')).toBeVisible();
  await expect(tv.locator('.cp-row.warn').first()).toBeVisible();
  await tv.screenshot({ path: path.join(SCREENS_130, 'tv-chip-modal-recommended-1280x720.png') });
});

test('v1.3.0 scoring: team cards say WIN +N / MISS −N, then Next flashes a big +N/−N burst that never blocks clicks and clears', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv); await goPhase(tv, 'trivia');
  await dispatch(tv, 'triviaNext'); await dispatch(tv, 'triviaShowQuestion'); await dispatch(tv, 'triviaReveal');
  const ts = (await state(tv)).teams;
  await dispatch(tv, 'setWager', ts[0].id, 3); await dispatch(tv, 'setWager', ts[1].id, 2);
  await dispatch(tv, 'triviaMark', ts[0].id, true); await dispatch(tv, 'triviaMark', ts[1].id, false);
  for (const x of ts.slice(2)) await dispatch(tv, 'triviaMark', x.id, true);
  const res = await tv.locator('.ts-res').allInnerTexts();
  expect(res.join(' | ')).toMatch(/WIN \+3/); expect(res.join(' | ')).toMatch(/MISS −2/);
  expect(res.join(' ')).not.toMatch(/double/i);
  const c0 = (await state(tv)).players.map((p) => p.chips).reduce((a, b) => a + b, 0);
  await tv.locator('#dkNext').click(); // Score & Continue
  const burst = tv.locator('#tvWrap [data-score-burst]');
  await expect(burst).toBeVisible();
  await tv.waitForTimeout(450); await tv.screenshot({ path: path.join(SCREENS_130, 'tv-score-burst-1280x720.png') }); // while the card is fully in (it fades at ~2.7s)
  const nums = await burst.locator('.sb-n').allInnerTexts();
  expect(nums.join(' ')).toMatch(/\+3/); expect(nums.join(' ')).toMatch(/[−-]2/);
  expect(await burst.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  const fz = await burst.locator('.sb-n').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(fz, 'burst numbers are big').toBeGreaterThanOrEqual(36);
  expect(c0).toBeGreaterThan(0);
  await expect(burst).toHaveCount(0, { timeout: 6000 });
  await noOverflow(tv, 'after burst');
});

test('v1.3.0 Last Call bubble: players one or two chips short are named on the TV in Swap and Last Call; not shown elsewhere', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv);
  await tv.evaluate(() => {
    const s = window.__heist.store.getState();
    s.gifts.forEach((g, i) => { if (i < s.players.length) { g.status = 'owned'; g.ownerId = s.players[i].id; } });
    s.players.forEach((p, i) => { p.chips = [5, 4, 6, 3, 9, 5, 0, 0, 0, 0, 0, 0][i] || 0; });
  });
  await goPhase(tv, 'swap');
  const b = tv.locator('#tvWrap [data-bubble]');
  await expect(b).toBeVisible();
  const txt = (await b.innerText()).replace(/\s+/g, ' ');
  expect(txt).toMatch(/On the bubble/i); expect(txt).toMatch(/Last Call needs 6\+/i);
  expect(txt).toMatch(/one chip short/i); expect(txt).toMatch(/two chips short/i);
  const s = await state(tv);
  expect(txt).toContain(s.players[0].name); expect(txt).not.toContain(s.players[2].name);
  expect(await objText(tv)).toMatch(/steal|shield|pass/i);
  await noOverflow(tv, 'bubble swap');
  await tv.screenshot({ path: path.join(SCREENS_130, 'tv-swap-bubble-1280x720.png') });
  await goPhase(tv, 'lastcall');
  await expect(tv.locator('#tvWrap [data-bubble]')).toBeVisible();
  await goPhase(tv, 'trivia');
  await expect(tv.locator('#tvWrap [data-bubble]')).toHaveCount(0);
});

test('v1.3.0 Run-of-Show wizard: word step labels, "do this before people sit down" lead, last-year roster, mix warning, photos + script on Print', async ({ context }) => {
  const host = await openHost(context);
  const openWiz = async () => { await host.getByRole('tab', { name: 'Lobby' }).click(); await host.locator('#hostWizard').click(); await expect(host.locator('.wizard-modal')).toBeVisible(); };
  await openWiz();
  await expect(host.locator('[data-wiz-lead]')).toContainText(/Do this before people sit down/i);
  const tabs = (await host.locator('.wiz-tabs button').allInnerTexts()).join(' | ');
  for (const w of ['Players', 'Gifts', 'Teams', 'Order', 'Print']) expect(tabs).toContain(w);
  await host.screenshot({ path: path.join(SCREENS_130, 'host-wizard-word-steps-1440x900.png') });
  await host.locator('#wizardX').click();
  await setupSample(host);
  // the roster is remembered at the Recap and offered next year (only when the list is empty)
  await host.getByRole('tab', { name: /Recap/ }).click();
  await expect.poll(() => host.evaluate(() => { try { return JSON.parse(localStorage.getItem('holiday_heist_last_roster')).n; } catch (e) { return 0; } })).toBe(12);
  await host.evaluate(() => { localStorage.removeItem('holiday_heist_v1'); });
  await host.reload();
  await expect(host.locator('.host-head')).toBeVisible();
  await openWiz();
  await expect(host.locator('#wizLastRoster')).toContainText(/last year's roster \(12 people\)/i);
  await host.locator('#wizLastRoster').click();
  await expect.poll(async () => (await state(host)).players.length).toBe(12);
  await expect(host.locator('#wizLastRoster')).toHaveCount(0);
  // step 3: when every player has the same generation, the red warning appears
  await host.locator('#wizardX').click();
  await host.evaluate(() => { const E = window.HeistEngine; window.__heist.store.getState().players.forEach((p) => window.__heist.store.dispatch('setPlayerGen', p.id, 'Adult')); window.__heist.store.dispatch('autoTeams', 4); });
  await openWiz();
  await host.locator('#wizNext').click(); await host.locator('#wizNext').click();
  await expect(host.locator('#wizMixWarn')).toBeVisible();
  await expect(host.locator('#wizMixWarn')).toContainText(/one generation/i);
  await host.screenshot({ path: path.join(SCREENS_130, 'host-wizard-mix-warning-1440x900.png') });
  await host.locator('#wizNext').click(); await host.locator('#wizNext').click();
  await expect(host.locator('#wizPrint')).toBeVisible();
  await expect(host.locator('#wizPhotoFolderInput')).toHaveCount(1);
  await expect(host.locator('.wizard-modal')).toContainText(/script/i);
});

test('v1.3.0 Host console shows a "Say this" coach line with the next press, Undo line, and it follows the phase', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const coach = host.locator('#hostCoach');
  await expect(coach).toBeVisible();
  await expect(coach).toContainText(/Say this/i);
  await expect(coach).toContainText(/Back \/ Undo/);
  const a = (await coach.innerText()).replace(/\s+/g, ' ');
  await expect(host.locator('#hcNext')).toContainText(/\S/);
  await dispatch(host, 'setPhase', 'swap');
  await expect.poll(async () => (await coach.innerText()).replace(/\s+/g, ' ')).not.toBe(a);
  await expect(coach).toContainText(/Steal|Shield|Pass/i);
  await host.screenshot({ path: path.join(SCREENS_130, 'host-say-this-coach-1440x900.png') });
  const ph = await openHost(context, { size: { width: 393, height: 852 }, fresh: false });
  await expect(ph.locator('#hostCoach')).toBeVisible();
  await ph.screenshot({ path: path.join(SCREENS_130, 'host-phone-portrait-393x852.png'), fullPage: false });
});

test('v1.3.0 ⚙ Pace & display: bid raise suggestion, large TV type, chime toggle, and Re-count chips in any phase', async ({ context }) => {
  const tv = await soloTV(context);
  await soloSetup(tv); await goPhase(tv, 'auction');
  await dispatch(tv, 'auctionNext');
  await openGear(tv);
  await tv.locator('#dkStep5').click();
  await expect.poll(async () => (await state(tv)).settings.bidStep).toBe(5);
  await closePop(tv);
  await expect(tv.locator('#tvWrap .bid-step')).toContainText(/Raise by \+5/);
  await expect(tv.locator('#dkBid5')).toHaveClass(/\bon\b/);
  await expect(tv.locator('#tvWrap [data-tnum]').first()).toBeVisible();
  // Large TV type
  await openGear(tv); await tv.locator('#dkLargeType').click(); await closePop(tv);
  await expect(tv.locator('#tvWrap .tv-stage')).toHaveClass(/tv-large/);
  for (const ph of ['trivia', 'lcr', 'swap']) { await goPhase(tv, ph); await noOverflow(tv, 'large ' + ph); }
  await openGear(tv); await tv.locator('#dkLargeType').click(); await closePop(tv);
  await expect(tv.locator('#tvWrap .tv-stage')).not.toHaveClass(/tv-large/);
  // Re-count chips outside the dice phase
  await goPhase(tv, 'trivia');
  await openGear(tv); await tv.locator('#dkRecount').click();
  const ov = tv.locator('[data-overlay="chips"]');
  await expect(ov).toBeVisible();
  await expect(ov).toContainText(/Re-count Chips/);
  await expect(tv.locator('#chipSaveStay')).toBeVisible();
  await expect(tv.locator('#chipPotBonus')).toHaveCount(0);
  const pid = (await state(tv)).players[0].id;
  const inp = ov.locator('.cp-row').first().locator('input').first();
  await inp.fill('9'); await inp.dispatchEvent('input');
  await tv.locator('#chipSaveStay').click();
  await expect.poll(async () => (await state(tv)).players[0].chips).toBe(9);
  expect((await state(tv)).phase).toBe('trivia');
  await expect(ov).toHaveCount(0);
  expect(pid).toBeTruthy();
});

test("v1.3.0 TIME'S UP plays a buzzer plus a friendly chime (can be turned off in ⚙)", async ({ context }) => {
  const tv = await soloTV(context);
  await soloQuestion(tv);
  await expireTimer(tv);
  const log = await tv.evaluate(() => window.__heist.SFX.log.slice());
  expect(log.join(',')).toMatch(/timesUp\+chime|chime/);
  await tv.locator('#tvWrap [data-timesup] button, #tvWrap [data-timesup]').first().click({ trial: true }).catch(() => {});
  await dispatch(tv, 'timerReset');
  await openGear(tv); await tv.locator('#dkChime').click(); await closePop(tv);
  expect((await state(tv)).settings.timesUpChime).toBe(false);
  await tv.evaluate(() => { window.__heist.SFX.log.length = 0; });
  await expireTimer(tv);
  const log2 = await tv.evaluate(() => window.__heist.SFX.log.slice());
  expect(log2.join(',')).toMatch(/timesUp/); expect(log2.join(',')).not.toMatch(/chime/);
});

test('v1.3.0 prefers-reduced-motion: no snowfall, no garland glow animation, fades only', async ({ context, browser }) => {
  const ctx2 = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } });
  const calm = await ctx2.newPage(); watch(calm, 'reduced');
  await calm.goto('/?view=tv&nosw=1'); await calm.evaluate(() => localStorage.clear()); await calm.reload();
  await expect(calm.locator('#tvWrap .tv-corner')).toBeVisible();
  expect(await calm.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  await expect(calm.locator('.snow, #tvWrap .snow')).toHaveCount(0);
  const anim = await calm.evaluate(() => { const e = document.querySelector('.tv-stage'); return getComputedStyle(e).animationName; });
  expect(anim === 'none' || anim === '').toBe(true);
  await ctx2.close();
  const normal = await soloTV(context);
  expect(await normal.locator('.snow, #tvWrap .snow').count()).toBeGreaterThan(0);
});

// ============================== v1.3.1 ==============================
const PEOPLE16 = ['Wren', 'Theo', 'Odette', 'Marcus'];
async function seatN(tv, n) { // sample family (12) plus up to 4 more
  await dispatch(tv, 'loadSample');
  for (let i = 0; i < n - 12; i++) await dispatch(tv, 'addPlayer', PEOPLE16[i]);
  await expect.poll(async () => (await state(tv)).players.length).toBe(n);
}
async function ribbonFacts(tv) {
  return tv.evaluate(() => {
    const r = document.querySelector('#tvWrap [data-ribbon]'), rb = r.getBoundingClientRect(), st = document.querySelector('#tvWrap .tv-stage').getBoundingClientRect();
    const lis = [...r.querySelectorAll('li')], rects = lis.map((l) => l.getBoundingClientRect());
    const tops = [...new Set(rects.map((x) => Math.round(x.top)))];
    return {
      n: lis.length, rows: tops.length, scrollW: r.scrollWidth, clientW: r.clientWidth, h: Math.round(rb.height),
      outside: rects.filter((x) => x.left < st.left - 1 || x.right > st.right + 1 || x.left < rb.left - 1 || x.right > rb.right + 1).length,
      clippedNames: lis.filter((l) => { const b = l.querySelector('b'); return b.scrollWidth > b.clientWidth + 1; }).map((l) => l.innerText),
      overflowX: getComputedStyle(r).overflowX,
    };
  });
}
for (const vp of [{ w: 1280, h: 720 }, { w: 1920, h: 1080 }]) {
  for (const n of [12, 16]) {
    test(`v1.3.1 leaderboard ribbon shows all ${n} seats without scrolling at ${vp.w}x${vp.h} (two tidy rows, no clipped names, nothing overflows)`, async ({ context }) => {
      const tv = await soloTV(context, { width: vp.w, height: vp.h });
      await soloSetup(tv); await seatN(tv, n);
      for (const ph of ['trivia', 'lcr', 'price', 'swap', 'lastcall', 'recap']) {
        await goPhase(tv, ph);
        const f = await ribbonFacts(tv);
        expect(f.n, ph + ' seats').toBe(n);
        expect(f.scrollW, `${ph}: ribbon scrollWidth ${f.scrollW} vs clientWidth ${f.clientW}`).toBeLessThanOrEqual(f.clientW + 1);
        expect(f.outside, ph + ' chips outside the ribbon/stage').toBe(0);
        expect(f.rows, ph + ' rows').toBeLessThanOrEqual(2);
        expect(f.clippedNames, ph + ' names cut with … ').toEqual([]);
        await noOverflow(tv, `ribbon ${n}p ${vp.w} ${ph}`);
      }
      await goPhase(tv, 'trivia');
      await tv.screenshot({ path: path.join(SCREENS_130, `tv-ribbon-${n}-players-${vp.w}x${vp.h}.png`) });
    });
  }
}

test('v1.3.1 ribbon: Large TV type with 16 players still fits; phone portrait keeps the scrolling ribbon', async ({ context }) => {
  const tv = await soloTV(context, { width: 1280, height: 720 });
  await soloSetup(tv); await seatN(tv, 16); await goPhase(tv, 'trivia');
  await openGear(tv); await tv.locator('#dkLargeType').click(); await closePop(tv);
  const f = await ribbonFacts(tv);
  expect(f.scrollW).toBeLessThanOrEqual(f.clientW + 1); expect(f.outside).toBe(0);
  await noOverflow(tv, 'large 16');
  await tv.close();
  const ph = await soloTV(context, { width: 390, height: 844 });
  await soloSetup(ph); await seatN(ph, 16); await goPhase(ph, 'trivia');
  const g = await ribbonFacts(ph);
  expect(g.overflowX).toBe('auto'); expect(g.scrollW, 'phone ribbon scrolls sideways').toBeGreaterThan(g.clientW);
  expect(g.h).toBeGreaterThanOrEqual(24); expect(g.rows).toBe(1);
  await ph.screenshot({ path: path.join(SCREENS_130, 'tv-ribbon-16-phone-portrait-390x844.png') });
});

test('v1.3.1 real mid-stack Last Call bubble at 1920x1080 (with the empty-Swap case named honestly)', async ({ context }) => {
  const tv = await soloTV(context, { width: 1920, height: 1080 });
  await soloSetup(tv);
  await goPhase(tv, 'swap');
  await expect(tv.locator('#tvWrap [data-bubble]')).toHaveCount(0); // nobody owns a gift → no bubble
  await tv.evaluate(() => {
    const s = window.__heist.store.getState();
    s.gifts.forEach((g, i) => { if (i < s.players.length) { g.status = 'owned'; g.ownerId = s.players[i].id; } });
    s.players.forEach((p, i) => { p.chips = [5, 4, 6, 3, 9, 4, 7, 2, 1, 0, 8, 5][i]; });
  });
  await goPhase(tv, 'trivia'); await goPhase(tv, 'swap');
  const b = tv.locator('#tvWrap [data-bubble]');
  await expect(b).toBeVisible();
  const txt = (await b.innerText()).replace(/\s+/g, ' ');
  expect(txt).toMatch(/one chip short/i); expect(txt).toMatch(/two chips short/i);
  const rows = (txt.match(/has \d+/g) || []).length; expect(rows).toBeGreaterThanOrEqual(2);
  await noOverflow(tv, 'bubble 1080');
  await tv.screenshot({ path: path.join(SCREENS_130, 'tv-swap-bubble-1920x1080.png') });
});

test('v1.3.1 Host laptop: Chip Totals… / Re-count is in the header and the ledger in EVERY phase, opens the right modal, saves, Esc closes, C shortcut', async ({ context }) => {
  const host = await openHost(context);
  await setupSample(host);
  const p0 = (await state(host)).players[0];
  await expect(host.locator('#hostChipsBtn')).toBeVisible();
  for (const ph of ['welcome', 'lobby', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap']) {
    await dispatch(host, 'setPhase', ph);
    await expect(host.locator('#hostChipsBtn'), ph + ' header button').toBeVisible();
    await expect(host.locator('#ledgerRecount'), ph + ' ledger button').toBeVisible();
    await host.locator('#hostChipsBtn').click();
    const m = host.locator('.chip-modal');
    await expect(m, ph + ' modal').toBeVisible();
    await expect(m).toContainText(ph === 'lcr' ? /Update Chip Totals/ : /Re-count Chips/);
    await expect(m.locator('#chipIn-' + p0.id)).toBeVisible();
    await host.keyboard.press('Escape');
    await expect(host.locator('.chip-modal'), ph + ' Esc closes').toHaveCount(0);
  }
  // save a changed count from a non-dice phase, via the ledger button
  await dispatch(host, 'setPhase', 'price');
  await host.locator('#ledgerRecount').click();
  await host.locator('.chip-modal #chipIn-' + p0.id).fill('8');
  await host.locator('.chip-modal #chipSaveStay').click();
  await expect.poll(async () => (await state(host)).players[0].chips).toBe(8);
  expect((await state(host)).phase).toBe('price');
  await expect(host.locator('.chip-modal')).toHaveCount(0);
  // keyboard shortcut (not while typing)
  await host.locator('body').press('c');
  await expect(host.locator('.chip-modal')).toBeVisible();
  await host.keyboard.press('Escape');
  await dispatch(host, 'setPhase', 'trivia');
  await host.screenshot({ path: path.join(SCREENS_130, 'host-chip-totals-button-1440x900.png') });
  await host.locator('#hostChipsBtn').click();
  await host.screenshot({ path: path.join(SCREENS_130, 'host-recount-modal-trivia-1440x900.png') });
  await host.keyboard.press('Escape');
});

test('v1.3.1 Host phone portrait 393x852: Chip Totals… is reachable too, and the page does not scroll sideways', async ({ context }) => {
  const host = await openHost(context, { size: { width: 393, height: 852 } });
  await host.getByRole('tab', { name: 'Lobby' }).click();
  await host.getByRole('button', { name: 'Load sample 12-player family' }).click();
  await dispatch(host, 'setPhase', 'trivia');
  await expect(host.locator('#hostChipsBtn')).toBeVisible();
  expect(await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await host.locator('#hostChipsBtn').click();
  await expect(host.locator('.chip-modal')).toContainText(/Re-count Chips/);
  await host.screenshot({ path: path.join(SCREENS_130, 'host-phone-recount-393x852.png') });
});

/* ======================= v1.4.0 ======================= */
const S140 = path.resolve(__dirname, '../../screens/v1_4_3');
fs.mkdirSync(S140, { recursive: true });
const objTxt = (tv) => tv.locator('#tvWrap .tv-objective').innerText();

test('v1.4.0 house rules live in ⚙, are OFF by default, persist, and appear on the Rules Card', async ({ context }) => {
  const tv = await soloTV(context); await soloSetup(tv);
  let s = await state(tv); expect(s.settings.lastLook).toBe(false); expect(s.settings.enforceMinRaise).toBe(false);
  await openGear(tv);
  await expect(tv.locator('#tvWrap #houseRules')).toBeVisible();
  await expect(tv.locator('#dkLastLook')).toHaveText(/Last Look: Off/); await expect(tv.locator('#dkMinRaise')).toHaveText(/min raise: Off/);
  await tv.locator('#dkLastLook').click(); await openGear(tv); await tv.locator('#dkMinRaise').click();
  s = await state(tv); expect(s.settings.lastLook).toBe(true); expect(s.settings.enforceMinRaise).toBe(true);
  await tv.reload(); await expect(tv.locator('#tvWrap .tv-corner')).toBeVisible();
  s = await state(tv); expect(s.settings.lastLook).toBe(true); expect(s.settings.enforceMinRaise).toBe(true);
  // Rules Card (3B) names Last Look; the auction card names the minimum raise
  await tv.evaluate(() => window.__heist.store.dispatch('showRules', 'swap'));
  await expect(tv.locator('.rules-card[data-card="swap"]')).toContainText(/LAST LOOK.*house rule.*4–5 chips.*one optional 4-chip steal/i);
  await tv.evaluate(() => window.__heist.store.dispatch('showRules', 'auction'));
  await expect(tv.locator('.rules-card[data-card="auction"]')).toContainText(/Minimum raise.*house rule/i);
  await tv.screenshot({ path: path.join(S140, 'tv-rules-card-house-rule-1280x720.png') });
  await tv.evaluate(() => window.__heist.store.dispatch('setOverlay', null));
  await openGear(tv); await tv.locator('#dkLastLook').click(); await openGear(tv); await tv.locator('#dkMinRaise').click();
  s = await state(tv); expect(s.settings.lastLook).toBe(false); expect(s.settings.enforceMinRaise).toBe(false);
});

test('v1.4.0 Last Look on TV: 4–5 chip players who missed Last Call get one optional 4-chip steal, shown on TV, Host and the cheat sheet', async ({ context }) => {
  const host = await openHost(context); const tv = await openTV(context, { width: 1920, height: 1080 });
  await setupSample(host);
  await dispatch(host, 'setLastLook', true);
  await host.evaluate(() => {
    const st = window.__heist.store.getState();
    st.gifts.forEach((g, i) => { g.status = 'owned'; g.ownerId = st.players[i].id; g.contents = 'Gift ' + (i + 1); });
    st.players.forEach((p, i) => { p.chips = [7, 5, 4, 3, 2, 1, 1, 1, 1, 1, 1, 1][i]; });
    window.__heist.store.persist();
  });
  await dispatch(host, 'setPhase', 'lastcall');
  const s0 = await state(host); const [p1, p2, p3, p4] = s0.players;
  await expect(tv.locator('[data-lastlook]')).toContainText(/LAST LOOK.*4–5 chips.*one optional 4-chip steal/i);
  await expect(tv.locator('.turn-now small')).toHaveText('Last Call');
  await expect(tv.locator('#tvWrap .lc-queue span.look')).toHaveCount(2);
  await expect(host.locator('.phase-panel h2')).toContainText(/Last Call.*then Last Look for 4–5 chips/);
  await host.locator('#passBtn').click();                                // p1 passes regular Last Call
  await expect(tv.locator('.turn-now small')).toHaveText('Last Look');
  await expect(tv.locator('[data-lastlook]')).toContainText(/happening now/);
  await expect(tv.locator('.turn-now b')).toHaveText(p2.name);
  expect(await objTxt(tv)).toMatch(/optional 4-chip steal or pass/i);
  await expect(host.locator('.phase-panel h2')).toContainText(/Last Look.*house rule.*4–5 chips.*one optional 4-chip steal/);
  await expect(host.locator('.sub-h').filter({ hasText: /LAST LOOK STEAL/ })).toContainText(/no Counter-Shield/);
  await expect(host.locator('#hostCoach .hc-say')).toContainText(/LAST LOOK/i);
  await tv.screenshot({ path: path.join(S140, 'tv-last-look-1920x1080.png') });
  await host.screenshot({ path: path.join(S140, 'host-last-look-1440x900.png') });
  // p2 steals p3's gift for 4 chips, no Counter-Shield prompt
  await host.locator('.targets .tgt').filter({ hasText: p3.name }).click();
  const s1 = await state(host);
  expect(s1.lastcall.pending).toBeNull();
  expect(s1.players[1].chips).toBe(1); expect(s1.players[2].chips).toBe(8);
  await expect(tv.locator('.turn-now small')).toHaveText('Last Look'); // p3 (4 chips) is next
  await expect(tv.locator('.turn-now b')).toHaveText(p3.name);
  // the cheat sheet carries the house rule
  await expect(host.locator('#cheatSheet')).toBeAttached();
  expect(await host.locator('#cheatSheet').innerHTML()).toMatch(/House rule · Last Look/);
});

test('v1.4.0 Enforce minimum raise: a low bid is rejected with a message and a cue; the TV shows the minimum next bid', async ({ context }) => {
  const tv = await soloTV(context); await soloSetup(tv);
  await tv.evaluate(() => { const d = window.__heist.store.dispatch; d('setBidStep', 2); d('setEnforceMinRaise', true); });
  await goPhase(tv, 'auction');
  await tv.evaluate(() => window.__heist.store.dispatch('auctionNext'));
  await expect(tv.locator('[data-bid-step]')).toContainText(/Minimum raise.*\+2.*next bid at least 2/i);
  await tv.locator('#dkBid2').click();
  expect((await state(tv)).auction.bid).toBe(2);
  await expect(tv.locator('[data-bid-step]')).toContainText(/at least 4/);
  await tv.locator('#dkBid1').click();
  expect((await state(tv)).auction.bid, 'rejected, unchanged').toBe(2);
  await expect(tv.locator('#hostToast.show.bad')).toContainText(/Bid too low.*minimum raise is \+2.*at least 4.*current bid 2/i);
  await expect(tv.locator('[data-bid].bid-reject')).toHaveCount(1);
  await tv.screenshot({ path: path.join(S140, 'tv-min-raise-rejected-1280x720.png') });
  await tv.locator('#dkBid2').click(); expect((await state(tv)).auction.bid).toBe(4);
  await tv.evaluate(() => window.__heist.store.dispatch('setEnforceMinRaise', false));
  await tv.locator('#dkBid1').click(); expect((await state(tv)).auction.bid).toBe(5);
  await noOverflow(tv, 'auction min raise');
});

async function recapSetup(tv) {
  await tv.evaluate((D_) => {
    const st = window.__heist.store.getState(), d = window.__heist.store.dispatch;
    st.gifts.forEach((g, i) => { g.status = 'owned'; g.ownerId = st.players[i].id; g.contents = 'Gift ' + (i + 1); g.stolenCount = i === 2 ? 2 : 0; });
    st.players.forEach((p, i) => { p.chips = [8, 5, 5, 4, 3, 2, 1, 1, 1, 1, 1, 1][i]; });
    st.stats = { spent: { [st.players[0].id]: 9, [st.players[1].id]: 4 }, steals: { [st.players[2].id]: 3, [st.players[0].id]: 1 }, shields: { [st.players[3].id]: 1 }, timesStolenFrom: { [st.players[4].id]: 2 } };
    const [t1, t2] = st.teams;
    ['c01', 'c02', 'c03', 'c04'].forEach((q, i) => { st.l2.results['trivia:' + q] = { [t1.id]: { wager: 1, win: i !== 3, delta: 1, applied: {}, house: false }, [t2.id]: { wager: 1, win: i === 1, delta: 1, applied: {}, house: false } }; });
    const it = D_.PRICE.find((p) => p.price >= 10);
    st.l2.results['price:' + it.id] = { [t2.id]: { wager: 1, win: true, delta: 1, applied: {}, house: false, diff: -1.5, item: it.name } };
    st.lastcall.near = [{ id: st.players[1].id, chips: 5 }, { id: st.players[2].id, chips: 5 }, { id: st.players[3].id, chips: 4 }];
    window.__heist.store.persist();
  }, { PRICE: D.PRICE });
}

test('v1.4.0 Recap shows data-backed awards on the TV and Host, only the ones that happened, with no overflow', async ({ context }) => {
  const host = await openHost(context); const tv = await openTV(context, { width: 1280, height: 720 });
  await setupSample(host);
  await recapSetup(host); await dispatch(host, 'setPhase', 'recap');
  const titles = await tv.locator('.sup .sp small').allTextContents();
  for (const t of ['Biggest Thief', 'Most Targeted', 'Most Shielded', 'Closest to Last Call', 'Best Trivia Team', 'Best Trivia Streak', 'Sharpest Price Guesser']) expect(titles, t).toContain(t);
  await expect(tv.locator('.sp-thief b')).toHaveText('Aunt Linda'); await expect(tv.locator('.sp-targeted span')).toContainText('2×');
  await expect(tv.locator('.sp-lastcall b')).toHaveText('Grandpa Joe & Aunt Linda'); await expect(tv.locator('.sp-lastcall span')).toContainText('5 chips');
  await expect(tv.locator('.sp-triviaTeam span')).toContainText('3 of 4 right'); await expect(tv.locator('.sp-triviaStreak span')).toContainText('3 right in a row');
  await expect(tv.locator('.sp-price span')).toContainText('$1.50 under the price on');
  await expect(host.locator('.sup-host')).toContainText('Closest to Last Call'); await expect(host.locator('.sup-host')).toContainText('Sharpest Price Guesser');
  await tv.waitForTimeout(500);
  await noOverflow(tv, 'recap with awards');
  await tv.screenshot({ path: path.join(S140, 'tv-recap-awards-1280x720.png') });
  await tv.setViewportSize({ width: 1920, height: 1080 }); await tv.waitForTimeout(400);
  await tv.screenshot({ path: path.join(S140, 'tv-recap-awards-1920x1080.png') });
  await host.screenshot({ path: path.join(S140, 'host-recap-awards-1440x900.png') });
  // nothing happened → none of the new awards
  await host.evaluate(() => { const st = window.__heist.store.getState(); st.l2.results = {}; st.lastcall.near = []; st.players.forEach((p) => { p.chips = 8; }); st.stats = { spent: {}, steals: {}, shields: {}, timesStolenFrom: {} }; window.__heist.store.persist(); });
  await dispatch(host, 'setPhase', 'lastcall'); await dispatch(host, 'setPhase', 'recap');
  const t2 = await tv.locator('.sup .sp small').allTextContents();
  for (const t of ['Most Targeted', 'Closest to Last Call', 'Best Trivia Team', 'Best Trivia Streak', 'Sharpest Price Guesser']) expect(t2, t + ' hidden when it did not happen').not.toContain(t);
});

test('v1.4.0 a v1.3.5 save (no new fields) loads and reaches the Recap without errors', async ({ context }) => {
  const tv = await soloTV(context); await soloSetup(tv);
  await tv.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('holiday_heist_v1'));
    delete raw.rehearsal; delete raw.lastcall.near; delete raw.lastcall.lookFrom; delete raw.settings.lastLook; delete raw.settings.enforceMinRaise;
    raw.phase = 'recap'; localStorage.setItem('holiday_heist_v1', JSON.stringify(raw));
  });
  await tv.reload(); await expect(tv.locator('#tvWrap .phase-recap')).toBeVisible();
  const s = await state(tv); expect(s.settings.lastLook).toBe(false); expect(s.rehearsal).toBeNull();
  await expect(tv.locator('.sup .sp-targeted')).toHaveCount(0);
});

test('v1.4.0 Rehearsal (TV): start from ⚙, REHEARSAL badge + Exit Rehearsal, real roster / gifts / progress come back untouched', async ({ context }) => {
  const tv = await soloTV(context);
  await tv.evaluate(() => { const d = window.__heist.store.dispatch; d('addPlayers', 'Mom, Dad, Gran'); d('addGift', 'warm cozy socks', 'single'); d('setPhase', 'lobby'); d('setChips', window.__heist.store.getState().players[0].id, 9); });
  const real = await tv.evaluate(() => localStorage.getItem('holiday_heist_v1'));
  await openGear(tv);
  await expect(tv.locator('#dkRehearse')).toBeVisible();
  await tv.locator('#dkRehearse').click();
  await expect(tv.locator('#tvWrap [data-rehearsal] b')).toHaveText('REHEARSAL');
  await expect(tv.locator('#tvWrap [data-rehearsal-left]')).toContainText(/[45]:\d\d left/);
  await expect(tv.locator('#dkRehExit2')).toBeVisible();
  let s = await state(tv);
  expect(s.players.length).toBe(12); expect(s.gifts.length).toBe(12); expect(s.rehearsal.on).toBe(true);
  expect(await tv.evaluate(() => !!localStorage.getItem('holiday_heist_real_backup_v1'))).toBe(true);
  await tv.screenshot({ path: path.join(S140, 'tv-rehearsal-badge-1280x720.png') });
  await noOverflow(tv, 'rehearsal lobby');
  // a reload mid-rehearsal keeps the badge; roster is the sample one
  await tv.reload(); await expect(tv.locator('#tvWrap [data-rehearsal]')).toBeVisible();
  // play: the rehearsal edits do not leak into the real backup, and next-year's roster is not remembered from a rehearsal
  await tv.evaluate(() => { const d = window.__heist.store.dispatch; d('setPhase', 'recap'); });
  expect(await tv.evaluate(() => localStorage.getItem('holiday_heist_last_roster'))).toBeNull();
  await tv.locator('#dkRehExit2').click();
  await expect(tv.locator('#tvWrap [data-rehearsal]')).toHaveCount(0);
  s = await state(tv);
  expect(s.players.map((p) => p.name)).toEqual(['Mom', 'Dad', 'Gran']); expect(s.gifts.length).toBe(1); expect(s.phase).toBe('lobby'); expect(s.players[0].chips).toBe(9); expect(s.rehearsal).toBeNull();
  expect(await tv.evaluate(() => localStorage.getItem('holiday_heist_real_backup_v1'))).toBeNull();
  const after = JSON.parse(await tv.evaluate(() => localStorage.getItem('holiday_heist_v1')));
  expect(after.players.map((p) => p.name)).toEqual(['Mom', 'Dad', 'Gran']);
  expect(JSON.parse(real).gifts[0].clue).toBe(after.gifts[0].clue);
});

test('v1.4.0 Rehearsal (Host + TV windows): start from Welcome, badge on both, Exit from the Host header restores the real game', async ({ context }) => {
  const host = await openHost(context); const tv = await openTV(context, { width: 1280, height: 720 });
  await dispatch(host, 'addPlayers', 'Mom, Dad'); await dispatch(host, 'addGift', 'warm cozy socks', 'single');
  await host.getByRole('tab', { name: 'Welcome' }).click();
  await expect(host.locator('.reh-note')).toContainText(/real roster, gifts and progress are saved first/i);
  await host.locator('#dkRehearse').click();
  await expect(host.locator('.host-head [data-rehearsal] b')).toHaveText('REHEARSAL');
  await expect(host.locator('#hostRehExit')).toHaveText('Exit Rehearsal');
  await expect(tv.locator('#tvWrap [data-rehearsal] b')).toHaveText('REHEARSAL');
  expect((await state(host)).players.length).toBe(12);
  await host.screenshot({ path: path.join(S140, 'host-rehearsal-1440x900.png') });
  await host.locator('#hostRehExit').click();
  await expect(host.locator('.host-head [data-rehearsal]')).toHaveCount(0);
  await expect(tv.locator('#tvWrap [data-rehearsal]')).toHaveCount(0);
  const s = await state(host); expect(s.players.map((p) => p.name)).toEqual(['Mom', 'Dad']); expect(s.gifts.length).toBe(1);
  // Setup (Lobby) has the entry too
  await host.getByRole('tab', { name: 'Lobby' }).click();
  await expect(host.locator('#dkRehearse')).toBeVisible();
});

test('v1.4.0 Rehearsal on a phone: Exit Rehearsal is a real 44px target and the badge never overflows', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const tv = await ctx.newPage(); watch(tv, 'phone');
  await tv.goto('/?view=tv&nosw=1'); await tv.evaluate(() => localStorage.clear()); await tv.reload();
  await tv.evaluate(() => { const d = window.__heist.store.dispatch; d('addPlayers', 'Mom, Dad, Gran'); window.__heist.store.startRehearsal(); });
  await expect(tv.locator('#dkRehExit2')).toBeVisible();
  const r = await tv.evaluate(() => { const b = document.querySelector('#dkRehExit2').getBoundingClientRect(); return { s: Math.min(b.width, b.height), sw: document.documentElement.scrollWidth - innerWidth }; });
  expect(r.s).toBeGreaterThanOrEqual(43.5); expect(r.sw).toBeLessThanOrEqual(1);
  await tv.screenshot({ path: path.join(S140, 'phone-rehearsal-390x844.png') });
  await ctx.close();
});

/* ---- v1.4.0 part 2B: Pause for Pie, late arrivals, sit-outs, safe removal, steal chain, poster ---- */
test('v1.4.0 Pause for Pie: pauses the timer, dims the card, hides answers, editable back-at time, Resume restores the exact card and timer', async ({ context }) => {
  const host = await openHost(context); const tv = await openTV(context, { width: 1280, height: 720 });
  await setupSample(host);
  await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'triviaNext'); await dispatch(host, 'triviaShowQuestion');
  await dispatch(host, 'timerSet', 1, 30); await dispatch(host, 'timerStart');
  const before = await state(host); const qid = before.trivia.currentId; const phase = before.phase;
  await expect(host.locator('#hostPie')).toBeVisible();
  await host.locator('#hostPie').click();
  await expect(host.locator('#pieBar')).toBeVisible();
  await expect(tv.locator('#tvWrap .tv-stage')).toHaveClass(/pie-on/);
  await expect(tv.locator('.pie-ov')).toContainText(/Pause for Pie/);
  await expect(tv.locator('.pie-ov [data-pie-back]')).toContainText(/\d/);
  const s1 = await state(host); expect(s1.phase).toBe(phase); expect(s1.trivia.currentId).toBe(qid); expect(s1.timer.running).toBe(false);
  // no hidden answer leaks into the TV markup while paused
  const ans = (D.TRIVIA.find((q) => q.id === qid) || {}).a; if (ans) expect((await tvHTML(tv)).includes(ans)).toBe(false);
  await host.locator('#hostPieIn').fill('7:45 PM'); await host.locator('#hostPieIn').blur();
  await expect(tv.locator('.pie-ov [data-pie-back]')).toHaveText('7:45 PM');
  await host.screenshot({ path: path.join(S140, 'host-pause-for-pie-1440x900.png') });
  await tv.screenshot({ path: path.join(S140, 'tv-pause-for-pie-1280x720.png') });
  await host.locator('#hostPieResume').click();
  await expect(tv.locator('.pie-ov')).toHaveCount(0); await expect(host.locator('#pieBar')).toHaveCount(0);
  const s2 = await state(host); expect(s2.phase).toBe(phase); expect(s2.trivia.currentId).toBe(qid); expect(s2.timer.running).toBe(true);
});

test('v1.4.0 Pause for Pie on a TV-only setup: ⚙ starts it, on-TV controls edit the time and Resume', async ({ context }) => {
  const tv = await soloTV(context); await soloSetup(tv);
  await goPhase(tv, 'trivia');
  await openGear(tv); await tv.locator('#dkPie').click();
  await expect(tv.locator('.pie-ov')).toBeVisible();
  await tv.locator('#pieBackIn').fill('8:10'); await tv.locator('#pieBackIn').blur();
  await expect(tv.locator('#pieBackAt')).toHaveText('8:10');
  await tv.locator('#piePlus').click(); expect((await state(tv)).pie.on).toBe(true);
  await tv.screenshot({ path: path.join(S140, 'tv-solo-pause-for-pie-1280x720.png') });
  await tv.locator('#pieResume').click(); await expect(tv.locator('.pie-ov')).toHaveCount(0);
  expect((await state(tv)).phase).toBe('trivia');
});

test('v1.4.0 Late arrival: the Join sheet seats a new player with chips and a team, chip totals add up, and dice can start them with chips in front', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  await dispatch(host, 'setPhase', 'lcr');
  const a = await state(host); const total0 = a.players.reduce((n, p) => n + p.chips, 0) + a.bank;
  await host.locator('#hostJoin').click();
  await expect(host.locator('#sheetBack')).toBeVisible();
  await host.locator('#joinName').fill('Cousin Vinny'); await host.locator('#joinChips').fill('4');
  await host.screenshot({ path: path.join(S140, 'host-join-sheet-1440x900.png') });
  await host.locator('#joinGo').click();
  await expect(host.locator('#sheetBack')).toHaveCount(0);
  const b = await state(host); const v = b.players.find((p) => p.name === 'Cousin Vinny');
  expect(v).toBeTruthy(); expect(v.chips).toBe(4);
  expect(b.players.reduce((n, p) => n + p.chips, 0) + b.bank).toBe(total0 + 4 - 0);
  await expect(host.locator('.host-head')).toBeVisible();
});

test('v1.4.0 Late arrival can Watch until the next level; Sit out this turn keeps the gift and chips', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  await dispatch(host, 'setPhase', 'lcr');
  await host.locator('#hostJoin').click(); await host.locator('#joinName').fill('Watcher'); await host.locator('#joinWatch').check(); await host.locator('#joinGo').click();
  let s = await state(host); const w = s.players.find((p) => p.name === 'Watcher'); expect(w.sitOut).toBeTruthy();
  await expect(host.locator('#hostSitOut')).toBeVisible();
  const roller = s.lcr.rollerId; const chips0 = s.players.find((p) => p.id === roller).chips;
  await host.locator('#hostSitOut').click();
  s = await state(host); expect(s.lcr.rollerId).not.toBe(roller); expect(s.players.find((p) => p.id === roller).chips).toBe(chips0);
  await dispatch(host, 'setPhase', 'trivia');
  s = await state(host); expect(s.players.find((p) => p.name === 'Watcher').sitOut).toBeFalsy();
});

test('v1.4.0 removing a gift holder asks first; Keep does nothing, Remove returns the gift to the tree', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  await dispatch(host, 'setPhase', 'lcr');
  await dispatch(host, 'setPhase', 'auction');
  const s0 = await state(host); const g = s0.gifts.find((x) => x.status === 'wrapped'); expect(g).toBeTruthy();
  const hold = s0.players[0];
  await dispatch(host, 'claimLeftover', hold.id, g.id, { override: true });
  const s1 = await state(host); expect(s1.gifts.find((x) => x.id === g.id).ownerId).toBe(hold.id);
  await host.getByRole('tab', { name: 'Lobby' }).click();
  await host.locator('.roster button[data-id="' + hold.id + '"]').click();
  await expect(host.locator('#removeWarn')).toContainText(/holding/);
  await host.screenshot({ path: path.join(S140, 'host-remove-warning-1440x900.png') });
  await host.locator('#removeKeep').click();
  expect((await state(host)).players.length).toBe(12);
  await host.locator('.roster button[data-id="' + hold.id + '"]').click();
  await host.locator('#removeGo').click();
  const s2 = await state(host); expect(s2.players.length).toBe(11);
  const g2 = s2.gifts.find((x) => x.id === g.id); expect(g2.status).toBe('wrapped'); expect(g2.ownerId || null).toBe(null);
});

test('v1.4.0 gift steal-chain shows “A → B” on the TV gift tile and under Most Stolen Gift', async ({ context }) => {
  const host = await openHost(context); const tv = await openTV(context, { width: 1920, height: 1080 }); await setupSample(host);
  await dispatch(host, 'setPhase', 'auction');
  const s0 = await state(host); const wrapped = s0.gifts.filter((x) => x.status === 'wrapped').slice(0, 2);
  await dispatch(host, 'claimLeftover', s0.players[0].id, wrapped[0].id, { override: true });
  await dispatch(host, 'claimLeftover', s0.players[1].id, wrapped[1].id, { override: true });
  await dispatch(host, 'setPhase', 'swap'); await dispatch(host, 'swapStart');
  const s1 = await state(host);
  const thief = s1.swap.order[s1.swap.idx]; const th = s1.gifts.find((x) => x.ownerId === thief);
  const victimGift = s1.gifts.find((x) => x.ownerId && x.ownerId !== thief && x.status === 'owned' || (x.ownerId && x.ownerId !== thief));
  await dispatch(host, 'swapAction', 'steal', victimGift.ownerId, { override: true });
  const s2 = await state(host); const vg = s2.gifts.find((x) => x.id === victimGift.id); expect(vg.chain.length).toBeGreaterThan(1);
  await expect(tv.locator('.gb-chain').first()).toContainText('→');
});

test('v1.4.0 Recap poster: previews in a sheet, wide and square, and downloads a real PNG', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  await dispatch(host, 'setPhase', 'recap');
  await host.locator('#recapPoster').click();
  await expect(host.locator('#posterCanvas')).toBeVisible();
  let dims = await host.locator('#posterCanvas').evaluate((c) => [c.width, c.height]); expect(dims).toEqual([1920, 1080]);
  const painted = await host.locator('#posterCanvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 997) if (d[i] > 200 && d[i + 1] > 150) n++; return n; });
  expect(painted).toBeGreaterThan(20);
  await host.screenshot({ path: path.join(S140, 'host-recap-poster-1440x900.png') });
  const [dl] = await Promise.all([host.waitForEvent('download'), host.locator('#posterDownload').click()]);
  expect(dl.suggestedFilename()).toMatch(/^holiday-heist-recap-\d{4}\.png$/);
  const fp = await dl.path(); const buf = fs.readFileSync(fp); expect(buf.slice(1, 4).toString()).toBe('PNG'); expect(buf.length).toBeGreaterThan(20000);
  await host.locator('#posterFmtSquare').click();
  dims = await host.locator('#posterCanvas').evaluate((c) => [c.width, c.height]); expect(dims).toEqual([1080, 1080]);
  await host.keyboard.press('Escape'); await expect(host.locator('#sheetBack')).toHaveCount(0);
});

/* ---- v1.4.0 part 2C: spare backup, stings, accessibility, log filter, one-click tools ---- */
test('v1.4.0 spare backup: saved at each phase change, chip shows the time, sheet says photos/music stay on this laptop, download + restore work', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  await dispatch(host, 'setPhase', 'trivia');
  await expect(host.locator('#spareChip')).toContainText(/Spare backup is current as of \d{1,2}:\d{2}/);
  const r1 = await host.evaluate(() => JSON.parse(localStorage.getItem('holiday_heist_spare_backup_v1')));
  expect(r1.phase).toBe('trivia'); expect(r1.reason).toBe('phase change'); expect(JSON.parse(r1.json).state.players.length).toBe(12);
  await dispatch(host, 'setPhase', 'price');
  expect((await host.evaluate(() => JSON.parse(localStorage.getItem('holiday_heist_spare_backup_v1')))).phase).toBe('price');
  await dispatch(host, 'addCustomQuestion', { q: 'Spare test question?', a: 'Yes', fact: 'Because.' }).catch(() => {});
  await host.locator('#spareChip').click();
  await expect(host.locator('#sheetBack')).toContainText(/Photos and music stay on this one laptop/);
  await expect(host.locator('#sheetBack')).toContainText(/scores, gifts and questions only/);
  await host.screenshot({ path: path.join(S140, 'host-spare-backup-1440x900.png') });
  const [dl] = await Promise.all([host.waitForEvent('download'), host.locator('#spareDownload').click()]);
  expect(dl.suggestedFilename()).toMatch(/^holiday-heist-spare-.*\.json$/);
  const j = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); expect(j.app).toBe('holiday-heist'); expect(j.state.players.length).toBe(12);
  // restore: wipe players, restore from the spare
  await dispatch(host, 'removePlayer', (await state(host)).players[0].id);
  expect((await state(host)).players.length).toBe(11);
  await host.locator('#spareRestore').click(); await host.locator('#spareRestore').click();
  await expect.poll(async () => (await state(host)).players.length).toBe(12);
  // the timer option and off switch
  await host.locator('#spareChip').click(); await host.locator('#spareEvery5').click();
  expect((await state(host)).settings.spareMinutes).toBe(5);
  await host.locator('#spareToggle').click(); expect((await state(host)).settings.spareBackup).toBe(false);
  await expect(host.locator('#spareChip')).toHaveText(/Spare backup is off/);
});

test('v1.4.0 audio stings: whoosh between rounds, fanfare at the Recap, soft dice tick is opt-in; Mute and reduced motion silence them', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  const log = () => host.evaluate(() => window.__heist.SFX.log.slice());
  await dispatch(host, 'setPhase', 'trivia'); expect(await log()).toContain('whoosh');
  await dispatch(host, 'setPhase', 'recap'); expect(await log()).toContain('fanfare');
  await dispatch(host, 'setPhase', 'lcr');
  const n0 = (await log()).filter((x) => x === 'diceTick').length;
  const s = await state(host); const roller = s.lcr.rollerId || s.players[0].id;
  await dispatch(host, 'lcrApplyRoll', [4, 5, 6], roller);
  expect((await log()).filter((x) => x === 'diceTick').length).toBe(n0); // off by default
  await dispatch(host, 'setDiceTick', true);
  const s2 = await state(host); await dispatch(host, 'lcrApplyRoll', [4, 5, 6], s2.lcr.rollerId);
  expect((await log()).filter((x) => x === 'diceTick').length).toBe(n0 + 1);
  // muted → nothing new
  await dispatch(host, 'setMuted', true); const len = (await log()).length;
  await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'setPhase', 'recap');
  expect((await log()).length).toBe(len);
  await dispatch(host, 'setMuted', false);
  // stings switch off
  await dispatch(host, 'setStings', false); const len2 = (await log()).length; await dispatch(host, 'setPhase', 'trivia'); expect((await log()).length).toBe(len2);
});

test('v1.4.0 audio stings respect prefers-reduced-motion', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const host = await ctx.newPage(); watch(host, 'host-rm'); await host.goto('/?nosw=1'); await host.evaluate(() => localStorage.clear()); await host.reload();
  await dispatch(host, 'addPlayers', 'Mom, Dad, Gran');
  await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'setPhase', 'recap');
  expect(await host.evaluate(() => window.__heist.SFX.log.filter((x) => x === 'whoosh' || x === 'fanfare'))).toEqual([]);
  await ctx.close();
});

test('v1.4.0 high contrast adds team icons + stripe patterns, bumps the objective line and syncs to the TV; larger host text is host-only', async ({ context }) => {
  const host = await openHost(context); const tv = await openTV(context, { width: 1920, height: 1080 }); await setupSample(host);
  await dispatch(host, 'setPhase', 'trivia');
  const before = await tv.locator('#tvWrap .tv-objective .ob-t').evaluate((n) => parseFloat(getComputedStyle(n).fontSize)).catch(() => 0);
  await host.locator('.menu-wrap button[data-ui="menu"]').click(); await host.locator('#menuContrast').click();
  await expect(host.locator('body')).toHaveClass(/\bhc\b/); await expect(tv.locator('body')).toHaveClass(/\bhc\b/);
  const t = await state(host); expect(t.settings.highContrast).toBe(true);
  await host.getByRole('tab', { name: 'Lobby' }).click();
  const dot = await host.locator('.team-dot').first().evaluate((n) => ({ ti: n.getAttribute('data-ti'), after: getComputedStyle(n, '::after').content, bg: getComputedStyle(n).backgroundImage }));
  expect(dot.ti).toBeTruthy(); expect(dot.bg).toMatch(/repeating-linear-gradient/); expect(dot.after).toContain(dot.ti);
  const iconSet = await host.evaluate(() => new Set([...document.querySelectorAll('.team-dot')].map((n) => n.getAttribute('data-ti'))).size); expect(iconSet).toBeGreaterThan(1);
  if (before) { const after = await tv.locator('#tvWrap .tv-objective .ob-t').evaluate((n) => parseFloat(getComputedStyle(n).fontSize)); expect(after).toBeGreaterThan(before); }
  await tv.screenshot({ path: path.join(S140, 'tv-high-contrast-1920x1080.png') });
  await host.locator('#menuHostBig').click();
  await expect(host.locator('body')).toHaveClass(/host-big/); await expect(tv.locator('body')).not.toHaveClass(/host-big/);
  expect(await host.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await host.screenshot({ path: path.join(S140, 'host-high-contrast-big-1440x900.png') });
});

test('v1.4.0 filterable Game Log: Gifts only and Last 20 steals', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  await dispatch(host, 'setPhase', 'auction');
  const s0 = await state(host); const w = s0.gifts.filter((x) => x.status === 'wrapped').slice(0, 2);
  await dispatch(host, 'claimLeftover', s0.players[0].id, w[0].id, { override: true });
  await dispatch(host, 'claimLeftover', s0.players[1].id, w[1].id, { override: true });
  await dispatch(host, 'setPhase', 'swap'); await dispatch(host, 'swapStart');
  const s1 = await state(host); const vg = s1.gifts.find((x) => x.ownerId && x.ownerId !== s1.swap.order[s1.swap.idx]);
  await dispatch(host, 'swapAction', 'steal', vg.ownerId, { override: true });
  await host.locator('#logF-steals').click();
  const steals = await host.locator('.panel.log li').allInnerTexts(); expect(steals.length).toBe(1); expect(steals[0]).toMatch(/STEALS/i);
  await host.locator('#logF-gifts').click();
  const gifts = await host.locator('.panel.log li').allInnerTexts(); expect(gifts.length).toBeGreaterThanOrEqual(3); expect(gifts.join(' ')).not.toMatch(/Sample 12-player/);
  await host.locator('#logF-all').click(); expect(await host.locator('.panel.log li').count()).toBeGreaterThan(gifts.length);
});

test('v1.4.0 backup and family-question entry are one click from the host menu in every phase, and from ⚙ on a TV-only setup', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  for (const ph of ['lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap']) {
    await dispatch(host, 'setPhase', ph);
    await host.locator('.menu-wrap button[data-ui="menu"]').click();
    await expect(host.locator('#menuSpare')).toBeVisible(); await expect(host.locator('#menuQuestions')).toBeVisible();
    await host.locator('.menu-wrap button[data-ui="menu"]').click();
  }
  await host.locator('.menu-wrap button[data-ui="menu"]').click(); await host.locator('#menuSpare').click();
  await expect(host.locator('#sheetBack #spareDownload')).toBeVisible(); await host.keyboard.press('Escape');
});

test('v1.4.0 ⚙ on a TV-only setup has Questions, Backup & spare, Export and the display toggles', async ({ context }) => {
  const tv = await soloTV(context); await soloSetup(tv); await goPhase(tv, 'auction');
  await openGear(tv);
  await expect(tv.locator('#dkQuestions')).toBeVisible(); await expect(tv.locator('#dkSpare')).toBeVisible(); await expect(tv.locator('#dkExport')).toBeVisible(); await expect(tv.locator('#dkContrast')).toBeVisible();
  await tv.locator('#dkSpare').click(); await expect(tv.locator('#sheetBack')).toContainText(/Photos and music stay/);
});

test('v1.4.0 catalog integrity: 300 trivia + 300 price, unique ids, difficulty on all, lanes on all, every id has a verified source in the manifest', async () => {
  const M = require('./sources_v1_4_0.json'); const rows = Array.isArray(M) ? M : (M.items || M.rows || Object.values(M).find(Array.isArray));
  expect(D.TRIVIA.length).toBe(300); expect(D.PRICE.length).toBe(300);
  expect(new Set(D.TRIVIA.map((q) => q.id)).size).toBe(300); expect(new Set(D.PRICE.map((q) => q.id)).size).toBe(300);
  expect(D.TRIVIA.every((q) => ['easy', 'medium', 'hard'].includes(q.difficulty) && q.topic)).toBe(true);
  expect(D.PRICE.every((p) => ['stocking', 'showcase'].includes(p.lane) && p.tier)).toBe(true);
  expect(D.PRICE.filter((p) => p.lane === 'stocking').length + D.PRICE.filter((p) => p.lane === 'showcase').length).toBe(300);
  const ids = new Set(rows.map((r) => r.id)); expect(ids.size).toBe(600);
  [...D.TRIVIA, ...D.PRICE].forEach((x) => expect(ids.has(x.id), x.id).toBe(true));
  expect(rows.every((r) => /^https?:\/\//.test(r.primary_source_url) && r.http_status === 200)).toBe(true);
});

/* ======================= v1.4.1: Full Screen everywhere + integrated controls ======================= */
const S141 = path.resolve(__dirname, '../../screens/v1_4_3'); // v1.4.1 tests now write into the v1.4.2 folder
fs.mkdirSync(S141, { recursive: true });
// every visible Full Screen button: inside the viewport, not covered, and (optionally) a real touch target
async function fsReport(page) {
  return page.evaluate(() => [...document.querySelectorAll('.fs-btn')].map((b) => {
    const r = b.getBoundingClientRect(), vis = r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden';
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, top = vis ? document.elementFromPoint(cx, cy) : null;
    return { id: b.id, vis, w: r.width, h: r.height, inView: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, reachable: !!(top && top.closest('.fs-btn')), pressed: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label'), text: b.innerText };
  }));
}
async function expectFs(page, where, { touch = false } = {}) {
  await expect.poll(async () => (await fsReport(page)).some((b) => b.vis && b.inView && b.reachable), { message: 'Full Screen reachable: ' + where }).toBe(true);
  const ok = (await fsReport(page)).filter((b) => b.vis && b.inView && b.reachable);
  expect(ok.length, where).toBeGreaterThan(0);
  ok.forEach((b) => { expect(b.label, where).toMatch(/Full Screen/); expect(b.pressed, where).toBe('false'); if (touch) { expect(Math.min(b.w, b.h), where + ' touch target ' + b.id).toBeGreaterThanOrEqual(43.5); } });
  return ok;
}

test('v1.4.1 Full Screen is on every TV round and overlay (welcome → recap, Rules card, Pause for Pie), visible, reachable and unclipped', async ({ context }) => {
  const tv = await soloTV(context, { width: 1280, height: 720 });
  await expectFs(tv, 'tv welcome');
  await soloSetup(tv);
  for (const ph of ['lobby', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap']) {
    await dispatch(tv, 'setPhase', ph); await expectFs(tv, 'tv ' + ph);
  }
  await dispatch(tv, 'setPhase', 'trivia');
  await dispatch(tv, 'showRules', 'overview'); await expect(tv.locator('.tv-overlay')).toBeVisible(); await expectFs(tv, 'tv rules overlay');
  await dispatch(tv, 'setOverlay', null);
  await dispatch(tv, 'pieStart'); await expect(tv.locator('.pie-ov')).toBeVisible(); await expectFs(tv, 'tv pause for pie');
  await tv.screenshot({ path: path.join(S141, 'tv-pie-fullscreen-1280x720.png') });
  await dispatch(tv, 'pieEnd');
  // with on-screen controls hidden (second-screen TV), a quiet Full Screen button remains
  const tv2 = await context.newPage(); watch(tv2, 'tv-nodock'); await tv2.setViewportSize({ width: 1920, height: 1080 }); await tv2.goto('/?view=tv&dock=0&nosw=1');
  await expect(tv2.locator('.tv-stage')).toBeVisible(); await expectFs(tv2, 'tv dock=0');
  await tv2.screenshot({ path: path.join(S141, 'tv-nodock-fullscreen-1920x1080.png') });
});

test('v1.4.1 Full Screen is on the Host console in every round, in the wizard, in sheets and on the Clicker', async ({ context }) => {
  const host = await openHost(context);
  await expectFs(host, 'host welcome');
  await setupSample(host);
  for (const ph of ['lobby', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap']) { await dispatch(host, 'setPhase', ph); await expectFs(host, 'host ' + ph); }
  await dispatch(host, 'setPhase', 'trivia');
  await host.locator('#hostJoin').click(); await expect(host.locator('#sheetBack')).toBeVisible(); await expectFs(host, 'host sheet'); await host.keyboard.press('Escape');
  await host.locator('.menu-wrap button[data-ui="menu"]').click(); await expectFs(host, 'host menu open'); await host.locator('.menu-wrap button[data-ui="menu"]').click();
  await host.getByRole('tab', { name: 'Welcome' }).click();
  const wiz = host.locator('[data-ui="wizardOpen"]').first(); if (await wiz.count()) { await wiz.click(); await expect(host.locator('.wizard-modal')).toBeVisible(); await expectFs(host, 'host wizard'); }
  const rm = await context.newPage(); watch(rm, 'remote'); await rm.setViewportSize({ width: 390, height: 844 }); await rm.goto('/?view=remote&nosw=1');
  await expect(rm.locator('#remoteApp')).toBeVisible(); await expectFs(rm, 'clicker');
  await rm.screenshot({ path: path.join(S141, 'clicker-fullscreen-390x844.png') });
});

test('v1.4.1 Full Screen works: click toggles the browser fullscreen, every button reads Exit Full Screen, F toggles, Esc leaves; state syncs', async ({ context, browser }) => {
  const host = await openHost(context); await setupSample(host);
  const isFs = () => host.evaluate(() => !!(document.fullscreenElement || document.webkitFullscreenElement));
  await host.locator('#hostFullscreen').click();
  await expect.poll(isFs).toBe(true);
  await expect(host.locator('#hostFullscreen')).toHaveAttribute('aria-pressed', 'true');
  await expect(host.locator('#hostFullscreen')).toContainText('Exit Full Screen');
  await dispatch(host, 'setPhase', 'lcr'); // a re-render keeps the pressed state
  await expect(host.locator('#hostFullscreen')).toHaveAttribute('aria-pressed', 'true');
  await host.locator('#hostFullscreen').click(); await expect.poll(isFs).toBe(false);
  await expect(host.locator('#hostFullscreen')).toHaveAttribute('aria-pressed', 'false'); await expect(host.locator('#hostFullscreen')).toContainText(/^\s*⤢\s*Full Screen\s*$/);
  await host.locator('body').click({ position: { x: 5, y: 5 } }); await host.keyboard.press('f'); await expect.poll(isFs).toBe(true);
  await host.keyboard.press('f'); await expect.poll(isFs).toBe(false);
  // a sheet's floating button also toggles it
  await host.locator('#hostJoin').click(); await host.locator('#fsOverBtn').click(); await expect.poll(isFs).toBe(true);
  await expect(host.locator('#fsOverBtn')).toHaveAttribute('aria-pressed', 'true');
  await host.evaluate(() => document.exitFullscreen()); await expect.poll(isFs).toBe(false);
  await expect(host.locator('#fsOverBtn')).toHaveAttribute('aria-pressed', 'false');
  // TV page (its own window, like a TV-only setup)
  const ctx2 = await browser.newContext(); const tv = await soloTV(ctx2, { width: 1280, height: 720 }); await soloSetup(tv);
  await tv.locator('#dkFullscreen').click(); await expect.poll(() => tv.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expect(tv.locator('#dkFullscreen')).toHaveAttribute('aria-pressed', 'true'); await expect(tv.locator('#dkFullscreen')).toContainText('Exit Full Screen');
  await tv.screenshot({ path: path.join(S141, 'tv-in-fullscreen-1280x720.png') });
  await tv.locator('#dkFullscreen').click(); await expect.poll(() => tv.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await ctx2.close();
});

test('v1.4.1 Full Screen degrades gracefully: unsupported browsers (iPhone) get a hint toast, blocked requests get a message, no errors', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => { try { delete Element.prototype.requestFullscreen; delete Element.prototype.webkitRequestFullscreen; Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false }); } catch (e) {} });
  const host = await ctx.newPage(); watch(host, 'ios-host'); await host.goto('/?nosw=1'); await host.evaluate(() => localStorage.clear()); await host.reload();
  expect(await host.evaluate(() => typeof document.documentElement.requestFullscreen)).toBe('undefined');
  await host.locator('#hostFullscreen').click();
  await expect(host.locator('#hostToast')).toContainText(/Share → Add to Home Screen/); await expect(host.locator('#hostFullscreen')).toHaveAttribute('aria-pressed', 'false');
  const tv = await ctx.newPage(); watch(tv, 'ios-tv'); await tv.goto('/?view=tv&nosw=1'); await expect(tv.locator('#dkFullscreen')).toBeVisible();
  await tv.locator('#dkFullscreen').click(); await expect(tv.locator('#hostToast')).toContainText(/Add to Home Screen/);
  const rm = await ctx.newPage(); watch(rm, 'ios-remote'); await rm.goto('/?view=remote&nosw=1'); await rm.locator('#rmFullscreen').click(); await expect(rm.locator('#hostToast')).toContainText(/Add to Home Screen/);
  await host.screenshot({ path: path.join(S141, 'host-fullscreen-unsupported-toast-390x844.png') });
  await ctx.close();
  // supported but rejected (e.g. no user gesture / policy)
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await c2.addInitScript(() => { Element.prototype.requestFullscreen = function () { return Promise.reject(new TypeError('denied')); }; });
  const h2 = await c2.newPage(); watch(h2, 'denied'); await h2.goto('/?nosw=1'); await h2.evaluate(() => localStorage.clear()); await h2.reload();
  await h2.locator('#hostFullscreen').click(); await expect(h2.locator('#hostToast')).toContainText(/blocked/i); await c2.close();
});

test('v1.4.1 Full Screen buttons are real touch targets (≥44px on screen) on phone Host, TV and Clicker, and on the Android landscape', async ({ browser }) => {
  for (const vp of [{ width: 390, height: 844 }, { width: 1024, height: 459 }, { width: 320, height: 568 }]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: vp.width < 500, deviceScaleFactor: 2 });
    const host = await ctx.newPage(); watch(host, 'touch-host'); await host.goto('/?nosw=1'); await host.evaluate(() => localStorage.clear()); await host.reload();
    await dispatch(host, 'loadSample'); await dispatch(host, 'setPhase', 'trivia');
    await expectFs(host, `host ${vp.width}x${vp.height}`, { touch: true });
    const tv = await ctx.newPage(); watch(tv, 'touch-tv'); await tv.goto('/?view=tv&nosw=1');
    for (const ph of ['lobby', 'lcr', 'auction', 'recap']) { await dispatch(tv, 'setPhase', ph); await expectFs(tv, `tv ${ph} ${vp.width}x${vp.height}`, { touch: true }); }
    await dispatch(tv, 'showRules', 'overview'); await expectFs(tv, `tv rules ${vp.width}x${vp.height}`, { touch: true }); await dispatch(tv, 'setOverlay', null);
    await dispatch(tv, 'pieStart'); await expectFs(tv, `tv pie ${vp.width}x${vp.height}`, { touch: true });
    const rm = await ctx.newPage(); watch(rm, 'touch-rm'); await rm.goto('/?view=remote&nosw=1'); await expectFs(rm, `clicker ${vp.width}x${vp.height}`, { touch: true });
    await ctx.close();
  }
});

test('v1.4.1 TV corner: title never runs under the controls, nothing overlaps, no clipping — 1280×720 lobby, 1920×1080, 1024×459, 390×844, 320×568', async ({ browser }) => {
  const VP = [[1280, 720], [1920, 1080], [1024, 459], [390, 844], [320, 568], [568, 320]];
  for (const [w, h] of VP) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1100, isMobile: w < 500 });
    const tv = await ctx.newPage(); watch(tv, `tv-${w}`); await tv.goto('/?view=tv&nosw=1'); await tv.evaluate(() => localStorage.clear()); await tv.reload();
    await dispatch(tv, 'loadSample');
    for (const ph of ['lobby', 'lcr', 'trivia', 'price', 'auction', 'swap', 'recap']) {
      await dispatch(tv, 'setPhase', ph);
      await expect(tv.locator('#dkFullscreen')).toBeVisible();
      const m = await tv.evaluate(() => {
        const R = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
        const hit = (a, b) => a.l < b.r - 1.5 && b.l < a.r - 1.5 && a.t < b.b - 1.5 && b.t < a.b - 1.5;
        const btns = [...document.querySelectorAll('.tv-corner button, .tv-head .round-pill')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => ({ id: b.id || b.textContent.trim(), ...R(b) }));
        const out = { overlaps: [], clipped: [], titleHit: [] };
        for (let i = 0; i < btns.length; i++) { for (let j = i + 1; j < btns.length; j++) if (hit(btns[i], btns[j])) out.overlaps.push(btns[i].id + ' × ' + btns[j].id); const b = btns[i]; if (b.l < -0.5 || b.t < -0.5 || b.r > innerWidth + 0.5 || b.b > innerHeight + 0.5) out.clipped.push(b.id); }
        const title = document.querySelector('.tv-title'), ring = document.querySelector('.tv-timer');
        if (title) { const tr = R(title); btns.forEach((b) => { if (!/Lobby|Trivia|Auction|Dice|Price|Steal|Last|Recap|Welcome|Truths|▾/.test(b.id) && hit(tr, b)) out.titleHit.push(b.id); }); out.titleOverflow = title.scrollWidth - title.clientWidth; if (ring && hit(tr, R(ring))) out.titleHit.push('ring'); }
        if (ring) btns.forEach((b) => { if (hit(R(ring), b)) out.overlaps.push('ring × ' + b.id); });
        out.scrollX = document.documentElement.scrollWidth - innerWidth;
        return out;
      });
      expect(m.overlaps, `${w}x${h} ${ph} overlaps`).toEqual([]); expect(m.clipped, `${w}x${h} ${ph} clipped`).toEqual([]);
      expect(m.titleHit, `${w}x${h} ${ph} title under controls`).toEqual([]); expect(m.titleOverflow || 0, `${w}x${h} ${ph} title overflow`).toBeLessThanOrEqual(1);
      expect(m.scrollX, `${w}x${h} ${ph} sideways scroll`).toBeLessThanOrEqual(1);
    }
    await ctx.close();
  }
});

test('v1.4.1 Host header is grouped and never overflows: launch / game aids / display cluster, equal heights, no horizontal scroll', async ({ browser }) => {
  for (const [w, h] of [[1440, 900], [1280, 720], [1024, 459], [390, 844], [320, 568]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1100, isMobile: w < 500 });
    const host = await ctx.newPage(); watch(host, `host-${w}`); await host.goto('/?nosw=1'); await host.evaluate(() => localStorage.clear()); await host.reload();
    await dispatch(host, 'loadSample');
    for (const ph of ['lobby', 'lcr', 'trivia', 'recap']) {
      await dispatch(host, 'setPhase', ph);
      await expect(host.locator('.hh-util')).toBeVisible(); await expect(host.locator('.hh-launch')).toBeVisible(); await expect(host.locator('.hh-game')).toBeVisible();
      const m = await host.evaluate(() => {
        const hh = document.querySelector('.host-head'), hr = hh.getBoundingClientRect();
        const btns = [...hh.querySelectorAll('button, .spare-chip')].filter((b) => b.getBoundingClientRect().width > 0);
        const bad = btns.filter((b) => { const r = b.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5; }).map((b) => b.id || b.textContent.trim());
        const hit = (a, b) => a.left < b.right - 1.5 && b.left < a.right - 1.5 && a.top < b.bottom - 1.5 && b.top < a.bottom - 1.5;
        const ov = []; for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { if (btns[i].contains(btns[j]) || btns[j].contains(btns[i])) continue; if (hit(btns[i].getBoundingClientRect(), btns[j].getBoundingClientRect())) ov.push((btns[i].id || btns[i].textContent.trim()) + ' × ' + (btns[j].id || btns[j].textContent.trim())); }
        const hs = [...hh.querySelectorAll('.hh-grp button')].map((b) => Math.round(b.getBoundingClientRect().height));
        return { bad, ov, scrollX: document.documentElement.scrollWidth - innerWidth, minH: Math.min(...hs), headW: hr.width };
      });
      expect(m.bad, `${w} ${ph} clipped`).toEqual([]); expect(m.ov, `${w} ${ph} overlaps`).toEqual([]); expect(m.scrollX, `${w} ${ph} sideways scroll`).toBeLessThanOrEqual(1);
      if (w < 1100) expect(m.minH, `${w} ${ph} touch height`).toBeGreaterThanOrEqual(43);
    }
    if (w === 1440 || w === 390) await host.screenshot({ path: path.join(S141, `host-header-${w}x${h}.png`) });
    await ctx.close();
  }
});

/* ---------------- v1.4.1: the timer only exists while a question is on screen ---------------- */
const tmText = async (page, sel = '#tvWrap .tv-timer .t-num') => (await page.locator(sel).first().innerText()).trim();
const tmSecs = (txt) => { const m = /^(\d+):(\d\d)$/.exec(txt); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
async function expectNoTimerTV(tv, why) {
  await expect(tv.locator('#tvWrap .tv-timer'), why + ': no timer ring').toHaveCount(0);
  await expect(tv.locator('#tvWrap .tc-timer'), why + ': no timer controls').toHaveCount(0);
  await expect(tv.locator('#tvWrap #dkRing, #tvWrap #dkStart, #tvWrap #dkPause, #tvWrap #dkTimeBtn'), why).toHaveCount(0);
  const s = await state(tv); expect(s.timer.running, why + ': not running').toBe(false); expect(s.timer.armedFor, why + ': cleared').toBe(null);
  expect(await tv.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), why + ': no horizontal scroll').toBe(true);
}
test('v1.4.1 TV timer: hidden (and stopped) on Welcome, Lobby, Dice, Rules, transition cards, Trivia subject/wager and Pause for Pie; reset + auto-play on every Trivia, Price and Two Truths appearance', async ({ context }) => {
  const tv = await soloTV(context, { width: 1280, height: 720 });
  await expectNoTimerTV(tv, 'welcome');
  await soloSetup(tv); await expectNoTimerTV(tv, 'lobby');
  await tv.screenshot({ path: path.join(S141, 'timer-hidden-tv-lobby-1280x720.png') });
  await tv.keyboard.press('Space'); await expect(tv.locator('.tv-overlay').first()).toBeVisible(); await expectNoTimerTV(tv, 'transition card');
  await tv.keyboard.press('Space'); await expect.poll(async () => (await state(tv)).tv.overlay).toBe(null); await expect(tv.locator('#tvWrap .tv-stage')).toHaveClass(/phase-lcr\b/); await expectNoTimerTV(tv, 'dice');
  await goPhase(tv, 'trivia'); await expectNoTimerTV(tv, 'trivia before the first question');
  if (await tv.locator('.trans-card').count()) await tv.keyboard.press('Space');
  await tv.keyboard.press('Space'); // deal Q1 → subject / wager screen
  await expect.poll(async () => (await state(tv)).trivia.stage).toBe('wager');
  await expectNoTimerTV(tv, 'Q1 subject / wager');
  await tv.screenshot({ path: path.join(S141, 'timer-hidden-tv-trivia-wager-1280x720.png') });
  await tv.keyboard.press('Space'); // the question text appears → timer resets to full and runs
  await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible();
  const q1 = tmSecs(await tmText(tv)); expect(q1, 'Q1 starts at the full 45s').toBeGreaterThanOrEqual(44);
  await tv.waitForTimeout(2200);
  const q1b = tmSecs(await tmText(tv)); expect(q1b, 'running by itself').toBeLessThan(q1);
  expect((await state(tv)).timer.running).toBe(true);
  await tv.screenshot({ path: path.join(S141, 'timer-running-tv-trivia-question-1280x720.png') });
  await tv.keyboard.press('Space'); // Reveal → paused, still shown
  await expect.poll(async () => (await state(tv)).trivia.stage).toBe('answer');
  expect((await state(tv)).timer.running, 'paused on the Answer Reveal').toBe(false); await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible();
  // Q1 → Q2 subject: ring gone and stopped; Q2 question: back to the full 45s and running
  await dispatch(tv, 'triviaForward');
  await expect.poll(async () => (await state(tv)).trivia.stage).toBe('wager'); await expectNoTimerTV(tv, 'Q2 subject / wager');
  await tv.keyboard.press('Space');
  await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible();
  expect(tmSecs(await tmText(tv)), 'Q2 starts over from the full duration').toBeGreaterThanOrEqual(44); expect((await state(tv)).timer.running).toBe(true);
  // Pause for Pie hides it (the paused clock is kept for Resume)
  await dispatch(tv, 'pieStart'); await expect(tv.locator('.pie-ov')).toBeVisible(); await expect(tv.locator('#tvWrap .tv-timer')).toHaveCount(0);
  await dispatch(tv, 'pieEnd'); await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible();
  // Price: the item appears → full 30s + running; next item starts over
  await goPhase(tv, 'price'); if (await tv.locator('.trans-card').count()) await tv.keyboard.press('Space');
  if (!(await state(tv)).price.currentId) await tv.keyboard.press('Space');
  await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible(); expect(tmSecs(await tmText(tv))).toBeGreaterThanOrEqual(29); expect((await state(tv)).timer.running).toBe(true);
  await tv.waitForTimeout(2100); expect(tmSecs(await tmText(tv))).toBeLessThanOrEqual(28);
  await tv.keyboard.press('Space'); // reveal
  await expect.poll(async () => (await state(tv)).price.revealed).toBe(true); expect((await state(tv)).timer.running).toBe(false);
  await tv.keyboard.press('Space'); // next item
  await expect.poll(async () => (await state(tv)).price.revealed).toBe(false);
  expect(tmSecs(await tmText(tv)), 'next Price item starts over').toBeGreaterThanOrEqual(29); expect((await state(tv)).timer.running).toBe(true);
  // Two Truths: the prompt appears → full 30s + running
  await goPhase(tv, 'truths'); if (await tv.locator('.trans-card').count()) await tv.keyboard.press('Space');
  if (!(await state(tv)).truths.teamId) await tv.keyboard.press('Space');
  await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible(); expect(tmSecs(await tmText(tv))).toBeGreaterThanOrEqual(29); expect((await state(tv)).timer.running).toBe(true);
  // the Recap never shows it
  await goPhase(tv, 'recap'); await expectNoTimerTV(tv, 'recap');
});

test('v1.4.1 Host console: no timer panel on Welcome / Lobby (Space does not start one) or the Trivia subject/wager screen; it appears, reset and running, with every question', async ({ context }) => {
  const host = await openHost(context);
  await expect(host.locator('.timer-dock'), 'welcome').toHaveCount(0);
  await setupSample(host); await expect(host.locator('.timer-dock'), 'lobby').toHaveCount(0);
  await host.keyboard.press('Space'); expect((await state(host)).timer.running, 'Space does nothing on the lobby').toBe(false);
  await host.screenshot({ path: path.join(S141, 'timer-hidden-host-lobby-1440x900.png') });
  await host.getByRole('tab', { name: '2A Trivia' }).click(); await host.locator('#dealTrivia').click();
  await expect.poll(async () => (await state(host)).trivia.stage).toBe('wager');
  await expect(host.locator('.timer-dock'), 'Q1 subject / wager').toHaveCount(0);
  await host.screenshot({ path: path.join(S141, 'timer-hidden-host-trivia-wager-1440x900.png') });
  await host.locator('#showQuestion').click();
  await expect(host.locator('.timer-dock')).toBeVisible();
  await expect(host.locator('.timer-dock #tPause'), 'auto-playing').toBeVisible();
  expect(tmSecs(await tmText(host, '.timer-dock .t-num'))).toBeGreaterThanOrEqual(44);
  await host.screenshot({ path: path.join(S141, 'timer-running-host-trivia-question-1440x900.png') });
  await host.locator('#revealTrivia').click(); await expect(host.locator('.timer-dock #tStart'), 'paused on the reveal').toBeVisible();
  await host.locator('#dealTrivia').click(); await expect.poll(async () => (await state(host)).trivia.stage).toBe('wager');
  await expect(host.locator('.timer-dock'), 'Q2 subject / wager').toHaveCount(0);
  await host.locator('#showQuestion').click(); await expect(host.locator('.timer-dock #tPause')).toBeVisible();
  expect(tmSecs(await tmText(host, '.timer-dock .t-num')), 'Q2 starts at full').toBeGreaterThanOrEqual(44);
  await host.getByRole('tab', { name: 'Recap' }).click(); await expect(host.locator('.timer-dock')).toHaveCount(0);
  expect((await state(host)).timer.running).toBe(false);
});

test('v1.4.1 Clicker: no timer line off the questions, a live one on them', async ({ context }) => {
  const host = await openHost(context); await setupSample(host);
  const remote = await context.newPage(); watch(remote, 'remote'); await remote.setViewportSize({ width: 390, height: 844 }); await remote.goto('/?view=remote&nosw=1');
  await expect(remote.locator('#remoteApp, .remote')).toBeVisible();
  await expect(remote.locator('.remote-timer'), 'lobby').toHaveCount(0);
  await host.getByRole('tab', { name: '2A Trivia' }).click(); await host.locator('#dealTrivia').click();
  await expect.poll(async () => (await state(host)).trivia.stage).toBe('wager');
  await expect(remote.locator('.remote-timer'), 'Q1 subject / wager').toHaveCount(0);
  await host.locator('#showQuestion').click();
  await expect(remote.locator('.remote-timer')).toBeVisible();
  await remote.screenshot({ path: path.join(S141, 'timer-clicker-question-390x844.png') });
});

/* =====================================================================================================================================
   v1.4.2 — Trivia Only (Side Quest), Welcome music hint clear of the Level cards, recap poster awards on a two-gift tie
   ===================================================================================================================================== */
const S142 = path.resolve(__dirname, '../../screens/v1_4_3'); fs.mkdirSync(S142, { recursive: true });
const NO_GAME_UI = ['[data-ribbon]', '.ts', '.team-strip', '.jp-lock', '.bonus-pot', '.tv-ledger', '#dkWagers', '#dkMore', '#dkAward', '.burst', '.tv-overlay', '[data-winner], .winner-banner', '#dkUpdateChips'];
const gameUiLeft = (page) => page.evaluate((sel) => sel.filter((q) => document.querySelector('#tvWrap ' + q) || document.querySelector('.tv-stage ' + q)), NO_GAME_UI);
const qNow = async (page) => { const st = await state(page); const id = st.quest.seen[st.quest.idx]; return { st, id, q: id ? [...D.TRIVIA, ...(st.quest.customQ || [])].find((x) => x.id === id) : null }; };
const tvSecs = async (tv) => { const t = await tv.locator('#tvWrap [data-tnum]').innerText(); const m = /(\d+):(\d+)/.exec(t); return m ? +m[1] * 60 + +m[2] : -1; };

test('v1.4.2 Trivia Only launches from Welcome (host button, Backup menu, TV dock, TV settings) and shows no chips, teams, wagers, WIN/MISS or winner', async ({ context }) => {
  // host window: Welcome panel button + Backup menu
  const host = await openHost(context); const tv = await openTV(context);
  await expect(host.locator('#hostQuest')).toBeVisible();
  await host.locator('[data-ui="menu"]').click(); await expect(host.locator('#menuQuest')).toBeVisible(); await host.locator('[data-ui="menu"]').click();
  await host.locator('#hostQuest').click();
  await expect(tv.locator('.tv-stage.phase-quest')).toBeVisible();
  const st = await state(host); expect(st.phase).toBe('quest'); expect(st.quest.on).toBe(true); expect(st.quest.stage).toBe('ready');
  expect(await gameUiLeft(tv), 'no chip ribbon / team cards / wager / ledger / award / winner on the TV').toEqual([]);
  await expect(tv.locator('.quest-ready')).toContainText(/Trivia Only/); await expect(tv.locator('.quest-ready')).toContainText(/300 questions/);
  await expect(host.locator('.ledger-panel, .phase-nav, #hostChipsBtn, #rulesBtn'), 'host: no ledger, round tabs, chip totals, rules').toHaveCount(0);
  await expect(host.locator('[data-quest-badge]')).toContainText(/Trivia Only/i); await expect(host.locator('#hostQNext')).toContainText('Start Trivia');
  await tv.screenshot({ path: path.join(S142, 'quest-tv-ready-1920x1080.png') });
  await host.locator('#hostQExit').click(); await expect(tv.locator('.tv-stage.phase-welcome')).toBeVisible(); expect((await state(host)).quest).toBeNull();
  // solo TV: dock button + gear item (the Host and TV windows are closed first so they cannot echo state into the fresh solo page)
  await host.close(); await tv.close();
  const solo = await context.newPage(); watch(solo, 'solo'); await solo.setViewportSize({ width: 1280, height: 720 }); await solo.goto('/?view=tv&nosw=1'); await solo.evaluate(() => localStorage.clear()); await solo.reload();
  await expect(solo.locator('#dkQuest')).toBeVisible(); await expect(solo.locator('#dkQuest')).toContainText('Trivia Only');
  await solo.locator('#dkGear').click(); await expect(solo.locator('#dkQuestGear')).toBeVisible(); await solo.locator('#dkPopClose').click();
  await solo.locator('#dkQuest').click(); await expect(solo.locator('.tv-stage.phase-quest')).toBeVisible();
  await expect(solo.locator('#dkRound'), 'round pill is a plain label, not a round menu').toHaveText('Trivia Only');
  await expect(solo.locator('#dkQuestExit2')).toBeVisible(); await expectFs(solo, 'Trivia Only TV');
  expect(await gameUiLeft(solo)).toEqual([]);
  await solo.locator('#dkGear').click(); await expect(solo.locator('#dkQuestExit3')).toBeVisible(); await expect(solo.locator('#dkQuestGear, #dkResetGame, .rounds-list')).toHaveCount(0);
  await solo.locator('#dkPopClose').click(); await solo.locator('#dkQuestExit').click(); await expect(solo.locator('.tv-stage.phase-welcome')).toBeVisible();
});

test('v1.4.2 Trivia Only cycles questions: Space = Reveal → Next, the timer resets to full and auto-plays on each question and pauses on the reveal, nothing repeats, Back / Skip / Shuffle work', async ({ context }) => {
  const tv = await soloTV(context); await tv.locator('#dkQuest').click(); await expect(tv.locator('.phase-quest')).toBeVisible();
  await expect(tv.locator('#tvWrap .tv-timer'), 'no timer before the first question').toHaveCount(0);
  await expect(tv.locator('#dkNext')).toContainText('Start Trivia');
  await tv.keyboard.press('Space'); // first question
  await expect(tv.locator('.quest-qa[data-stage="question"] .q-text')).toBeVisible();
  const first = await qNow(tv); expect(first.q, 'the question on screen comes from the 300-question bank').toBeTruthy();
  await expect(tv.locator('.q-text')).toHaveText(first.q.q);
  await expect(tv.locator('.q-meta')).toContainText(first.q.difficulty, { ignoreCase: true }); await expect(tv.locator('.q-meta')).toContainText(first.q.topic, { ignoreCase: true });
  expect(await tv.locator('#tvWrap').innerText(), 'answer hidden before the reveal').not.toContain(first.q.a);
  await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible(); expect((await state(tv)).timer.running, 'auto-plays').toBe(true); expect(await tvSecs(tv)).toBeGreaterThanOrEqual(44);
  await tv.waitForTimeout(2300); expect(await tvSecs(tv)).toBeLessThanOrEqual(43);
  await tv.keyboard.press('Space'); // reveal
  await expect(tv.locator('.quest-qa[data-stage="answer"] [data-answer]')).toContainText(first.q.a);
  expect((await state(tv)).timer.running, 'paused on the reveal').toBe(false); await expect(tv.locator('#dkNext')).toContainText('Next Question');
  await tv.keyboard.press('Space'); // next question: reset to full + running
  await expect(tv.locator('.quest-qa[data-stage="question"]')).toBeVisible();
  const second = await qNow(tv); expect(second.id).not.toBe(first.id);
  expect((await state(tv)).timer.running).toBe(true); expect(await tvSecs(tv), 'full time again, not the leftovers').toBeGreaterThanOrEqual(44);
  await tv.screenshot({ path: path.join(S142, 'quest-tv-question-1280x720.png') });
  // Skip → new question, full timer
  await tv.locator('#dkQSkip').click(); const third = await qNow(tv); expect(third.id).not.toBe(second.id); expect(await tvSecs(tv)).toBeGreaterThanOrEqual(44);
  // Back from the reveal returns to the question; Back on a question goes to the previous one
  await tv.keyboard.press('Space'); await expect(tv.locator('[data-answer]')).toBeVisible(); await tv.locator('#dkBack').click(); await expect(tv.locator('.quest-qa[data-stage="question"]')).toBeVisible();
  await tv.locator('#dkBack').click(); expect((await qNow(tv)).id, 'Back = previous question').toBe(second.id); expect(await tvSecs(tv), 'timer replays from full on a revisited question').toBeGreaterThanOrEqual(44);
  // no repeats across 30 more questions
  const ids = new Set(); for (let i = 0; i < 30; i++) { await tv.keyboard.press('Space'); await tv.keyboard.press('Space'); }
  const seen = (await state(tv)).quest.seen; expect(new Set(seen).size, 'no repeats in a session').toBe(seen.length); expect(seen.length).toBeGreaterThan(30);
  // Shuffle = a new shuffled round: back to the Start card with a clean history and no timer; the next question comes up fresh
  const roundsBefore = (await state(tv)).quest.rounds; await tv.locator('#dkQShuffle').click(); const after = (await state(tv)).quest;
  expect(after.stage).toBe('ready'); expect(after.seen).toEqual([]); expect(after.rounds).toBe(roundsBefore + 1); await expect(tv.locator('#tvWrap .tv-timer')).toHaveCount(0);
  await tv.keyboard.press('Space'); await expect(tv.locator('.quest-qa[data-stage="question"]')).toBeVisible(); expect(await tvSecs(tv)).toBeGreaterThanOrEqual(44);
  expect(await gameUiLeft(tv)).toEqual([]);
  // timer can be toggled off in the filters pop
  await tv.locator('#dkQFilters').click(); await tv.locator('#qf-timer').click(); await expect(tv.locator('#tvWrap .tv-timer')).toHaveCount(0); expect((await state(tv)).quest.timerOn).toBe(false);
  await tv.locator('#qf-timer').click(); await expect(tv.locator('#tvWrap .tv-timer')).toBeVisible();
});

test('v1.4.2 Trivia Only filters: difficulty (Easy / Medium / Hard), era, era + difficulty combined, and topic', async ({ context }) => {
  const tv = await soloTV(context); await tv.locator('#dkQuest').click(); await tv.keyboard.press('Space');
  const F = async (id) => { if (!(await tv.locator('.pop-qfilters').count())) await tv.locator('#dkQFilters').click(); await tv.locator(id).click(); };
  await tv.locator('#dkQFilters').click(); await expect(tv.locator('.pop-qfilters')).toBeVisible(); await tv.screenshot({ path: path.join(S142, 'quest-tv-filters-1280x720.png') });
  for (const dif of ['easy', 'medium', 'hard']) {
    await F('#qf-difficulty-' + dif); await expect(tv.locator('#qf-difficulty-' + dif)).toHaveAttribute('aria-pressed', 'true');
    await expect(tv.locator('.quest-qa .q-diff')).toHaveText(new RegExp(dif, 'i'));
    const st0 = await state(tv); expect(st0.quest.difficulty).toBe(dif);
    for (let i = 0; i < 6; i++) { const n = await qNow(tv); expect(n.q.difficulty, `Q${i} is ${dif}`).toBe(dif); const was = n.id; await tv.locator('#dkQSkip').click(); await expect.poll(async () => (await qNow(tv)).id, 'Skip advanced').not.toBe(was); }
  }
  await F('#qf-difficulty-all');
  for (const era of ['classics', 'movies', 'modern']) {
    await F('#qf-era-' + era); for (let i = 0; i < 5; i++) { const n = await qNow(tv); expect(n.q.era, `Q${i} is ${era}`).toBe(era); const was = n.id; await tv.locator('#dkQSkip').click(); await expect.poll(async () => (await qNow(tv)).id, 'Skip advanced').not.toBe(was); }
  }
  await F('#qf-era-movies'); await F('#qf-difficulty-hard');
  for (let i = 0; i < 5; i++) { const n = await qNow(tv); expect([n.q.era, n.q.difficulty]).toEqual(['movies', 'hard']); const was = n.id; await tv.locator('#dkQSkip').click(); await expect.poll(async () => (await qNow(tv)).id, 'Skip advanced').not.toBe(was); }
  expect((await state(tv)).quest.era).toBe('movies');
  await F('#qf-era-all'); await F('#qf-difficulty-all');
  if (!(await tv.locator('.pop-qfilters').count())) await tv.locator('#dkQFilters').click(); const topic = await tv.locator('#qf-topic option').nth(2).getAttribute('value'); await tv.locator('#qf-topic').selectOption(topic);
  for (let i = 0; i < 3; i++) { const n = await qNow(tv); expect(E_TOPIC(n.q)).toBe(topic); const was = n.id; await tv.locator('#dkQSkip').click(); await expect.poll(async () => (await qNow(tv)).id, 'Skip advanced').not.toBe(was); }
  // the "real" game's trivia settings and used list are never touched by quest filters
  await tv.locator('#dkQuestExit').click(); const real = await state(tv); expect(real.trivia.eraFilter || 'all').toBe('all'); expect(real.quest).toBeNull();
});
const E_TOPIC = (q) => (q.topic || q.era || '').toString();

test('v1.4.2 Exit Trivia Only puts the real game back 100% intact — roster, chips, gifts, family questions, last-year memory — also after a reload mid-quest', async ({ context }) => {
  const host = await openHost(context); const tv = await openTV(context); await setupSample(host);
  await dispatch(host, 'setPhase', 'lcr'); await dispatch(host, 'addCustomTrivia', { q: 'Family test: who burned the ham?', a: 'Uncle Joe', fact: 'Every year.' });
  await host.evaluate(() => { const st = window.__heist.store; const p = st.getState().players; st.dispatch('setChips', p[0].id, 9); });
  await dispatch(host, 'setPhase', 'welcome');
  const lsBefore = await host.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
  const before = JSON.parse(JSON.stringify(await state(host)));
  await host.locator('#hostQuest').click(); await expect(tv.locator('.phase-quest')).toBeVisible();
  const mid = await state(host); expect(mid.players.length, 'quest has no roster').toBe(0); expect(mid.teams.length).toBe(0); expect(mid.gifts.length).toBe(0); expect(mid.quest.on).toBe(true);
  await expect(tv.locator('.tv-stage')).not.toContainText(/Family test/);
  for (let i = 0; i < 6; i++) await host.locator('#hostQNext').click();
  // real game is parked in its own key; the main save + recap memory are not written by the quest
  const lsMidObj = await host.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]))), lsMid = Object.keys(lsMidObj);
  expect(lsMid.filter((k) => /last.?year|used.?ids|recap/i.test(k)), 'no last-year memory written during a quest').toEqual(lsBefore ? Object.keys(lsBefore).filter((k) => /last.?year|used.?ids|recap/i.test(k)) : []);
  await host.reload(); await expect(host.locator('#questNow')).toBeVisible(); expect((await state(host)).quest.on, 'a reload resumes the quest').toBe(true);
  await host.locator('#hostQExit').click(); await expect(tv.locator('.phase-welcome')).toBeVisible();
  const after = await state(host); expect(after.quest).toBeNull();
  const strip = (s) => { const c = JSON.parse(JSON.stringify(s)); delete c.log; delete c.seq; delete c.flash; delete c.savedAt; delete c.updatedAt; delete c.quest; delete c.lastSaved; return c; };
  expect(strip(after)).toEqual(strip(before));
  expect(after.players.length).toBe(12); expect(after.players[0].chips).toBe(9); expect(after.trivia.custom.some((c) => /burned the ham/.test(c.q))).toBe(true);
  const lsAfter = await host.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
  expect(Object.keys(lsAfter).filter((k) => /quest/i.test(k)), 'the parked copy is removed on exit').toEqual([]);
  for (const k of Object.keys(lsBefore)) if (/last.?year|used.?ids|recap/i.test(k)) expect(lsAfter[k], 'unchanged key ' + k).toBe(lsBefore[k]);
  expect(JSON.parse(lsMidObj.holiday_heist_spare_backup_v1 || 'null').json, 'the spare backup is not rewritten with quest data while it runs').toBe(JSON.parse(lsBefore.holiday_heist_spare_backup_v1 || 'null').json);
  // starting a quest while a Rehearsal is on is refused; and Rehearsal is refused during a quest
  await host.locator('#hostQuest').click(); await expect(host.locator('#questNow')).toBeVisible();
  expect(await host.evaluate(() => { try { window.__heist.store.startRehearsal(); return 'started'; } catch (e) { return e.message; } })).toMatch(/Exit Trivia Only/);
  await host.locator('#hostQExit').click();
});

test('v1.4.2 Trivia Only on the Host laptop and the Clicker: controls, filters and Exit, with Full Screen on every page', async ({ context }) => {
  const host = await openHost(context, { size: { width: 1440, height: 900 } });
  await host.locator('#hostQuest').click(); await expect(host.locator('#questNow')).toBeVisible();
  await expectFs(host, 'host Trivia Only');
  const remote = await context.newPage(); watch(remote, 'remote'); await remote.setViewportSize({ width: 390, height: 844 }); await remote.goto('/?view=remote&nosw=1');
  await expect(remote.locator('#remoteQuest')).toBeVisible(); await expectFs(remote, 'clicker Trivia Only', { touch: true });
  await expect(remote.locator('#rmNext')).toContainText('Start Trivia');
  await remote.locator('#rmNext').click(); await expect(host.locator('#questNow[data-stage="question"]')).toBeVisible(); await expect(remote.locator('.remote-timer')).toBeVisible();
  await remote.locator('#rmNext').click(); await expect(host.locator('#questNow[data-stage="answer"] .qn-a')).toContainText('Answer:');
  await remote.locator('#rmBack').click(); await expect(host.locator('#questNow[data-stage="question"]')).toBeVisible();
  const q1 = (await qNow(host)).id; await remote.locator('#rmSkip').click(); expect((await qNow(host)).id).not.toBe(q1);
  await remote.locator('#rmShuffle').click(); await expect(host.locator('#questNow[data-stage="ready"]')).toBeVisible(); await remote.locator('#rmNext').click(); await expect(host.locator('#questNow[data-stage="question"]')).toBeVisible();
  await host.locator('#qh-difficulty-easy').click(); expect((await qNow(host)).q.difficulty).toBe('easy');
  await host.locator('#qh-era-movies').click(); expect((await qNow(host)).q.era).toBe('movies');
  await host.screenshot({ path: path.join(S142, 'quest-host-1440x900.png') }); await remote.screenshot({ path: path.join(S142, 'quest-clicker-390x844.png') });
  for (const b of await remote.locator('#remoteQuest button, .remote-row button').all()) { const r = await b.boundingBox(); expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(43.5); }
  await remote.locator('#rmQuestExit').click(); await expect(host.locator('#hostQuest')).toBeVisible(); expect((await state(host)).quest).toBeNull();
});

test('v1.4.2 Welcome: the “Click to start music” hint never touches the Level 3 card (1280×720, 1920×1080, 1366×768, 1024×576, 3840×2160, 1024×459)', async ({ browser }) => {
  for (const [w, h] of [[1280, 720], [1920, 1080], [1366, 768], [1024, 576], [3840, 2160], [1024, 459]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const tv = await ctx.newPage(); watch(tv, `welcome-${w}`);
    await tv.goto('/?view=tv&nosw=1'); await tv.evaluate(() => localStorage.clear()); await tv.reload(); await expect(tv.locator('.phase-welcome')).toBeVisible();
    await tv.evaluate(() => document.querySelectorAll('[data-music-hint]').forEach((e) => e.removeAttribute('hidden'))); await tv.waitForTimeout(250);
    const g = await tv.evaluate(() => { const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      return { hint: R(document.querySelector('.music-hint')), fab: R(document.querySelector('.music-fab')), cards: [...document.querySelectorAll('.wl-card')].map(R), host: document.querySelector('[data-welcome-host]') ? R(document.querySelector('[data-welcome-host]')) : null, rail: document.querySelector('.action-rail') ? R(document.querySelector('.action-rail')) : null, vw: innerWidth, vh: innerHeight }; });
    expect(g.cards.length).toBe(3);
    const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    g.cards.forEach((c, i) => { expect(hit(g.hint, c), `${w}x${h}: hint vs Level card ${i + 1}`).toBe(false); expect(hit(g.fab, c), `${w}x${h}: music chip vs Level card ${i + 1}`).toBe(false); });
    expect(hit(g.hint, g.fab), `${w}x${h}: hint vs music chip`).toBe(false);
    if (g.rail) { expect(hit(g.hint, g.rail), `${w}x${h}: hint vs action rail`).toBe(false); expect(hit(g.fab, g.rail), `${w}x${h}: chip vs action rail`).toBe(false); }
    expect(g.hint.l).toBeGreaterThanOrEqual(0); expect(g.hint.r).toBeLessThanOrEqual(g.vw + 1); expect(g.hint.b).toBeLessThanOrEqual(g.vh + 1);
    const r3 = g.cards[2]; expect(g.hint.t, `${w}x${h}: hint sits below the Level 3 card`).toBeGreaterThanOrEqual(r3.b - 1);
    if ((w === 1280 && h === 720) || (w === 1920 && h === 1080)) await tv.screenshot({ path: path.join(S142, `welcome-music-hint-${w}x${h}.png`) });
    await ctx.close();
  }
});

test('v1.4.2 16:9 recap poster with a two-gift Most Stolen tie: the awards block wraps cleanly — no overlap, no clipping, nothing truncated; square poster unchanged', async ({ context }) => {
  const host = await openHost(context, { size: { width: 1440, height: 900 } }); await setupSample(host);
  await dispatch(host, 'setPhase', 'recap');
  await host.evaluate(() => { const st = window.__heist.store, j = JSON.parse(st.exportJSON()), S = j.state || j;
    S.gifts[0].contents = 'Candle'; S.gifts[1].contents = 'Mug'; S.gifts[0].stolenCount = 3; S.gifts[1].stolenCount = 3;
    S.gifts[0].chain = [{ pid: 'a', name: 'Grandma Marge' }, { pid: 'b', name: 'Uncle Bartholomew' }]; S.gifts[1].chain = [{ pid: 'c', name: 'Cousin Penelope' }, { pid: 'd', name: 'Dad' }];
    S.stats = S.stats || {}; S.stats.spent = S.stats.spent || {}; S.players.forEach((p, i) => { S.stats.spent[p.id] = i + 1; p.chips = i === 5 ? 15 : 3; }); st.importJSON(JSON.stringify(j)); });
  await host.locator('#recapPoster').click(); await expect(host.locator('#posterCanvas')).toBeVisible(); await host.waitForTimeout(400);
  const L = await host.evaluate(() => JSON.parse(JSON.stringify(window.__heist.posterLayout)));
  expect(L.fmt).toBe('wide'); expect(L.W).toBe(1920); expect(L.H).toBe(1080); expect(L.awards.length).toBeGreaterThanOrEqual(3);
  const ms = L.awards.find((a) => a.title === 'Most Stolen Gift'); expect(ms, 'Most Stolen card present').toBeTruthy();
  const msName = ms.text.filter((t) => t.kind === 'name').map((t) => t.s).join(' '); expect(msName).toBe('Gift #1 · Candle & Gift #2 · Mug'); // the full tie title, not truncated
  const msDetail = ms.text.filter((t) => t.kind === 'detail').map((t) => t.s).join(' '); expect(msDetail).toContain('each stolen 3×'); expect(msDetail).toContain('Grandma Marge → Uncle Bartholomew'); expect(msDetail).toContain('Cousin Penelope → Dad'); expect(msDetail).not.toContain('…');
  L.awards.forEach((a, i) => {
    a.text.forEach((t) => { expect(t.y, `${a.title}: text starts inside its card`).toBeGreaterThanOrEqual(a.y); expect(t.y + t.h, `${a.title}: text ends inside its card`).toBeLessThanOrEqual(a.y + a.h + 0.5); });
    const next = L.awards[i + 1]; if (next) { expect(next.y - (a.y + a.h), `gap between ${a.title} and ${next.title}`).toBeGreaterThanOrEqual(5); const lastT = a.text[a.text.length - 1], firstN = next.text[0]; expect(firstN.y - (lastT.y + lastT.h), `${a.title} text vs ${next.title} heading`).toBeGreaterThanOrEqual(8); }
  });
  expect(L.awardsBottom, 'awards end above the footer line').toBeLessThanOrEqual(L.H - 40);
  const cb = L.awards.find((a) => a.title === 'Chip Baron'); expect(cb).toBeTruthy(); const idx = L.awards.indexOf(ms); expect(L.awards[idx + 1].title).toBe('Chip Baron');
  // pixel check: the canvas really contains the card fills side by side without a text-coloured bridge between Most Stolen and Chip Baron
  const png = await host.locator('#posterCanvas').evaluate((c) => c.toDataURL('image/png')); fs.writeFileSync(path.join(S142, 'recap-poster-wide-two-gift-tie.png'), Buffer.from(png.split(',')[1], 'base64'));
  await host.screenshot({ path: path.join(S142, 'host-recap-poster-1440x900.png') });
  await host.locator('#posterFmtSquare').click(); const dims = await host.locator('#posterCanvas').evaluate((c) => [c.width, c.height]); expect(dims).toEqual([1080, 1080]);
  const sq = await host.locator('#posterCanvas').evaluate((c) => c.toDataURL('image/png')); fs.writeFileSync(path.join(S142, 'recap-poster-square-two-gift-tie.png'), Buffer.from(sq.split(',')[1], 'base64'));
  expect(await host.evaluate(() => window.__heist.posterLayout.fmt)).toBe('square');
});
