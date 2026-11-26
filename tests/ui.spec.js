// Playwright browser suite for The Seated Holiday Heist.  Run: npx playwright test
const { test, expect } = require('@playwright/test');
const path = require('path');
const SCREENS = path.resolve(__dirname, '../../screens');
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
  expect(await tvHTML(tv)).not.toContain('Barbie Media');
  expect(await tv.locator('.ts.winner, .ts.bust').count()).toBe(0); // winner highlight would leak the price
  await host.locator('#revealPrice').click();
  await expect(tv.locator('[data-price] b')).toHaveText('$3.00');
  await expect(tv.locator('[data-price] .src')).toContainText('Source: Mattel / Barbie Media');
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
  for (const [key, label, title] of [['overview', 'Overview', 'The Seated Holiday Heist'], ['lcr', 'L1 Dice', 'Left-Right-Center'], ['trivia', '2A Trivia', 'Christmas Trivia'], ['price', '2B Price', 'Vintage Price Is Right'], ['truths', '2C Truths', 'Two Truths'], ['auction', '3A Auction', 'Blind Auction'], ['swap', '3B Steal & Shield', 'Steal, Shield']]) {
    await host.locator('.rm-tabs button', { hasText: label }).click();
    await expect(tv.locator('[data-overlay="rules"] .rules-card')).toHaveAttribute('data-card', key);
    await expect(tv.locator('[data-overlay="rules"] .rc-title')).toContainText(title);
    await expect(host.locator('.rules-modal .rc-title')).toContainText(title);
  }
  await expect(tv.locator('.rc-list')).toContainText('3 chips directly to another player');
  await expect(tv.locator('.rc-list')).toContainText('6 or more chips');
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
  for (let r = 1; r <= 3; r++) {
    await host.locator('#lcrWinner').selectOption({ index: r });
    await host.getByRole('button', { name: /Round Winner → award/ }).click();
    if (r < 3) { await host.getByRole('button', { name: '+1', exact: true }).first().click(); }
  }
  st = await state(host);
  expect(st.lcr.done).toBe(true); expect(st.lcr.winners.map((w) => w.pot)).toEqual([4, 1, 1]);
  await expect(tv.locator('.rolling')).toContainText('All 3 rounds complete');

  // ---- Level 2A Trivia
  await host.getByRole('button', { name: 'Start Level 2A: Trivia →' }).click();
  await host.locator('#dealTrivia').click();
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
  await host.locator('#shieldBtn').click();                                   // P0 shields (9→4)
  await expect(tv.locator('.gb.frozen')).toHaveCount(1);
  await expect(host.locator('.tgt.frozen')).toBeDisabled();                    // P1 cannot target frozen gift
  await host.locator('.tgt', { hasText: st.players[4].name }).click();         // P1 steals from P4 (6→3, P4 +3)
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
  while ((await state(host)).lastcall.done === false) await host.locator('#passBtn').click();
  await host.locator('#toRecap').click();
  await expect(tv.locator('.phase-recap .sp')).toHaveCount(5);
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
  await expect(host.locator('.gm-bar')).toBeVisible();
  const visible = await host.locator('body').innerText();
  expect(visible).not.toContain('Bing Crosby');
  expect(visible).not.toContain('HOST ONLY');
  await host.locator('.gm-bar').getByRole('button', { name: 'Reveal Answer' }).click();
  await expect(host.locator('.present-stage [data-answer]')).toContainText('Bing Crosby');
  await host.locator('.gm-handle').click();
  await expect(host.locator('.gm-bar')).toHaveClass(/collapsed/);
  await host.locator('.gm-handle').click();
  await host.locator('.gm-bar').getByRole('button', { name: 'Exit' }).click();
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
  test(`Responsive: ${vp.name} — TV fits 16:9 without overflow; host has no horizontal scroll`, async ({ context }) => {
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
        return { fitsW: stage.width <= innerWidth + 1, fitsH: stage.height <= innerHeight + 1, ratio: stage.width / stage.height, overflowPx: Math.round(maxBottom - mr.bottom) };
      });
      expect(m.fitsW && m.fitsH, `${ph} stage fits viewport`).toBe(true);
      expect(Math.abs(m.ratio - 16 / 9)).toBeLessThan(0.02);
      expect(m.overflowPx, `${ph}: TV content overflows its area by ${m.overflowPx}px`).toBeLessThanOrEqual(2);
      const hs = await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(hs, `${ph}: host horizontal scroll`).toBeLessThanOrEqual(1);
    }
    if (vp.w === 393) {
      await dispatch(host, 'setPhase', 'trivia'); await dispatch(host, 'triviaSelect', 'h01');
      await host.evaluate(() => window.scrollTo(0, 0));
      await host.screenshot({ path: path.join(SCREENS, '06-mobile-host-controller.png') });
      // primary tap targets are reachable
      await expect(host.getByRole('button', { name: 'Launch TV Display' })).toBeVisible();
      await expect(host.locator('#tStart')).toBeVisible();
    }
  });
}

for (const vp of [{ name: 'phone 393x852', w: 393, h: 852 }, { name: 'desktop 1440x900', w: 1440, h: 900 }]) {
  test(`150-item pickers (${vp.name}): grouped, searchable, decade filter, fast, no horizontal overflow`, async ({ context }) => {
    const host = await openHost(context, { size: { width: vp.w, height: vp.h } });
    const tv = await openTV(context, { width: 1280, height: 720 });
    await dispatch(host, 'loadSample');
    // ---- Trivia: 150 questions in 3 groups of 50
    let t0 = Date.now();
    await dispatch(host, 'setPhase', 'trivia');
    await expect(host.locator('#trivPick')).toBeVisible();
    expect(Date.now() - t0, 'trivia panel renders quickly').toBeLessThan(1500);
    await expect(host.locator('#trivPick option[value]:not([value=""])')).toHaveCount(150);
    await expect(host.locator('#trivPick optgroup')).toHaveCount(3);
    for (const g of await host.locator('#trivPick optgroup').all()) await expect(g.locator('option')).toHaveCount(50);
    await expect(host.locator('.left-counts')).toContainText('Classics 50 left');
    const search = host.locator('input[data-search="trivPick"]');
    await search.fill('grinch');
    const visible = await host.locator('#trivPick option[value]:not([value=""]):not([hidden])').count();
    expect(visible).toBeGreaterThan(2); expect(visible).toBeLessThan(150);
    const firstHit = await host.locator('#trivPick option[value]:not([value=""]):not([hidden])').first().getAttribute('value');
    await host.locator('#trivPick').selectOption(firstHit);
    await expect(tv.locator('.phase-trivia')).toContainText(/Grinch/i);
    await expect(search).toHaveValue('grinch'); // survives the re-render
    await search.fill('zzzz-no-such-question');
    await expect(search).toHaveClass(/no-hit/);
    await search.fill('');
    expect(await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'trivia: no horizontal scroll').toBeLessThanOrEqual(1);
    // ---- Price: 150 items in 4 decade groups, decade-only Next
    t0 = Date.now();
    await dispatch(host, 'setPhase', 'price');
    await expect(host.locator('#pricePick')).toBeVisible();
    expect(Date.now() - t0, 'price panel renders quickly').toBeLessThan(1500);
    await expect(host.locator('#pricePick option[value]:not([value=""])')).toHaveCount(150);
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
    if (vp.w === 393) await host.screenshot({ path: path.join(SCREENS, '08-mobile-price-picker-150.png') });
  });
}

test('Offline PWA: service worker (holiday-heist-v1-0-1) serves the app with the network off', async ({ context }) => {
  const page = await context.newPage(); watch(page, 'pwa');
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('holiday-heist-v1-0-1'))).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('holiday-heist-v1-0-1')).keys()).length)).toBeGreaterThanOrEqual(8);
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
const fs = require('fs');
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
    return { count: seats.length, hits, outside, minFont };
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
      expect(r.minFont, 'seat names stay legible').toBeGreaterThanOrEqual(size.width >= 1920 ? 11 : 8);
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
