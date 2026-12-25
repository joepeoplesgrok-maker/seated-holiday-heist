// v1.4.3 — game picker, Back to Setup, one music source, Rules card fit, one-gift-per-person marks. Uses the REAL defaults.
const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');
const SHOTS = path.resolve(__dirname, '../../screens/v1_4_3');
fs.mkdirSync(SHOTS, { recursive: true });
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });

let problems = [];
const watch = (p) => { p.on('pageerror', (e) => problems.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); };
test.beforeEach(async ({ context }) => { problems = []; context.on('page', watch); });
test.afterEach(() => { expect(problems, problems.join('\n')).toEqual([]); });

async function open(context, url, w = 1440, h = 900) {
  const p = await context.newPage(); await p.setViewportSize({ width: w, height: h }); await p.goto(url);
  await p.waitForFunction(() => window.__heist && window.__heist.store); return p;
}
const D = (p, ...a) => p.evaluate((a) => window.__heist.store.dispatch(...a), a);
const S = (p) => p.evaluate(() => window.__heist.store.getState());
const IDS = ['dice', 'trivia', 'price', 'truths', 'auction', 'steal'];
const checks = async (p, idp) => { const o = {}; for (const id of IDS) o[id] = await p.locator('#' + idp + '-' + id).isChecked(); return o; };
const DEF = { dice: true, trivia: true, price: true, truths: false, auction: true, steal: false };

test('game checklist: Joseph\'s defaults on the Welcome and Lobby setup, saved across reloads, skipped games vanish from nav and Rules', async ({ context }) => {
  const host = await open(context, '/?nosw=1');
  await expect(host.locator('#welcomeGames')).toBeVisible();
  expect(await checks(host, 'welcomeGames')).toEqual(DEF);
  await shot(host, 'checklist_host_welcome_1440x900');
  await expect(host.locator('.phase-nav button')).toHaveText(['Welcome', 'Lobby', 'L1 Dice', '2A Trivia', '2B Price', '3A Auction', 'Recap']);
  await host.getByRole('tab', { name: 'Lobby' }).click();
  await host.locator('#lobbyGames-truths').check();
  await host.locator('#lobbyGames-price').uncheck();
  await host.reload();
  expect(await checks(host, 'lobbyGames')).toEqual({ ...DEF, truths: true, price: false });
  await expect(host.locator('.phase-nav button', { hasText: '2B Price' })).toHaveCount(0);
  await host.locator('#rulesBtn').click();
  await expect(host.locator('.rules-modal .rm-tabs button')).toHaveText(['Overview', 'L1 Dice', '2A Trivia', '2C Truths', '3A Auction']);
});

test('game checklist: the last checked game cannot be unchecked; Steal & Shield is locked while the Auction is off', async ({ context }) => {
  const host = await open(context, '/?nosw=1');
  for (const id of ['dice', 'trivia', 'price']) await host.locator('#welcomeGames-' + id).uncheck();
  await host.locator('#welcomeGames-auction').click();
  await expect(host.locator('#hostToast')).toContainText('at least one');
  await expect(host.locator('#welcomeGames-auction')).toBeChecked();
  await host.locator('#welcomeGames-dice').check(); await host.locator('#welcomeGames-auction').uncheck();
  await expect(host.locator('#welcomeGames-steal')).toBeDisabled();
});

test('game checklist: single-screen TV setup drawer and the Run of Show wizard have it too; mid-game it is folded under the board', async ({ context }) => {
  const tv = await open(context, '/?view=tv&nosw=1', 1366, 768);
  await tv.locator('#dkSetup2').click();
  expect(await checks(tv, 'drawerGames')).toEqual(DEF);
  await shot(tv, 'checklist_tv_drawer_1366x768');
  await tv.locator('#drawerGames-truths').check();
  expect((await S(tv)).settings.games.truths).toBe(true);
  await tv.locator('#dkDrawerClose').click();
  await expect(tv.locator('.wl-card')).toHaveCount(3);
  const host = await open(context, '/?nosw=1');
  await host.locator('#welcomeWizard').click();
  await expect(host.locator('#wizGames-truths')).toBeChecked();
  await host.locator('#wizardX').click();
  await D(host, 'loadSample'); await D(host, 'setPhase', 'lcr');
  await host.locator('#gamesFold summary').click();
  await expect(host.locator('#hostGames-dice')).toBeVisible();
});

test('Back to Setup: visible above the TV stage, returns to the setup page and stays there after a reload', async ({ context }) => {
  const tv = await open(context, '/?view=tv&nosw=1', 1366, 768);
  const b = tv.locator('#backToSetup');
  await expect(b).toBeVisible();
  const br = await b.boundingBox(), st = await tv.locator('.tv-stage').boundingBox();
  expect(br.y + br.height).toBeLessThanOrEqual(st.y + 1);
  await shot(tv, 'back_to_setup_1366x768');
  await tv.keyboard.press('h'); await expect(b).toBeVisible(); // still there with the on-screen controls hidden
  await b.click();
  await expect(tv.locator('.host-head')).toBeVisible();
  expect(tv.url()).not.toContain('view=tv');
  await tv.reload(); await expect(tv.locator('.host-head')).toBeVisible(); await expect(tv.locator('.tv-topbar')).toHaveCount(0);
});

test('Back to Setup: Reset Whole Game in single-screen TV mode lands on the setup page', async ({ context }) => {
  const tv = await open(context, '/?view=tv&nosw=1', 1366, 768);
  await D(tv, 'loadSample'); await D(tv, 'setPhase', 'trivia');
  await tv.locator('#dkGear').click(); await tv.locator('#dkResetGame').click(); await tv.locator('#dkResetGameGo').click();
  await expect(tv.locator('.host-head')).toBeVisible();
  expect(tv.url()).not.toContain('view=tv');
  expect((await S(tv)).phase).toBe('lobby');
  await expect(tv.locator('#lobbyGames')).toBeVisible();
  await tv.reload(); await expect(tv.locator('.host-head')).toBeVisible();
});

test('Back to Setup: in the window opened by Launch TV Display it closes that window', async ({ context }) => {
  const host = await open(context, '/?nosw=1');
  const [tv] = await Promise.all([host.waitForEvent('popup'), host.getByRole('button', { name: 'Launch TV Display' }).click()]);
  await tv.waitForSelector('#backToSetup');
  await Promise.all([tv.waitForEvent('close'), tv.locator('#backToSetup').click()]);
  await expect(host.locator('.host-head')).toBeVisible();
});

/* ---- one music source ---- */
const playing = (p) => p.evaluate(() => window.__heist.Music.playing());
const owner = (p) => p.evaluate(() => window.__heist.Audio.isOwner());

test('music: Launch TV Display moves the music to the TV (never two at once); closing it hands the music back', async ({ context }) => {
  const host = await open(context, '/?nosw=1');
  await host.getByRole('button', { name: 'Go to Lobby / Roster →' }).click();
  await expect.poll(() => playing(host)).toBe(true);
  const [tv] = await Promise.all([host.waitForEvent('popup'), host.getByRole('button', { name: 'Launch TV Display' }).click()]);
  await tv.waitForSelector('.tv-stage');
  await tv.mouse.click(600, 200);
  await expect.poll(() => playing(tv)).toBe(true);
  await expect.poll(() => playing(host)).toBe(false);
  await host.locator('.host-head').click({ position: { x: 5, y: 5 } }); // clicking the host again does not start a second set
  await host.waitForTimeout(1500);
  expect([await playing(host), await playing(tv)]).toEqual([false, true]);
  await tv.close({ runBeforeUnload: true });
  await expect.poll(() => playing(host)).toBe(true);
});

test('music: two TV tabs — only one plays, and the Clicker never does', async ({ context }) => {
  const a = await open(context, '/?view=tv&nosw=1');
  await a.mouse.click(600, 200); await expect.poll(() => playing(a)).toBe(true);
  const b = await open(context, '/?view=tv&nosw=1');
  await b.mouse.click(600, 200);
  const r = await open(context, '/?view=remote&nosw=1', 390, 844);
  await r.mouse.click(10, 10);
  await expect.poll(async () => [await playing(a), await playing(b), await playing(r)]).toEqual([false, true, false]);
  await a.mouse.click(600, 200); // the one you touch takes over
  await expect.poll(async () => [await playing(a), await playing(b)]).toEqual([true, false]);
});

test('sound effects: a non-owner window passes them to the owner, which plays each one once', async ({ context }) => {
  const host = await open(context, '/?nosw=1');
  await host.locator('.host-head').click({ position: { x: 5, y: 5 } });
  const tv = await open(context, '/?view=tv&nosw=1');
  await tv.mouse.click(600, 200); await expect.poll(() => owner(host)).toBe(false);
  await tv.waitForTimeout(800);
  const n = async () => [await host.evaluate(() => window.__heist.SFX.log.filter((x) => x === 'fanfare').length), await tv.evaluate(() => window.__heist.SFX.log.filter((x) => x === 'fanfare').length)];
  await host.evaluate(() => window.__heist.SFX.fanfare());
  await tv.evaluate(() => window.__heist.SFX.fanfare());
  await tv.waitForTimeout(400);
  expect(await n()).toEqual([0, 1]);
});

/* ---- Rules card and other overlays fit ---- */
const SIZES = [[1280, 720], [1366, 768], [1440, 900], [1536, 864], [1280, 800], [1366, 657], [1280, 632], [1024, 459], [1920, 1080]];
const inView = (p, sels) => p.evaluate((sels) => sels.filter((s) => {
  const e = document.querySelector(s); if (!e) return true;
  const r = e.getBoundingClientRect(); if (r.top < -0.5 || r.left < -0.5 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5) return true;
  const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !(t === e || e.contains(t));
}), sels);

for (const [w, h] of SIZES) {
  test(`fit ${w}x${h}: every Rules card shows its ✕ and Close pinned on screen; long lists scroll inside the card`, async ({ context }) => {
    const tv = await open(context, '/?view=tv&nosw=1', w, h);
    await D(tv, 'loadSample'); for (const id of IDS) await D(tv, 'setGame', id, true);
    await D(tv, 'setLastLook', true);
    for (const card of ['overview', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap']) {
      await D(tv, 'showRules', card); await tv.waitForTimeout(320);
      expect(await inView(tv, ['#ovClose', '#ovCloseBottom', '.ov-live .rc-title', '#backToSetup']), card).toEqual([]);
      const m = await tv.evaluate(() => { const l = document.querySelector('.ov-live .rc-list'), c = document.querySelector('.ov-live .rules-card').getBoundingClientRect(); const over = l.scrollHeight - l.clientHeight; l.scrollTop = 1e6; const li = l.lastElementChild.getBoundingClientRect(); return { inside: c.top >= 0 && c.bottom <= innerHeight, lastVisible: li.bottom <= c.bottom + 2, over }; });
      expect(m.inside && m.lastVisible, card + ' ' + JSON.stringify(m)).toBe(true);
      if (card === 'swap') await shot(tv, `rules_swap_${w}x${h}`);
    }
    await tv.locator('#ovCloseBottom').click(); await expect(tv.locator('.ov-live')).toHaveCount(0);
  });

  test(`fit ${w}x${h}: leaderboard, chip totals, setup drawer, bonus and settings pop-up keep their close buttons on screen`, async ({ context }) => {
    const tv = await open(context, '/?view=tv&nosw=1', w, h);
    await D(tv, 'loadSample'); await D(tv, 'setPhase', 'lcr');
    await D(tv, 'setOverlay', 'leaderboard'); await tv.waitForTimeout(320);
    expect(await inView(tv, ['#ovClose', '#ovCloseBottom'])).toEqual([]);
    await D(tv, 'setOverlay', null);
    await D(tv, 'chipPrompt', true); await tv.waitForTimeout(320);
    expect(await inView(tv, ['#chipX'])).toEqual([]);
    await D(tv, 'chipPrompt', false);
    await tv.locator('#dkGear').click(); expect(await inView(tv, ['#dkPopClose'])).toEqual([]);
    await tv.locator('#dkPopClose').click();
    await D(tv, 'setPhase', 'lobby'); await tv.locator('#dkSetup2').click();
    expect(await inView(tv, ['#dkDrawerClose'])).toEqual([]);
    await tv.locator('#dkDrawerClose').click();
    await D(tv, 'setPhase', 'lcr'); await D(tv, 'lcrAddPot', 3); await D(tv, 'lcrPotToBonus'); await D(tv, 'setPhase', 'trivia'); await D(tv, 'setOverlay', 'bonus'); await tv.waitForTimeout(320);
    const off = await tv.evaluate(() => [...document.querySelectorAll('.bonus-ov button')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + .5 || r.top < 0; }).length);
    expect(off).toBe(0);
  });
}

/* ---- one gift per person, on screen ---- */
test('auction: winners are greyed with a gift badge on TV, Host and Clicker and cannot be picked; a lone bidder is called out', async ({ context }) => {
  const host = await open(context, '/?nosw=1');
  await D(host, 'loadSample'); await D(host, 'setPhase', 'auction'); await D(host, 'auctionNext');
  const id = (await S(host)).players[0].id;
  await D(host, 'auctionSell', { pid: id, bid: 1 }); await D(host, 'auctionNext');
  await expect(host.locator(`.phase-panel [data-bidder="${id}"]`)).toHaveClass(/won/);
  await expect(host.locator(`#leader option[value="${id}"]`)).toBeDisabled();
  await expect(host.locator(`#leader option[value="${id}"]`)).toContainText('has Gift #1');
  await expect(host.locator('#hostAuctionLock')).toHaveCount(0); // Steal is off: no lock anywhere
  await shot(host, 'auction_host_1440x900');
  for (const [w, h] of [[1024, 459], [1366, 768], [1920, 1080]]) {
    const tv = await open(context, '/?view=tv&nosw=1', w, h);
    await expect(tv.locator(`.tv-stage [data-bidder="${id}"]`)).toHaveClass(/won/);
    await expect(tv.locator(`.tv-stage [data-bidder="${id}"] .bdr-gift`)).toHaveText('🎁#1');
    await expect(tv.locator(`#dkLeader option[value="${id}"]`)).toBeDisabled();
    await expect(tv.locator('#dkAuctionLock')).toHaveCount(0);
    await shot(tv, `auction_tv_${w}x${h}`);
    await tv.close();
  }
  const r = await open(context, '/?view=remote&nosw=1', 390, 844);
  await expect(r.locator(`#remoteBidders [data-bidder="${id}"]`)).toHaveClass(/won/);
  await shot(r, 'auction_clicker_390x844');
});

test('default night on single-screen TV (Dice, Trivia, Price, Auction): Next walks to the Recap, never showing a skipped round', async ({ context }) => {
  const tv = await open(context, '/?view=tv&nosw=1', 1366, 768);
  await D(tv, 'loadSample'); await D(tv, 'setDiceRolls', 1); await D(tv, 'setTriviaTotal', 1); await D(tv, 'setPriceTotal', 1);
  await shot(tv, 'default_welcome');
  const seen = [];
  for (let i = 0; i < 200; i++) {
    const s = await S(tv);
    if (seen[seen.length - 1] !== s.phase) { seen.push(s.phase); await tv.waitForTimeout(3300); await shot(tv, 'default_' + s.phase); }
    if (s.phase === 'recap') break;
    if (s.tv.scoreFlash || s.tv.burst) await D(tv, 'clearScoreFlash');
    else if (s.phase === 'lcr' && s.lcr.done && s.lcr.chipPrompt) await D(tv, 'saveChipTotals', {}, true);
    else if (s.phase === 'trivia' && s.trivia.stage === 'answer') { for (const t of s.teams) await D(tv, 'triviaMark', t.id, true); await D(tv, 'scriptNext'); }
    else if (s.phase === 'auction' && (await tv.evaluate(() => window.__heist.tvView().script.next)) === 'Waiting for SOLD') {
      const p = await tv.evaluate(() => { const s = window.__heist.store.getState(); return HeistEngine.eligibleBidders(s).find((x) => x.chips > 0).id; });
      await D(tv, 'auctionSell', { pid: p, bid: 1 });
    } else await D(tv, 'scriptNext');
  }
  expect(seen).toEqual(['welcome', 'lobby', 'lcr', 'trivia', 'price', 'auction', 'recap']);
  await expect(tv.locator('.tv-stage')).not.toContainText(/Steal|Two Truths|Last Call|Most Stolen/i);
});

test('game checklist: the TV ⚙ drawer and cheat sheet drop controls for skipped games', async ({ context }) => {
  const tv = await open(context, '/?view=tv&nosw=1', 1366, 768);
  await D(tv, 'loadSample'); await D(tv, 'setPhase', 'lcr');
  await tv.locator('#tvWrap #dkGear').click();
  await expect(tv.locator('#dkShuffleTrivia')).toHaveCount(1);
  await expect(tv.locator('#timerDef-price')).toHaveCount(1);
  await expect(tv.locator('#timerDef-truths')).toHaveCount(0);
  await expect(tv.locator('#timerDef-l3')).toHaveCount(0);
  await expect(tv.locator('#dkLastLook')).toHaveCount(0);
  await expect(tv.locator('#dkMinRaise')).toHaveCount(1);
  await D(tv, 'setGame', 'trivia', false); await D(tv, 'setGame', 'auction', false);
  await expect(tv.locator('#dkShuffleTrivia')).toHaveCount(0);
  await expect(tv.locator('#dkShufflePrice')).toHaveCount(1);
  await expect(tv.locator('#era-all')).toHaveCount(0);
  await expect(tv.locator('#houseRules')).toHaveCount(0);
});
