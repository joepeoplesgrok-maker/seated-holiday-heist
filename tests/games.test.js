// v1.4.3 game picker, one-gift-per-person auction, one audio source. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');
const D = require('../decks.js');

const IDS = ['dice', 'trivia', 'price', 'truths', 'auction', 'steal'];
const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
const picks = mask => { const g = {}; IDS.forEach((id, i) => { g[id] = !!(mask & (1 << i)); }); return g; };
const all = () => picks(63);
function seeded(games, { players = 8, gifts = players, teams = 3, chips } = {}) {
  const storage = mem(); let t = 1e12;
  const store = E.createStore({ storage, decks: D, now: () => t });
  const d = (...a) => store.dispatch(...a);
  for (let i = 0; i < players; i++) d('addPlayer', 'P' + (i + 1));
  d('autoTeams', teams);
  for (let i = 0; i < gifts; i++) d('addGift', 'Cozy Winter Thing ' + i, 'single');
  if (chips) store.getState().players.forEach((p, i) => d('setChips', p.id, chips[i % chips.length]));
  if (games) store.getState().settings.games = games;
  d('setTriviaTotal', 2); d('setPriceTotal', 2);
  return { store, storage, d, S: () => store.getState(), tick: ms => { t += ms; }, now: () => t };
}
const owned = s => s.gifts.filter(g => g.ownerId);
function invariants(s, where) {
  s.players.forEach(p => assert.ok(Number.isFinite(p.chips) && p.chips >= 0, where + ': chips ' + p.name + '=' + p.chips));
  assert.ok(Number.isFinite(s.bank) && s.bank >= 0, where + ': bank');
  assert.ok(s.lcr.pot >= 0 && s.trivia.bonusPot >= 0, where + ': pots');
  const o = owned(s).map(g => g.ownerId); assert.equal(new Set(o).size, o.length, where + ': one gift per person');
  assert.ok(E.phaseOn(s, s.phase), where + ': on a skipped phase ' + s.phase);
  const g = E.gamesOf(s);
  if (!g.trivia) assert.equal(s.trivia.bonusPot, 0, where + ': bonus pot without trivia');
  if (!g.steal) { assert.ok(!s.gifts.some(x => x.frozen || x.lockedAtAuction), where + ': lock without steal'); assert.deepEqual(s.stats.steals, {}); assert.deepEqual(s.stats.shields, {}); }
  if (!g.auction) assert.equal(owned(s).length, 0, where + ': gifts won without an auction');
}
// words that must not be on screen when the game is off
const WORDS = { dice: /\bDice\b/i, trivia: /Trivia/i, price: /Price Is Right|Price Right/i, truths: /Two Truths|the lie\b/i, auction: /\bauction\b|\bbid\b/i, steal: /\bsteal\b|\bshield\b|Last Call|Last Look|\block\b(?! in\b| a wager)|frozen/i };
function noDisabledText(s, where) {
  const g = E.gamesOf(s), c = E.hostCoach(s, D);
  const bits = [E.scriptLabel(s, D), E.objective(s).kicker, E.objective(s).text, c.say, c.next, s.tv.transition ? s.tv.transition.title + ' ' + s.tv.transition.line : ''];
  if (s.phase === 'recap') E.superlatives(s, D).forEach(a => bits.push(a.title, a.detail));
  IDS.forEach(id => { if (!g[id]) bits.forEach(b => assert.ok(!WORDS[id].test(b || ''), where + ': "' + b + '" mentions disabled ' + id)); });
}
// drive the show the way a host would, mostly with Next, until the Recap
function runToRecap(h) {
  const { d, S } = h; const seen = []; let last = '', same = 0;
  for (let i = 0; i < 1500; i++) {
    const s = S(), where = 'step ' + i + ' ' + s.phase;
    invariants(s, where); noDisabledText(s, where);
    if (seen[seen.length - 1] !== s.phase) seen.push(s.phase);
    if (s.phase === 'recap' && !s.tv.transition) return seen;
    const sig = JSON.stringify([s.phase, s.tv, s.lcr, s.trivia, s.price, s.truths, s.auction, s.swap, s.lastcall, s.players, s.gifts]);
    same = sig === last ? same + 1 : 0; last = sig; assert.ok(same < 2, where + ': stuck ("' + E.scriptLabel(s, D) + '")');
    if (s.tv.overlay === 'transition') { d('scriptNext'); continue; }
    if (s.tv.scoreFlash || s.tv.burst) { d('clearScoreFlash'); continue; } // the UI clears these after a moment
    if (s.phase === 'lcr' && s.lcr.done && s.lcr.chipPrompt) {
      if (s.lcr.pot > 0) { if (E.gameOn(s, 'trivia')) d('lcrPotToBonus'); else d('lcrAwardPot', s.lcr.rollerId); }
      d('saveChipTotals', {}, true); continue;
    }
    if (s.phase === 'lcr' && !s.lcr.done && !s.lcr.pot && s.players[0].chips > 0) { d('lcrAddPot', 1); }
    if (s.phase === 'trivia' && s.trivia.currentId && E.triviaStage(s) === 'answer') s.teams.forEach((tm, k) => d('triviaMark', tm.id, k % 2 === 0));
    if (s.phase === 'truths' && s.truths.teamId && !s.truths.revealed) d('truthsSetLie', 1);
    if (s.phase === 'truths' && s.truths.revealed && !s.truths.outcome) { d('truthsResult', true); continue; }
    if (s.phase === 'auction' && E.scriptLabel(s, D) === 'Waiting for SOLD') {
      const el = E.eligibleBidders(s).filter(p => p.chips > 0), p = el[0];
      d('auctionSetLeader', p.id); d('auctionSell', { pid: p.id, bid: 1 });
      if (E.gameOn(S(), 'steal')) { const w = S().players.find(x => x.id === p.id); if (w.chips >= 3 && !S().gifts.some(g => g.frozen)) d('auctionLock'); }
      else assert.throws(() => d('auctionLock'), /off tonight/);
      continue;
    }
    if (s.phase === 'swap' && E.scriptLabel(s, D) === 'Waiting for a move') {
      const a = s.swap.order[s.swap.idx], tgt = s.players.find(p => E.canSteal(s, a, p.id).ok);
      if (tgt) d('swapAction', 'steal', tgt.id); else d('swapAction', 'pass'); continue;
    }
    if (s.phase === 'lastcall' && s.lastcall.pending) { d('lastCallAction', 'allow'); continue; }
    if (s.phase === 'lastcall' && E.scriptLabel(s, D) === 'Waiting for a move') { d('lastCallAction', 'pass'); continue; }
    d('scriptNext');
  }
  assert.fail('no recap after 1500 steps, at ' + S().phase);
}
function expectedPhases(games) {
  const s = { settings: { games } };
  return E.PHASES.filter(p => p !== 'quest' && E.phaseOn(s, p));
}

test('picker: Joseph\'s defaults for a new game (Dice, Trivia, Price, Auction on; Truth and Lie, Steal off)', () => {
  const s = E.createInitialState();
  assert.deepEqual(E.gamesOf(s), { dice: true, trivia: true, price: true, truths: false, auction: true, steal: false });
});

test('picker: at least one game, unknown ids, Steal needs the Auction, cannot switch off the round on screen', () => {
  const h = seeded(null);
  ['dice', 'trivia', 'price'].forEach(id => h.d('setGame', id, false));
  assert.throws(() => h.d('setGame', 'auction', false), /at least one/i);
  assert.throws(() => h.d('setGame', 'nope', true), /Unknown game/);
  h.d('setGame', 'dice', true); h.d('setGame', 'auction', false);
  assert.throws(() => h.d('setGame', 'steal', true), /needs the Gift Auction/);
  h.d('setGame', 'trivia', true); h.d('setPhase', 'trivia');
  assert.throws(() => h.d('setGame', 'trivia', false), /on screen right now/);
});

test('picker: Steal follows the Auction (off with it, back with it)', () => {
  const h = seeded(all());
  h.d('setGame', 'auction', false); assert.equal(E.gameOn(h.S(), 'steal'), false);
  h.d('setGame', 'auction', true); assert.equal(E.gameOn(h.S(), 'steal'), true);
});

test('picker: persists in the save, survives Reset Whole Game, New Game, Undo and Rehearsal', () => {
  const h = seeded(null); h.d('setGame', 'truths', true); h.d('setGame', 'price', false);
  const want = E.gamesOf(h.S());
  const again = E.createStore({ storage: h.storage, decks: D });
  assert.deepEqual(E.gamesOf(again.getState()), want);
  h.d('setPhase', 'lobby'); h.d('setChips', h.S().players[0].id, 9); h.store.undo(); assert.deepEqual(E.gamesOf(h.S()), want);
  h.d('resetGame'); assert.deepEqual(E.gamesOf(h.S()), want);
  h.store.startRehearsal(); assert.deepEqual(E.gamesOf(h.S()), want); h.store.exitRehearsal(); assert.deepEqual(E.gamesOf(h.S()), want);
  h.store.reset(); assert.deepEqual(E.gamesOf(h.S()), want);
});

test('picker: old saves — not started takes Joseph\'s picks, a game under way keeps everything on', () => {
  for (const [phase, truths] of [['welcome', false], ['lobby', false], ['trivia', true], ['swap', true], ['recap', true]]) {
    const storage = mem(), s = E.createInitialState(); s.phase = phase; delete s.settings.games;
    storage.setItem(E.STORAGE_KEY, JSON.stringify(s));
    const st = E.createStore({ storage, decks: D }).getState();
    assert.equal(E.gamesOf(st).truths, truths, phase); assert.equal(E.gamesOf(st).steal, truths, phase);
  }
});

test('matrix: all 63 non-empty combinations run from Welcome to the Recap with no dead ends', () => {
  let n = 0;
  for (let mask = 1; mask < 64; mask++) {
    const games = picks(mask), h = seeded(games);
    let seen;
    try { seen = runToRecap(h); } catch (e) { e.message = 'mask ' + mask + ' ' + IDS.filter(i => games[i]).join('+') + ' — ' + e.message; throw e; }
    assert.deepEqual(seen, expectedPhases(games), 'mask ' + mask);
    if (E.gameOn(h.S(), 'auction')) assert.equal(owned(h.S()).length, 8, 'mask ' + mask + ': every player ends with a gift');
    n++;
  }
  assert.equal(n, 63);
});

test('matrix: all 63 again with awkward tables (broke players, more gifts than players, fewer gifts, one player pair)', () => {
  const tables = [{ chips: [0] }, { players: 4, gifts: 7 }, { players: 7, gifts: 3 }, { players: 2, gifts: 2, teams: 2, chips: [0, 9] }];
  for (let mask = 1; mask < 64; mask++) for (const t of tables) {
    const h = seeded(picks(mask), t);
    try { runToRecap(h); } catch (e) { e.message = 'mask ' + mask + ' ' + JSON.stringify(t) + ' — ' + e.message; throw e; }
  }
});

test('dice → pot: with Trivia off the pot cannot be poured into a bonus pot, and Next round waits until it is awarded', () => {
  const h = seeded(Object.assign(all(), { trivia: false }));
  h.d('setPhase', 'lcr'); h.d('lcrAddPot', 3);
  assert.throws(() => h.d('lcrPotToBonus'), /Trivia is off/);
  assert.throws(() => h.d('saveChipTotals', {}, true), /Award the Center Pot/);
  h.d('lcrAwardPot', h.S().players[0].id); h.d('saveChipTotals', {}, true);
  assert.equal(h.S().phase, 'price');
  assert.match(E.hostScript(h.S()).find(b => b.key === 'lcr').steps[1].say, /last player holding chips/);
});

test('switching Trivia off after pouring the pot puts the chips back in the Center Pot', () => {
  const h = seeded(all()); h.d('setPhase', 'lcr'); h.d('lcrAddPot', 4); h.d('lcrPotToBonus');
  h.d('setGame', 'trivia', false); assert.equal(h.S().trivia.bonusPot, 0); assert.equal(h.S().lcr.pot, 4);
});

test('switching Steal off refunds a Lock at Auction and unfreezes the gift', () => {
  const h = seeded(all()); h.d('setPhase', 'auction'); h.d('auctionNext');
  const p = h.S().players[0]; h.d('auctionSell', { pid: p.id, bid: 1 }); h.d('auctionLock');
  assert.equal(h.S().players[0].chips, 1); const bank = h.S().bank;
  h.d('setGame', 'steal', false);
  assert.equal(h.S().players[0].chips, 4); assert.equal(h.S().bank, bank - 3); assert.ok(!h.S().gifts.some(g => g.frozen));
});

test('setPhase to a skipped game lands on the next one that is on', () => {
  const h = seeded(null); // Joseph's picks
  h.d('setPhase', 'truths'); assert.equal(h.S().phase, 'auction');
  h.d('setPhase', 'swap'); assert.equal(h.S().phase, 'recap');
  h.d('showRules', 'swap'); assert.equal(h.S().tv.ruleCard, 'overview');
});

test('recap awards follow the picks', () => {
  const h = seeded(all()); runToRecap(h);
  h.S().settings.games = Object.assign(all(), { steal: false, trivia: false, price: false });
  const keys = E.superlatives(h.S(), D).map(a => a.key);
  ['stolen', 'shield', 'thief', 'targeted', 'lastcall', 'triviaTeam', 'triviaStreak', 'price'].forEach(k => assert.ok(!keys.includes(k), k));
});

/* ---------- one gift per person ---------- */
function lot(opts) { const h = seeded(null, opts); h.d('setPhase', 'auction'); h.d('auctionNext'); return h; }
const pid = (h, i) => h.S().players[i].id;

test('auction: a winner cannot lead or buy a later lot, override or not', () => {
  const h = lot(); h.d('auctionSell', { pid: pid(h, 0), bid: 1 }); h.d('auctionNext');
  assert.throws(() => h.d('auctionSetLeader', pid(h, 0)), /already won a gift/);
  assert.throws(() => h.d('auctionSell', { pid: pid(h, 0), bid: 1, override: true }), /already won/);
  assert.throws(() => h.d('claimLeftover', pid(h, 0), null, { override: true }), /already has a gift/);
  assert.ok(!E.eligibleBidders(h.S()).some(p => p.id === pid(h, 0)));
  const v = h.store.publicView(); assert.equal(v.players[0].giftNum, 1); assert.equal(v.auction.eligible.length, 7);
});

test('auction: undo of a sale restores eligibility; save + reload keeps winners, leader and bid', () => {
  const h = lot(); h.d('auctionSell', { pid: pid(h, 0), bid: 2 });
  h.d('auctionNext'); h.d('auctionSetLeader', pid(h, 1)); h.d('auctionBid', 2);
  const re = E.createStore({ storage: h.storage, decks: D });
  assert.equal(re.getState().auction.leaderId, pid(h, 1)); assert.equal(re.getState().auction.bid, 2);
  assert.throws(() => re.dispatch('auctionSetLeader', pid(h, 0)), /already won/);
  h.store.undo(); h.store.undo(); h.store.undo(); h.store.undo();
  assert.ok(E.eligibleBidders(h.S()).some(p => p.id === pid(h, 0))); assert.equal(h.S().players[0].chips, 5);
});

test('auction: a save whose leading bidder already owns a gift drops that leader on load', () => {
  const h = lot(); h.d('auctionSell', { pid: pid(h, 0), bid: 1 }); h.d('auctionNext');
  const s = h.S(); s.auction.leaderId = pid(h, 0);
  const storage = mem(); storage.setItem(E.STORAGE_KEY, JSON.stringify(s));
  assert.equal(E.createStore({ storage, decks: D }).getState().auction.leaderId, null);
});

test('auction: only one eligible bidder left — Next awards at the minimum bid (1 chip; free with none)', () => {
  for (const chips of [5, 0]) {
    const h = lot({ players: 3, gifts: 4 });
    h.d('auctionSell', { pid: pid(h, 0), bid: 1 }); h.d('auctionNext'); h.d('auctionSell', { pid: pid(h, 1), bid: 1 }); h.d('auctionNext');
    h.d('setChips', pid(h, 2), chips);
    assert.equal(E.scriptLabel(h.S(), D), 'Award to P3 (' + Math.min(1, chips) + ' chip' + (chips ? '' : 's') + ') →');
    assert.deepEqual(h.store.publicView().auction.sole, { id: pid(h, 2), price: Math.min(1, chips) });
    h.d('scriptNext');
    assert.equal(owned(h.S()).length, 3); assert.equal(h.S().players[2].chips, Math.max(0, chips - 1));
    // everyone has a gift: the spare lot is skipped, not a dead end
    assert.equal(E.eligibleBidders(h.S()).length, 0); assert.equal(E.scriptLabel(h.S(), D), 'Heist Recap →');
    h.d('scriptNext'); assert.equal(h.S().phase, 'recap');
  }
});

test('auction: late arrivals — "sit in" can bid, "watch" cannot, one arriving with a gift cannot', () => {
  const h = lot();
  h.d('joinMidGame', { name: 'Sits', mode: 'sit' }); h.d('joinMidGame', { name: 'Watches', mode: 'watch' });
  h.d('joinMidGame', { name: 'Gifted', mode: 'sit', giftId: h.S().gifts[5].id });
  const by = n => h.S().players.find(p => p.name === n);
  h.d('auctionSetLeader', by('Sits').id);
  assert.throws(() => h.d('auctionSetLeader', by('Watches').id), /watching/);
  assert.throws(() => h.d('auctionSetLeader', by('Gifted').id), /already won/);
  h.d('seatNow', by('Watches').id); h.d('auctionSetLeader', by('Watches').id);
});

test('auction: a leftover handed to the leading bidder clears the lead', () => {
  const h = lot(); h.d('auctionSetLeader', pid(h, 0)); h.d('claimLeftover', pid(h, 0), h.S().gifts[5].id, { override: true });
  assert.equal(h.S().auction.leaderId, null);
});

/* ---------- one audio source ---------- */
test('audio owner: exactly one window; can-play beats waiting, TV beats Host, newest wins, stale and Clicker never', () => {
  const now = 1e9, e = (role, claim, ready = true, at = now) => ({ role, claim, ready, at });
  assert.equal(E.audioOwner({}, now), null);
  assert.equal(E.audioOwner({ h: e('host', 5) }, now), 'h');
  assert.equal(E.audioOwner({ h: e('host', 50), t: e('tv', 5) }, now), 't');
  assert.equal(E.audioOwner({ h: e('host', 50), t: e('tv', 60, false) }, now), 'h', 'a TV that cannot play yet does not silence the host');
  assert.equal(E.audioOwner({ a: e('tv', 5), b: e('tv', 9) }, now), 'b', 'two TV tabs: the newest');
  assert.equal(E.audioOwner({ a: e('tv', 9), b: e('tv', 9) }, now), 'a');
  assert.equal(E.audioOwner({ h: e('host', 1), t: e('tv', 9, true, now - E.AUDIO_TTL) }, now), 'h', 'a closed TV expires');
  assert.equal(E.audioOwner({ r: e('remote', 99) }, now), null);
});
