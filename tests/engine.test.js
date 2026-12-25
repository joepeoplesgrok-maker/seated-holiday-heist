// Run: node --test tests/engine.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
// The pre-1.4.3 tests play every game; the game-picker tests (tests/games.test.js) use the real default
globalThis.HEIST_DEFAULT_GAMES = { dice: true, trivia: true, price: true, truths: true, auction: true, steal: true };
const E = require('../engine.js');
const D = require('../decks.js');

function memStorage() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, _m: m }; }
function fresh(n = 4) { const s = E.createInitialState(); for (let i = 0; i < n; i++) E.addPlayer(s, 'P' + (i + 1)); return s; }
const ids = s => s.players.map(p => p.id);
const total = s => s.players.reduce((a, p) => a + p.chips, 0);

test('players start with 5 chips; quick-add list + generations', () => {
  const s = E.createInitialState();
  assert.equal(E.addPlayers(s, 'Rose (grand), Mike (adult)\nEmma (kid)'), 3);
  assert.deepEqual(s.players.map(p => p.chips), [5, 5, 5]);
  assert.deepEqual(s.players.map(p => p.gen), ['Grand', 'Adult', 'Kid']);
  assert.throws(() => E.addPlayer(s, '  '), /name/);
});

test('sample roster: 12 players, 12 gifts, 4 cross-generational teams', () => {
  const s = E.createInitialState(); E.loadSample(s);
  assert.equal(s.players.length, 12); assert.equal(s.gifts.length, 12); assert.equal(s.teams.length, 4);
  for (const t of s.teams) {
    assert.equal(t.memberIds.length, 3);
    const gens = new Set(t.memberIds.map(id => E.player(s, id).gen));
    assert.ok(gens.has('Kid'), t.name + ' has a kid');
    assert.ok(gens.size >= 2, t.name + ' mixes generations');
  }
});

test('chip ledger adjustments clamp at 0 and setChips/movePlayer work', () => {
  const s = fresh(3); const [a, b] = ids(s);
  assert.equal(E.adjustChips(s, a, 5), 10); assert.equal(E.adjustChips(s, a, -1), 9);
  assert.equal(E.adjustChips(s, b, -50), 0);
  E.setChips(s, b, 7); assert.equal(E.player(s, b).chips, 7);
  E.movePlayer(s, b, -1); assert.equal(s.players[0].id, b);
});

test('LCR: 3 chips in front, 2 in reserve; 1=Left, 2=Right, 3=Center, 4-6 keep', () => {
  const s = fresh(4); E.setPhase(s, 'lcr'); const [a, b, , d] = ids(s);
  assert.equal(s.lcr.inPlay[a], 3); assert.equal(E.lcrDiceFor(s, a), 3);
  const before = total(s);
  const r = E.lcrApplyRoll(s, [1, 2, 3], a);
  assert.deepEqual(r, { L: 1, R: 1, C: 1, K: 0 });
  assert.equal(E.player(s, a).chips, 2); assert.equal(s.lcr.inPlay[a], 0);
  assert.equal(E.player(s, b).chips, 6, 'left = next seat'); assert.equal(E.player(s, d).chips, 6, 'right = previous seat (wraps)');
  assert.equal(s.lcr.pot, 1); assert.equal(total(s) + s.lcr.pot, before, 'chips conserved');
  assert.equal(s.lcr.rollerId, b, 'advances to next seat with chips in front');
  assert.throws(() => E.lcrApplyRoll(s, [4, 5, 6, 6], b), /only 3 dice/);
  E.lcrApplyRoll(s, [4, 5, 6], b); assert.equal(E.player(s, b).chips, 6);
});

test('LCR: pot award goes to the winner (any time, as often as needed) and Holiday Dice keeps going — v1.1.4 single round', () => {
  const s = fresh(3); E.setPhase(s, 'lcr'); const [a, b, c] = ids(s);
  E.lcrAddPot(s, 2, a); assert.equal(s.lcr.pot, 2); assert.equal(E.player(s, a).chips, 3);
  E.lcrAddPot(s, 3); assert.equal(s.lcr.pot, 5);
  assert.equal(E.lcrAwardPot(s, b), 5); assert.equal(E.player(s, b).chips, 10); assert.equal(s.lcr.pot, 0);
  assert.equal(s.lcr.round, 1); assert.equal(s.lcr.done, false, 'awarding the pot does not end the dice');
  E.lcrAddPot(s, 1, c); E.lcrAwardPot(s, c); assert.equal(s.lcr.winners.length, 2); assert.equal(E.LCR_ROUNDS, 1);
});

test('LCR: suggested winner is the last player holding chips in front', () => {
  const s = fresh(3); E.setPhase(s, 'lcr'); const [a, b, c] = ids(s);
  s.lcr.inPlay = { [a]: 0, [b]: 2, [c]: 0 };
  assert.equal(E.lcrSuggestWinner(s), b);
  s.lcr.inPlay[c] = 1; assert.equal(E.lcrSuggestWinner(s), null);
});

test('Team wagers: 1–5 bounds, win pays +wager, loss deducts −wager (split mode)', () => {
  const s = fresh(4); E.autoTeams(s, 2); const t = s.teams[0];
  assert.throws(() => E.setWager(s, t.id, 0), /1–5/); assert.throws(() => E.setWager(s, t.id, 6), /1–5/);
  E.setWager(s, t.id, 5);
  const before = E.teamChips(s, t.id);
  s.phase = 'trivia'; s.trivia.currentId = 'c01';
  const r = E.resolveTeam(s, t.id, true);
  assert.equal(r.delta, 5); assert.equal(E.teamChips(s, t.id), before + 5, 'doubles: wager back + equal amount');
  assert.throws(() => E.resolveTeam(s, t.id, false), /already scored/);
  s.trivia.currentId = 'c02';
  E.setWager(s, t.id, 3); E.resolveTeam(s, t.id, false); assert.equal(E.teamChips(s, t.id), before + 2);
  // split distribution keeps members even-ish
  const chips = t.memberIds.map(id => E.player(s, id).chips); assert.ok(Math.max(...chips) - Math.min(...chips) <= 1);
});

test('Team wagers: "each member" payout mode', () => {
  const s = fresh(4); E.autoTeams(s, 2); s.settings.payoutMode = 'each'; const t = s.teams[0];
  E.setWager(s, t.id, 2); s.phase = 'trivia'; s.trivia.currentId = 'c03';
  E.resolveTeam(s, t.id, true);
  t.memberIds.forEach(id => assert.equal(E.player(s, id).chips, 7));
  s.trivia.currentId = 'c04'; E.setWager(s, t.id, 5); E.resolveTeam(s, t.id, false);
  t.memberIds.forEach(id => assert.equal(E.player(s, id).chips, 2));
});

test('Losses never push a member below 0', () => {
  const s = fresh(2); E.autoTeams(s, 2); E.assignTeam(s, s.players[1].id, s.teams[0].id); s.players.forEach(p => (p.chips = 1));
  s.phase = 'trivia'; s.trivia.currentId = 'c05'; E.setWager(s, s.teams[0].id, 5);
  E.resolveTeam(s, s.teams[0].id, false); assert.deepEqual(s.players.map(p => p.chips), [0, 0]);
});

test('Price Is Right: closest without going over, exact match, ties, all-bust', () => {
  let r = E.scorePrice({ A: 2.5, B: 3.5, C: 2.99 }, 3.00);
  assert.deepEqual(r.winners, ['C']); assert.deepEqual(r.bust, ['B']);
  r = E.scorePrice({ A: 3, B: 1 }, 3.00); assert.deepEqual(r.winners, ['A']); assert.deepEqual(r.exact, ['A']);
  r = E.scorePrice({ A: 2, B: 2, C: 1 }, 3.00); assert.deepEqual(r.winners.sort(), ['A', 'B'], 'ties share the win');
  r = E.scorePrice({ A: 10, B: 5 }, 3.00); assert.deepEqual(r.winners, []); assert.equal(r.allBust, true);
  r = E.scorePrice({ A: 0.99, B: 1.00 }, 0.98); assert.equal(r.allBust, true, 'cent precision bust');
  r = E.scorePrice({ A: '', B: 2 }, 3); assert.deepEqual(r.winners, ['B'], 'blank guesses ignored');
});

test('Price Is Right: reveal + auto-score pays winners, deducts others', () => {
  const s = fresh(6); E.autoTeams(s, 3); s.phase = 'price';
  E.priceSelect(s, D, 'p04'); // Barbie $3.00
  const [t1, t2, t3] = s.teams.map(t => t.id);
  E.priceSetGuess(s, t1, '$2.50'); E.priceSetGuess(s, t2, '3.25'); E.priceSetGuess(s, t3, 1);
  const b = s.teams.map(t => E.teamChips(s, t.id));
  const r = E.priceAutoScore(s, D);
  assert.deepEqual(r.winners, [t1]); assert.deepEqual(r.bust, [t2]);
  assert.equal(E.teamChips(s, t1), b[0] + 1); assert.equal(E.teamChips(s, t2), b[1] - 1); assert.equal(E.teamChips(s, t3), b[2] - 1);
});

test('Two Truths: fooled = +wager, caught = −wager for presenting team only', () => {
  const s = fresh(4); E.autoTeams(s, 2); s.phase = 'truths';
  const [t1, t2] = s.teams.map(t => t.id); E.setWager(s, t1, 4);
  E.truthsSetPresenter(s, t1, s.teams[0].memberIds[0]);
  assert.throws(() => E.truthsReveal(s), /lie/);
  E.truthsSetLie(s, 1); E.truthsReveal(s);
  const b1 = E.teamChips(s, t1), b2 = E.teamChips(s, t2);
  E.truthsResult(s, true); assert.equal(E.teamChips(s, t1), b1 + 4); assert.equal(E.teamChips(s, t2), b2);
  E.truthsSetPresenter(s, t2); E.setWager(s, t2, 2); E.truthsSetLie(s, 0); E.truthsResult(s, false);
  assert.equal(E.teamChips(s, t2), b2 - 2); assert.deepEqual(s.truths.done, [t1, t2]);
});

test('Blind Auction: sold deducts bid to bank, one gift per player, affordability', () => {
  const s = fresh(3); const [a, b] = ids(s); E.addGift(s, 'Cozy Caffeinated Ceramic'); E.addGift(s, 'x y z', 'bundle'); E.addGift(s, 'q r s');
  assert.equal(s.gifts[0].clue, 'Cozy • Caffeinated • Ceramic'); assert.equal(s.gifts[1].bundle, 'bundle');
  E.auctionNext(s); E.auctionBid(s, 2, 'add'); E.auctionBid(s, 1, 'add'); E.auctionSetLeader(s, a);
  const g = E.auctionSell(s, { contents: 'Yeti Tumbler + Coffee' });
  assert.equal(E.player(s, a).chips, 2); assert.equal(s.bank, 3); assert.equal(g.ownerId, a); assert.equal(g.contents, 'Yeti Tumbler + Coffee');
  assert.throws(() => E.auctionSetLeader(s, a), /already won/);
  E.auctionNext(s); E.auctionBid(s, 9); E.auctionSetLeader(s, b);
  assert.throws(() => E.auctionSell(s), /only has 5/);
  E.auctionBid(s, 5); E.auctionSell(s); assert.equal(E.player(s, b).chips, 0);
});

test('Blind Auction: 0-chip player gets a leftover gift free', () => {
  const s = fresh(3); const [a, b, c] = ids(s); ['a b c', 'd e f', 'g h i'].forEach(x => E.addGift(s, x));
  assert.throws(() => E.claimLeftover(s, a), /0 chips/);
  E.setChips(s, a, 0); const g = E.claimLeftover(s, a);
  assert.equal(g.soldFor, 0); assert.equal(g.leftover, true); assert.equal(g.ownerId, a); assert.equal(E.player(s, a).chips, 0);
  E.setChips(s, b, 0); assert.equal(E.autoAssignLeftovers(s), 1); assert.ok(E.giftOf(s, b));
  assert.equal(E.giftOf(s, c), null);
});

function swapGame() {
  const s = fresh(4); const [a, b, c, d] = ids(s);
  ['a b c', 'd e f', 'g h i', 'j k l'].forEach(x => E.addGift(s, x));
  [a, b, c, d].forEach((pid, i) => { E.auctionSelect(s, s.gifts[i].id); E.auctionSetLeader(s, pid); E.auctionSell(s, { bid: 0, contents: 'Gift' + (i + 1) }); });
  E.setChips(s, a, 8); E.setChips(s, b, 2); E.setChips(s, c, 6); E.setChips(s, d, 7);
  E.setPhase(s, 'swap'); E.swapSetOrder(s, 'seat'); // these classic tests use seat order (v1.1.4 default is lowest-chips-first)
  return { s, a, b, c, d };
}

test('Steal: 4 chips (v1.1.4) go directly to the victim and gifts swap', () => {
  const { s, a, b } = swapGame();
  assert.equal(E.swapActive(s), a);
  const ga = E.giftOf(s, a).id, gb = E.giftOf(s, b).id;
  E.swapAction(s, 'steal', b);
  assert.equal(E.player(s, a).chips, 4); assert.equal(E.player(s, b).chips, 6);
  assert.equal(E.giftOf(s, a).id, gb); assert.equal(E.giftOf(s, b).id, ga);
  assert.equal(E.gift(s, gb).stolenCount, 1); assert.equal(s.bank, 0, 'steal chips do not go to bank');
  assert.equal(E.swapActive(s), b);
});

test('Shield: 5 chips to bank, permanent Frozen lock blocks steals', () => {
  const { s, a, b, c, d } = swapGame();
  E.swapAction(s, 'shield'); // a shields (8 -> 3)
  assert.equal(E.player(s, a).chips, 3); assert.equal(s.bank, 5); assert.equal(E.giftOf(s, a).frozen, true);
  // b has 2 chips: cannot steal; cannot shield
  assert.equal(E.canSteal(s, b, c).ok, false);
  assert.throws(() => E.swapAction(s, 'steal', c), /Needs 4/);
  assert.throws(() => E.swapAction(s, 'shield'), /needs 5/);
  E.swapAction(s, 'pass');
  // c tries to steal frozen gift
  assert.throws(() => E.swapAction(s, 'steal', a), /FROZEN/);
  assert.equal(E.canSteal(s, c, a).ok, false);
  E.swapAction(s, 'steal', d);
  assert.equal(E.player(s, c).chips, 2); assert.equal(E.player(s, d).chips, 11);
  E.swapAction(s, 'shield'); // d (11 chips) shields
  assert.equal(E.player(s, d).chips, 6); assert.equal(s.bank, 10); assert.equal(s.phase, 'lastcall');
  assert.throws(() => E.canSteal(s, d, a).ok || E.lastCallAction(s, 'steal', a), /./);
});

test('Turn order goes around once; Last Call queues 6+ chip holders highest-first; All-In final steal', () => {
  const { s, a, b, c, d } = swapGame();
  E.swapAction(s, 'pass'); E.swapAction(s, 'pass'); E.swapAction(s, 'pass');
  assert.equal(E.swapActive(s), d); assert.equal(s.phase, 'swap');
  E.swapAction(s, 'pass');
  assert.equal(s.swap.done, true); assert.equal(s.phase, 'lastcall');
  assert.deepEqual(s.lastcall.queue, [a, d, c], '6+ chips, highest first (8, 7, 6)');
  assert.equal(E.lastCallActive(s), a);
  assert.throws(() => E.lastCallAction(s, 'shield'), /Steal or pass/);
  E.lastCallAction(s, 'steal', b); // b has 2 chips → can't Counter-Shield → All-In happens at once
  assert.equal(E.player(s, a).chips, 0); assert.equal(E.player(s, b).chips, 10, 'all 8 of the thief\'s chips go to the victim');
  E.lastCallAction(s, 'pass'); E.lastCallAction(s, 'pass');
  assert.equal(s.lastcall.done, true); assert.throws(() => E.lastCallAction(s, 'pass'), /finished/);
});

const chipsAll = s => total(s) + s.bank + ((s.lcr && s.lcr.pot) || 0);

test('Host override allows steal/shield when the digital ledger is short', () => {
  const { s, b, c } = swapGame();
  E.swapAction(s, 'pass'); // a
  E.swapAction(s, 'steal', c, { override: true }); // b has 2
  assert.equal(E.player(s, b).chips, 0);
  assert.equal(E.player(s, c).chips, 8, 'victim receives exactly the 2 chips the thief had (QA M3)');
});

test('M3 regression: override Steal never creates chips — victim gets exactly what leaves the thief', () => {
  const { s, a, b, c } = swapGame();
  const before = chipsAll(s);
  E.swapAction(s, 'pass'); // a
  assert.equal(E.player(s, b).chips, 2);
  E.swapAction(s, 'steal', c, { override: true });
  const la = s.swap.lastAction;
  assert.equal(la.r.paid, 2); assert.equal(la.r.shortfall, 2);
  assert.equal(E.player(s, b).chips, 0); assert.equal(E.player(s, c).chips, 8);
  assert.equal(chipsAll(s), before, 'total chips (players + bank + pot) conserved');
  assert.match(s.log[0].msg || s.log[0].text || JSON.stringify(s.log[0]), /2 short/, 'shortfall documented in the log');
  assert.equal(s.stats.spent[b], 2, 'stats record what was actually paid');
  // a thief with 0 chips: nothing moves at all
  const g = swapGame(); E.setChips(g.s, g.a, 0);
  const b0 = chipsAll(g.s); E.swapAction(g.s, 'steal', g.b, { override: true });
  assert.equal(E.player(g.s, g.a).chips, 0); assert.equal(E.player(g.s, g.b).chips, 2); assert.equal(chipsAll(g.s), b0);
  assert.equal(g.s.swap.lastAction.r.shortfall, 4);
  void a;
});

test('M3 regression: override Shield never creates chips — bank gets exactly what leaves the player', () => {
  const { s, a } = swapGame();
  E.setChips(s, a, 3);
  const before = chipsAll(s), bank0 = s.bank;
  E.swapAction(s, 'shield', null, { override: true });
  assert.equal(E.player(s, a).chips, 0); assert.equal(s.bank, bank0 + 3, 'bank +3, not +5');
  assert.equal(chipsAll(s), before, 'total chips conserved');
  assert.equal(E.giftOf(s, a).frozen, true);
  assert.deepEqual(s.swap.lastAction.r, { paid: 3, shortfall: 2 });
  assert.match(JSON.stringify(s.log[0]), /2 short/);
  // normal (non-override) Shield / Steal still cost the full price and conserve chips
  const g = swapGame(); const t0 = chipsAll(g.s);
  E.swapAction(g.s, 'shield'); assert.equal(g.s.swap.lastAction.r.paid, 5); assert.equal(chipsAll(g.s), t0);
  E.swapAction(g.s, 'pass'); E.swapAction(g.s, 'steal', g.d); assert.equal(g.s.swap.lastAction.r.paid, 4); assert.equal(chipsAll(g.s), t0);
});

test('M3 regression: chip total is conserved across a whole override-heavy Steal & Shield + Last Call', () => {
  const { s, a, b, c, d } = swapGame();
  const t0 = chipsAll(s);
  E.swapAction(s, 'shield', null, { override: true });    // a 8 -> 3
  E.swapAction(s, 'steal', c, { override: true });        // b 2 -> 0
  E.swapAction(s, 'shield', null, { override: true });    // c
  E.swapAction(s, 'steal', b, { override: true });        // d
  assert.equal(chipsAll(s), t0);
  if (s.phase === 'lastcall' && E.lastCallActive(s)) { const pid = E.lastCallActive(s); const tgt = [a, b, c, d].find(x => x !== pid && !E.giftOf(s, x).frozen); if (tgt) E.lastCallAction(s, 'steal', tgt, { override: true }); }
  assert.equal(chipsAll(s), t0);
  for (const p of s.players) assert.ok(p.chips >= 0);
});

test('Recap superlatives', () => {
  const { s, a, b } = swapGame();
  E.swapAction(s, 'steal', b); E.swapAction(s, 'pass'); E.swapAction(s, 'shield'); E.swapAction(s, 'pass');
  const sup = E.superlatives(s); const by = k => sup.find(x => x.key === k);
  assert.equal(by('thief').name, 'P1'); assert.equal(by('shield').name, 'P3'); assert.ok(by('stolen').detail.includes('1×'));
  assert.equal(by('baron').name, 'P4');
});

test('Timer: start, pause, +15s, −10s, reset, expiry', () => {
  const s = E.createInitialState(); let now = 1000;
  E.timerSet(s, 30, 'Confer', now);
  E.timerStart(s, now); now += 10000;
  assert.equal(E.timerState(s.timer, now).sec, 20);
  E.timerPause(s, now); now += 50000; assert.equal(E.timerState(s.timer, now).sec, 20, 'paused holds');
  E.timerAdd(s, 15, now); assert.equal(E.timerState(s.timer, now).sec, 35);
  E.timerAdd(s, -10, now); assert.equal(E.timerState(s.timer, now).sec, 25);
  E.timerStart(s, now); now += 16000; assert.equal(E.timerState(s.timer, now).urgency, 'warn');
  now += 5000; assert.equal(E.timerState(s.timer, now).urgency, 'crit');
  now += 4500; assert.equal(E.timerTick(s, now), true); const st = E.timerState(s.timer, now);
  assert.equal(st.expired, true); assert.equal(st.sec, 0);
  E.timerReset(s); assert.equal(E.timerState(s.timer, now).sec, 35); assert.equal(E.timerState(s.timer, now).expired, false);
});

test('Public TV view never leaks trivia answers, prices, or the lie before reveal', () => {
  const s = E.createInitialState(); E.loadSample(s);
  s.phase = 'trivia'; E.triviaSelect(s, D, 'm02');
  let v = JSON.stringify(E.publicView(s, D));
  assert.ok(!v.includes('candy corns')); assert.ok(!v.includes('IMDb'));
  E.triviaReveal(s); v = E.publicView(s, D); assert.ok(v.trivia.a.includes('candy corns')); assert.ok(v.trivia.source);
  s.phase = 'price'; E.priceSelect(s, D, 'p16'); E.priceSetGuess(s, s.teams[0].id, 150);
  v = E.publicView(s, D); assert.equal(v.price.price, undefined); assert.equal(v.price.result, undefined); assert.ok(!JSON.stringify(v).includes('189.95'));
  E.priceReveal(s, D); v = E.publicView(s, D); assert.equal(v.price.price, 189.95); assert.deepEqual(v.price.result.winners, [s.teams[0].id]);
  s.phase = 'truths'; E.truthsSetPresenter(s, s.teams[0].id); E.truthsSetLie(s, 2);
  v = E.publicView(s, D); assert.equal(v.truths.lieIdx, undefined);
  E.truthsReveal(s); assert.equal(E.publicView(s, D).truths.lieIdx, 2);
  // wrapped gift contents never shown
  s.gifts[0].contents = 'SECRET'; assert.ok(!JSON.stringify(E.publicView(s, D)).includes('SECRET'));
});

test('Trivia deck: balanced deal across eras, custom questions, sources on every card', () => {
  assert.ok(D.TRIVIA.length >= 30); assert.ok(D.TRIVIA.every(q => q.source && q.url && q.a));
  for (const e of ['classics', 'movies', 'modern']) assert.ok(D.TRIVIA.filter(q => q.era === e).length >= 10);
  const s = E.createInitialState();
  const eras = [0, 1, 2].map(() => E.triviaNext(s, D).era);
  assert.equal(new Set(eras).size, 3, 'first three deals cover all three eras');
  const c = E.addCustomTrivia(s, { q: 'Where did Grandpa propose?', a: 'The ice rink' });
  E.triviaSelect(s, D, c.id); assert.equal(s.trivia.currentId, c.id);
  assert.throws(() => E.addCustomTrivia(s, { q: 'x' }), /answer/);
});

test('Price deck: every item 1950–1989 with a verified price, note and source', () => {
  assert.ok(D.PRICE.length >= 20);
  for (const p of D.PRICE) { assert.ok(p.year >= 1950 && p.year <= 1989, p.name); assert.ok(p.price > 0 && p.source && p.url && p.note, p.name); }
  assert.equal(new Set(D.PRICE.map(p => p.id)).size, D.PRICE.length);
});

const HTTPS = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !!x.hostname; } catch (e) { return false; } };
const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

test('Integrity: TRIVIA_DECK has exactly 300 unique, sourced questions, 100/100/100 by category', () => {
  const T = D.TRIVIA_DECK;
  assert.equal(T, D.TRIVIA, 'TRIVIA_DECK is the deck the app uses');
  assert.equal(T.length, 300);
  assert.equal(new Set(T.map(q => q.id)).size, 300, 'unique ids');
  assert.equal(new Set(T.map(q => norm(q.question))).size, 300, 'unique questions');
  const by = {}; for (const q of T) by[q.category] = (by[q.category] || 0) + 1;
  assert.deepEqual(by, { classics: 100, movies: 100, modern: 100 });
  for (const q of T) {
    assert.ok(Object.keys(D.ERAS).includes(q.category), q.id + ' category');
    for (const f of ['question', 'answer', 'source']) assert.ok(typeof q[f] === 'string' && q[f].trim().length > 0, q.id + ' ' + f);
    assert.ok(HTTPS(q.sourceUrl), q.id + ' sourceUrl must be https: ' + q.sourceUrl);
    assert.equal(q.question, q.q); assert.equal(q.answer, q.a); assert.equal(q.sourceUrl, q.url);
  }
});

test('v1.4.0 catalog integrity: 300 + 300 items, unique ids, every one of the 600 in sources_v1_4_0.json with a verified source', () => {
  const fs = require('fs'), path = require('path');
  const T = D.TRIVIA_DECK, P = D.PRICE_DECK;
  assert.equal(T.length, 300); assert.equal(P.length, 300);
  const ids = T.map(q => q.id).concat(P.map(p => p.id));
  assert.equal(ids.length, 600); assert.equal(new Set(ids).size, 600, 'all 600 ids unique');
  assert.equal(new Set(T.map(q => norm(q.question))).size, 300, 'no duplicate questions');
  assert.equal(new Set(T.map(q => norm(q.answer + '|' + q.question.slice(0, 40)))).size, 300);
  assert.equal(new Set(P.map(p => norm(p.name))).size, 300, 'no duplicate price items');
  for (let i = 1; i <= 100; i++) for (const k of ['c', 'm', 'h']) assert.ok(ids.includes(k + String(i).padStart(2, '0')), 'trivia id ' + k + i);
  for (let i = 1; i <= 300; i++) assert.ok(ids.includes('p' + String(i).padStart(2, '0')), 'price id p' + i);
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources_v1_4_0.json'), 'utf8'));
  const byId = new Map(man.items.map(x => [x.id, x]));
  assert.equal(man.items.length, 600); assert.equal(byId.size, 600);
  for (const q of T) {
    const m = byId.get(q.id); assert.ok(m, q.id + ' in manifest'); assert.equal(m.deck, 'trivia');
    assert.equal(m.primary_source_url, q.url, q.id + ' manifest url matches deck'); assert.equal(m.prompt, q.q); assert.equal(m.answer, q.a);
    assert.equal(m.http_status, 200, q.id); assert.ok(m.primary_source_title && m.verified_note && !/NOT VERIFIED/.test(m.verified_note), q.id);
  }
  for (const p of P) {
    const m = byId.get(p.id); assert.ok(m, p.id + ' in manifest'); assert.equal(m.deck, 'price');
    assert.equal(m.primary_source_url, p.url, p.id + ' manifest url matches deck'); assert.equal(m.item, p.name); assert.equal(m.price, p.price);
    assert.equal(m.http_status, 200, p.id); assert.ok(m.primary_source_title && m.verified_note && !/NOT VERIFIED/.test(m.verified_note), p.id);
  }
  const qa = '/workspace/qa/seated-holiday-heist/sources_v1_4_0.json';
  if (fs.existsSync(qa)) assert.deepEqual(JSON.parse(fs.readFileSync(qa, 'utf8')).items.map(x => x.id), man.items.map(x => x.id), 'QA manifest matches the bundled copy');
});

test('Integrity: PRICE_DECK has exactly 300 unique 1950–1989 items with real prices and sources', () => {
  const P = D.PRICE_DECK;
  assert.equal(P, D.PRICE, 'PRICE_DECK is the deck the app uses');
  assert.equal(P.length, 300);
  assert.equal(new Set(P.map(p => p.id)).size, 300, 'unique ids');
  assert.equal(new Set(P.map(p => norm(p.name))).size, 300, 'unique item names');
  const by = {}; for (const p of P) by[p.decade] = (by[p.decade] || 0) + 1;
  for (const d of ['1950s', '1960s', '1970s', '1980s']) assert.ok(by[d] >= 50 && by[d] <= 95, d + ' has ' + by[d]);
  assert.equal(Object.keys(by).length, 4);
  for (const p of P) {
    assert.ok(Number.isInteger(p.year) && p.year >= 1950 && p.year <= 1989, p.id + ' year ' + p.year);
    assert.equal(p.decade, Math.floor(p.year / 10) * 10 + 's', p.id + ' decade tag matches year');
    assert.ok(typeof p.price === 'number' && Number.isFinite(p.price) && p.price > 0, p.id + ' price');
    assert.ok(Math.abs(p.price * 100 - Math.round(p.price * 100)) < 1e-6, p.id + ' price in whole cents');
    for (const f of ['name', 'clue', 'source', 'note']) assert.ok(typeof p[f] === 'string' && p[f].trim().length > 0, p.id + ' ' + f);
    assert.ok(HTTPS(p.sourceUrl), p.id + ' sourceUrl must be https: ' + p.sourceUrl);
    assert.ok(!p.clue.includes('$' + p.price.toFixed(2)), p.id + ' clue must not give away the price');
  }
});

test('Price deck: Next item rotates decades evenly and can stay in one decade', () => {
  const s = E.createInitialState();
  const decs = [0, 1, 2, 3].map(() => E.priceNext(s, D).decade);
  assert.equal(new Set(decs).size, 4, 'first four picks cover all four decades');
  for (let i = 0; i < 5; i++) assert.equal(E.priceNext(s, D, '1960s').decade, '1960s');
  assert.equal(new Set(s.price.used).size, s.price.used.length, 'never repeats an item');
});

test('Rules Cards overlay: any card, any time, keeps phase + timer state', () => {
  const s = E.createInitialState(); s.phase = 'auction'; E.timerSet(s, 20, 'Going once'); E.timerStart(s, 5000);
  for (const c of E.RULE_CARDS) { E.showRules(s, c); assert.equal(s.tv.overlay, 'rules'); assert.equal(s.tv.ruleCard, c); }
  assert.equal(s.phase, 'auction'); assert.equal(s.timer.running, true);
  assert.throws(() => E.showRules(s, 'nope'), /Unknown/);
  assert.equal(E.defaultRuleCard('lastcall'), 'swap');
});

test('Store: undo stack restores full state; failed actions are not recorded', () => {
  const st = E.createStore({ storage: memStorage(), decks: D });
  st.dispatch('loadSample'); const pid = st.getState().players[0].id;
  st.dispatch('adjustChips', pid, 5); assert.equal(st.getState().players[0].chips, 10);
  const depth = st.undoDepth();
  assert.throws(() => st.dispatch('setWager', st.getState().teams[0].id, 9));
  assert.equal(st.undoDepth(), depth, 'no history on failure');
  st.dispatch('timerSet', 30, 'x'); assert.equal(st.undoDepth(), depth, 'timer is transient');
  assert.equal(st.undo(), true); assert.equal(st.getState().players[0].chips, 5);
  assert.equal(st.getState().timer.duration, 30, 'undo keeps live timer');
  st.undo(); assert.equal(st.getState().players.length, 0);
  assert.equal(st.undo(), false);
});

test('Store: localStorage save/restore (holiday_heist_v1), TV projection key, export/import', () => {
  const mem = memStorage();
  const st = E.createStore({ storage: mem, decks: D });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'trivia'); st.dispatch('triviaSelect', 'c13');
  assert.ok(mem.getItem('holiday_heist_v1')); const tv = JSON.parse(mem.getItem('holiday_heist_v1_tv'));
  assert.equal(tv.trivia.id, 'c13'); assert.equal(tv.trivia.a, undefined);
  const st2 = E.createStore({ storage: mem, decks: D });
  assert.equal(st2.getState().players.length, 12); assert.equal(st2.getState().trivia.currentId, 'c13');
  assert.ok(st2.canUndo(), 'undo history persisted');
  const json = st.exportJSON();
  const st3 = E.createStore({ storage: memStorage(), decks: D });
  st3.importJSON(json); assert.equal(st3.getState().players.length, 12);
  assert.throws(() => st3.importJSON('{"foo":1}'), /backup/);
  st3.reset(); assert.equal(st3.getState().players.length, 0); st3.undo(); assert.equal(st3.getState().players.length, 12);
  // corrupt storage falls back to a fresh game
  const bad = memStorage(); bad.setItem('holiday_heist_v1', '{not json');
  assert.equal(E.createStore({ storage: bad, decks: D }).getState().phase, 'welcome');
});

/* ======================= v1.1.0: Final-Jeopardy trivia, history navigation, TV-dock actions ======================= */
test('v1.1.0 Trivia stages: wager (era+category only) → question (no answer) → answer', () => {
  const s = E.createInitialState(); E.loadSample(s); s.phase = 'trivia';
  E.triviaSelect(s, D, 'm02');
  const q = D.TRIVIA.find(x => x.id === 'm02');
  assert.equal(s.trivia.stage, 'wager');
  let v = E.publicView(s, D);
  assert.equal(v.trivia.stage, 'wager'); assert.equal(v.trivia.eraLabel, 'Holiday Movies'); assert.equal(v.trivia.topic, 'Elves, Santas & Grinches');
  assert.equal(v.trivia.period, '2000s');
  const blob1 = JSON.stringify(v);
  assert.equal(v.trivia.q, undefined); assert.equal(v.trivia.a, undefined); assert.equal(v.trivia.source, undefined);
  for (const leak of [q.q, q.a, q.source, 'candy corns']) assert.ok(!blob1.includes(leak), 'stage 1 leaks ' + leak);
  E.triviaShowQuestion(s); v = E.publicView(s, D);
  assert.equal(v.trivia.stage, 'question'); assert.equal(v.trivia.q, q.q); assert.equal(v.trivia.a, undefined);
  const blob2 = JSON.stringify(v); for (const leak of [q.a, q.source, 'candy corns']) assert.ok(!blob2.includes(leak), 'stage 2 leaks ' + leak);
  E.triviaHideQuestion(s); assert.equal(E.publicView(s, D).trivia.q, undefined, 'step back hides the question again');
  E.triviaShowQuestion(s); E.triviaReveal(s); v = E.publicView(s, D);
  assert.equal(v.trivia.stage, 'answer'); assert.equal(v.trivia.a, q.a); assert.equal(v.trivia.source, q.source); assert.equal(v.trivia.revealed, true);
  E.triviaHide(s); v = E.publicView(s, D); assert.equal(v.trivia.stage, 'question'); assert.equal(v.trivia.a, undefined);
  assert.throws(() => E.triviaShowQuestion(E.createInitialState()), /Deal a question/);
});

test('v1.1.0 Trivia categories: every card has a category; old saves without a stage keep working', () => {
  for (const q of D.TRIVIA) { assert.ok(E.triviaTopic(q).length > 2, q.id); }
  assert.equal(E.triviaTopic({ era: 'custom', q: 'x' }), 'Family Lore');
  const s = E.createInitialState(); s.phase = 'trivia'; s.trivia.currentId = 'c01'; delete s.trivia.stage;
  assert.equal(E.publicView(s, D).trivia.stage, 'question'); s.trivia.revealed = true; assert.equal(E.publicView(s, D).trivia.stage, 'answer');
});

test('v1.1.0 Trivia Prev/Next history: step back, step forward, deal new without losing history', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('setPhase', 'trivia');
  const a = st.dispatch('triviaForward').id, b = st.dispatch('triviaForward').id, c = st.dispatch('triviaForward').id;
  assert.deepEqual(st.getState().trivia.used, [a, b, c]);
  st.dispatch('triviaReveal'); // reveal c, then go back
  assert.equal(st.dispatch('triviaPrev'), b); assert.equal(st.getState().trivia.currentId, b);
  assert.equal(st.getState().trivia.stage, 'wager', 'revisiting starts hidden (no spoilers)');
  assert.equal(st.dispatch('triviaPrev'), a);
  assert.throws(() => st.dispatch('triviaPrev'), /first question/);
  assert.equal(E.publicView(st.getState(), D).trivia.number, 1);
  assert.equal(st.dispatch('triviaForward').id, b, 'forward replays history before dealing');
  assert.equal(st.dispatch('triviaForward').id, c);
  assert.deepEqual(st.getState().trivia.used, [a, b, c], 'no new deal while replaying');
  const d = st.dispatch('triviaForward').id;
  assert.ok(![a, b, c].includes(d)); assert.deepEqual(st.getState().trivia.used, [a, b, c, d]);
  assert.equal(st.dispatch('triviaPrev'), c);
  st.undo(); assert.equal(st.getState().trivia.currentId, d, 'undo works across navigation');
});

test('v1.1.0 Price Prev/Next history keeps each item\'s whiteboard guesses and re-hides the price', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'price');
  const t = st.getState().teams.map(x => x.id);
  const a = st.dispatch('priceForward').id;
  st.dispatch('priceSetGuess', t[0], 5); st.dispatch('priceSetGuess', t[1], '$7.50');
  st.dispatch('priceReveal');
  const b = st.dispatch('priceForward').id; assert.notEqual(a, b);
  assert.deepEqual(st.getState().price.guesses, {}, 'new item starts with blank guesses');
  st.dispatch('priceSetGuess', t[2], 12);
  assert.equal(st.dispatch('pricePrev'), a);
  const s = st.getState();
  assert.equal(s.price.revealed, false); assert.equal(s.price.result, null);
  assert.deepEqual(s.price.guesses, { [t[0]]: 5, [t[1]]: 7.5 });
  assert.equal(E.publicView(s, D).price.price, undefined, 'price hidden again after stepping back');
  assert.throws(() => st.dispatch('pricePrev'), /first item/);
  assert.equal(st.dispatch('priceForward').id, b); assert.deepEqual(st.getState().price.guesses, { [t[2]]: 12 });
  assert.deepEqual(st.getState().price.used, [a, b]);
  const c = st.dispatch('priceForward', '1970s'); assert.equal(c.decade, '1970s'); assert.deepEqual(st.getState().price.used, [a, b, c.id]);
  st.dispatch('priceReveal'); st.dispatch('priceHide'); assert.equal(E.publicView(st.getState(), D).price.price, undefined);
});

test('v1.1.0 TV dock actions: LCR round/roller, auction gift stepping, turn stepping, presenter stepping, scenes', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'lcr');
  let s = st.getState(); const r0 = s.lcr.rollerId;
  assert.notEqual(st.dispatch('lcrNextRoller'), r0);
  st.dispatch('lcrAddPot', 3); st.dispatch('lcrSetRound', 1); s = st.getState();
  assert.equal(s.lcr.round, 1); assert.equal(s.lcr.done, false); assert.equal(s.lcr.rollerId, r0, 'restart → Player 1');
  assert.throws(() => st.dispatch('lcrSetRound', 2), /one trip around the circle/);
  // auction stepping cycles through wrapped gifts only
  st.dispatch('setPhase', 'auction');
  const g1 = st.dispatch('auctionStep', 1).id, g2 = st.dispatch('auctionStep', 1).id;
  assert.notEqual(g1, g2); assert.equal(st.dispatch('auctionStep', -1).id, g1);
  assert.equal(st.dispatch('auctionStep', -1).id, st.getState().gifts[st.getState().gifts.length - 1].id, 'wraps around');
  // presenter stepping
  st.dispatch('setPhase', 'truths');
  const t = st.getState().teams;
  assert.equal(st.dispatch('truthsStep', 1), t[0].id); assert.equal(st.getState().truths.playerId, t[0].memberIds[0]);
  assert.equal(st.dispatch('truthsStep', 1), t[1].id); assert.equal(st.dispatch('truthsStep', -1), t[0].id);
  // turn stepping in Steal & Shield
  s = st.getState();
  const st2 = E.createStore({ decks: D }); st2.dispatch('loadSample');
  st2.getState().players.forEach((p, i) => { st2.dispatch('auctionSelect', st2.getState().gifts[i].id); st2.dispatch('auctionSetLeader', p.id); st2.dispatch('auctionSell', { bid: 0 }); });
  st2.dispatch('setPhase', 'swap');
  assert.throws(() => st2.dispatch('turnStep', -1), /first turn/);
  st2.dispatch('turnStep', 1); assert.equal(st2.getState().swap.idx, 1);
  st2.dispatch('turnStep', -1); assert.equal(st2.getState().swap.idx, 0);
  // scenes toggle reaches the TV projection; it is a transient (not an undo step)
  const depth = st2.undoDepth(); st2.dispatch('setScenes', false);
  assert.equal(E.publicView(st2.getState(), D).settings.scenes, false); assert.equal(st2.undoDepth(), depth);
  assert.equal(E.publicView(E.createInitialState(), D).settings.scenes, true, 'scenes on by default');
});

test('v1.1.0 Store.adopt: a second window picks up saved changes without echoing them back', () => {
  const mem = memStorage();
  const host = E.createStore({ storage: mem, decks: D }), tv = E.createStore({ storage: mem, decks: D });
  let echoes = 0; tv.subscribe((st, meta) => { if (meta.action !== 'external') echoes++; });
  host.dispatch('loadSample'); host.dispatch('setPhase', 'trivia'); host.dispatch('triviaSelect', 'c13');
  const before = mem._m[E.STORAGE_KEY];
  tv.adopt();
  assert.equal(tv.getState().trivia.currentId, 'c13'); assert.equal(echoes, 0); assert.equal(mem._m[E.STORAGE_KEY], before);
  tv.dispatch('triviaShowQuestion'); host.adopt(); assert.equal(host.getState().trivia.stage, 'question');
  assert.ok(tv.canUndo(), 'undo history is shared through storage');
});

/* ---------------- v1.1.1 round lengths ---------------- */
test('v1.1.1 round lengths: defaults (v1.1.4: 6 trivia / 6 price) and clamping 1..300 (0 = no limit)', () => {
  const s = E.createInitialState();
  assert.equal(s.settings.triviaTotal, 6); assert.equal(s.settings.priceTotal, 6);
  assert.equal(E.DEFAULT_TRIVIA_TOTAL, 6); assert.equal(E.DEFAULT_PRICE_TOTAL, 6); assert.equal(E.ROUND_MAX, 300);
  assert.equal(E.clampTotal(12), 12); assert.equal(E.clampTotal('15'), 15); assert.equal(E.clampTotal(' 7 '), 7);
  assert.equal(E.clampTotal(999), 300); assert.equal(E.clampTotal(301), 300); assert.equal(E.clampTotal(-4), 1); assert.equal(E.clampTotal(2.6), 3);
  assert.equal(E.clampTotal(0), 0); assert.equal(E.clampTotal('Unlimited'), 0); assert.equal(E.clampTotal('All (300)'), 300);
  assert.throws(() => E.clampTotal('lots'), /1 to 300/); assert.throws(() => E.clampTotal(''), /1 to 300/);
  const st = E.createStore({ decks: D });
  assert.equal(st.dispatch('setTriviaTotal', 5), 5); assert.equal(st.dispatch('setPriceTotal', '999'), 300);
  assert.equal(st.getState().settings.triviaTotal, 5); assert.equal(st.getState().settings.priceTotal, 300);
  assert.throws(() => st.dispatch('setPriceTotal', 'abc'), /1 to 300/); assert.equal(st.getState().settings.priceTotal, 300, 'bad input leaves the setting alone');
  st.undo(); assert.equal(st.getState().settings.priceTotal, 6, 'round lengths are on the Undo stack');
  const v = E.publicView(st.getState(), D); assert.equal(v.settings.triviaTotal, 5); assert.equal(v.settings.priceTotal, 6);
});

test('v1.1.1 trivia: QUESTION X OF N, last-question flag, round complete after reveal, Next refuses loudly, Play 1 More', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('setPhase', 'trivia'); st.dispatch('setTriviaTotal', 3);
  const a = st.dispatch('triviaForward').id;
  let tv = E.publicView(st.getState(), D).trivia;
  assert.deepEqual([tv.number, tv.limit, tv.last, tv.complete], [1, 3, false, false]);
  st.dispatch('triviaForward'); const c = st.dispatch('triviaForward').id;
  tv = E.publicView(st.getState(), D).trivia;
  assert.deepEqual([tv.number, tv.limit, tv.last, tv.complete], [3, 3, true, false], 'last question, not yet revealed');
  assert.throws(() => st.dispatch('triviaForward'), /Round complete — 3 of 3 questions/);
  assert.throws(() => st.dispatch('triviaNext'), /Round complete/, 'the host Deal button is bounded too');
  st.dispatch('triviaShowQuestion'); st.dispatch('triviaReveal');
  tv = E.publicView(st.getState(), D).trivia; assert.equal(tv.complete, true); assert.ok(!('a' in tv) || tv.a, 'answer only appears in stage 3');
  // history still works at the limit
  st.dispatch('triviaPrev'); st.dispatch('triviaPrev');
  assert.equal(st.getState().trivia.currentId, a); assert.equal(E.publicView(st.getState(), D).trivia.complete, false);
  st.dispatch('triviaForward'); assert.equal(st.dispatch('triviaForward').id, c, 'replaying history up to N is allowed');
  // bonus question
  const d = st.dispatch('triviaPlayMore').id;
  assert.equal(st.getState().settings.triviaTotal, 4); assert.equal(st.getState().trivia.used.length, 4); assert.equal(st.getState().trivia.currentId, d);
  tv = E.publicView(st.getState(), D).trivia; assert.deepEqual([tv.number, tv.limit, tv.last, tv.stage], [4, 4, true, 'wager']);
  // raising the limit in Setup frees Next again
  st.dispatch('setTriviaTotal', 6); assert.ok(st.dispatch('triviaForward').id); assert.equal(st.getState().trivia.used.length, 5);
  // lowering it below what has been played marks the extras as bonus, and Next refuses
  st.dispatch('setTriviaTotal', 2); tv = E.publicView(st.getState(), D).trivia;
  assert.equal(tv.bonus, true); assert.equal(tv.last, false); assert.throws(() => st.dispatch('triviaForward'), /Round complete — 5 of 2/);
  // no limit
  st.dispatch('setTriviaTotal', 0); assert.ok(st.dispatch('triviaForward').id); assert.equal(E.publicView(st.getState(), D).trivia.limit, 0);
  assert.equal(E.publicView(st.getState(), D).trivia.complete, false);
});

test('v1.1.1 price: ITEM X OF N, round complete after the Nth reveal, Play 1 More keeps the decade filter', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'price'); st.dispatch('setPriceTotal', 2);
  st.dispatch('priceForward'); st.dispatch('priceForward');
  let pv = E.publicView(st.getState(), D).price;
  assert.deepEqual([pv.number, pv.limit, pv.last, pv.complete], [2, 2, true, false]);
  assert.throws(() => st.dispatch('priceForward'), /Round complete — 2 of 2 items/);
  assert.throws(() => st.dispatch('priceNext'), /Round complete/);
  st.dispatch('priceReveal'); assert.equal(E.publicView(st.getState(), D).price.complete, true);
  const more = st.dispatch('pricePlayMore', '1970s');
  assert.equal(more.decade, '1970s'); assert.equal(st.getState().settings.priceTotal, 3);
  pv = E.publicView(st.getState(), D).price; assert.deepEqual([pv.number, pv.limit, pv.revealed, pv.complete], [3, 3, false, false]);
  assert.equal(pv.price, undefined, 'price stays hidden until Reveal');
});

test('v1.1.1 migration: v1.0 / v1.1 saves without round lengths get sensible defaults; bad values are repaired', () => {
  const mem = memStorage();
  const old = E.createInitialState(); delete old.settings.triviaTotal; delete old.settings.priceTotal; delete old.settings.scenes;
  old.phase = 'trivia'; old.trivia.used = ['c01', 'c02']; old.trivia.currentId = 'c02';
  mem.setItem('holiday_heist_v1', JSON.stringify(old));
  const st = E.createStore({ storage: mem, decks: D });
  assert.equal(st.getState().settings.triviaTotal, 6); assert.equal(st.getState().settings.priceTotal, 6); assert.equal(st.getState().settings.scenes, true);
  assert.equal(E.publicView(st.getState(), D).trivia.number, 2); assert.equal(E.publicView(st.getState(), D).trivia.limit, 6);
  // JSON import of an old backup (and of a hand-edited one with junk values)
  const junk = E.createInitialState(); junk.settings.triviaTotal = 'lots'; junk.settings.priceTotal = 9999;
  st.importJSON(JSON.stringify({ app: 'holiday-heist', v: 1, state: junk }));
  assert.equal(st.getState().settings.triviaTotal, 6); assert.equal(st.getState().settings.priceTotal, 300);
  const back = JSON.parse(st.exportJSON()).state; assert.equal(back.settings.priceTotal, 300, 'round lengths travel in the JSON backup');
  // persisted + reloaded by a second window (Host ↔ TV)
  st.dispatch('setTriviaTotal', 12);
  const st2 = E.createStore({ storage: mem, decks: D }); assert.equal(st2.getState().settings.triviaTotal, 12);
  // a legacy save with a raw object state (no settings key at all)
  const bare = E.createInitialState(); delete bare.settings; mem.setItem('holiday_heist_v1', JSON.stringify(bare));
  const st3 = E.createStore({ storage: mem, decks: D }); assert.equal(st3.getState().settings.triviaTotal, 6); assert.equal(st3.getState().settings.payoutMode, 'split');
});

/* ---------------- v1.1.3 ---------------- */
test("v1.1.3 TIME'S UP! can be dismissed (✕), and Start / +15s / Reset / Set / Next Question clear it", () => {
  let t = 1000;
  const st = E.createStore({ decks: D, now: () => t });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'trivia'); st.dispatch('triviaNext'); st.dispatch('triviaShowQuestion'); // v1.4.1: the timer only exists while a question is up
  const up = () => E.timerState(st.getState().timer, t).timesUp;
  st.dispatch('timerSet', 5, 'Go'); st.dispatch('timerStart'); t += 6000; st.dispatch('timerTick');
  assert.equal(up(), true); assert.equal(E.timerState(st.getState().timer, t).urgency, 'done');
  const hist = st.canUndo ? st.canUndo() : null;
  st.dispatch('timerDismiss'); assert.equal(up(), false); assert.equal(E.timerState(st.getState().timer, t).urgency, 'over', 'no more flashing');
  if (hist !== null) assert.equal(st.canUndo(), hist, 'dismiss is not an undo step');
  st.dispatch('timerReset'); assert.equal(st.getState().timer.dismissed, false);
  st.dispatch('timerStart'); t += 6000; st.dispatch('timerTick'); assert.equal(up(), true);
  st.dispatch('timerAdd', 15); assert.equal(up(), false, '+15s clears it');
  st.dispatch('timerStart'); t += 16000; st.dispatch('timerTick'); assert.equal(up(), true);
  st.dispatch('timerReset'); assert.equal(up(), false, 'Reset clears it');
  st.dispatch('timerStart'); t += 30000; st.dispatch('timerTick'); assert.equal(up(), true);
  st.dispatch('setPhase', 'trivia'); assert.equal(up(), false, 'moving the game on clears it');
  st.dispatch('timerStart'); t += 60000; st.dispatch('timerTick'); assert.equal(up(), true);
  st.dispatch('triviaForward'); assert.equal(up(), false, 'Next Question clears it'); st.dispatch('triviaShowQuestion');
  st.dispatch('timerStart'); t += 60000; st.dispatch('timerTick'); assert.equal(up(), true);
  st.dispatch('timerDismiss'); assert.equal(up(), false);
});

/* ---------------- v1.1.4 ---------------- */
test('v1.1.4 Holiday Dice: ONE trip around the circle, 3 rolls per player; Finish after the last player; Prev / Undo / Skip / seat; progress', () => {
  const st = E.createStore({ decks: D });
  for (const n of ['Ann', 'Bob', 'Cy']) st.dispatch('addPlayer', n);
  st.dispatch('setPhase', 'lcr');
  let s = st.getState(); const [a, b, c] = ids(s);
  assert.equal(s.lcr.rollerId, a); assert.equal(s.lcr.rollInTurn, 1); assert.equal(s.lcr.round, 1); assert.equal(s.lcr.startTotal, 15);
  assert.deepEqual(E.lcrProgress(s), { player: 1, players: 3, roll: 1, rolls: 3, last: false });
  assert.equal(st.dispatch('lcrRollStep'), 2); assert.equal(st.dispatch('lcrRollStep'), 3);
  assert.equal(st.dispatch('lcrRollStep'), 1, 'after Roll 3 of 3 → next player at Roll 1');
  s = st.getState(); assert.equal(s.lcr.rollerId, b); assert.deepEqual(s.lcr.rolled, [a]);
  assert.equal(E.lcrProgress(s).player, 2);
  const v = E.publicView(s, D); assert.deepEqual(v.lcr.rolled, [a]); assert.equal(v.lcr.progress.player, 2); assert.equal(v.lcr.chipPrompt, false);
  // Prev: Bob Roll 1 → Ann Roll 3 (Ann no longer "rolled") → forward again
  st.dispatch('lcrRollBack'); s = st.getState(); assert.equal(s.lcr.rollerId, a); assert.equal(s.lcr.rollInTurn, 3); assert.deepEqual(s.lcr.rolled, []);
  assert.throws(() => { for (let i = 0; i < 4; i++) st.dispatch('lcrRollBack'); }, /Player 1 · Roll 1 of 3/);
  st.dispatch('lcrRollStep'); st.dispatch('lcrRollStep'); st.dispatch('lcrRollStep'); s = st.getState(); assert.equal(s.lcr.rollerId, b);
  st.dispatch('lcrRollStep'); st.undo(); assert.equal(st.getState().lcr.rollInTurn, 1, 'Undo reverses a step');
  st.dispatch('lcrSkipPlayer'); s = st.getState(); assert.equal(s.lcr.rollerId, c); assert.deepEqual(s.lcr.rolled, [a, b]);
  assert.equal(E.lcrProgress(s).last, true, 'Cy is the last player');
  st.dispatch('lcrAddPot', 2, a);
  st.dispatch('lcrRollStep'); st.dispatch('lcrRollStep'); st.dispatch('lcrRollStep');
  s = st.getState();
  assert.equal(s.lcr.done, true); assert.equal(s.lcr.round, 1, 'no Round 2'); assert.equal(s.lcr.chipPrompt, true, 'Update Chip Totals opens');
  assert.deepEqual(s.lcr.rolled, [a, b, c]);
  assert.throws(() => st.dispatch('lcrRollStep'), /finished/); assert.throws(() => st.dispatch('lcrApplyRoll', [4], c), /finished/);
  assert.throws(() => st.dispatch('lcrSetRoller', a), /finished/);
  // Prev re-opens the last roll; finishing again re-opens the prompt
  st.dispatch('lcrRollBack'); s = st.getState(); assert.equal(s.lcr.done, false); assert.equal(s.lcr.chipPrompt, false); assert.equal(s.lcr.rollInTurn, 3);
  st.dispatch('lcrRollStep'); assert.equal(st.getState().lcr.chipPrompt, true);
});

test('v1.1.4 Update Chip Totals: one undoable save (+ go to Trivia); prompt open/close is not an undo step; pot → winner or → Trivia Bonus Pot', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'lcr');
  let s = st.getState(); const [a, b, c] = ids(s);
  st.dispatch('lcrAddPot', 4, a);
  st.dispatch('chipPrompt', true); const hist = st.canUndo(); st.dispatch('chipPrompt', false); st.dispatch('chipPrompt', true);
  assert.equal(st.getState().lcr.chipPrompt, true);
  // award pot to Bob
  st.dispatch('lcrAwardPot', b); s = st.getState(); assert.equal(E.player(s, b).chips, 9); assert.equal(s.lcr.pot, 0);
  assert.throws(() => st.dispatch('lcrPotToBonus'), /empty/);
  st.undo(); assert.equal(st.getState().lcr.pot, 4);
  // or roll it into the Trivia Bonus Pot
  assert.equal(st.dispatch('lcrPotToBonus'), 4); s = st.getState(); assert.equal(s.lcr.pot, 0); assert.equal(s.trivia.bonusPot, 4);
  assert.equal(E.publicView(s, D).bonusPot, 4);
  // save real-world counts as ONE action and go to Trivia
  assert.equal(st.dispatch('saveChipTotals', { [a]: 2, [b]: 8, [c]: '7' }, true), 3);
  s = st.getState(); assert.equal(s.phase, 'trivia'); assert.equal(s.lcr.chipPrompt, false);
  assert.deepEqual([a, b, c].map(id => E.player(s, id).chips), [2, 8, 7]);
  assert.equal(E.publicView(s, D).players.find(p => p.id === b).chips, 8, 'leaderboard / TV sees the counts');
  assert.throws(() => st.dispatch('saveChipTotals', { nope: 3 }), /Unknown player/);
  st.undo(); s = st.getState(); assert.equal(s.phase, 'lcr'); assert.equal(E.player(s, a).chips, 1, 'one Undo reverts the whole save');
  st.dispatch('saveChipTotals', { [a]: -3 }); assert.equal(E.player(st.getState(), a).chips, 0, 'never negative');
  // Trivia Bonus Pot: award to one team, or split between teams (remainder stays)
  st.dispatch('setPhase', 'trivia'); s = st.getState(); const [t1, t2] = s.teams.map(t => t.id);
  st.dispatch('lcrAddPot', 1); // pot unaffected in trivia, bonus is what counts
  const before = s.teams.map(t => t.memberIds.reduce((x, id) => x + E.player(s, id).chips, 0));
  assert.equal(st.dispatch('triviaAwardBonus', [t1, t2]), 2); s = st.getState();
  assert.equal(s.trivia.bonusPot, 0);
  assert.equal(s.teams[0].memberIds.reduce((x, id) => x + E.player(s, id).chips, 0), before[0] + 2);
  assert.throws(() => st.dispatch('triviaAwardBonus', t1), /empty/);
});

test('v1.1.4 Reset This Round puts the current round back to its start (chips too); Reset Whole Game keeps the roster; both undoable', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('loadSample'); st.dispatch('adjustChips', st.getState().players[0].id, 2);
  st.dispatch('setPhase', 'lcr');
  let s = st.getState(); const [a, b] = ids(s); const chips0 = s.players.map(p => p.chips);
  st.dispatch('lcrApplyRoll', [1, 3, 3], a); st.dispatch('lcrRollStep'); st.dispatch('lcrSkipPlayer');
  s = st.getState(); assert.equal(s.lcr.pot, 2); assert.notEqual(s.lcr.rollerId, a);
  assert.equal(st.dispatch('resetRound'), 'lcr'); s = st.getState();
  assert.equal(s.lcr.pot, 0); assert.equal(s.lcr.rollerId, a); assert.equal(s.lcr.rollInTurn, 1); assert.deepEqual(s.lcr.rolled, []);
  assert.deepEqual(s.players.map(p => p.chips), chips0, 'chips back to the start of Holiday Dice');
  st.undo(); assert.equal(st.getState().lcr.pot, 2, 'Undo brings the round back');
  // trivia: question history, wagers, results and chips reset
  st.dispatch('setPhase', 'trivia'); s = st.getState(); const tchips = s.players.map(p => p.chips); const t1 = s.teams[0].id;
  st.dispatch('triviaForward'); st.dispatch('setWager', t1, 3); st.dispatch('triviaShowQuestion'); st.dispatch('triviaReveal'); st.dispatch('resolveTeam', t1, true); st.dispatch('triviaForward');
  assert.equal(st.getState().trivia.used.length, 2);
  st.dispatch('resetRound'); s = st.getState();
  assert.equal(s.trivia.used.length, 0); assert.equal(s.trivia.currentId, null); assert.equal(s.trivia.stage, 'wager'); assert.deepEqual(s.l2.wagers, {});
  assert.equal(Object.keys(s.l2.results).filter(k => k.startsWith('trivia:')).length, 0);
  assert.deepEqual(s.players.map(p => p.chips), tchips);
  // price + truths
  st.dispatch('setPhase', 'price'); st.dispatch('priceForward'); st.dispatch('resetRound'); assert.equal(st.getState().price.used.length, 0);
  st.dispatch('setPhase', 'truths'); st.dispatch('truthsStep', 1); st.dispatch('truthsStep', 1); st.dispatch('resetRound');
  assert.equal(st.getState().truths.teamId, st.getState().teams[0].id, 'first presenter');
  // auction: gifts back to wrapped, bank + chips restored
  st.dispatch('setPhase', 'auction'); s = st.getState(); const ach = s.players.map(p => p.chips);
  st.dispatch('auctionNext'); st.dispatch('auctionSetLeader', a); st.dispatch('auctionSell', { bid: 2 });
  assert.equal(st.getState().bank, 2);
  st.dispatch('resetRound'); s = st.getState();
  assert.equal(s.bank, 0); assert.ok(s.gifts.every(g => g.status === 'wrapped')); assert.deepEqual(s.players.map(p => p.chips), ach);
  st.dispatch('setPhase', 'lobby'); assert.throws(() => st.dispatch('resetRound'), /Nothing to reset/);
  // whole game
  st.dispatch('setPhase', 'auction'); st.dispatch('auctionNext'); st.dispatch('auctionSetLeader', b); st.dispatch('auctionSell', { bid: 1, contents: 'Socks' });
  const roster = st.getState().players.map(p => p.name), teams = st.getState().teams.length, gifts = st.getState().gifts.length;
  st.dispatch('resetGame'); s = st.getState();
  assert.equal(s.phase, 'lobby'); assert.deepEqual(s.players.map(p => p.name), roster); assert.equal(s.teams.length, teams); assert.equal(s.gifts.length, gifts);
  assert.ok(s.players.every(p => p.chips === 5)); assert.equal(s.bank, 0); assert.ok(s.gifts.every(g => g.status === 'wrapped' && !g.ownerId));
  assert.deepEqual(s.lcr.winners, []); assert.equal(s.trivia.used.length, 0); assert.deepEqual(s.l2.results, {});
  st.undo(); assert.equal(st.getState().phase, 'auction', 'Undo brings the night back');
});

test('v1.1.4 migration: a v1.1.3 save mid-Round 2 / 3 of dice loads cleanly as the single-circle game', () => {
  const s = fresh(4); E.setPhase(s, 'lcr');
  const old = JSON.parse(JSON.stringify(s));
  old.lcr.round = 3; old.lcr.circleDone = true; old.lcr.done = false; delete old.lcr.rolled; delete old.lcr.chipPrompt; delete old.lcr.startTotal;
  delete old.trivia.bonusPot; delete old.roundSnap;
  const m = E.migrateState(old);
  assert.equal(m.lcr.round, 1); assert.equal(m.lcr.done, true); assert.deepEqual(m.lcr.rolled, []); assert.equal(m.lcr.chipPrompt, false);
  assert.equal(m.lcr.startTotal, 20); assert.equal(m.trivia.bonusPot, 0); assert.equal(m.roundSnap, null);
  const v = E.publicView(m, D); assert.equal(v.lcr.progress.rolls, 3);
  // through the store (localStorage) too
  const mem = (() => { const o = {}; return { getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, removeItem: k => { delete o[k]; } }; })();
  mem.setItem(E.STORAGE_KEY, JSON.stringify(old));
  const st = E.createStore({ storage: mem, decks: D });
  assert.equal(st.getState().lcr.round, 1); assert.doesNotThrow(() => st.dispatch('lcrRollBack'));
});

test('v1.1.4 Shuffle: Fisher-Yates order in state; Trivia / Price deal in that order (filters + balanced rotation respected); index + reveal reset; Reset Whole Game reshuffles', () => {
  let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const ids0 = ['a', 'b', 'c', 'd', 'e', 'f'], sh = E.fisherYates(ids0, rand);
  assert.equal(sh.length, 6); assert.deepEqual(sh.slice().sort(), ids0); assert.notDeepEqual(sh, ids0);
  const st = E.createStore({ decks: D });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'trivia'); st.dispatch('triviaForward'); st.dispatch('triviaShowQuestion'); st.dispatch('triviaReveal');
  const order = st.dispatch('shuffleTrivia'); let s = st.getState();
  assert.equal(order.length, D.TRIVIA.length); assert.deepEqual(s.trivia.order, order);
  assert.equal(s.trivia.used.length, 0); assert.equal(s.trivia.currentId, null); assert.equal(s.trivia.revealed, false); assert.equal(s.trivia.stage, 'wager');
  // era filter: the first classics question in the shuffled order
  st.dispatch('setEraFilter', 'classics'); const q1 = st.dispatch('triviaForward');
  const firstClassic = order.find(id => D.TRIVIA.find(q => q.id === id).era === 'classics'); assert.equal(q1.id, firstClassic);
  // balanced mix: still rotates eras, walking the shuffled order
  st.dispatch('shuffleTrivia'); st.dispatch('setEraFilter', 'all');
  const eras = []; for (let i = 0; i < 3; i++) { st.dispatch('triviaForward'); eras.push(D.TRIVIA.find(q => q.id === st.getState().trivia.currentId).era); }
  assert.equal(new Set(eras).size, 3, 'one of each era');
  assert.equal(st.getState().trivia.currentId !== null, true);
  // round-length cap still applies (6 by default)
  for (let i = 0; i < 3; i++) st.dispatch('triviaForward');
  assert.throws(() => st.dispatch('triviaForward'), /Round complete/);
  // price: deals in stored order, decade filter respected
  st.dispatch('setPhase', 'price'); const porder = st.dispatch('shufflePrice');
  assert.equal(st.dispatch('priceForward').id, porder.find(id => D.PRICE.find(p => p.id === id).lane === 'stocking'), 'default lane is Stocking');
  st.dispatch('shufflePrice'); const po2 = st.getState().price.order;
  const first60s = po2.find(id => { const p = D.PRICE.find(x => x.id === id); return p.decade === '1960s' && p.lane === 'stocking'; });
  assert.equal(st.dispatch('priceForward', '1960s').id, first60s);
  assert.equal(st.getState().price.used.length, 1, 'index reset to item 1 by the shuffle');
  // undo + reset game reshuffles both
  st.undo(); assert.deepEqual(st.getState().price.order, po2);
  const before = [st.getState().trivia.order.join(), st.getState().price.order.join()];
  st.dispatch('resetGame'); s = st.getState();
  assert.equal(s.trivia.order.length, D.TRIVIA.length); assert.equal(s.price.order.length, D.PRICE.length);
  assert.ok(s.trivia.order.join() !== before[0] || s.price.order.join() !== before[1]);
  assert.equal(E.migrateState(JSON.parse(JSON.stringify(Object.assign({}, s, { trivia: Object.assign({}, s.trivia, { order: undefined }) })))).trivia.order.length, 0);
});

test('v1.1.4 balance: 0-chip teams get a free 1-chip house wager; Lock at Auction (3); Steal 4 → victim; Shield 5', () => {
  const s = fresh(4); E.autoTeams(s, 2); const [t1, t2] = s.teams.map(t => t.id);
  E.setPhase(s, 'trivia');
  s.teams[0].memberIds.forEach(id => E.setChips(s, id, 0));
  assert.equal(E.houseWager(s, t1), true); assert.equal(E.teamChips(s, t1), 0);
  E.setWager(s, t1, 4);
  let r = E.resolveTeam(s, t1, false, 'trivia:x'); assert.equal(r.house, true); assert.equal(r.delta, 0, 'a miss costs nothing');
  r = E.resolveTeam(s, t1, true, 'trivia:y'); assert.equal(r.wager, 1); assert.equal(r.delta, 1); assert.equal(E.teamChips(s, t1), 1, 'a win pays +1 from the house');
  E.setWager(s, t2, 3); r = E.resolveTeam(s, t2, false, 'trivia:x'); assert.equal(r.house, false); assert.equal(r.delta, -3);
  // auction lock
  E.addGift(s, 'a b c'); E.setPhase(s, 'auction');
  const [p1, p2] = ids(s); E.setChips(s, p2, 6);
  E.auctionSelect(s, s.gifts[0].id); E.auctionSetLeader(s, p2); E.auctionSell(s, { bid: 2 });
  assert.equal(E.AUCTION_LOCK_COST, 3); E.auctionLock(s);
  assert.equal(E.player(s, p2).chips, 1); assert.equal(s.gifts[0].frozen, true); assert.equal(s.gifts[0].lockedAtAuction, true); assert.equal(s.bank, 5);
  assert.throws(() => E.auctionLock(s), /already Frozen/);
  assert.equal(E.STEAL_COST, 4); assert.equal(E.SHIELD_COST, 5);
  void p1;
});

test('v1.1.4 Part 2: lowest-chips-first order (ties → seat), toggle to seat order before the first turn; no immediate steal-back (Host override allowed)', () => {
  const s = fresh(4); const [a, b, c, d] = ids(s);
  ['a b c', 'd e f', 'g h i', 'j k l'].forEach(x => E.addGift(s, x));
  [a, b, c, d].forEach((pid, i) => { E.auctionSelect(s, s.gifts[i].id); E.auctionSetLeader(s, pid); E.auctionSell(s, { bid: 0 }); });
  E.setChips(s, a, 8); E.setChips(s, b, 5); E.setChips(s, c, 5); E.setChips(s, d, 4);
  E.setPhase(s, 'swap');
  assert.deepEqual(s.swap.order, [d, b, c, a], 'lowest first; b before c (seat tiebreak)'); assert.equal(s.swap.orderMode, 'low');
  E.swapSetOrder(s, 'seat'); assert.deepEqual(s.swap.order, [a, b, c, d]);
  E.swapSetOrder(s, 'low'); assert.equal(E.swapActive(s), d);
  // d (4) steals from b; b is next and can't take that gift straight back
  const gb = E.giftOf(s, b).id; E.swapAction(s, 'steal', b); assert.equal(E.giftOf(s, d).id, gb);
  assert.throws(() => E.swapSetOrder(s, 'seat'), /before the first turn/);
  assert.equal(E.swapActive(s), b);
  const c1 = E.canSteal(s, b, d); assert.equal(c1.ok, false); assert.equal(c1.backsteal, true); assert.match(c1.why, /No immediate steal-back/);
  assert.throws(() => E.swapAction(s, 'steal', d), /steal-back/);
  assert.equal(E.canSteal(s, b, a).ok, true, 'other gifts are fine');
  E.swapAction(s, 'steal', d, { override: true }); assert.equal(E.giftOf(s, b).id, gb, 'Host override allows it');
  // the block lasts only for the victim's very next turn
  const s2 = fresh(3); const [x, y, z] = ids(s2); ['a b c', 'd e f', 'g h i'].forEach(q => E.addGift(s2, q));
  [x, y, z].forEach((pid, i) => { E.auctionSelect(s2, s2.gifts[i].id); E.auctionSetLeader(s2, pid); E.auctionSell(s2, { bid: 0 }); });
  E.setChips(s2, x, 4); E.setChips(s2, y, 9); E.setChips(s2, z, 9);
  E.setPhase(s2, 'swap'); assert.deepEqual(s2.swap.order, [x, y, z]);
  E.swapAction(s2, 'steal', y); assert.equal(E.canSteal(s2, y, x).backsteal, true);
  E.swapAction(s2, 'pass'); assert.equal(s2.swap.noStealBack[y], undefined, 'cleared after their turn');
});

test('v1.1.4 Last Call: highest-chips-first; All-In Steal costs every chip; victim can Counter-Shield for 5 (locks + cancels); Prev cancels a pending steal', () => {
  const s = fresh(4); const [a, b, c, d] = ids(s);
  ['a b c', 'd e f', 'g h i', 'j k l'].forEach(x => E.addGift(s, x));
  [a, b, c, d].forEach((pid, i) => { E.auctionSelect(s, s.gifts[i].id); E.auctionSetLeader(s, pid); E.auctionSell(s, { bid: 0 }); });
  E.setChips(s, a, 6); E.setChips(s, b, 9); E.setChips(s, c, 7); E.setChips(s, d, 2);
  E.setPhase(s, 'lastcall');
  assert.deepEqual(s.lastcall.queue, [b, c, a]);
  assert.equal(E.stealCost(s, b), 9);
  // b goes all-in on c (c has 7 ≥ 5 → may counter)
  const pend = E.lastCallAction(s, 'steal', c); assert.deepEqual([pend.thief, pend.victim, pend.cost], [b, c, 9]);
  assert.throws(() => E.lastCallAction(s, 'pass'), /must choose/);
  assert.equal(E.publicView(s, D).lastcall.pending.victim, c);
  E.turnStep(s, -1); assert.equal(s.lastcall.pending, null, 'Prev cancels the pending steal');
  E.lastCallAction(s, 'steal', c); E.lastCallAction(s, 'counter');
  assert.equal(E.player(s, c).chips, 2); assert.equal(E.giftOf(s, c).frozen, true); assert.equal(E.player(s, b).chips, 9, 'thief keeps chips — steal cancelled');
  assert.equal(E.lastCallActive(s), c);
  // c (now 2 chips) — still in queue; passes. a goes all-in on b who allows it
  E.lastCallAction(s, 'pass');
  const ga = E.giftOf(s, a).id, gb = E.giftOf(s, b).id;
  E.lastCallAction(s, 'steal', b); E.lastCallAction(s, 'allow');
  assert.equal(E.player(s, a).chips, 0); assert.equal(E.player(s, b).chips, 15); assert.equal(E.giftOf(s, a).id, gb); assert.equal(E.giftOf(s, b).id, ga);
  assert.equal(s.lastcall.done, true);
  // a victim with < 5 chips can't counter → the All-In happens immediately
  const s2 = fresh(2); const [p, q] = ids(s2); E.addGift(s2, 'a b c'); E.addGift(s2, 'd e f');
  [p, q].forEach((pid, i) => { E.auctionSelect(s2, s2.gifts[i].id); E.auctionSetLeader(s2, pid); E.auctionSell(s2, { bid: 0 }); });
  E.setChips(s2, p, 6); E.setChips(s2, q, 4); E.setPhase(s2, 'lastcall');
  E.lastCallAction(s2, 'steal', q); assert.equal(E.player(s2, p).chips, 0); assert.equal(E.player(s2, q).chips, 10);
});

test('v1.1.4 Two Truths: presenter wins when they fool the room; every guessing team that spots the lie earns +1 (once, not the presenter)', () => {
  const st = E.createStore({ decks: D });
  st.dispatch('loadSample'); st.dispatch('setPhase', 'truths');
  let s = st.getState(); const [t1, t2, t3] = s.teams.map(t => t.id);
  st.dispatch('truthsSetPresenter', t1, s.teams[0].memberIds[0]);
  const chips = id => E.teamChips(st.getState(), id);
  const c2 = chips(t2), c3 = chips(t3);
  st.dispatch('truthsSpotted', t2); assert.equal(chips(t2), c2 + 1);
  assert.throws(() => st.dispatch('truthsSpotted', t2), /already/);
  assert.throws(() => st.dispatch('truthsSpotted', t1), /presenting team/);
  st.dispatch('truthsSpotted', t3); assert.equal(chips(t3), c3 + 1);
  assert.deepEqual(E.publicView(st.getState(), D).truths.spotted.sort(), [t2, t3].sort());
  st.dispatch('truthsStep', 1); assert.deepEqual(st.getState().truths.spotted, {}, 'next presenter → fresh');
  st.undo(); st.undo(); assert.equal(chips(t3), c3);
});

test('v1.2.0 title constants and default settings migrate from a v1.1.4 save', () => {
  assert.equal(E.GAME_TITLE, 'The Peoples Seated Holiday Heist');
  assert.equal(E.GAME_SHORT, 'Peoples Heist');
  const s = E.createInitialState();
  assert.equal(s.settings.autoTimers, true);
  assert.equal(s.settings.autoAdvanceOnZero, false);
  assert.deepEqual(s.settings.timers, { wager: 20, trivia: 45, price: 30, truths: 30, l3: 20 });
  assert.equal(s.settings.ribbon, 'top');
  assert.equal(s.settings.photos.interval, 6);
  assert.equal(s.settings.music.source, 'builtin');
  const old = { v: 1, phase: 'lobby', seq: 1, players: [], teams: [], gifts: [], bank: 0,
    settings: { payoutMode: 'split', muted: false, snow: true, scenes: true, showLedgerOnTv: false, triviaTotal: 6, priceTotal: 6 },
    tv: { overlay: null, ruleCard: 'overview' },
    lcr: { round: 1, pot: 0, rollerId: null, inPlay: {}, winners: [], lastRoll: null, done: false, rollInTurn: 1, circleDone: false, rolled: [], chipPrompt: false, startTotal: 0 },
    trivia: { currentId: null, revealed: false, stage: 'wager', used: [], custom: [], eraFilter: 'all', bonusPot: 0, order: [] },
    price: { currentId: null, revealed: false, used: [], guesses: {}, result: null, archive: {}, order: [] },
    l2: { wagers: {}, results: {}, payoutMode: 'split' },
    truths: { teamId: null, playerId: null, labels: ['', '', ''], prompt: null, showPrompt: false, lieIdx: null, revealed: false, outcome: null, done: [], spotted: {} },
    auction: { giftId: null, bid: 0, leaderId: null, lastSold: null },
    swap: { order: [], idx: 0, done: false, lastAction: null, orderMode: 'low', noStealBack: {} },
    lastcall: { queue: [], idx: 0, done: false, pending: null },
    stats: { spent: {}, steals: {}, shields: {}, timesStolenFrom: {} }, flash: null, log: [],
    timer: { duration: 45, remaining: 45000, running: false, endsAt: null, label: 'Ready', startedOnce: false, dismissed: false } };
  const m = E.migrateState(old);
  assert.equal(m.settings.autoTimers, true);
  assert.equal(m.settings.timers.wager, 20);
  assert.equal(m.settings.ribbon, 'top');
  assert.ok(Array.isArray(m.settings.photos.urls));
  assert.equal(m.settings.music.on, true);
  assert.deepEqual(m.trivia.marks, {});
});

test('v1.2.0 Dropbox / Drive / OneDrive link conversion; folder links flagged; rlkey preserved', () => {
  const file = 'https://www.dropbox.com/s/abc123/photo.jpg?dl=0';
  const out = E.directImageUrl(file);
  assert.match(out, /dl=1/);
  assert.doesNotMatch(out, /dl=0/);
  const scl = 'https://www.dropbox.com/scl/fi/xyz789/grandma.jpg?rlkey=SECRET99&dl=0&st=abcd';
  const s2 = E.directImageUrl(scl);
  assert.match(s2, /dl=1/);
  assert.match(s2, /rlkey=SECRET99/);
  assert.doesNotMatch(s2, /dl=0/);
  const folder = 'https://www.dropbox.com/scl/fo/folderid/photos?rlkey=abc&dl=0';
  assert.equal(E.isDropboxFolderLink(folder), true);
  const f = E.directImageUrl(folder);
  assert.equal(f.folder, true);
  const sh = 'https://www.dropbox.com/sh/abcd123/the-album?dl=0';
  assert.equal(E.isDropboxFolderLink(sh), true);
  const drive = E.directImageUrl('https://drive.google.com/file/d/FILEID99/view?usp=sharing');
  assert.equal(drive, 'https://drive.google.com/uc?export=view&id=FILEID99');
  const od = E.directImageUrl('https://onedrive.live.com/redir?resid=abc&authkey=def');
  assert.match(od, /download=1/);
  const raw = E.directImageUrl('https://example.com/pic.jpg');
  assert.equal(raw, 'https://example.com/pic.jpg');
  const parsed = E.parsePhotoUrls(file + '\n' + folder + '\n' + scl + '\nnot-a-url\n');
  assert.equal(parsed.urls.length, 2);
  assert.equal(parsed.folders, 1);
  assert.equal(parsed.skipped, 1);
});

test('v1.2.0 one-tap scoring: marks apply double / lose / house floor; bonus pot goes to the leading team', () => {
  const s = E.createInitialState(); E.loadSample(s);
  E.setPhase(s, 'trivia');
  const [t0, t1, t2, t3] = s.teams;
  t0.memberIds.forEach(id => E.setChips(s, id, 0)); // house wager
  E.setWager(s, t1.id, 3); E.setWager(s, t2.id, 2); E.setWager(s, t3.id, 1);
  const chips = tid => E.teamChips(s, tid);
  const c0 = [chips(t0.id), chips(t1.id), chips(t2.id), chips(t3.id)];
  E.triviaNext(s, D); E.triviaShowQuestion(s); E.triviaReveal(s);
  assert.equal(E.triviaAllMarked(s), false);
  assert.throws(() => E.triviaApplyMarks(s), /Mark each team/);
  E.triviaMark(s, t0.id, true);
  E.triviaMark(s, t1.id, true);
  E.triviaMark(s, t2.id, false);
  E.triviaMark(s, t3.id, false);
  assert.equal(E.triviaAllMarked(s), true);
  E.triviaApplyMarks(s);
  assert.equal(chips(t0.id), c0[0] + 1, 'house win pays +1');
  assert.equal(chips(t1.id), c0[1] + 3, 'right doubles the wager (net +wager)');
  assert.equal(chips(t2.id), c0[2] - 2, 'wrong loses the wager');
  assert.equal(chips(t3.id), c0[3] - 1);
  // a miss with a house wager costs nothing
  const s2 = E.createInitialState(); E.loadSample(s2); E.setPhase(s2, 'trivia');
  s2.teams[0].memberIds.forEach(id => E.setChips(s2, id, 0));
  E.triviaNext(s2, D); E.triviaShowQuestion(s2); E.triviaReveal(s2);
  s2.teams.forEach(t => E.triviaMark(s2, t.id, false));
  const before = E.teamChips(s2, s2.teams[0].id);
  E.triviaApplyMarks(s2);
  assert.equal(E.teamChips(s2, s2.teams[0].id), before);
  assert.equal(E.teamResult(s2, s2.teams[0].id).house, true);
  // bonus pot to the unique leader
  s.trivia.bonusPot = 4;
  const leaders = E.leadingTeams(s);
  assert.ok(leaders.includes(t1.id));
  const leadChips = chips(t1.id);
  if (leaders.length === 1) {
    E.awardBonusToLeaders(s);
    assert.equal(E.teamChips(s, t1.id), leadChips + 4);
    assert.equal(s.trivia.bonusPot, 0);
  } else {
    E.awardBonusToLeaders(s);
    assert.ok(s.trivia.bonusPot < 4 || s.trivia.bonusPot === 0);
  }
});

test('v1.2.0 Price keypad scoring: closest without going over wins; ties both win; over = BUST', () => {
  const r = E.scorePrice({ a: 10, b: 12, c: 15, d: 9 }, 12);
  assert.deepEqual(r.winners, ['b']);
  assert.deepEqual(r.bust, ['c']);
  assert.deepEqual(r.exact, ['b']);
  const tie = E.scorePrice({ a: 8, b: 8, c: 20 }, 10);
  assert.deepEqual(tie.winners.sort(), ['a', 'b']);
  assert.deepEqual(tie.bust, ['c']);
  const all = E.scorePrice({ a: 50, b: 60 }, 10);
  assert.equal(all.allBust, true); assert.deepEqual(all.winners, []);
  const s = E.createInitialState(); E.loadSample(s); E.setPhase(s, 'price');
  E.priceSelect ? E.priceSelect(s, D, D.PRICE.find(x => x.price >= 5).id) : E.priceNext(s, D); // v1.3.0: fixed item — a random $1 item made the "under" guess $0 (flaky ~6%)
  s.teams.forEach((t, i) => E.setWager(s, t.id, 2));
  const item = E.priceFind(D, s.price.currentId);
  E.priceSetGuess(s, s.teams[0].id, item.price);            // exact
  E.priceSetGuess(s, s.teams[1].id, item.price - 1);         // under
  E.priceSetGuess(s, s.teams[2].id, item.price + 5);         // bust
  E.priceSetGuess(s, s.teams[3].id, item.price);             // exact tie
  const before = s.teams.map(t => E.teamChips(s, t.id));
  E.priceAutoScore(s, D);
  assert.ok(s.price.revealed);
  assert.ok(s.price.result.winners.includes(s.teams[0].id));
  assert.ok(s.price.result.winners.includes(s.teams[3].id));
  assert.ok(s.price.result.bust.includes(s.teams[2].id));
  assert.equal(E.teamChips(s, s.teams[0].id), before[0] + 2);
  assert.equal(E.teamChips(s, s.teams[2].id), before[2] - 2);
});

test('v1.2.0 auto-timers arm for the stage and honor the Off toggle; defaults are editable', () => {
  const s = E.createInitialState(); E.loadSample(s);
  const now = 1_000_000;
  E.setPhase(s, 'trivia'); E.triviaNext(s, D);
  assert.equal(E.stageTimerKey(s), null, 'v1.4.1: no timer on the subject / wager screen');
  E.triviaShowQuestion(s); E.armStageTimer(s, now);
  assert.equal(s.timer.running, true);
  assert.equal(s.timer.duration, 45);
  assert.equal(s.timer.label, 'Answers');
  E.setTimerDefault(s, 'trivia', 15);
  s.timer.armedFor = null; s.timer.startedOnce = false; s.timer.running = false;
  E.armAutoTimer(s, 'trivia', now);
  assert.equal(s.timer.duration, 15);
  E.setAutoTimers(s, false);
  s.timer.armedFor = null; s.timer.running = false;
  E.timerSet(s, 99, 'Manual', now);
  E.armAutoTimer(s, 'trivia', now);
  assert.equal(s.timer.duration, 99, 'auto-timer off leaves a typed override alone');
  E.setAutoTimers(s, true);
  assert.equal(E.stageTimerKey(s), 'trivia');
});

test('v1.2.0 transition cards: start, skip with Next, 3-second until', () => {
  const s = E.createInitialState(); E.loadSample(s);
  const now = 5_000_000;
  const r = E.startTransition(s, 'lcr', now);
  assert.equal(r.kind, 'transition');
  assert.equal(s.phase, 'lcr');
  assert.equal(s.tv.overlay, 'transition');
  assert.equal(s.tv.transition.title, 'Holiday Dice');
  assert.equal(s.tv.transition.until, now + 3000);
  const d = E.scriptNext(s, D, now + 100);
  assert.equal(d.kind, 'dismiss-transition');
  assert.equal(s.tv.overlay, null);
  assert.equal(s.tv.transition, null);
});

test('v1.2.0 Master Next walks the full script with no dead ends (trivia → price → truths → auction → swap → last call → recap)', () => {
  const s = E.createInitialState(); E.loadSample(s);
  const now = 9_000_000;
  let steps = 0;
  const go = () => { steps++; return E.scriptNext(s, D, now + steps * 10); };
  assert.equal(s.phase, 'welcome');
  go(); assert.equal(s.phase, 'lobby'); // transition
  go(); // dismiss
  go(); assert.equal(s.phase, 'lcr');
  go(); // dismiss transition, dice already auto-started
  // one trip around the circle: 12 players × 3 rolls, or skip
  for (let i = 0; i < 12; i++) E.lcrPassDice(s);
  assert.equal(s.lcr.done, true);
  if (!s.lcr.chipPrompt) go();
  assert.equal(s.lcr.chipPrompt, true);
  assert.throws(() => E.scriptNext(s, D, now), /chip totals/);
  const counts = {}; s.players.forEach(p => { counts[p.id] = p.chips; });
  E.saveChipTotals(s, counts, true);
  assert.equal(s.phase, 'trivia');
  assert.equal(s.tv.overlay, 'transition');
  go(); // dismiss — should deal Q1
  assert.ok(s.trivia.currentId);
  // 6 questions: wager → question → reveal → mark → score
  for (let q = 0; q < 6; q++) {
    if (E.triviaStage(s) === 'wager') go();
    if (E.triviaStage(s) === 'question') go();
    assert.equal(E.triviaStage(s), 'answer');
    s.teams.forEach((t, i) => E.triviaMark(s, t.id, i === 0)); // team 0 always right
    const r = go(); // apply marks (and maybe transition on the last)
    if (q < 5) {
      assert.ok(r.kind === 'scored' || r.kind === 'deal' || E.triviaStage(s) === 'wager' || s.tv.scoreFlash);
      if (s.tv.scoreFlash) go(); // clear flash + deal next
      if (E.triviaStage(s) !== 'wager' && s.phase === 'trivia' && !s.trivia.currentId) go();
    }
  }
  // may be on bonus prompt or already transitioning to price
  if (s.tv.overlay === 'bonus') go();
  if (s.phase === 'trivia') {
    // last score may have started the price transition
    if (s.tv.overlay !== 'transition') go();
  }
  if (s.phase !== 'price' && s.tv.overlay === 'transition') go();
  // drain transitions until price
  for (let i = 0; i < 4 && s.phase !== 'price'; i++) go();
  assert.equal(s.phase, 'price', 'reached price, phase=' + s.phase + ' ov=' + s.tv.overlay);
  if (s.tv.overlay === 'transition') go();
  if (!s.price.currentId) go();
  for (let i = 0; i < 6; i++) {
    if (!s.price.currentId) go();
    if (!s.price.revealed) {
      const item = E.priceFind(D, s.price.currentId);
      s.teams.forEach((t, k) => E.priceSetGuess(s, t.id, Math.max(0, Math.round((item.price - k * 0.25) * 100) / 100)));
      go(); // reveal + auto-score
    }
    if (s.phase === 'price' && s.price.revealed) go(); // next item or transition
  }
  for (let i = 0; i < 4 && s.phase !== 'truths'; i++) go();
  assert.equal(s.phase, 'truths');
  if (s.tv.overlay === 'transition') go();
  s.teams.forEach((t, i) => {
    if (s.phase !== 'truths') return;
    if (!s.truths.teamId) go();
    E.truthsSetLie(s, 1);
    if (!s.truths.revealed) go();
    E.truthsResult(s, i % 2 === 0);
    if (s.truths.done.length < s.teams.length && s.phase === 'truths') go();
  });
  for (let i = 0; i < 4 && s.phase !== 'auction'; i++) go();
  assert.equal(s.phase, 'auction');
  if (s.tv.overlay === 'transition') go();
  if (!s.auction.giftId) { try { go(); } catch (e) { if (!/SOLD/.test(e.message)) throw e; } }
  s.players.forEach(pl => { if (pl.chips < 1) E.setChips(s, pl.id, 5); });
  s.gifts.filter(g => g.status === 'wrapped').forEach((g, i) => {
    const p = s.players.find(pl => !E.giftOf(s, pl.id));
    if (!p) return;
    E.auctionSelect(s, g.id); E.auctionSetLeader(s, p.id); E.auctionSell(s, { bid: 0, contents: 'Gift' });
  });
  // leftover / next
  for (let i = 0; i < 6 && s.phase === 'auction'; i++) {
    try { go(); } catch (e) { if (!/SOLD|leftover/.test(e.message)) throw e; }
  }
  for (let i = 0; i < 4 && s.phase !== 'swap'; i++) go();
  assert.equal(s.phase, 'swap', 'reached swap');
  if (s.tv.overlay === 'transition') go();
  // Part 2: Next skips people who can't afford a move; others must act
  let guard = 0;
  while (s.phase === 'swap' && guard++ < 40) {
    if (s.tv.overlay === 'transition') { go(); continue; }
    const r = go();
    if (r && r.kind === 'await-turn') {
      const ap = E.swapActive(s);
      try { E.swapAction(s, 'pass'); } catch (e) {
        // if they can shield/steal, pass still works
        throw e;
      }
    }
  }
  for (let i = 0; i < 4 && s.phase !== 'lastcall' && s.phase !== 'recap'; i++) go();
  if (s.phase === 'lastcall' && s.tv.overlay === 'transition') go();
  guard = 0;
  while ((s.phase === 'lastcall' || s.tv.overlay === 'transition') && guard++ < 40) {
    if (s.tv.overlay === 'transition') { go(); continue; }
    if (s.lastcall.pending) { E.lastCallAction(s, 'allow'); continue; }
    const r = go();
    if (r && r.kind === 'await-turn') {
      try { E.lastCallAction(s, 'pass'); } catch (e) { /* pending? */ }
    }
  }
  for (let i = 0; i < 4 && s.phase !== 'recap'; i++) go();
  assert.equal(s.phase, 'recap', 'reached recap after ' + steps + ' steps, phase=' + s.phase);
  const end = go();
  assert.equal(end.kind, 'end');
  assert.ok(steps < 200, 'script should not loop (' + steps + ' steps)');
});

test('v1.2.0 Level 3 auto order: lowest-first, unaffordable moves flagged, skip empty/frozen, auto Last Call', () => {
  const s = E.createInitialState(); E.loadSample(s);
  s.players.forEach((p, i) => { E.setChips(s, p.id, i === 0 ? 1 : i === 1 ? 4 : 8); });
  s.gifts.forEach((g, i) => { E.auctionSelect(s, g.id); E.auctionSetLeader(s, s.players[i].id); E.auctionSell(s, { bid: 0 }); });
  E.setPhase(s, 'swap');
  assert.equal(s.swap.order[0], s.players[0].id, 'lowest chips first');
  assert.equal(E.swapShouldSkip(s), true, '1 chip: cannot steal (4) or shield (5)');
  const r = E.scriptNext(s, D, 1);
  // should have auto-passed P0 and stopped on someone who can act (P1 has 4 = steal but not shield)
  assert.ok(s.swap.idx >= 1);
  const ap = E.swapActive(s);
  assert.ok(ap);
  const p = E.player(s, ap);
  assert.ok(p.chips >= 4);
  const stealOk = E.canSteal(s, ap, s.players.find(x => x.id !== ap).id);
  if (p.chips < 4) assert.equal(stealOk.ok, false);
  // disable-info: a 4-chip player cannot shield
  if (p.chips === 4) {
    assert.equal(p.chips < E.SHIELD_COST, true);
    assert.equal(p.chips >= E.STEAL_COST, true);
  }
  // finish the circle via Next + pass; should land in Last Call (or its transition)
  let g = 0;
  while (s.phase === 'swap' && g++ < 30) {
    const n = E.scriptNext(s, D, 2 + g);
    if (n && n.kind === 'await-turn') E.swapAction(s, 'pass');
  }
  assert.ok(s.phase === 'lastcall' || (s.tv.transition && s.tv.transition.phase === 'lastcall') || s.tv.overlay === 'transition');
  if (s.tv.overlay === 'transition') E.scriptNext(s, D, 100);
  if (s.phase === 'lastcall') {
    assert.ok(s.lastcall.queue.every(id => E.player(s, id).chips >= 6));
    const chips = s.lastcall.queue.map(id => E.player(s, id).chips);
    const sorted = chips.slice().sort((a, b) => b - a);
    assert.deepEqual(chips, sorted, 'Last Call is highest-first');
  }
});

test('v1.2.0 Run of Show team builder stays balanced and musicPlayable is only lobby/recap/transition', () => {
  const s = E.createInitialState(); E.loadSample(s);
  const b = E.teamBalance(s);
  assert.equal(b.balanced, true);
  assert.equal(b.allMixed, true);
  assert.ok(b.spread <= 1);
  const ros = E.runOfShow(s);
  assert.equal(ros.teams.length, 4);
  assert.equal(ros.auction.length, 12);
  assert.ok(ros.swapPreview.length >= 12);
  assert.equal(E.musicPlayable(s), true, 'welcome');
  E.setPhase(s, 'lobby'); assert.equal(E.musicPlayable(s), true);
  E.setPhase(s, 'trivia'); assert.equal(E.musicPlayable(s), false, 'no music during questions');
  E.setPhase(s, 'lcr'); assert.equal(E.musicPlayable(s), false);
  E.startTransition(s, 'recap', 1); assert.equal(E.musicPlayable(s), true, 'transition');
  E.dismissTransition(s); assert.equal(s.phase, 'recap'); assert.equal(E.musicPlayable(s), true);
  s.settings.muted = true; assert.equal(E.musicPlayable(s), false);
  s.settings.muted = false; E.setMusicSettings(s, { on: false }); assert.equal(E.musicPlayable(s), false);
});

test('v1.2.0 publicView includes title, marks, script label, ribbon and music settings', () => {
  const s = E.createInitialState(); E.loadSample(s); E.setPhase(s, 'trivia'); E.triviaNext(s, D); E.triviaShowQuestion(s); E.triviaReveal(s);
  E.triviaMark(s, s.teams[0].id, true);
  const v = E.publicView(s, D);
  assert.equal(v.title, 'The Peoples Seated Holiday Heist');
  assert.equal(v.marks[s.teams[0].id], true);
  assert.match(v.script.next, /Score|Next/);
  assert.equal(v.settings.ribbon, 'top');
  assert.equal(v.settings.music.source, 'builtin');
});

test('v1.2.1 reveal pauses the stage timer for Trivia, Price, and Two Truths', () => {
  const now = 2_000_000;
  const s = E.createInitialState(); E.loadSample(s);
  E.setPhase(s, 'trivia'); E.triviaNext(s, D);
  E.armAutoTimer(s, 'wager', now);
  assert.equal(s.timer.running, true);
  E.triviaShowQuestion(s);
  E.armAutoTimer(s, 'trivia', now + 1);
  assert.equal(s.timer.running, true);
  E.triviaReveal(s, now + 2);
  assert.equal(s.timer.running, false, 'trivia reveal pauses the timer');
  assert.ok(s.timer.remaining > 0 || s.timer.remaining === 0);

  const p = E.createInitialState(); E.loadSample(p);
  E.setPhase(p, 'price'); E.priceNext(p, D);
  E.armAutoTimer(p, 'price', now);
  assert.equal(p.timer.running, true);
  E.priceReveal(p, D, now + 5);
  assert.equal(p.timer.running, false, 'price reveal pauses the timer');

  const u = E.createInitialState(); E.loadSample(u);
  E.setPhase(u, 'truths'); E.truthsStep(u, 1);
  E.armAutoTimer(u, 'truths', now);
  assert.equal(u.timer.running, true);
  E.truthsSetLie(u, 1); E.truthsReveal(u, now + 3);
  assert.equal(u.timer.running, false, 'truths reveal pauses the timer');
});

/* ======================= v1.3.0 — UX pass ======================= */
test('v1.3.0 objective line: one plain job per stage, never a spoiler', () => {
  const s = E.createInitialState(); E.loadSample(s);
  assert.match(E.objective(s).text, /seat/i);
  E.setPhase(s, 'lcr');
  const roller = E.player(s, s.lcr.rollerId);
  assert.ok(E.objective(s).text.includes(roller.name), 'names the roller');
  assert.match(E.objective(s).kicker, /Roll 1 of 3/);
  E.setPhase(s, 'trivia'); E.triviaNext(s, D);
  const q = E.triviaFind(s, D, s.trivia.currentId);
  assert.match(E.objective(s).text, /wager \(1–5 chips\)/);
  assert.match(E.objective(s).kicker, /Question 1 of 6/);
  E.triviaShowQuestion(s);
  assert.match(E.objective(s).text, /whiteboard/);
  assert.ok(!E.objective(s).text.includes(q.a) && !JSON.stringify(E.publicView(s, D).objective).includes(q.a), 'no answer in the objective');
  E.triviaReveal(s);
  assert.match(E.objective(s).text, /answer/i);
  E.setPhase(s, 'price'); E.priceNext(s, D);
  const it = D.PRICE.find(x => x.id === s.price.currentId);
  assert.match(E.objective(s).text, /Write a price/);
  if (it) assert.ok(!E.objective(s).text.includes(String(it.price)));
  E.setPhase(s, 'truths'); E.truthsStep(s, 1); E.truthsSetLie(s, 1);
  assert.match(E.objective(s).text, /vote for the lie/);
  const before = E.objective(s).text; E.truthsSetLie(s, 0);
  assert.equal(E.objective(s).text, before, 'the lie number does not change (or leak into) the objective');
  E.setPhase(s, 'auction'); E.auctionNext(s);
  assert.match(E.objective(s).text, /Bid with your chips/);
  assert.match(E.objective(s).kicker, /left/);
  E.setPhase(s, 'recap');
  assert.match(E.objective(s).text, /Merry Christmas/);
  assert.equal(E.publicView(s, D).objective.text, E.objective(s).text);
});

test('v1.3.0 short dice: 1–3 rolls each, default stays 3, label/progress/transition follow it', () => {
  const s = E.createInitialState(); E.loadSample(s); E.setPhase(s, 'lcr');
  assert.equal(E.lcrRolls(s), 3); assert.equal(E.publicView(s, D).lcr.rolls, 3);
  assert.throws(() => E.setDiceRolls(s, 4), /1, 2 or 3/);
  E.setDiceRolls(s, 1);
  assert.equal(E.publicView(s, D).settings.diceRolls, 1);
  assert.equal(E.publicView(s, D).lcr.rolls, 1); assert.equal(E.lcrProgress(s).rolls, 1);
  assert.equal(E.scriptLabel(s, D), 'Pass the Dice →');
  const first = s.lcr.rollerId; E.lcrRollStep(s);
  assert.notEqual(s.lcr.rollerId, first, 'one roll then the dice pass');
  assert.equal(s.lcr.rollInTurn, 1);
  E.setDiceRolls(s, 2);
  assert.equal(E.scriptLabel(s, D), 'Next Roll →'); E.lcrRollStep(s); assert.equal(s.lcr.rollInTurn, 2); assert.equal(E.scriptLabel(s, D), 'Pass the Dice →');
  E.setDiceRolls(s, 1); assert.equal(s.lcr.rollInTurn, 1, 'clamped when shortened mid-turn');
  E.startTransition(s, 'lcr'); assert.match(s.tv.transition.line, /1 roll each/);
  // a whole circle of single rolls finishes after exactly one pass per player
  const g = E.createInitialState(); E.loadSample(g); E.setPhase(g, 'lcr'); E.setDiceRolls(g, 1);
  let steps = 0; while (!g.lcr.done && steps < 50) { E.lcrRollStep(g); steps++; }
  assert.equal(steps, 12); assert.equal(g.lcr.chipPrompt, true);
});

test('v1.3.0 score burst: one +N/−N row per scored team, cleared by Next, house miss is free', () => {
  const s = E.createInitialState(); E.loadSample(s); E.setPhase(s, 'trivia');
  const [t0, t1, t2, t3] = s.teams;
  t0.memberIds.forEach(id => E.setChips(s, id, 0));
  E.setWager(s, t1.id, 3); E.setWager(s, t2.id, 2); E.setWager(s, t3.id, 1);
  const act = (n) => E.scriptNext(s, D, n);
  act(1000); act(1000); act(1000); // deal, show question, reveal
  E.triviaMark(s, t0.id, false); E.triviaMark(s, t1.id, true); E.triviaMark(s, t2.id, false); E.triviaMark(s, t3.id, true);
  act(2000); // apply marks
  const b = s.tv.burst; assert.ok(b && b.until > 2000);
  const by = id => b.rows.find(r => r.id === id);
  assert.equal(by(t0.id).delta, 0); assert.equal(by(t0.id).house, true);
  assert.equal(by(t1.id).delta, 3); assert.equal(by(t2.id).delta, -2); assert.equal(by(t3.id).delta, 1);
  assert.equal(E.publicView(s, D).tv.burst.rows.length, 4, 'the TV projection carries the burst');
  assert.equal(E.scriptLabel(s, D), 'Next →', 'label unchanged by the burst');
  act(3000); assert.equal(s.tv.burst, null, 'Next clears the burst');
  // Two Truths scoring bursts too, without touching the Next label logic
  const u = E.createInitialState(); E.loadSample(u); E.setPhase(u, 'truths'); E.truthsStep(u, 1); E.truthsSetLie(u, 0); E.truthsReveal(u);
  E.truthsResult(u, true);
  assert.equal(u.tv.burst.rows.length, 1); assert.ok(u.tv.burst.rows[0].delta > 0);
  assert.equal(E.scriptLabel(u, D), 'Next Presenter →');
});

test('v1.3.0 Last Call bubble: players one or two chips short, highest first, only with a gift', () => {
  const s = E.createInitialState(); E.loadSample(s);
  s.gifts.forEach((g, i) => { g.status = 'owned'; g.ownerId = s.players[i].id; });
  const set = (i, n) => { s.players[i].chips = n; };
  s.players.forEach(p => { p.chips = 0; });
  set(0, 5); set(1, 4); set(2, 6); set(3, 3); set(4, 9); set(5, 5);
  const b = E.lastCallBubble(s);
  assert.deepEqual(b.map(x => x.chips), [5, 5, 4]);
  assert.deepEqual(b.map(x => x.short), [1, 1, 2]);
  assert.ok(!b.some(x => x.name === s.players[2].name), '6+ is already in Last Call');
  s.gifts[0].ownerId = null; s.gifts[0].status = 'wrapped';
  assert.ok(!E.lastCallBubble(s).some(x => x.id === s.players[0].id), 'no gift, no bubble');
  E.setPhase(s, 'swap');
  assert.ok(Array.isArray(E.publicView(s, D).bubble));
  E.setPhase(s, 'trivia'); assert.equal(E.publicView(s, D).bubble, undefined);
});

test('v1.3.0 host script: every phase has Say-this + Next, Undo is stated, the pot ending is the recommended one', () => {
  const keys = E.HOST_SCRIPT.map(b => b.key);
  for (const ph of E.PHASES) assert.ok(keys.includes(ph), 'script covers ' + ph);
  for (const b of E.HOST_SCRIPT) for (const st of b.steps) { assert.ok(st.say.length > 20, b.key + ' has a spoken line'); assert.ok(st.next, b.key + ' names the Next press'); }
  assert.match(E.UNDO_LINE, /Back \/ Undo/);
  assert.match(E.POT_RULE, /Trivia Bonus Pot/); assert.match(E.POT_ALT, /last player holding chips/);
  const lcr = E.HOST_SCRIPT.find(b => b.key === 'lcr');
  assert.ok(lcr.steps[1].say.includes(E.POT_RULE), 'the end-of-dice line says the recommended ending');
  const s = E.createInitialState(); E.loadSample(s); E.setPhase(s, 'trivia'); E.triviaNext(s, D);
  assert.match(E.hostCoach(s, D).say, /wager/); assert.equal(E.hostCoach(s, D).next, E.scriptLabel(s, D)); assert.match(E.hostCoach(s, D).undo, /Undo/);
  E.triviaShowQuestion(s); assert.match(E.hostCoach(s, D).say, /whiteboard/);
  E.triviaReveal(s); assert.match(E.hostCoach(s, D).say, /win your wager/);
  const text = JSON.stringify(E.HOST_SCRIPT) + JSON.stringify(E.TRANSITIONS);
  assert.ok(!/double/i.test(text), 'no "double your wager" language in the script or transition cards');
});

test('v1.3.0 settings: bid step, large type, time\'s-up chime, auction timer label, recount in any phase', () => {
  const s = E.createInitialState(); E.loadSample(s);
  assert.equal(s.settings.bidStep, 1); assert.equal(s.settings.largeType, false); assert.equal(s.settings.timesUpChime, true); assert.equal(s.settings.diceRolls, 3);
  E.setBidStep(s, 5); assert.equal(E.publicView(s, D).settings.bidStep, 5);
  assert.throws(() => E.setBidStep(s, 3), /1, 2 or 5/);
  E.setLargeType(s, true); E.setTimesUpChime(s, false);
  const v = E.publicView(s, D); assert.equal(v.settings.largeType, true); assert.equal(v.settings.timesUpChime, false);
  // an old save without the new settings migrates to the defaults
  const old = JSON.parse(JSON.stringify(E.createInitialState())); delete old.settings.diceRolls; delete old.settings.bidStep; delete old.settings.largeType; delete old.settings.timesUpChime;
  const store = E.createStore({ storage: memStorage(), decks: D }); store.replace(old);
  const m = store.getState(); assert.equal(m.settings.diceRolls, 3); assert.equal(m.settings.bidStep, 1); assert.equal(m.settings.timesUpChime, true);
  // the auction stage timer reads "Bidding"
  const a = E.createInitialState(); E.loadSample(a); E.setPhase(a, 'auction'); E.auctionNext(a); E.armAutoTimer(a, 'l3', 1000);
  assert.equal(a.timer.label, 'Bidding');
  // mid-game re-count: the chip prompt opens in any phase, saves, and does not leak across phases
  const r = E.createInitialState(); E.loadSample(r); E.setPhase(r, 'trivia'); E.chipPrompt(r, true);
  assert.equal(E.publicView(r, D).recount, true);
  E.saveChipTotals(r, { [r.players[0].id]: 9 }, false);
  assert.equal(r.players[0].chips, 9); assert.equal(E.publicView(r, D).recount, false);
  E.chipPrompt(r, true); E.setPhase(r, 'price'); assert.equal(r.lcr.chipPrompt, false);
});

/* ---------------- v1.4.0: recap superlatives, house rules, rehearsal ---------------- */
function sampleGame() { const s = E.createInitialState(); E.loadSample(s); return s; }
function giveGifts(s) { s.gifts.forEach((g, i) => { g.status = 'owned'; g.ownerId = s.players[i].id; g.contents = 'G' + (i + 1); }); }
const by = (sup, k) => sup.find(x => x.key === k);

test('v1.4.0 superlatives: a fresh / v1.3.5-shaped save shows no new awards and does not crash', () => {
  const s = sampleGame();
  const old = JSON.parse(JSON.stringify(s));
  delete old.rehearsal; delete old.lastcall.near; delete old.lastcall.lookFrom; delete old.settings.lastLook; delete old.settings.enforceMinRaise;
  const m = E.migrateState(old);
  assert.equal(m.settings.lastLook, false); assert.equal(m.settings.enforceMinRaise, false); assert.equal(m.rehearsal, null);
  assert.equal(m.lastcall.lookFrom, -1); assert.deepEqual(m.lastcall.near, []);
  const keys = E.superlatives(m, D).map(x => x.key);
  for (const k of ['targeted', 'lastcall', 'triviaTeam', 'triviaStreak', 'price']) assert.ok(!keys.includes(k), k + ' must not show when it did not happen');
});

test('v1.4.0 superlatives: Biggest Thief, Most Targeted, Most Shielded are tie-aware and data-backed', () => {
  const { s, a, b, c } = swapGame();
  E.swapAction(s, 'steal', b);   // a steals from b
  E.swapAction(s, 'pass');       // b passes
  E.swapAction(s, 'shield');     // c shields
  E.swapAction(s, 'pass');
  const sup = E.superlatives(s, D);
  assert.equal(by(sup, 'thief').title, 'Biggest Thief'); assert.equal(by(sup, 'thief').name, 'P1');
  assert.equal(by(sup, 'targeted').title, 'Most Targeted'); assert.equal(by(sup, 'targeted').name, 'P2'); assert.match(by(sup, 'targeted').detail, /1×/);
  assert.equal(by(sup, 'shield').title, 'Most Shielded'); assert.equal(by(sup, 'shield').name, 'P3');
  s.stats.steals[b] = 1; // tie → both names
  assert.equal(by(E.superlatives(s, D), 'thief').name, 'P1 & P2');
});

test('v1.4.0 superlatives: Closest to Last Call = most chips under 6 when Last Call began', () => {
  const s = sampleGame(); giveGifts(s);
  const [p1, p2, p3, p4] = s.players;
  s.players.forEach(p => { p.chips = 1; });
  p1.chips = 7; p2.chips = 5; p3.chips = 5; p4.chips = 3;
  E.setPhase(s, 'lastcall');
  const a = by(E.superlatives(s, D), 'lastcall');
  assert.equal(a.name, p2.name + ' & ' + p3.name); assert.match(a.detail, /5 chips.*one chip short/);
  const none = sampleGame(); giveGifts(none); none.players.forEach(p => { p.chips = 8; }); E.setPhase(none, 'lastcall');
  assert.ok(!by(E.superlatives(none, D), 'lastcall'), 'nobody under 6 → no award');
});

test('v1.4.0 superlatives: Best Trivia Team and Best Trivia Streak come from scored questions', () => {
  const s = sampleGame(); const [t1, t2] = s.teams;
  const mark = (key, w1, w2) => { s.phase = 'trivia'; E.resolveTeam(s, t1.id, w1, key); E.resolveTeam(s, t2.id, w2, key); };
  mark('trivia:c01', true, false); mark('trivia:c02', true, true); mark('trivia:c03', true, false); mark('trivia:c04', false, true);
  const sup = E.superlatives(s, D);
  assert.equal(by(sup, 'triviaTeam').name, t1.name); assert.equal(by(sup, 'triviaTeam').detail, '3 of 4 right');
  assert.equal(by(sup, 'triviaStreak').name, t1.name); assert.equal(by(sup, 'triviaStreak').detail, '3 right in a row');
  const s2 = sampleGame(); s2.phase = 'trivia'; E.resolveTeam(s2, s2.teams[0].id, true, 'trivia:c01'); E.resolveTeam(s2, s2.teams[1].id, false, 'trivia:c01');
  assert.ok(by(E.superlatives(s2, D), 'triviaTeam')); assert.ok(!by(E.superlatives(s2, D), 'triviaStreak'), 'a streak needs 2+');
});

test('v1.4.0 superlatives: Sharpest Price Guesser = closest winning under-bid (exact beats close)', () => {
  const s = sampleGame(); const [t1, t2] = s.teams; s.phase = 'price';
  const it = D.PRICE.find(p => p.price >= 10), it2 = D.PRICE.filter(p => p.price >= 10)[1];
  s.price.currentId = it.id; E.priceSetGuess(s, t1.id, it.price - 2); E.priceSetGuess(s, t2.id, it.price + 5);
  E.priceAutoScore(s, D);
  let a = by(E.superlatives(s, D), 'price');
  assert.equal(a.name, t1.name); assert.match(a.detail, /\$2 under the price on /); assert.ok(a.detail.includes(it.name));
  s.price.currentId = it2.id; s.price.revealed = false; s.price.result = null; s.price.guesses = {};
  E.priceSetGuess(s, t2.id, it2.price); E.priceAutoScore(s, D);
  a = by(E.superlatives(s, D), 'price'); assert.equal(a.name, t2.name); assert.match(a.detail, /Nailed the exact price/);
  const bust = sampleGame(); bust.phase = 'price'; bust.price.currentId = it.id; E.priceSetGuess(bust, bust.teams[0].id, it.price + 9); E.priceAutoScore(bust, D);
  assert.ok(!by(E.superlatives(bust, D), 'price'), 'a bust is not a sharp guess');
});

test('v1.4.0 house rules are OFF by default and the TV projection says so', () => {
  const s = E.createInitialState();
  assert.equal(s.settings.lastLook, false); assert.equal(s.settings.enforceMinRaise, false);
  const v = E.publicView(s, D); assert.equal(v.settings.lastLook, false); assert.equal(v.settings.enforceMinRaise, false); assert.equal(v.rehearsal, null);
});

test('v1.4.0 enforce minimum raise: bids below current + step are rejected with a clear message', () => {
  const s = sampleGame(); s.phase = 'auction';
  E.auctionBid(s, 1, 'add'); E.auctionBid(s, 1, 'add'); assert.equal(s.auction.bid, 2, 'off by default: any raise works');
  E.setBidStep(s, 2); E.setEnforceMinRaise(s, true);
  assert.throws(() => E.auctionBid(s, 1, 'add'), /minimum raise is \+2.*at least 4.*current bid 2/);
  assert.equal(s.auction.bid, 2, 'rejected bid changes nothing');
  assert.throws(() => E.auctionBid(s, 3, 'set'), /at least 4/);
  E.auctionBid(s, 2, 'add'); assert.equal(s.auction.bid, 4);
  E.auctionBid(s, 7, 'set'); assert.equal(s.auction.bid, 7);
  E.auctionBid(s, -1, 'add'); assert.equal(s.auction.bid, 6, 'the −1 correction is allowed');
  E.auctionBid(s, 0, 'set'); assert.equal(s.auction.bid, 0, 'clearing is allowed');
  E.setEnforceMinRaise(s, false); E.auctionBid(s, 1, 'add'); assert.equal(s.auction.bid, 1);
});

function lookGame(on) {
  const s = sampleGame(); giveGifts(s);
  const [p1, p2, p3, p4, p5] = s.players;
  p1.chips = 7; p2.chips = 5; p3.chips = 4; p4.chips = 3; p5.chips = 2;
  s.players.slice(5).forEach(p => { p.chips = 1; });
  E.setLastLook(s, on);
  E.setPhase(s, 'lastcall');
  return { s, p1, p2, p3, p4, p5 };
}

test('v1.4.0 Last Look OFF: only 6+ chips get Last Call (unchanged)', () => {
  const { s, p1 } = lookGame(false);
  assert.deepEqual(s.lastcall.queue, [p1.id]); assert.equal(s.lastcall.lookFrom, -1); assert.equal(E.lastLookTurn(s), false);
});

test('v1.4.0 Last Look ON: 4–5 chip gift holders who missed Last Call get one optional 4-chip steal after it', () => {
  const { s, p1, p2, p3, p4 } = lookGame(true);
  assert.deepEqual(s.lastcall.queue, [p1.id, p2.id, p3.id]); assert.equal(s.lastcall.lookFrom, 1);
  assert.equal(E.lastLookTurn(s), false);
  E.lastCallAction(s, 'pass');                      // p1 passes regular Last Call
  assert.equal(E.lastLookTurn(s), true); assert.equal(E.lastCallActive(s), p2.id);
  assert.equal(E.stealCost(s, p2.id), 4, 'Last Look costs the plain 4 chips, not all-in');
  assert.match(E.objective(s).text, /optional 4-chip steal or pass/); assert.equal(E.objective(s).kicker, 'Last Look');
  assert.equal(E.publicView(s, D).lastcall.look, true);
  assert.match(E.hostCoach(s, D).say, /LAST LOOK/);
  const t0 = total(s) + s.bank, victimGift = E.giftOf(s, p4.id).id;
  assert.throws(() => E.lastCallAction(s, 'counter'), /Last Look/);
  E.lastCallAction(s, 'steal', p4.id);              // p2 (5 chips) steals p4's gift: 4 chips to p4, no counter-shield prompt
  assert.equal(s.lastcall.pending, null);
  assert.equal(E.player(s, p2.id).chips, 1); assert.equal(E.player(s, p4.id).chips, 7);
  assert.equal(E.giftOf(s, p2.id).id, victimGift);
  assert.equal(total(s) + s.bank, t0, 'chips conserved');
  assert.equal(E.lastCallActive(s), p3.id);
  E.lastCallAction(s, 'pass'); assert.equal(s.lastcall.done, true);
});

test('v1.4.0 Last Look: frozen gifts are safe, and a toggle mid-Last-Call rebuilds the queue', () => {
  const { s, p1, p2, p3 } = lookGame(true);
  E.giftOf(s, p3.id).frozen = true;
  E.lastCallAction(s, 'pass');
  assert.throws(() => E.lastCallAction(s, 'steal', p3.id), /FROZEN/);
  E.setLastLook(s, false); // switch off before the Look portion is over? we're already in it → no change
  assert.equal(E.lastLookTurn(s), true);
  const g = lookGame(false); assert.deepEqual(g.s.lastcall.queue, [g.p1.id]);
  E.setLastLook(g.s, true);
  assert.deepEqual(g.s.lastcall.queue, [g.p1.id, g.p2.id, g.p3.id]); assert.equal(g.s.lastcall.lookFrom, 1);
  E.setLastLook(g.s, false); assert.deepEqual(g.s.lastcall.queue, [g.p1.id]); assert.equal(g.s.lastcall.lookFrom, -1);
});

test('v1.4.0 Last Look counts toward the thief stats', () => {
  const { s, p1, p2, p4 } = lookGame(true);
  E.lastCallAction(s, 'pass'); E.lastCallAction(s, 'steal', p4.id);
  assert.equal(s.stats.steals[p2.id], 1); assert.equal(s.stats.timesStolenFrom[p4.id], 1);
});

test('v1.4.0 rehearsal: sample data, 5-minute badge state, and the real game comes back untouched', () => {
  const storage = memStorage(); let t = 1000000;
  const store = E.createStore({ storage, decks: D, now: () => t });
  store.dispatch('addPlayers', 'Mom, Dad, Gran'); store.dispatch('addGift', 'warm cozy socks', 'single');
  store.dispatch('setChips', store.getState().players[0].id, 9);
  const real = JSON.stringify(store.getState());
  const depth = store.undoDepth();
  const r = store.startRehearsal(); assert.equal(r.minutes, 5);
  let s = store.getState();
  assert.equal(E.isRehearsal(s), true); assert.equal(s.players.length, 12); assert.equal(s.gifts.length, 12); assert.equal(s.rehearsal.endsAt - s.rehearsal.startedAt, 5 * 60000);
  assert.equal(E.rehearsalLeftMs(s, t + 60000), 4 * 60000); assert.equal(E.rehearsalLeftMs(s, t + 9e6), 0);
  assert.equal(E.publicView(s, D).rehearsal.on, true);
  assert.ok(JSON.parse(storage.getItem(E.STORAGE_KEY)).rehearsal.on, 'the badge state is in the shared save so Host and TV both see it');
  assert.ok(storage.getItem(E.REHEARSAL_BACKUP_KEY), 'real game is in its own key'); assert.equal(store.rehearsalBackupInfo().players, 3);
  // play around in the rehearsal: nothing may touch the real backup
  store.dispatch('setPhase', 'lcr'); store.dispatch('setChips', store.getState().players[0].id, 0);
  assert.throws(() => store.startRehearsal(), /already running/);
  assert.throws(() => store.reset(), /Exit Rehearsal first/);
  assert.throws(() => store.importJSON(JSON.stringify({ state: JSON.parse(real) })), /Exit Rehearsal first/);
  const out = store.exitRehearsal();
  assert.equal(out.restored, true); assert.equal(out.players, 3);
  s = store.getState();
  assert.equal(E.isRehearsal(s), false);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify(E.migrateState(JSON.parse(real)))), 'roster, gifts, chips and progress are exactly as before');
  assert.equal(store.undoDepth(), depth, 'undo history came back too');
  assert.equal(storage.getItem(E.REHEARSAL_BACKUP_KEY), null, 'backup cleared once restored');
  assert.deepEqual(JSON.parse(storage.getItem(E.STORAGE_KEY)).players.map(p => p.name), ['Mom', 'Dad', 'Gran']);
  assert.throws(() => store.exitRehearsal(), /Not in rehearsal/);
});

test('v1.4.0 rehearsal: a second window (reload from storage) sees it, and exit from there still restores the real game', () => {
  const storage = memStorage();
  const a = E.createStore({ storage, decks: D });
  a.dispatch('addPlayers', 'Mom, Dad'); const real = JSON.stringify(a.getState());
  a.startRehearsal();
  const b = E.createStore({ storage, decks: D }); assert.equal(E.isRehearsal(b.getState()), true);
  b.exitRehearsal(); a.adopt();
  assert.equal(E.isRehearsal(a.getState()), false); assert.deepEqual(JSON.parse(JSON.stringify(a.getState())), JSON.parse(JSON.stringify(E.migrateState(JSON.parse(real)))));
});

test('v1.4.0 rehearsal: refuses to start if the real game cannot be saved safely', () => {
  const m = memStorage(); const bad = { getItem: m.getItem, removeItem: m.removeItem, setItem: (k, v) => { if (k === E.REHEARSAL_BACKUP_KEY) throw new Error('quota'); m.setItem(k, v); } };
  const store = E.createStore({ storage: bad, decks: D }); store.dispatch('addPlayers', 'Mom, Dad');
  assert.throws(() => store.startRehearsal(), /did not start/);
  assert.equal(E.isRehearsal(store.getState()), false); assert.equal(store.getState().players.length, 2);
});

/* ===================== v1.4.0 part 2: catalog rebalance, lanes, mixes, last-year memory, custom items ===================== */
function seeded(seed = 11) { let x = seed; return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; }

test('v1.4.0 trivia rebalance: every one of 300 has a difficulty + topic; Traditions and Pop Culture are well represented; music is no longer dominant', () => {
  const T = D.TRIVIA, by = (k) => T.reduce((m, q) => { m[q[k]] = (m[q[k]] || 0) + 1; return m; }, {});
  for (const q of T) { assert.ok(['easy', 'medium', 'hard'].includes(q.difficulty), q.id + ' difficulty'); assert.ok(q.topic, q.id + ' topic'); }
  const d = by('difficulty'), tp = by('topic');
  assert.ok(d.easy >= 60 && d.medium >= 100 && d.hard >= 60, JSON.stringify(d));
  assert.ok(tp['Traditions & History'] >= 40, 'Traditions ' + tp['Traditions & History']);
  assert.ok(tp['Pop Culture'] >= 25, 'Pop Culture ' + tp['Pop Culture']);
  assert.ok(tp['Holiday Music'] <= 45, 'Holiday Music ' + tp['Holiday Music']);
  // the 36 swapped-in items replaced chart/music items: no h-item still asks about a chart position
  assert.equal(T.filter(q => q.id[0] === 'h' && /No\. 1|chart/i.test(q.q)).length <= 3, true);
});

test('v1.4.0 price lanes: all 300 items carry a lane + tier that match the price (Stocking under $100, Showcase $100+)', () => {
  const tiers = { tiny: [0, 5], small: [5, 25], mid: [25, 100], big: [100, 1000], grand: [1000, 1e9] };
  for (const p of D.PRICE) {
    assert.equal(p.lane, p.price < 100 ? 'stocking' : 'showcase', p.id);
    const [lo, hi] = tiers[p.tier]; assert.ok(p.price >= lo && p.price < hi, p.id + ' tier ' + p.tier);
  }
  const c = E.priceLaneCounts(E.createInitialState(), D); assert.equal(c.stocking.total + c.showcase.total, 300);
  assert.ok(c.stocking.total >= 150 && c.showcase.total >= 60);
});

test('v1.4.0 sources manifest carries difficulty + lane for the 600 items and matches decks.js', () => {
  const man = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'sources_v1_4_0.json'), 'utf8'));
  const by = new Map(man.items.map(x => [x.id, x]));
  for (const q of D.TRIVIA) { assert.equal(by.get(q.id).difficulty, q.difficulty, q.id); assert.equal(by.get(q.id).topic, q.topic, q.id); }
  for (const p of D.PRICE) { assert.equal(by.get(p.id).lane, p.lane, p.id); assert.equal(by.get(p.id).tier, p.tier, p.id); }
});

test('v1.4.0 default price round never mixes Stocking with Showcase; Showcase and Mixed are opt-in; an exhausted lane says how to continue', () => {
  const s = E.createInitialState(); E.shufflePrice(s, D, seeded(5));
  assert.equal(s.settings.priceLane, 'stocking');
  const seen = []; for (let i = 0; i < 40; i++) seen.push(E.priceNext(s, D));
  assert.ok(seen.every(p => p.price < 100), 'only stocking-sized items by default');
  E.setPriceLane(s, 'showcase'); assert.ok(E.priceNext(s, D).price >= 100);
  E.setPriceLane(s, 'mixed'); assert.equal(s.settings.priceLane, 'mixed');
  assert.throws(() => E.setPriceLane(s, 'bogus'), /Stocking, Showcase or Mixed/);
  const s2 = E.createInitialState(); E.shufflePrice(s2, D, seeded(6));
  const total = D.PRICE.filter(p => p.lane === 'stocking').length;
  for (let i = 0; i < total; i++) E.priceNext(s2, D);
  assert.throws(() => E.priceNext(s2, D), /Stocking lane — switch lanes/);
  E.setPriceLane(s2, 'showcase'); assert.equal(E.priceNext(s2, D).lane, 'showcase');
  // through the store: the default first item is a stocking item
  const st = E.createStore({ decks: D }); st.dispatch('setPhase', 'price'); assert.equal(st.dispatch('priceNext').lane, 'stocking');
});

test('v1.4.0 Family mix leans easy + Traditions/Pop Culture; Trivia night is harder; both keep all 300 in the deck', () => {
  let famEasy = 0, nightEasy = 0, famTP = 0, nightTP = 0, famHard = 0, nightHard = 0;
  for (let k = 0; k < 20; k++) {
    for (const mode of ['family', 'night']) {
      const s = E.createInitialState(); s.settings.triviaMix = mode; s.settings.skipLastYear = false;
      const order = E.shuffleTrivia(s, D, seeded(100 + k)); assert.equal(order.length, 300); assert.equal(new Set(order).size, 300);
      const first = order.slice(0, 40).map(id => D.TRIVIA.find(q => q.id === id));
      const easy = first.filter(q => q.difficulty === 'easy').length, hard = first.filter(q => q.difficulty === 'hard').length, tp = first.filter(q => /Traditions|Pop Culture/.test(q.topic)).length;
      if (mode === 'family') { famEasy += easy; famHard += hard; famTP += tp; } else { nightEasy += easy; nightHard += hard; nightTP += tp; }
    }
  }
  assert.ok(famEasy > nightEasy * 1.5, 'family easy ' + famEasy + ' vs night ' + nightEasy);
  assert.ok(famHard < nightHard * 0.6, 'family hard ' + famHard + ' vs night ' + nightHard);
  assert.ok(famTP > nightTP, 'family leans Traditions/Pop Culture');
  const st = E.createStore({ decks: D }); const m = st.dispatch('setTriviaMix', 'night'); assert.equal(m, 'night'); assert.equal(st.getState().settings.triviaMix, 'night');
  assert.throws(() => st.dispatch('setTriviaMix', 'x'), /Family mix or Trivia night/);
  assert.equal(E.createInitialState().settings.triviaMix, 'family', 'Family mix is the default');
});

test('v1.4.0 last-year memory: seen ids go to the back, custom items stay in front of the pool, Forget/Allow-repeats override, resetGame keeps it', () => {
  const st = E.createStore({ decks: D }); st.dispatch('loadSample');
  const seenT = D.TRIVIA.slice(0, 60).map(q => q.id), seenP = D.PRICE.slice(0, 50).map(p => p.id);
  st.dispatch('addCustomTrivia', { q: 'Where did Grandpa propose?', a: 'The ice rink' });
  const pr = st.dispatch('setPrior', { trivia: seenT.concat(['zzz', 'x9']), price: seenP, year: 2025 });
  assert.equal(pr.trivia.length, 60, 'unknown + custom ids are dropped'); assert.equal(pr.price.length, 50); assert.equal(pr.year, 2025);
  let order = st.dispatch('shuffleTrivia'); const cut = order.length - 60;
  assert.deepEqual(new Set(order.slice(cut)), new Set(seenT), 'last 60 are exactly last year\'s');
  assert.ok(order.indexOf(st.getState().trivia.custom[0].id) < cut, 'custom question stays in the live pool');
  const po = st.dispatch('shufflePrice'); assert.deepEqual(new Set(po.slice(po.length - 50)), new Set(seenP));
  // first dealt trivia question is never a repeat while unseen ones remain
  st.dispatch('setPhase', 'trivia'); st.dispatch('setEraFilter', 'all');
  for (let i = 0; i < 6; i++) { const q = st.dispatch('triviaForward'); assert.ok(!seenT.includes(q.id), q.id + ' was seen last year'); }
  // resetGame keeps the prior list and custom items
  st.dispatch('resetGame'); const s = st.getState(); assert.equal(s.prior.trivia.length, 60); assert.equal(s.trivia.custom.length, 1);
  assert.deepEqual(new Set(s.trivia.order.slice(s.trivia.order.length - 60)), new Set(seenT));
  // allow repeats
  st.dispatch('setSkipLastYear', false); assert.equal(st.getState().settings.skipLastYear, false);
  st.dispatch('shuffleTrivia'); const o2 = st.getState().trivia.order; assert.notDeepEqual(new Set(o2.slice(o2.length - 60)), new Set(seenT));
  // forget
  st.dispatch('setSkipLastYear', true); const n = st.dispatch('forgetPrior'); assert.equal(n, 110); assert.equal(st.getState().prior.trivia.length, 0);
  assert.deepEqual(E.usedSummary(st.getState(), D).trivia.length >= 0, true);
});

test('v1.4.0 usedSummary lists only catalog ids that were dealt', () => {
  const st = E.createStore({ decks: D }); st.dispatch('setPhase', 'trivia'); st.dispatch('addCustomTrivia', { q: 'Q?', a: 'A' });
  for (let i = 0; i < 3; i++) st.dispatch('triviaForward');
  st.dispatch('triviaSelect', st.getState().trivia.custom[0].id);
  const u = E.usedSummary(st.getState(), D); assert.equal(u.trivia.length, 3); assert.ok(u.trivia.every(id => /^[cmh]\d+$/.test(id))); assert.deepEqual(u.price, []);
});

test('v1.4.0 custom Price items: name + year + price + fun fact; validated, dealt, scored, and kept through shuffle / round reset / new game', () => {
  const st = E.createStore({ decks: D }); st.dispatch('loadSample');
  assert.throws(() => st.dispatch('addCustomPrice', { name: '', year: 1974, price: 4 }), /name/);
  assert.throws(() => st.dispatch('addCustomPrice', { name: 'Bike', year: 3, price: 4 }), /year/);
  assert.throws(() => st.dispatch('addCustomPrice', { name: 'Bike', year: 1974, price: '' }), /price/);
  assert.throws(() => st.dispatch('addCustomPrice', { name: 'Bike', year: 1974, price: -2 }), /price/);
  const it = st.dispatch('addCustomPrice', { name: "Dad's first bike", year: 1974, price: '$49.95', fun: 'Red with a banana seat' });
  assert.equal(it.price, 49.95); assert.equal(it.decade, '1970s'); assert.equal(it.lane, 'stocking'); assert.equal(it.desc, 'Red with a banana seat'); assert.equal(it.source, 'Family lore (custom item)');
  const big = st.dispatch('addCustomPrice', { name: 'Grandpa Ford', year: 1965, price: 2400 }); assert.equal(big.lane, 'showcase'); assert.equal(big.tier, 'grand');
  assert.equal(E.priceFind(D, it.id, st.getState()).name, "Dad's first bike"); assert.equal(E.priceFind(D, it.id), null, 'catalog lookup alone does not see it');
  st.dispatch('setPhase', 'price'); st.dispatch('shufflePrice'); assert.equal(st.getState().price.custom.length, 2);
  st.dispatch('priceSelect', it.id); st.dispatch('priceSetGuess', st.getState().teams[0].id, 40); st.dispatch('priceSetGuess', st.getState().teams[1].id, 60);
  const r = st.dispatch('priceReveal'); assert.deepEqual(r.winners, [st.getState().teams[0].id]); assert.deepEqual(r.bust, [st.getState().teams[1].id]);
  st.dispatch('resetRound'); assert.equal(st.getState().price.custom.length, 2);
  st.dispatch('resetGame'); assert.equal(st.getState().price.custom.length, 2);
  st.dispatch('setPriceLane', 'mixed'); const view = E.priceDeck(st.getState(), D); assert.equal(view.length, 302);
  assert.equal(E.migrateState({ price: {} }).price.custom.length, 0);
});

/* ===================== v1.4.0 part 2B: Pause for Pie, steal chain, late arrivals, sit-outs, safe removal ===================== */
function mid(phase) { const st = E.createStore({ decks: D }); st.dispatch('loadSample'); st.dispatch('setPhase', phase); return st; }
const chipsB = s => s.players.reduce((a, p) => a + p.chips, 0) + s.bank + (s.lcr.pot || 0);

test('v1.4.0 Pause for Pie: pauses the timer, never changes the phase/round, hides nothing new, and Resume restores the exact timer', () => {
  let t = 1000000; const st = E.createStore({ decks: D, now: () => t }); st.dispatch('loadSample'); st.dispatch('setPhase', 'trivia'); st.dispatch('triviaForward'); st.dispatch('triviaShowQuestion');
  st.dispatch('timerSet', 60, 'Trivia'); st.dispatch('timerStart'); t += 20000;
  const before = st.getState(), cur = before.trivia.currentId, stage = before.trivia.stage, undoN = st.canUndo();
  const back = st.dispatch('pieStart', 10); assert.ok(/\d/.test(back));
  let s = st.getState(); assert.equal(s.pie.on, true); assert.equal(s.timer.running, false); assert.equal(Math.round(s.timer.remaining / 1000), 40);
  assert.equal(s.phase, 'trivia'); assert.equal(s.trivia.currentId, cur); assert.equal(s.trivia.stage, stage);
  const v = st.publicView(); assert.equal(v.pie.on, true); assert.equal(v.pie.backAt, s.pie.backAt);
  assert.equal(v.trivia && v.trivia.answer, undefined, 'no answer leaks while the question is hidden');
  assert.equal(E.musicPlayable(s), true, 'music plays during the break');
  t += 5 * 60000; assert.throws(() => st.dispatch('timerStart'), /Pause for Pie is on/);
  assert.equal(st.dispatch('pieSetBack', '8:45 PM'), '8:45 PM'); assert.equal(st.getState().pie.backAt, '8:45 PM');
  assert.throws(() => st.dispatch('pieSetBack', '  '), /time/); assert.throws(() => st.dispatch('pieStart'), /already on/);
  const nudged = st.dispatch('pieNudge', 5); assert.ok(nudged);
  st.dispatch('pieEnd'); s = st.getState();
  assert.equal(s.pie.on, false); assert.equal(s.timer.running, true); assert.equal(Math.round(E.timerRemaining(s.timer, t) / 1000), 40, 'exactly where it stopped');
  assert.equal(s.trivia.currentId, cur); assert.equal(s.phase, 'trivia'); assert.equal(st.canUndo(), undoN, 'pie actions are not undo steps');
  assert.throws(() => st.dispatch('pieEnd'), /Not on a pie break/);
  // a paused timer stays paused after the break
  st.dispatch('timerPause'); st.dispatch('pieStart'); st.dispatch('pieEnd'); assert.equal(st.getState().timer.running, false);
  assert.equal(E.migrateState({ settings: {} }).pie.on, false);
});

test('v1.4.0 gift steal-chain: auction owner → thief → … is kept on both swapped gifts, shown in the recap award, reset by new game and by removal', () => {
  const st = mid('auction'); const s0 = st.getState(); const [a, b, c] = s0.players;
  ['Gift A', 'Gift B', 'Gift C'].forEach((n, i) => { st.dispatch('auctionSelect', s0.gifts[i].id); st.dispatch('auctionSetLeader', s0.players[i].id); st.dispatch('auctionBid', 1); st.dispatch('auctionSell', { contents: n }); });
  let s = st.getState(); assert.deepEqual(E.chainNames(s.gifts[0]), [a.name]);
  st.dispatch('setPhase', 'swap'); st.dispatch('swapStart', 'seat');
  s = st.getState(); const order = s.swap.order; assert.equal(order[0], a.id);
  st.dispatch('swapAction', 'steal', b.id); s = st.getState();            // A steals B's gift #2 (A gives #1 to B)
  assert.deepEqual(E.chainNames(s.gifts[1]), [b.name, a.name]); assert.deepEqual(E.chainNames(s.gifts[0]), [a.name, b.name]);
  const pv = st.publicView(); assert.deepEqual(pv.gifts[1].chain, [b.name, a.name]);
  st.dispatch('swapAction', 'pass'); st.dispatch('swapAction', 'steal', a.id);         // B(owner of #1?) etc — chain keeps growing
  s = st.getState(); assert.ok(s.gifts.some(g => E.chainNames(g).length >= 3) || s.gifts.some(g => E.chainNames(g).length === 2));
  const sup = E.superlatives(s, D).find(x => x.key === 'stolen'); assert.ok(sup && /→/.test(sup.detail) && sup.chain.length >= 2, JSON.stringify(sup));
  st.dispatch('resetGame'); assert.deepEqual(st.getState().gifts.map(g => g.chain), st.getState().gifts.map(() => []));
});

test('v1.4.0 late arrival on dice: sits in with N chips in front, chip totals stay conserved, roll order still finishes', () => {
  const st = mid('lcr'); let s = st.getState(); const before = chipsB(s), startTotal = s.lcr.startTotal, n0 = s.players.length;
  const p = st.dispatch('joinMidGame', { name: 'Cousin Lou', chips: 5, mode: 'sit', front: 2, teamId: s.teams[0].id, gen: 'adult' });
  s = st.getState(); assert.equal(s.players.length, n0 + 1); assert.equal(s.players[n0].id, p.id, 'seated at the end of the circle');
  assert.equal(s.lcr.inPlay[p.id], 2); assert.equal(chipsB(s), before + 5); assert.equal(s.joinedChips, 5); assert.equal(s.lcr.startTotal, startTotal + 5);
  assert.ok(s.teams[0].memberIds.includes(p.id)); assert.equal(p.sitOut, undefined);
  for (let i = 0; i < 400 && !st.getState().lcr.done; i++) st.dispatch('lcrRollStep');
  assert.equal(st.getState().lcr.done, true); assert.ok(st.getState().lcr.rolled.includes(p.id));
  assert.throws(() => st.dispatch('joinMidGame', { name: 'Too Late', mode: 'sit' }), /Dice is finished/);
  assert.ok(st.dispatch('joinMidGame', { name: 'Too Late', mode: 'watch' }).sitOut);
  assert.throws(() => E.joinMidGame(E.createInitialState(), { name: 'x' }), /not started/);
  assert.throws(() => st.dispatch('joinMidGame', { name: '' }), /name/); assert.throws(() => st.dispatch('joinMidGame', { name: 'A', chips: 99 }), /0–60/);
});

test('v1.4.0 late arrival who watches until the next level: skipped on dice, seated automatically at the next level; leftover gift can be offered', () => {
  const st = mid('lcr'); const s0 = st.getState();
  const w = st.dispatch('joinMidGame', { name: 'Aunt Jo', chips: 5, mode: 'watch' });
  let s = st.getState(); assert.equal(s.lcr.inPlay[w.id], 0); assert.equal(st.publicView().players.find(x => x.id === w.id).sitOut, 'level');
  for (let i = 0; i < 400 && !st.getState().lcr.done; i++) st.dispatch('lcrRollStep');
  assert.ok(!st.getState().lcr.rolled.includes(w.id), 'watcher never rolled');
  st.dispatch('setPhase', 'trivia'); assert.equal(E.player(st.getState(), w.id).sitOut, undefined, 'seated at the next level');
  // leftover gift offer
  const st2 = mid('auction'); const gs = st2.getState().gifts; const before = chipsB(st2.getState());
  const q = st2.dispatch('joinMidGame', { name: 'Late Larry', chips: 3, mode: 'sit', giftId: gs[11].id });
  const s2 = st2.getState(); assert.equal(E.giftOf(s2, q.id).id, gs[11].id); assert.equal(E.giftOf(s2, q.id).leftover, true);
  assert.deepEqual(E.chainNames(E.giftOf(s2, q.id)), ['Late Larry']); assert.equal(chipsB(s2), before + 3);
  assert.throws(() => st2.dispatch('joinMidGame', { name: 'Z', giftId: gs[11].id }), /not available/);
  assert.equal(st2.dispatch('seatNow', q.id), false); st2.dispatch('joinMidGame', { name: 'Watcher', mode: 'watch' });
  const wid = st2.getState().players.slice(-1)[0].id; assert.equal(st2.dispatch('seatNow', wid), true); assert.equal(E.player(st2.getState(), wid).sitOut, undefined);
});

test('v1.4.0 sit out this turn: dice keep chips in front + seat; steal rounds keep gift + seat; no chips move', () => {
  const st = mid('lcr'); let s = st.getState(); const r0 = s.lcr.rollerId, chips0 = s.players.map(p => p.chips), front0 = s.lcr.inPlay[r0], pot0 = s.lcr.pot;
  const id = st.dispatch('sitOutTurn'); assert.equal(id, r0); s = st.getState();
  assert.notEqual(s.lcr.rollerId, r0); assert.deepEqual(s.players.map(p => p.chips), chips0); assert.equal(s.lcr.inPlay[r0], front0); assert.equal(s.lcr.pot, pot0);
  assert.ok(/sits out this turn/.test(s.log[0].msg)); assert.equal(s.stats.sitOuts[r0], 1); assert.equal(s.players.findIndex(p => p.id === r0), 0);
  // steal round
  const st2 = mid('auction'); const g = st2.getState();
  g.players.forEach((p, i) => { st2.dispatch('auctionSelect', g.gifts[i].id); st2.dispatch('auctionSetLeader', p.id); st2.dispatch('auctionBid', 1); st2.dispatch('auctionSell', { contents: 'G' + i }); });
  st2.dispatch('setPhase', 'swap'); st2.dispatch('swapStart', 'seat'); const a = st2.getState(), act = a.swap.order[0], gift0 = E.giftOf(a, act).id, c0 = E.player(a, act).chips;
  st2.dispatch('sitOutTurn'); const b = st2.getState();
  assert.equal(b.swap.idx, 1); assert.equal(E.giftOf(b, act).id, gift0); assert.equal(E.player(b, act).chips, c0); assert.ok(/sits out this turn/.test(b.log[0].msg));
  assert.throws(() => mid('trivia').dispatch('sitOutTurn'), /Holiday Dice and the steal rounds/);
});

test('v1.4.0 removing a gift holder needs confirmation; confirmed removal returns the gift, banks the chips and heals every running turn order', () => {
  const st = mid('auction'); const g = st.getState();
  g.players.forEach((p, i) => { st.dispatch('auctionSelect', g.gifts[i].id); st.dispatch('auctionSetLeader', p.id); st.dispatch('auctionBid', 1); st.dispatch('auctionSell', { contents: 'G' + i }); });
  st.dispatch('setPhase', 'swap'); st.dispatch('swapStart', 'seat'); let s = st.getState();
  const victim = s.swap.order[2], info = E.removeInfo(s, victim); assert.equal(info.started, true); assert.ok(info.giftNum);
  const total = chipsB(s);
  let err; try { st.dispatch('removePlayer', victim); } catch (e) { err = e; }
  assert.ok(err && err.needsConfirm && /is holding Gift #/.test(err.message), 'warning before removing a gift holder');
  assert.equal(st.getState().players.length, 12, 'nothing changed by the warning');
  st.dispatch('removePlayer', victim, { confirmed: true }); s = st.getState();
  assert.equal(s.players.length, 11); assert.equal(chipsB(s), total, 'chips conserved (to the bank)');
  assert.ok(!s.swap.order.includes(victim)); assert.equal(s.swap.order.length, 11); assert.ok(s.gifts.find(x => x.num === info.giftNum).status === 'wrapped');
  assert.ok(E.player(s, E.swapActive(s)), 'active turn is a real player');
  for (let i = 0; i < 40 && st.getState().phase === 'swap'; i++) st.dispatch('swapAction', 'pass');
  assert.equal(st.getState().phase, 'lastcall');
  // removing the player whose dice turn it is moves the dice on
  const st2 = mid('lcr'); const r = st2.getState().lcr.rollerId; st2.dispatch('removePlayer', r); const s2 = st2.getState();
  assert.notEqual(s2.lcr.rollerId, r); assert.ok(E.player(s2, s2.lcr.rollerId)); assert.equal(s2.lcr.inPlay[r], undefined);
  // lobby removal stays one click (no gift, no warning)
  const st3 = E.createStore({ decks: D }); st3.dispatch('loadSample'); st3.dispatch('removePlayer', st3.getState().players[0].id); assert.equal(st3.getState().players.length, 11);
});

test('v1.4.0 C settings: accessibility, stings, dice tick and spare backup default sanely, toggle, and migrate from a v1.3.5 save', () => {
  const s = E.createInitialState();
  assert.equal(s.settings.highContrast, false); assert.equal(s.settings.hostBig, false); assert.equal(s.settings.stings, true); assert.equal(s.settings.diceTick, false); assert.equal(s.settings.spareBackup, true); assert.equal(s.settings.spareMinutes, 0);
  E.setHighContrast(s, 1); E.setHostBig(s, 1); E.setStings(s, 0); E.setDiceTick(s, 1); E.setSpareBackup(s, true, 5);
  assert.equal(s.settings.highContrast, true); assert.equal(s.settings.hostBig, true); assert.equal(s.settings.stings, false); assert.equal(s.settings.diceTick, true); assert.equal(s.settings.spareMinutes, 5);
  E.setSpareBackup(s, true, 999); assert.equal(s.settings.spareMinutes, 0);
  const old = E.createInitialState(); ['highContrast', 'hostBig', 'stings', 'diceTick', 'spareBackup', 'spareMinutes'].forEach((k) => delete old.settings[k]);
  const m = E.migrateState(JSON.parse(JSON.stringify(old))); assert.equal(m.settings.stings, true); assert.equal(m.settings.highContrast, false);
});
test('v1.4.0 C team icons are stable by seat order and exposed to the public view', () => {
  const s = E.createInitialState(); E.addPlayers(s, 'A,B,C,D,E,F'); E.autoTeams(s, 3);
  const v = E.publicView(s, D); assert.equal(v.teams.length, 3);
  v.teams.forEach((t, i) => assert.equal(t.icon, E.TEAM_ICONS[i])); assert.equal(new Set(v.teams.map((t) => t.icon)).size, 3);
  assert.equal(E.teamIcon(s, s.teams[1].id), E.TEAM_ICONS[1]);
});

test('v1.4.1 Most Stolen Gift lists every tied gift (and a single winner still shows its chain)', () => {
  const s = E.createInitialState(); E.addPlayers(s, 'Ann, Bo, Cy, Di'); E.addGift(s, 'socks', 'single'); E.addGift(s, 'mug', 'single'); E.addGift(s, 'tie', 'single');
  s.gifts[0].stolenCount = 3; s.gifts[1].stolenCount = 3; s.gifts[2].stolenCount = 1;
  s.gifts[0].chain = [s.players[0].id, s.players[1].id]; s.gifts[1].chain = [s.players[2].id, s.players[3].id];
  let m = E.superlatives(s, D).find((x) => x.key === 'stolen');
  assert.match(m.name, /Gift #1.*&.*Gift #2/); assert.ok(!/Gift #3/.test(m.name)); assert.match(m.detail, /each stolen 3×/); assert.equal(m.tied, 2); assert.equal(m.chains.length, 2);
  s.gifts[1].stolenCount = 2; m = E.superlatives(s, D).find((x) => x.key === 'stolen');
  assert.match(m.name, /^Gift #1/); assert.ok(!/&/.test(m.name)); assert.match(m.detail, /stolen 3×/); assert.ok(!m.tied);
  s.gifts.forEach((g) => { g.stolenCount = 0; }); assert.equal(E.superlatives(s, D).find((x) => x.key === 'stolen'), undefined);
  s.gifts.forEach((g, i) => { g.stolenCount = 2; }); m = E.superlatives(s, D).find((x) => x.key === 'stolen'); assert.match(m.name, /\+ ?\d+ more|&/); assert.equal(m.tied, 3);
});

test('v1.4.1 timer: hidden and cleared on Welcome / Lobby / Dice / transitions / Recap / the Trivia subject + wager screen; every question appearance resets it to full and auto-plays', () => {
  let t = 5_000_000; const st = E.createStore({ decks: D, now: () => t });
  st.dispatch('loadSample');
  const S = () => st.getState(), rem = () => Math.round(E.timerRemaining(S().timer, t) / 1000);
  const idle = (why) => { const tm = S().timer; assert.equal(tm.running, false, why + ': not running'); assert.equal(tm.armedFor, null, why + ': nothing armed'); assert.equal(tm.label, 'Ready', why); assert.equal(st.publicView().timerVisible, false, why + ': hidden on the TV'); };
  // no timer on Welcome / Lobby / Dice / Recap, even if someone presses Start
  for (const ph of ['welcome', 'lobby', 'lcr', 'recap']) { st.dispatch('setPhase', ph); st.dispatch('timerStart'); idle(ph); }
  // a transition card never shows or runs it
  st.dispatch('setPhase', 'lobby'); st.dispatch('scriptNext'); assert.ok(S().tv.overlay === 'transition'); idle('transition card');
  st.dispatch('scriptNext'); idle('Dice');
  // Trivia: subject / wager screen = no timer; question appears = full 45s, running
  st.dispatch('setPhase', 'trivia'); st.dispatch('scriptNext'); // dismisses the transition card if one is up
  if (!S().trivia.currentId) st.dispatch('scriptNext');
  assert.equal(E.triviaStage(S()), 'wager'); idle('Q1 subject / wager');
  st.dispatch('scriptNext'); // question text appears
  assert.equal(E.triviaStage(S()), 'question');
  assert.equal(S().timer.running, true, 'auto-plays'); assert.equal(rem(), 45, 'full duration'); assert.equal(st.publicView().timerVisible, true);
  t += 12000; assert.equal(rem(), 33);
  // Answer reveal pauses it (still visible)
  st.dispatch('scriptNext'); assert.equal(S().timer.running, false, 'paused on the reveal'); assert.equal(st.publicView().timerVisible, true);
  // Q1 → Q2 subject: hidden + stopped; Q2 question: reset to full and playing again
  st.dispatch('triviaForward'); assert.equal(E.triviaStage(S()), 'wager'); idle('Q2 subject / wager');
  t += 30000; st.dispatch('triviaShowQuestion'); st.dispatch('armStageTimer');
  assert.equal(S().timer.running, true); assert.equal(rem(), 45, 'Q2 starts from the full duration, not Q1\'s leftovers');
  // going back to the subject screen and showing the question again restarts it too
  t += 20000; st.dispatch('triviaHideQuestion'); idle('hide question'); st.dispatch('triviaShowQuestion'); st.dispatch('armStageTimer');
  assert.equal(rem(), 45); assert.equal(S().timer.running, true);
  // Price item appears → full 30s, running; the next item resets it
  st.dispatch('setPhase', 'price'); st.dispatch('priceNext'); st.dispatch('armStageTimer');
  assert.equal(S().timer.running, true); assert.equal(rem(), 30); t += 9000; assert.equal(rem(), 21);
  st.dispatch('priceReveal'); st.dispatch('priceForward'); st.dispatch('armStageTimer'); assert.equal(rem(), 30, 'next Price item starts over'); assert.equal(S().timer.running, true);
  // Two Truths prompt appears → full 30s, running
  st.dispatch('setPhase', 'truths'); st.dispatch('truthsStep', 1); st.dispatch('armStageTimer');
  assert.equal(S().timer.running, true); assert.equal(rem(), 30);
  // leaving for the Recap clears it again
  st.dispatch('setPhase', 'recap'); idle('Recap');
});

test('v1.4.1 timer visibility: Pause for Pie hides it on the TV but keeps the paused clock for Resume', () => {
  let t = 7_000_000; const st = E.createStore({ decks: D, now: () => t }); st.dispatch('loadSample');
  st.dispatch('setPhase', 'trivia'); st.dispatch('triviaNext'); st.dispatch('triviaShowQuestion'); st.dispatch('armStageTimer'); t += 10000;
  assert.equal(st.publicView().timerVisible, true);
  st.dispatch('pieStart', 10); assert.equal(st.publicView().timerVisible, false, 'no timer on the pie screen');
  assert.equal(Math.round(st.getState().timer.remaining / 1000), 35, 'the paused clock is kept');
  st.dispatch('pieEnd'); assert.equal(st.publicView().timerVisible, true); assert.equal(st.getState().timer.running, true);
});

test('v1.4.1 source-audit fixes: Yugo $3,990, Hayes $279, Hot Wheels + MicroTAC notes show the range, m22 quotes.net primary, h95 Arbuckle family farm; secondary sources kept', () => {
  const fs = require('fs'), path = require('path');
  const P = id => D.PRICE_DECK.find(x => x.id === id), T = id => D.TRIVIA_DECK.find(x => x.id === id);
  assert.equal(P('p290').price, 3990); assert.match(P('p290').note, /\$3,990/);
  assert.equal(P('p269').price, 279); assert.match(P('p269').url, /interfacemuseum\.com/);
  assert.equal(P('p13').price, 0.59); assert.match(P('p13').note, /59¢.*69–89¢|69–89¢/); assert.match(P('p13').note, /no official record/i);
  assert.equal(P('p299').price, 2495); assert.match(P('p299').note, /\$2,495.*\$3,495/);
  assert.equal(T('m22').url, 'https://www.quotes.net/mquote/1272793');
  assert.match(T('h95').a, /Arbuckle family farm/); assert.match(T('h95').a, /Grandma's farm/);
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources_v1_4_0.json'), 'utf8')), by = new Map(man.items.map(x => [x.id, x]));
  assert.equal(by.get('p290').price, 3990); assert.equal(by.get('p269').price, 279); assert.equal(by.get('m22').primary_source_url, 'https://www.quotes.net/mquote/1272793');
  assert.ok(man.items.filter(x => (x.secondary_sources || []).length).length >= 410, "Jerry's secondary_sources are kept in the bundled manifest");
  assert.ok(by.get('h95').secondary_sources.some(x => /syfy\.com/.test(x.url)));
});

/* ---------------- v1.4.2 Trivia Only (Side Quest) ---------------- */
function questStore(t0 = 9_000_000) {
  let t = t0; const mem = memStorage(); const st = E.createStore({ storage: mem, decks: D, now: () => t });
  return { st, mem, adv: (ms) => { t += ms; }, now: () => t };
}
test('v1.4.2 Trivia Only: starts on its own state (no roster, teams, chips, wagers, scoring), and Exit puts the real game back untouched', () => {
  const { st, mem } = questStore();
  st.dispatch('loadSample'); st.dispatch('setPhase', 'trivia'); st.dispatch('triviaNext'); st.dispatch('addCustomTrivia', { q: 'Who hides the pickle?', a: 'Grandpa' });
  const real = JSON.parse(JSON.stringify(st.getState())); const undoN = st.undoDepth();
  const r = st.startQuest(); assert.ok(r.pool >= 300);
  let s = st.getState(); assert.equal(E.isQuest(s), true); assert.equal(s.phase, 'quest');
  assert.equal(s.players.length, 0); assert.equal(s.teams.length, 0); assert.equal(s.gifts.length, 0); assert.equal(s.trivia.used.length, 0);
  const v = st.publicView(); assert.equal(v.sideQuest, true); assert.equal(v.players.length, 0); assert.equal(v.teams.length, 0); assert.equal(v.quest.stage, 'ready');
  assert.equal(v.quest.q, undefined, 'no question text before Start');
  assert.ok(mem.getItem(E.QUEST_BACKUP_KEY), 'real game copied to its own key first');
  assert.equal(v.quest.hasCustom, true, 'family questions are carried in (read-only copy)');
  assert.throws(() => st.dispatch('setPhase', 'lobby'), /Trivia Only is running/);
  assert.throws(() => st.reset(), /Exit Trivia Only first/); assert.throws(() => st.startRehearsal(), /Exit Trivia Only first/); assert.throws(() => st.startQuest(), /already running/);
  assert.throws(() => st.importJSON(st.exportJSON()), /Exit Trivia Only first/);
  for (let i = 0; i < 5; i++) st.dispatch('scriptNext');
  const x = st.exitQuest(); assert.equal(x.restored, true); assert.equal(x.asked, 3);
  s = st.getState(); assert.equal(s.quest, null);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify(E.migrateState(JSON.parse(JSON.stringify(real))))), 'the real game is 100% intact: roster, gifts, chips, round, used questions, last-year memory');
  assert.equal(st.undoDepth(), undoN, 'undo history restored'); assert.equal(mem.getItem(E.QUEST_BACKUP_KEY), null, 'backup key cleaned up');
});

test('v1.4.2 Trivia Only: every question appearance resets the timer to full and auto-plays, the reveal pauses it, nothing repeats, answers never leak early', () => {
  const { st, adv, now } = questStore(); st.startQuest();
  const S = () => st.getState(), rem = () => Math.round(E.timerRemaining(S().timer, now()) / 1000);
  assert.equal(st.publicView().timerVisible, false, 'no timer on the start screen'); assert.equal(S().timer.running, false);
  assert.equal(st.publicView().script.next, 'Start Trivia →');
  const ids = [];
  for (let i = 0; i < 12; i++) {
    st.dispatch('scriptNext'); let v = st.publicView(); assert.equal(v.quest.stage, 'question'); ids.push(v.quest.q.id);
    assert.equal(v.quest.q.a, undefined, 'no answer before Reveal'); assert.equal(v.quest.q.fact, undefined);
    assert.equal(v.timerVisible, true); assert.equal(S().timer.running, true); assert.equal(rem(), 45, 'full 45s on every question');
    assert.equal(v.script.next, 'Reveal Answer →');
    adv(10000); assert.equal(rem(), 35);
    st.dispatch('scriptNext'); v = st.publicView(); assert.equal(v.quest.stage, 'answer'); assert.ok(v.quest.q.a, 'answer shown on Reveal');
    assert.equal(S().timer.running, false, 'paused on the reveal'); assert.equal(v.timerVisible, true); assert.equal(v.script.next, 'Next Question →');
    adv(5000);
  }
  assert.equal(new Set(ids).size, 12, 'no repeats'); assert.equal(st.publicView().quest.asked, 12);
  const v = st.publicView(); assert.equal(v.quest.left, v.quest.poolSize - 12);
  // Back from the answer returns to the question, Prev replays the one before (timer re-arms to full)
  st.dispatch('questPrev'); assert.equal(st.publicView().quest.stage, 'question');
  st.dispatch('questPrev'); assert.equal(st.publicView().quest.q.id, ids[10]); assert.equal(rem(), 45); assert.equal(S().timer.running, true);
  st.dispatch('scriptNext'); st.dispatch('scriptNext'); assert.equal(st.publicView().quest.q.id, ids[11], 'replays history in order');
  st.dispatch('questSkip'); assert.ok(!ids.includes(st.publicView().quest.q.id)); assert.equal(rem(), 45); assert.equal(st.publicView().quest.skipped, 1);
  // timer off: never shown or run
  st.dispatch('questSetFilter', { timerOn: false }); st.dispatch('scriptNext'); st.dispatch('scriptNext'); assert.equal(st.publicView().timerVisible, false); assert.equal(S().timer.running, false);
  // Shuffle starts over from the start screen
  st.dispatch('questShuffle'); const w = st.publicView(); assert.equal(w.quest.stage, 'ready'); assert.equal(w.quest.asked, 0); assert.equal(w.timerVisible, false);
});

test('v1.4.2 Trivia Only: filters by difficulty, era and topic; family questions stay in; empty mixes are refused; a used-up pool offers Play Again', () => {
  const { st } = questStore(); st.dispatch('addCustomTrivia', { q: 'Who hides the pickle?', a: 'Grandpa' }); st.startQuest();
  st.dispatch('questSetFilter', { difficulty: 'easy', era: 'classics' });
  let v = st.publicView(); const classicsEasy = D.TRIVIA.filter(q => q.era === 'classics' && q.difficulty === 'easy').length;
  assert.equal(v.quest.poolSize, classicsEasy, 'family questions are not "classics", so only the 24 easy classics');
  const seen = []; for (let i = 0; i < classicsEasy; i++) { st.dispatch('scriptNext'); seen.push(st.publicView().quest.q); if (i < classicsEasy - 1) st.dispatch('scriptNext'); }
  assert.ok(seen.every(q => q.era === 'classics' && q.difficulty === 'easy')); assert.equal(new Set(seen.map(q => q.id)).size, classicsEasy);
  st.dispatch('scriptNext'); assert.equal(st.publicView().script.next, 'Play Again (Shuffle) →');
  st.dispatch('scriptNext'); assert.equal(st.publicView().quest.asked, 1, 'Play Again reshuffles and deals a fresh first question');
  st.dispatch('questSetFilter', { difficulty: 'hard', era: 'all' }); st.dispatch('questShuffle');
  assert.ok(st.publicView().quest.poolSize >= D.TRIVIA.filter(q => q.difficulty === 'hard').length);
  st.dispatch('questSetFilter', { era: 'custom', difficulty: 'all' }); assert.equal(st.publicView().quest.poolSize, 1);
  const topic = D.TRIVIA.find(q => q.era === 'movies').topic; st.dispatch('questSetFilter', { era: 'all', topic });
  assert.ok(st.publicView().quest.poolSize > 0 && st.publicView().quest.poolSize < 300);
  assert.throws(() => st.dispatch('questSetFilter', { topic: 'Nonexistent Topic' }), /No questions match/);
  assert.throws(() => st.dispatch('questSetFilter', { difficulty: 'impossible' }), /Difficulty/);
  assert.ok(E.HOST_SCRIPT.some(b => b.key === 'quest'));
});

test('v1.4.2 Trivia Only: never touches last-year memory, survives a reload, and a missing backup still exits safely', () => {
  const { st, mem } = questStore(); st.dispatch('loadSample');
  st.startQuest(); for (let i = 0; i < 6; i++) st.dispatch('scriptNext');
  const st2 = E.createStore({ storage: mem, decks: D }); assert.equal(E.isQuest(st2.getState()), true, 'a reload resumes the side quest');
  assert.equal(st2.getState().prior.trivia.length, 0); assert.equal(st2.questBackupInfo().players, 12);
  const r = st2.exitQuest(); assert.equal(r.players, 12); assert.equal(st2.getState().prior.trivia.length, 0);
  const lone = E.createStore({ decks: D }); lone.startQuest(); lone.exitQuest(); assert.equal(E.isQuest(lone.getState()), false);
});

test('v1.4.2 Trivia Only: changing a filter replaces an on-screen question that no longer fits, with a fresh timer; Shuffle starts a new shuffled round', () => {
  const { st, now, adv } = questStore(); st.startQuest();
  st.dispatch('questNext'); // first question up
  const S = () => st.getState();
  st.dispatch('questSetFilter', { difficulty: 'hard' });
  let cur = E.questCurrent(S(), D); assert.equal(cur.difficulty, 'hard', 'the card on screen now fits the Hard filter');
  adv(20000); st.dispatch('questSetFilter', { era: 'movies' });
  cur = E.questCurrent(S(), D); assert.equal(cur.era, 'movies'); assert.equal(cur.difficulty, 'hard'); assert.equal(Math.round(E.timerRemaining(S().timer, now()) / 1000), 45, 'a re-dealt question starts from full time');
  const asked = S().quest.seen.length; st.dispatch('questSetFilter', { timerOn: false }); assert.equal(S().quest.seen.length, asked, 'a non-matching-filter tweak (timer) never re-deals');
  const ids = S().quest.seen.slice(); assert.equal(new Set(ids).size, ids.length);
  st.dispatch('questShuffle'); assert.equal(S().quest.stage, 'ready'); assert.equal(S().quest.seen.length, 0); assert.equal(S().quest.rounds, 2);
});
