// v1.3.2 — fluid-scaling matrix. Real mobile emulation (isMobile, hasTouch, deviceScaleFactor, UA) at phone / tablet / laptop / TV sizes,
// in portrait AND landscape ("with the browser UI showing" = shorter viewports). For every view: no horizontal overflow, no overlap between
// header / ribbon / main card / team bar / footer / action rail, key controls visible and >=44px on touch, no clipped text.
const { test, expect, chromium, webkit, firefox } = require('./fixtures/all-games');
const ENGINES = { chromium, webkit, firefox };
const path = require('path');
const fs = require('fs');
const SHOTS = path.resolve(__dirname, '../../screens/v1_4_3'); // older screens/ folders are never written
fs.mkdirSync(path.join(SHOTS, 'suite'), { recursive: true });

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const SIZES = [
  { n: 'phone 360x800 portrait', w: 360, h: 800, dsf: 3, ua: AND, m: 1 }, { n: 'phone 390x844 portrait', w: 390, h: 844, dsf: 3, ua: IOS, m: 1 }, { n: 'phone 412x915 portrait', w: 412, h: 915, dsf: 2.625, ua: AND, m: 1 },
  { n: 'phone 390x664 portrait +browser UI', w: 390, h: 664, dsf: 3, ua: IOS, m: 1 },
  { n: 'phone 800x360 landscape', w: 800, h: 360, dsf: 3, ua: AND, m: 1 }, { n: 'phone 844x390 landscape', w: 844, h: 390, dsf: 3, ua: IOS, m: 1 }, { n: 'phone 915x412 landscape', w: 915, h: 412, dsf: 2.625, ua: AND, m: 1 },
  { n: 'phone 844x340 landscape +browser UI', w: 844, h: 340, dsf: 3, ua: IOS, m: 1 }, { n: 'android 1024x459 landscape +browser UI', w: 1024, h: 459, dsf: 2.625, ua: AND, m: 1 },
  { n: 'tiny 320x568 portrait', w: 320, h: 568, dsf: 2, ua: IOS, m: 1 }, { n: 'tiny 568x320 landscape', w: 568, h: 320, dsf: 2, ua: IOS, m: 1 }, { n: 'phone 640x360 landscape', w: 640, h: 360, dsf: 3, ua: AND, m: 1 }, { n: 'phone 667x375 landscape', w: 667, h: 375, dsf: 2, ua: IOS, m: 1 },
  { n: 'tablet 768x1024', w: 768, h: 1024, dsf: 2, ua: IOS, m: 1 }, { n: 'tablet 1024x768', w: 1024, h: 768, dsf: 2, ua: IOS, m: 1 },
  { n: 'laptop 1280x800', w: 1280, h: 800, dsf: 2 }, { n: 'laptop 1366x768', w: 1366, h: 768, dsf: 1 }, { n: 'laptop 1440x900', w: 1440, h: 900, dsf: 2 },
  { n: 'TV 1280x720', w: 1280, h: 720, dsf: 1 }, { n: 'TV 1920x1080', w: 1920, h: 1080, dsf: 1 }, { n: 'TV 3840x2160', w: 3840, h: 2160, dsf: 1 }
];
let problems = [];
test.beforeEach(() => { problems = []; });
test.afterEach(() => { expect(problems, problems.join('\n')).toEqual([]); });
async function open(browser, s, url, { fresh = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, screen: { width: s.w, height: s.h }, deviceScaleFactor: s.dsf, isMobile: !!s.m, hasTouch: !!s.m, ...(s.ua ? { userAgent: s.ua } : {}) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
  await page.goto(url);
  if (fresh) { await page.evaluate(() => localStorage.clear()); await page.reload(); }
  return { ctx, page };
}
const D = (p, ...a) => p.evaluate((a) => window.__heist.store.dispatch(...a), a);

// ---- in-page checks (serialised into the browser) ----
function PAGE_CHECK(opts) {
  const out = [], vw = innerWidth, vh = innerHeight, de = document.documentElement;
  // sticky layers (host header + timer dock) must stack without covering each other while the page is scrolled; every other comparison is made at the top of the page
  if (!opts.tv) { const hh = document.querySelector('.host-head'), dk = document.querySelector('.timer-dock');
    if (hh && dk && getComputedStyle(hh).position === 'sticky' && getComputedStyle(dk).position === 'sticky') { scrollTo(0, 0); scrollTo(0, Math.max(0, dk.getBoundingClientRect().top - hh.getBoundingClientRect().height + 30)); const a = hh.getBoundingClientRect(), b = dk.getBoundingClientRect(); const stuck = scrollY > 0 && Math.abs(b.top - parseFloat(getComputedStyle(dk).top)) < 1.5; if (stuck && b.top < a.bottom - 1) out.push('sticky timer dock slides under the host header by ' + Math.round(a.bottom - b.top) + 'px'); }
    scrollTo(0, 0); }
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const nm = (e) => (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 22) + '"';
  if (de.scrollWidth - vw > 1) out.push('horizontal scroll ' + (de.scrollWidth - vw) + 'px');
  const all = [...document.body.querySelectorAll('*')].filter(vis);
  // wider than the screen (excluding anything inside a scroller that itself fits, e.g. the player ribbon)
  all.filter((e) => e.getBoundingClientRect().right > vw + 1 && !e.closest('[data-ribbon]') && !e.closest('.tv-wrap[data-rot]')).filter((e) => { for (let p = e.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'hidden' || o === 'auto' || o === 'scroll') { if (p.getBoundingClientRect().right <= vw + 1) return false; } } return true; }).slice(0, 3).forEach((e) => out.push('wider than screen: ' + nm(e)));
  all.filter((e) => { const cs = getComputedStyle(e); return (cs.overflow === 'hidden' || cs.overflowX === 'hidden') && cs.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && (e.innerText || '').trim() && !e.matches('.tv-stage, .tv-main, body, html, .tv-wrap, #app, .tv-mode, [data-ribbon], .chip-ribbon, .rib-scroll') && !e.closest('[data-ribbon]') && !(getComputedStyle(e).webkitLineClamp || 'none').match(/^[1-9]/); }).slice(0, 3).forEach((e) => out.push('clipped text: ' + nm(e)));
  // v1.3.4: no two controls may overlap, and ribbon chips never overlap or spill their own text
  { const layer = document.querySelector('.tv-overlay, .modal, .wizard-modal, .rules-modal, .chip-modal'); // a dialog covers the page by design: only its own controls are compared
    const ctls = all.filter((e) => e.matches('button, input:not([type=hidden]), select, textarea, summary, [role=button]')).filter((e) => (!e.closest('.tv-wrap') || opts.tv) && !e.closest('[data-ribbon]') && !e.closest('.snow') && !(e.closest('details:not([open])') && !e.matches('summary')) && (!layer || layer.contains(e)));
    // a control scrolled out of (or clipped by) its own scroller is not on screen: compare only the visible part
    const clipRect = (e) => { let r = e.getBoundingClientRect(), L = r.left, T = r.top, R = r.right, B = r.bottom; for (let p = e.parentElement; p && p !== document.body && p !== de; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = p.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom); } } return { left: L, top: T, right: R, bottom: B }; };
    const rs = ctls.map((e) => [e, clipRect(e)]).filter(([, r]) => r.right - r.left > 3 && r.bottom - r.top > 3); let n = 0;
    for (let i = 0; i < rs.length && n < 3; i++) for (let j = i + 1; j < rs.length && n < 3; j++) { const [a, ra] = rs[i], [b, rb] = rs[j]; if (a.contains(b) || b.contains(a)) continue; const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top); if (w > 3 && h > 3) { n++; out.push('controls overlap: ' + nm(a) + ' x ' + nm(b) + ' by ' + Math.round(w) + 'x' + Math.round(h)); } } }
  { const chips = [...document.querySelectorAll('[data-ribbon] li')].filter(vis); const cr = chips.map((e) => e.getBoundingClientRect()); let n = 0;
    for (let i = 0; i < cr.length && n < 3; i++) for (let j = i + 1; j < cr.length && n < 3; j++) { const w = Math.min(cr[i].right, cr[j].right) - Math.max(cr[i].left, cr[j].left), h = Math.min(cr[i].bottom, cr[j].bottom) - Math.max(cr[i].top, cr[j].top); if (w > 1 && h > 1) { n++; out.push('ribbon chips overlap: ' + nm(chips[i]) + ' x ' + nm(chips[j])); } }
    chips.forEach((li) => { if (li.scrollWidth > li.clientWidth + 1 && out.length < 60) out.push('ribbon chip text spills its chip: ' + nm(li)); }); }
  if (opts.touch) {
    all.filter((e) => e.matches('button, summary, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]), select, textarea, [role=button], summary')).filter((e) => !e.closest('.tv-wrap') || opts.tv).filter((e) => !(opts.host && e.closest('.tv-wrap')) && !e.closest('.chip-ribbon') && !e.closest('[data-ribbon]') && !e.closest('.price-pad'))
      .filter((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) < 43.5 || (r.height < 43.5); })
      .filter((e) => !e.closest('.seat, .pot-btns') /* in-stage duplicates of the 44px rail controls */).filter((e) => !(opts.tv && e.closest('.tv-corner, .tv-head') && Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) >= 34) && !(opts.tv && e.closest('.tv-main') && !e.closest('.tv-overlay') && Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) >= 24) && !(e.matches('.music-fab') && Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) >= 34))
      .slice(0, 4).forEach((e) => { const r = e.getBoundingClientRect(); out.push('tap target < 44px: ' + nm(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
  }
  if (opts.tv) {
    const wrap = document.getElementById('tvWrap'), stage = document.querySelector('.tv-stage');
    if (!stage) { out.push('no .tv-stage'); return out; }
    const rot = getComputedStyle(wrap).transform !== 'none'; if (rot) wrap.setAttribute('data-rot', '1');
    const W = wrap.getBoundingClientRect();
    const loc = (e) => { const r = e.getBoundingClientRect(); return rot ? { top: W.right - r.right, bottom: W.right - r.left, left: r.top - W.top, right: r.bottom - W.top, width: r.height, height: r.width } : r; };
    const sr = stage.getBoundingClientRect();
    if (sr.left < -1 || sr.top < -1 || sr.right > vw + 1 || sr.bottom > vh + 1) out.push('stage outside viewport ' + [sr.left, sr.top, sr.right, sr.bottom].map(Math.round));
    if (!opts.noFill && (sr.width < vw * 0.97 || sr.height < (vh - ((document.getElementById('tvTopbar') || {}).offsetHeight || 0)) * 0.97) /* v1.4.3: Back to Setup bar above the stage */) out.push('stage does not fill the screen (letterbox) ' + Math.round(sr.width) + 'x' + Math.round(sr.height) + ' in ' + vw + 'x' + vh);
    const q = (s) => { const e = document.querySelector(s); return e && vis(e) ? e : null; };
    const head = q('.tv-head'), rib = q('[data-ribbon]'), main = q('.tv-main'), rail = q('.action-rail');
    if (main) {
      const M = loc(main);
      if (head && loc(head).bottom > M.top + 2) out.push('header overlaps main by ' + Math.round(loc(head).bottom - M.top) + 'px');
      if (rib && loc(rib).bottom > M.top + 2) out.push('ribbon overlaps main by ' + Math.round(loc(rib).bottom - M.top) + 'px');
      if (rail && M.bottom > loc(rail).top + 2) out.push('main overlaps action rail by ' + Math.round(M.bottom - loc(rail).top) + 'px');
      const tip = q('.tv-foot .tip'); if (tip && rail && loc(tip).bottom > loc(rail).top + 2) out.push('footer tip overlaps rail');
      if (tip) { const L = loc(tip); if (L.bottom > loc(stage).bottom + 1) out.push('footer tip cut off'); }
      const kids = [...main.querySelectorAll('*')].filter(vis).filter((e) => !e.closest('.snow, .tv-overlay, .confetti, .burst, [data-fx]') && getComputedStyle(e).position !== 'fixed');
      const maxB = Math.max(0, ...kids.map((e) => loc(e).bottom));
      if (maxB > M.bottom + 2) out.push('main content overflows its area by ' + Math.round(maxB - M.bottom) + 'px');
      const board = q('.jp-board'), team = q('.ts');
      if (board && team) { const B = loc(board), T = loc(team); if (B.bottom > T.top + 2) out.push('category card overlaps the team bar by ' + Math.round(B.bottom - T.top) + 'px'); }
      const lock = q('.jp-lock'); if (lock && board) { const B = loc(board), L = loc(lock); if (L.bottom > B.bottom + 1 || L.top < B.top - 1) out.push('"Lock in your wagers" pill is cut off or outside the card'); }
    }
    if (opts.next) {
      const n = document.querySelector('#dkNext');
      if (!n || !vis(n)) out.push('#dkNext missing/hidden');
      else { const r = n.getBoundingClientRect(); if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) out.push('#dkNext off screen'); if (opts.touch && Math.min(r.width, r.height) < 43.5) out.push('#dkNext < 44px ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
    }
    if (opts.overlay) {
      const o = q(opts.overlay); if (!o) out.push('overlay ' + opts.overlay + ' not visible');
      else { const r = o.getBoundingClientRect(); if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) out.push('overlay outside viewport ' + [r.left, r.top, r.right, r.bottom].map(Math.round)); }
    }
  }
  return out;
}
async function check(page, label, opts) {
  const r = await page.evaluate(PAGE_CHECK, opts);
  r.forEach((x) => problems.push(`[${label}] ${x}`));
}

for (const s of SIZES) {
  const touch = !!s.m;
  test.describe(`Scaling ${s.n}`, () => {
    test(`TV (?view=tv): every phase fits, nothing overlaps`, async ({ browser }) => {
      const { ctx, page } = await open(browser, s, '/?view=tv&nosw=1');
      await page.waitForSelector('.tv-stage');
      const o = { tv: true, touch, next: true };
      await check(page, 'welcome', { ...o, next: false });
      await D(page, 'loadSample'); await D(page, 'setPhase', 'lobby'); await page.waitForTimeout(220); await check(page, 'lobby', o);
      await D(page, 'setPhase', 'lcr'); await page.waitForTimeout(220); await check(page, 'lcr', o);
      await D(page, 'setPhase', 'trivia'); await D(page, 'triviaNext'); await page.waitForTimeout(800); await check(page, 'trivia-wager', o);
      await D(page, 'triviaShowQuestion'); await page.waitForTimeout(220); await check(page, 'trivia-question', o);
      await D(page, 'triviaReveal'); await page.waitForTimeout(220); await check(page, 'trivia-reveal', o);
      await D(page, 'setPhase', 'price'); await D(page, 'priceNext'); await page.waitForTimeout(220); await check(page, 'price', o);
      await D(page, 'setPhase', 'truths'); await page.waitForTimeout(220); await check(page, 'truths', o);
      await D(page, 'setPhase', 'auction'); await D(page, 'auctionNext'); await page.waitForTimeout(220); await check(page, 'auction', o);
      await D(page, 'setPhase', 'swap'); await page.waitForTimeout(220); await check(page, 'swap', o);
      await D(page, 'setPhase', 'lastcall'); await page.waitForTimeout(220); await check(page, 'lastcall', o);
      await D(page, 'setPhase', 'recap'); await page.waitForTimeout(220); await check(page, 'recap', o);
      await D(page, 'setPhase', 'trivia'); await D(page, 'showRules', 'overview'); await page.waitForSelector('.tv-overlay', { state: 'visible' }); await page.waitForTimeout(1200); await check(page, 'rules-overlay', { ...o, next: false, overlay: '.tv-overlay' }); await D(page, 'setOverlay', null);
      await D(page, 'chipPrompt', true); await page.waitForSelector('.tv-overlay', { state: 'visible' }); await page.waitForTimeout(1200); await check(page, 'chip-totals-modal', { ...o, next: false, overlay: '.tv-overlay' }); await D(page, 'chipPrompt', false);
      await ctx.close();
    });
    test(`Host console (default view): wizard, phases, chip totals, rules`, async ({ browser }) => {
      const { ctx, page } = await open(browser, s, '/?nosw=1');
      await page.waitForSelector('.host-head');
      const o = { touch, host: true };
      await check(page, 'host-fresh', o);
      await page.getByRole('tab', { name: 'Lobby' }).click(); await page.getByRole('button', { name: 'Load sample 12-player family' }).click();
      await check(page, 'host-lobby', o);
      await page.locator('#hostWizard').click(); await page.waitForSelector('.wizard-modal');
      const wz = await page.evaluate(() => { const r = document.querySelector('.wizard-modal').getBoundingClientRect(); const n = document.querySelector('#wizNext'); const nr = n && n.getBoundingClientRect(); return { r: [r.left, r.top, r.right, r.bottom].map(Math.round), vw: innerWidth, vh: innerHeight, next: nr ? [nr.left, nr.right].map(Math.round) : null }; });
      if (wz.r[0] < -1 || wz.r[2] > wz.vw + 1 || wz.r[1] < -1 || wz.r[3] > wz.vh + 1) problems.push('wizard modal outside viewport ' + wz.r);
      await check(page, 'host-wizard', o);
      await page.locator('#wizardX').click();
      for (const ph of ['lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap']) {
        await D(page, 'setPhase', ph); if (ph === 'trivia') { await D(page, 'triviaNext'); } if (ph === 'auction') await D(page, 'auctionNext');
        await check(page, 'host-' + ph, o);
      }
      await D(page, 'setPhase', 'trivia');
      await page.locator('#hostChipsBtn').click(); await page.waitForSelector('.chip-modal');
      await check(page, 'host-chip-totals-modal', o);
      const cm = await page.evaluate(() => { const r = document.querySelector('.chip-modal').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round).concat([innerWidth, innerHeight]); });
      if (cm[0] < -1 || cm[2] > cm[4] + 1 || cm[1] < -1 || cm[3] > cm[5] + 1) problems.push('chip totals modal outside viewport ' + cm);
      await page.keyboard.press('Escape');
      await page.locator('#rulesBtn').click(); await page.waitForSelector('.rules-modal'); await check(page, 'host-rules', o);
      await ctx.close();
    });
    test(`v1.4.2 Trivia Only: TV ready / question / answer / filters, Host panel and Clicker fit — no overflow, no chips or teams, 44px targets`, async ({ browser }) => {
      let { ctx, page } = await open(browser, s, '/?view=tv&nosw=1');
      await page.waitForSelector('.tv-stage');
      await page.evaluate(() => { window.__heist.store.dispatch('loadSample'); window.__heist.store.startQuest(); });
      await page.waitForSelector('.phase-quest'); await page.waitForTimeout(500);
      const o = { tv: true, touch, next: true };
      await check(page, 'quest-ready', o);
      await D(page, 'scriptNext'); await page.waitForTimeout(450); await check(page, 'quest-question', o);
      const none = await page.evaluate(() => ['[data-ribbon]', '.ts', '.team-strip', '.jp-lock', '.bonus-pot', '[data-ledger]', '.tv-ledger', '#dkWagers', '#dkMore', '.win, .lose'].filter((q) => document.querySelector(q)));
      expect(none, 'no chip ribbon / team cards / wager / ledger / more-menu in Trivia Only').toEqual([]);
      await D(page, 'scriptNext'); await page.waitForTimeout(300); await check(page, 'quest-answer', o);
      await page.locator('#dkQFilters').click(); await page.waitForSelector('.pop-qfilters'); await page.waitForTimeout(250);
      { const g = await page.evaluate(() => { const e = document.querySelector('.pop-qfilters'), r = e.getBoundingClientRect(), small = [...e.querySelectorAll('.seg-b, select')].map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0 && Math.min(b.width, b.height) < 43.5).length; return { l: r.left, t: r.top, r: r.right, b: r.bottom, vw: innerWidth, vh: innerHeight, small, sh: e.scrollHeight, ch: e.clientHeight, de: document.documentElement.scrollWidth - innerWidth }; });
        if (g.l < -1 || g.t < -1 || g.r > g.vw + 1 || g.b > g.vh + 1) problems.push('[quest-filters-pop] outside the viewport ' + [g.l, g.t, g.r, g.b].map(Math.round) + ' in ' + g.vw + 'x' + g.vh);
        if (touch && g.small) problems.push('[quest-filters-pop] ' + g.small + ' filter controls < 44px');
        if (g.de > 1) problems.push('[quest-filters-pop] horizontal scroll ' + g.de + 'px'); }
      await page.screenshot({ path: path.join(SHOTS, `quest-tv-filters-${s.w}x${s.h}.png`) });
      await ctx.close();
      ({ ctx, page } = await open(browser, s, '/?nosw=1'));
      await page.waitForSelector('.host-head');
      await page.evaluate(() => { window.__heist.store.dispatch('loadSample'); window.__heist.store.startQuest(); }); await page.waitForSelector('#questNow'); await D(page, 'scriptNext'); await page.waitForTimeout(300);
      await check(page, 'quest-host', { touch, host: true });
      expect(await page.locator('.ledger-panel, .phase-nav, #hostChipsBtn').count(), 'no chip ledger, round tabs or chip button on the host in Trivia Only').toBe(0);
      await page.screenshot({ path: path.join(SHOTS, `quest-host-${s.w}x${s.h}.png`) });
      { const rp = await ctx.newPage(); rp.on('pageerror', (e) => problems.push('pageerror: ' + e.message)); await rp.goto('/?view=remote&nosw=1'); await rp.waitForSelector('#remoteQuest');
        await check(rp, 'quest-clicker', { touch }); expect(await rp.locator('.remote-score, #rmNext').count()).toBe(1);
        await rp.screenshot({ path: path.join(SHOTS, `quest-clicker-${s.w}x${s.h}.png`) }); }
      await ctx.close();
    });
    test(`Clicker (?view=remote)`, async ({ browser }) => {
      const { ctx, page } = await open(browser, s, '/?view=remote&nosw=1');
      await page.waitForSelector('#remoteApp');
      await check(page, 'remote', { touch });
      await ctx.close();
    });
  });
}

test('Exact state from the phone report: Android Chrome landscape 1024x459, ?view=tv, Level 2 Trivia Q1 wager phase', async ({ browser }) => {
  const s = SIZES.find((x) => x.w === 1024 && x.h === 459);
  const { ctx, page } = await open(browser, s, '/?view=tv&nosw=1');
  await page.waitForSelector('.tv-stage');
  await D(page, 'loadSample'); await D(page, 'setPhase', 'trivia'); await D(page, 'triviaNext'); await page.waitForTimeout(450);
  await check(page, '1024x459 L2 trivia wager', { tv: true, touch: true, next: true });
  const g = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, h: b.height, disp: getComputedStyle(e).display }; };
    const rows = new Set([...document.querySelectorAll('[data-ribbon] > *')].map((e) => Math.round(e.getBoundingClientRect().top)));
    return { head: r('.tv-head'), board: r('.jp-board'), team: r('.ts'), lock: r('.jp-lock'), tip: r('.tv-foot .tip'), rail: r('.action-rail'), ribRows: rows.size, vh: innerHeight };
  });
  expect(g.board && g.team && g.lock, 'board, team bar, lock pill exist').toBeTruthy();
  expect(g.board.b, 'category card must end above the team bar').toBeLessThanOrEqual(g.team.t + 2);
  expect(g.lock.b, 'lock pill inside the card').toBeLessThanOrEqual(g.board.b + 1);
  expect(g.head.b, 'header+ribbon use well under half of a 459px screen').toBeLessThan(g.vh * 0.36);
  expect(g.ribRows, 'ribbon is one scrolling row on short screens').toBeLessThanOrEqual(1);
  expect(g.rail.b).toBeLessThanOrEqual(g.vh + 1);
  fs.mkdirSync(path.join(SHOTS), { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, 'suite', 'android-1024x459-L2-trivia-q1-wager-after.png') });
  await ctx.close();
});

test('4K TV scales up with the screen: 3840x2160 text is 2x the 1920x1080 size, no tiny stage in the middle', async ({ browser }) => {
  const sizes = {};
  for (const [w, h] of [[1920, 1080], [3840, 2160]]) {
    const { ctx, page } = await open(browser, { w, h, dsf: 1 }, '/?view=tv&nosw=1');
    await page.waitForSelector('.tv-stage'); await D(page, 'loadSample'); await D(page, 'setPhase', 'trivia'); await D(page, 'triviaNext'); await page.waitForTimeout(400);
    sizes[w] = await page.evaluate(() => { const e = document.querySelector('.jp-cat'), st = document.querySelector('.tv-stage').getBoundingClientRect(); return { fs: parseFloat(getComputedStyle(e).fontSize), sw: st.width, sh: st.height }; });
    await ctx.close();
  }
  expect(sizes[3840].sw).toBeGreaterThan(3840 * 0.97); expect(sizes[3840].sh).toBeGreaterThan(2160 * 0.97);
  expect(sizes[3840].fs / sizes[1920].fs).toBeGreaterThan(1.9); expect(sizes[3840].fs / sizes[1920].fs).toBeLessThan(2.1);
});

test('A phone held upright shows the TV page as a full-screen sideways stage; a desktop window of the same size does not rotate', async ({ browser }) => {
  const phone = SIZES[1];
  let { ctx, page } = await open(browser, phone, '/?view=tv&nosw=1');
  await page.waitForSelector('.tv-stage'); await D(page, 'loadSample'); await D(page, 'setPhase', 'trivia'); await D(page, 'triviaNext'); await page.waitForTimeout(350);
  const a = await page.evaluate(() => { const st = document.querySelector('.tv-stage').getBoundingClientRect(); return { rot: getComputedStyle(document.getElementById('tvWrap')).transform !== 'none', w: st.width, h: st.height, fs: parseFloat(getComputedStyle(document.querySelector('.jp-cat')).fontSize) }; });
  expect(a.rot).toBe(true); expect(a.w).toBeGreaterThan(390 * 0.97); expect(a.h).toBeGreaterThan((844 - 46 /* v1.4.3 Back to Setup bar (touch) */) * 0.97);
  await page.screenshot({ path: path.join(SHOTS, 'suite', 'iphone-390x844-portrait-sideways-stage-after.png') });
  await ctx.close();
  ({ ctx, page } = await open(browser, { w: 393, h: 852, dsf: 1 }, '/?view=tv&nosw=1'));
  await page.waitForSelector('.tv-stage'); await D(page, 'loadSample'); await D(page, 'setPhase', 'trivia'); await D(page, 'triviaNext'); await page.waitForTimeout(350);
  const b = await page.evaluate(() => ({ rot: getComputedStyle(document.getElementById('tvWrap')).transform !== 'none', fs: parseFloat(getComputedStyle(document.querySelector('.jp-cat')).fontSize) }));
  expect(b.rot).toBe(false);
  expect(a.fs, 'sideways stage text is clearly bigger than the letterboxed strip').toBeGreaterThan(b.fs * 1.6);
  await ctx.close();
});

test('Mobile hygiene: viewport meta, text-size-adjust, dvh + safe-area in the stylesheet', async ({ request }) => {
  const html = await (await request.get('/index.html')).text();
  expect(html).toMatch(/<meta name="viewport"[^>]*width=device-width[^>]*viewport-fit=cover/);
  const css = (await (await request.get('/styles.css')).text()).replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css).toMatch(/-webkit-text-size-adjust:\s*100%/); expect(css).toMatch(/100dvh/); expect(css).toMatch(/env\(safe-area-inset-bottom/);
  expect((css.match(/[\d.]\s*cqw/g) || []).length, 'only the --u default may use cqw').toBeLessThanOrEqual(2);
});

// ---- v1.3.3: TV price keypad = real 44px keys on touch + short screens (or an honest note), on every engine the harness can run ----
const PAD_SIZES = [[320, 568], [568, 320], [360, 800], [390, 844], [412, 915], [390, 664], [800, 360], [844, 390], [915, 412], [1024, 459]];
const PAD_REPORT = [];
async function padCtx(browser, name, w, h) {
  const opts = { viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true };
  if (name !== 'firefox') { opts.isMobile = true; opts.screen = { width: w, height: h }; }
  return browser.newContext(opts);
}
for (const eng of ['chromium', 'webkit', 'firefox']) {
  test.describe(`v1.3.3 TV price keypad (${eng})`, () => {
    let br; test.beforeAll(async () => { br = await ENGINES[eng].launch(); }); test.afterAll(async () => { if (br) await br.close(); });
    for (const [w, h] of PAD_SIZES) {
      test(`${w}x${h}: keys are >=44px in the stage's frame, nothing overlaps (or Host-keypad note)`, async () => {
        const browserName = eng; const ctx = await padCtx(br, browserName, w, h);
        const page = await ctx.newPage();
        page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
        page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
        await page.goto('/?view=tv&nosw=1'); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('.tv-stage');
        const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
        test.skip(!coarse, `${browserName} does not report a coarse pointer under this emulation`);
        await D(page, 'loadSample'); await D(page, 'setPhase', 'price'); await D(page, 'priceNext');
        await page.waitForSelector('.price-pad'); await page.waitForTimeout(900);
        const m = await page.evaluate(() => {
          const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; };
          const stg = document.querySelector('.tv-stage'), pad = document.querySelector('.price-pad');
          const keys = [...pad.querySelectorAll('button')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); return { id: b.id || b.className, w: r.width, h: r.height }; });
          const R = (s) => { const e = document.querySelector(s); if (!e || !vis(e)) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const x = (a, b) => a && b && a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
          const P = R('.price-pad'), card = R('.pir-card'), strip = R('.team-strip'), rail = R('.action-rail'), head = R('.tv-head'), S = stg.getBoundingClientRect();
          const note = document.querySelector('.pk-off-note'), noteShown = note && vis(note);
          return { keys, padOff: stg.classList.contains('pad-off'), noteShown, vw: innerWidth, vh: innerHeight,
            overlaps: { card: x(P, card), strip: x(P, strip), rail: x(P, rail), head: x(P, head) },
            inside: P && P.l >= S.left - 1 && P.t >= S.top - 1 && P.r <= S.right + 1 && P.b <= S.bottom + 1,
            clipped: [...pad.querySelectorAll('button')].filter(vis).filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.id || b.className) };
        });
        if (m.padOff) {
          expect(m.noteShown, 'pad is off, so the Host-keypad note must be visible').toBe(true);
          expect(m.keys.length, 'no tiny keys remain when the pad is off').toBe(0);
        } else {
          expect(m.keys.length, '12 keys + Clear + Next Team + 4 team pickers').toBe(18);
          const min = Math.min(...m.keys.map((k) => Math.min(k.w, k.h)));
          PAD_REPORT.push(`${browserName} ${w}x${h}: min key ${min.toFixed(1)}px`);
          expect(min, `smallest keypad control ${min.toFixed(1)}px`).toBeGreaterThanOrEqual(43.5);
          expect(m.clipped, 'no clipped key labels').toEqual([]);
        }
        expect(m.overlaps, 'keypad must not overlap item card / team bar / rail / header').toEqual({ card: false, strip: false, rail: false, head: false });
        expect(m.inside, 'keypad stays inside the stage').toBe(true);
        if (!m.padOff) {
          await page.locator('#pad-5').click(); await page.locator('#pad-bs').click(); await page.locator('#pad-7').click();
          await expect(page.locator('[data-guess]').first()).toContainText('7');
        }
        if (browserName === 'chromium' && [[360, 800], [390, 844], [915, 412]].some(([a, b]) => a === w && b === h)) await page.screenshot({ path: path.join(SHOTS, `price-keypad-${w}x${h}-after.png`) });
        await ctx.close();
      });
    }
  });
}
test('v1.3.3 desktop / TV keypad is unchanged: 3-column keys, no pad-off, original sizes', async ({ browser }) => {
  for (const [w, h] of [[1280, 720], [1920, 1080], [1366, 768]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.goto('/?view=tv&nosw=1'); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('.tv-stage');
    await D(page, 'loadSample'); await D(page, 'setPhase', 'price'); await D(page, 'priceNext'); await page.waitForSelector('.price-pad');
    const m = await page.evaluate(() => ({ cols: getComputedStyle(document.querySelector('.pk-keys')).gridTemplateColumns.split(' ').length, padDisplay: getComputedStyle(document.querySelector('.price-pad')).display, off: document.querySelector('.tv-stage').classList.contains('pad-off'), noteDisplay: getComputedStyle(document.querySelector('.pk-off-note')).display, keysVisible: [...document.querySelectorAll('#priceKeypad button')].filter((b) => b.getBoundingClientRect().width > 0).length }));
    expect(m).toEqual({ cols: 3, padDisplay: 'block', off: false, noteDisplay: 'none', keysVisible: 12 });
    await ctx.close();
  }
});
test.afterAll(() => { fs.writeFileSync(path.join(SHOTS, 'suite', 'price-keypad-measured-key-sizes.txt'), PAD_REPORT.sort().join('\n') + '\n'); });

// ---- v1.3.4: ribbon chips never overlap (and nothing else collides) on every engine across the full matrix + tiny phones ----
const LONG16 = ['Great-Aunt Margaret', 'Uncle Bartholomew', 'Cousin Penelope', 'Baby Theodore'];
for (const eng of ['chromium', 'webkit', 'firefox']) {
  test.describe(`v1.3.4 ribbon chips + overlaps (${eng})`, () => {
    let br; test.beforeAll(async () => { br = await ENGINES[eng].launch(); }); test.afterAll(async () => { if (br) await br.close(); });
    for (const s of SIZES) {
      test(`${s.n}: 16-player ribbon chips do not overlap, no control collisions, in Dice / Trivia wager / Price / Recap`, async () => {
        const opts = { viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dsf, hasTouch: !!s.m };
        if (s.m && eng !== 'firefox') { opts.isMobile = true; opts.screen = { width: s.w, height: s.h }; }
        const ctx = await br.newContext(opts); const page = await ctx.newPage();
        page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
        page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
        await page.goto('/?view=tv&nosw=1'); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('.tv-stage');
        await D(page, 'loadSample'); for (const n of LONG16) await D(page, 'addPlayer', n);
        const o = { tv: true, touch: !!s.m, next: true };
        for (const [label, setup] of [['lcr', async () => { await D(page, 'setPhase', 'lcr'); }], ['trivia-wager', async () => { await D(page, 'setPhase', 'trivia'); await D(page, 'triviaNext'); }], ['price', async () => { await D(page, 'setPhase', 'price'); await D(page, 'priceNext'); }], ['recap', async () => { await D(page, 'setPhase', 'recap'); }]]) {
          await setup(); await page.waitForTimeout(900);
          const chips = await page.evaluate(() => document.querySelectorAll('[data-ribbon] li').length);
          expect(chips, label + ': all 16 players are in the ribbon (scrolling or not)').toBe(16);
          await check(page, `${eng} ${s.n} ${label}`, o);
        }
        await ctx.close();
      });
    }
  });
}

// ---- v1.3.5: every touch control in the TV stage (incl. the CSS-rotated upright-phone stage) is a real 44px target after zoom ----
// Measured on screen (getBoundingClientRect is rotation-invariant, so the short side of the rendered rect IS the visual size), per engine, per phase.
const TAP_SIZES = [[320, 568], [360, 800], [390, 844], [412, 915]];
const TAP_REPORT = [];
const TAP_PHASES = [
  ['welcome', []], ['lobby', [['loadSample'], ['setPhase', 'lobby']]], ['lcr', [['setPhase', 'lcr']]],
  ['trivia-wager', [['setPhase', 'trivia'], ['triviaNext']]], ['trivia-question', [['triviaShowQuestion']]], ['trivia-reveal (scoreable cards)', [['triviaReveal']]],
  ['price', [['setPhase', 'price'], ['priceNext']]], ['truths', [['setPhase', 'truths']]], ['auction', [['setPhase', 'auction'], ['auctionNext']]],
  ['swap', [['setPhase', 'swap']]], ['lastcall', [['setPhase', 'lastcall']]], ['recap', [['setPhase', 'recap']]],
  ['rules-overlay', [['setPhase', 'trivia'], ['showRules', 'overview']]], ['chip-totals-modal', [['chipPrompt', true]]],
];
function TAP_MEASURE() {
  const stg = document.querySelector('.tv-stage'); if (!stg) return { err: 'no stage' };
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const nm = (e) => (e.id ? '#' + e.id : '') + '.' + String(e.className).trim().split(/\s+/).slice(0, 2).join('.');
  const layer = document.querySelector('.tv-overlay');
  const ctl = [...stg.querySelectorAll('button, [role=button], input:not([type=hidden]), select, summary, textarea, .ts.scoreable')].filter(vis)
    .filter((e) => !(e.closest('details:not([open])') && !e.matches('summary')) && getComputedStyle(e).pointerEvents !== 'none' && e.getAttribute('aria-disabled') !== 'true' && !e.closest('.snow'))
    .filter((e) => { const o = layer && layer.offsetParent !== null && getComputedStyle(layer).display !== 'none'; return !o || layer.contains(e); });
  const sz = ctl.map((e) => { const r = e.getBoundingClientRect(); return { n: nm(e), m: Math.min(r.width, r.height), w: r.width, h: r.height, sc: e.matches('.ts.scoreable') }; });
  const bad = sz.filter((s) => s.m < 43.5).map((s) => s.n + ' ' + s.m.toFixed(1) + ' (' + s.w.toFixed(0) + 'x' + s.h.toFixed(0) + ')');
  const sc = sz.filter((s) => s.sc).map((s) => s.m);
  return { count: sz.length, min: sz.length ? Math.min(...sz.map((s) => s.m)) : null, scMin: sc.length ? Math.min(...sc) : null, bad, rot: getComputedStyle(document.getElementById('tvWrap')).transform !== 'none' };
}
for (const eng of ['chromium', 'webkit', 'firefox']) {
  test.describe(`v1.3.5 touch targets in the TV stage (${eng})`, () => {
    let br; test.beforeAll(async () => { br = await ENGINES[eng].launch(); }); test.afterAll(async () => { if (br) await br.close(); });
    for (const [w, h] of TAP_SIZES) {
      test(`${w}x${h}: every visible TV control (scoreable team cards, header, rail, modals) measures >= 44px on screen`, async () => {
        const ctx = await padCtx(br, eng, w, h); const page = await ctx.newPage();
        page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
        page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
        await page.goto('/?view=tv&nosw=1'); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('.tv-stage');
        const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
        test.skip(!coarse, `${eng} does not report a coarse pointer under this emulation`);
        let overall = Infinity, scMin = null, rot = null;
        for (const [name, steps] of TAP_PHASES) {
          for (const st of steps) await D(page, ...st);
          if (name === 'rules-overlay' || name === 'chip-totals-modal') { await page.waitForSelector('.tv-overlay', { state: 'visible' }); await page.waitForTimeout(1200); } else await page.waitForTimeout(800);
          const m = await page.evaluate(TAP_MEASURE);
          expect(m.err, name).toBeUndefined();
          expect(m.bad, `${eng} ${w}x${h} [${name}] controls under 44px on screen`).toEqual([]);
          if (m.min !== null) overall = Math.min(overall, m.min);
          if (m.scMin !== null) scMin = m.scMin; rot = m.rot;
          if (name === 'chip-totals-modal') await D(page, 'chipPrompt', false);
          if (name === 'rules-overlay') await D(page, 'setOverlay', null);
        }
        expect(scMin, 'scoreable team cards were measured in Trivia reveal').not.toBeNull();
        TAP_REPORT.push(`${eng} ${w}x${h}${rot ? ' (rotated stage)' : ''}: scoreable team card short side ${scMin.toFixed(1)}px; smallest touch control in the stage across 14 phases/overlays ${overall.toFixed(1)}px`);
        if (eng === 'chromium' && [[320, 568], [360, 800]].some(([a, b]) => a === w && b === h)) { await D(page, 'setPhase', 'trivia'); await D(page, 'triviaNext'); await D(page, 'triviaShowQuestion'); await D(page, 'triviaReveal'); await page.waitForTimeout(800); await page.screenshot({ path: path.join(SHOTS, `scoreable-cards-${w}x${h}-after.png`) }); }
        await ctx.close();
      });
    }
  });
}
test.afterAll(() => { if (TAP_REPORT.length) fs.writeFileSync(path.join(SHOTS, 'suite', 'rotated-stage-touch-target-sizes.txt'), TAP_REPORT.sort().join('\n') + '\n'); });

// ---- v1.4.0: seat polish — the 36px legibility floor is an ON-SCREEN floor (36px / --fz), so rotated 16-seat dice tables stay legible, never overlap, never overflow ----
const SEAT_SIZES = [[320, 568], [390, 664], [360, 800], [412, 915], [390, 844]];
const SEAT_REPORT = [];
function SEAT_MEASURE() {
  const circle = document.querySelector('.tv-main .circle'); if (!circle) return { err: 'no circle' };
  const seats = [...circle.querySelectorAll('.seat')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, role: e.getAttribute('role'), txt: e.textContent.trim().slice(0, 12) }; });
  let overlap = 0; for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) { const a = seats[i], b = seats[j]; if (a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5) overlap++; }
  const cr = circle.getBoundingClientRect(), outside = seats.filter((s) => s.x < cr.x - 1 || s.y < cr.y - 1 || s.x + s.w > cr.right + 1 || s.y + s.h > cr.bottom + 1).length;
  // text height: the first seat's visible label (name <b>, or the initials tile)
  const first = circle.querySelector('.seat'); const b = first.querySelector('b'); let textH = null;
  if (b && getComputedStyle(b).display !== 'none') { const rg = document.createRange(); rg.selectNodeContents(b); textH = rg.getBoundingClientRect().height; }
  const fzEl = document.querySelector('.tv-main > *'); const fz = parseFloat(getComputedStyle(fzEl).getPropertyValue('--fz')) || 1;
  const de = document.documentElement;
  return { n: seats.length, minShort: Math.min(...seats.map((s) => Math.min(s.w, s.h))), overlap, outside, cls: circle.className, textH, fz, hOverflow: de.scrollWidth - de.clientWidth, names: seats.map((s) => s.txt) };
}
for (const eng of ['chromium', 'webkit', 'firefox']) {
  test.describe(`v1.4.0 seat polish (${eng})`, () => {
    let br; test.beforeAll(async () => { br = await ENGINES[eng].launch(); }); test.afterAll(async () => { if (br) await br.close(); });
    for (const [w, h] of SEAT_SIZES) {
      test(`${w}x${h}: 16 dice seats are >= 36px on screen, legible, no overlap, no overflow`, async () => {
        const ctx = await padCtx(br, eng, w, h); const page = await ctx.newPage();
        page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
        page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
        await page.goto('/?view=tv&nosw=1'); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('.tv-stage');
        await D(page, 'loadSample'); for (const n of LONG16) await D(page, 'addPlayer', n);
        await D(page, 'setPhase', 'lcr'); await page.waitForTimeout(1100);
        const m = await page.evaluate(SEAT_MEASURE);
        expect(m.err).toBeUndefined();
        expect(m.n).toBe(16);
        expect(m.minShort, `${eng} ${w}x${h} smallest seat (${m.cls}, fz ${m.fz.toFixed(2)})`).toBeGreaterThanOrEqual(35.5);
        expect(m.overlap, `${eng} ${w}x${h} seats overlapping (${m.cls})`).toBe(0);
        expect(m.outside, 'seats stay inside the table').toBe(0);
        expect(m.hOverflow, 'no sideways scroll').toBeLessThanOrEqual(1);
        if (m.textH != null) expect(m.textH * 1, 'seat name is readable (>= 11px line on screen)').toBeGreaterThanOrEqual(10.5);
        await check(page, `${eng} ${w}x${h} 16 seats`, { tv: true, touch: true, next: true });
        SEAT_REPORT.push(`${eng} ${w}x${h}: seats ${m.cls.replace('circle ', '')}; smallest seat ${m.minShort.toFixed(1)}px; overlaps ${m.overlap}; zoom ${m.fz.toFixed(2)}`);
        if (eng === 'chromium') await page.screenshot({ path: path.join(SHOTS, `seats-16-${w}x${h}.png`) });
        await ctx.close();
      });
    }
  });
}
test.afterAll(() => { if (SEAT_REPORT.length) fs.writeFileSync(path.join(SHOTS, 'suite', 'seat-polish-measured.txt'), SEAT_REPORT.sort().join('\n') + '\n'); });
