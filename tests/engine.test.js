// Run: node --test tests/engine.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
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

test('Integrity: TRIVIA_DECK has exactly 150 unique, sourced questions, 50/50/50 by category', () => {
  const T = D.TRIVIA_DECK;
  assert.equal(T, D.TRIVIA, 'TRIVIA_DECK is the deck the app uses');
  assert.equal(T.length, 150);
  assert.equal(new Set(T.map(q => q.id)).size, 150, 'unique ids');
  assert.equal(new Set(T.map(q => norm(q.question))).size, 150, 'unique questions');
  const by = {}; for (const q of T) by[q.category] = (by[q.category] || 0) + 1;
  assert.deepEqual(by, { classics: 50, movies: 50, modern: 50 });
  for (const q of T) {
    assert.ok(Object.keys(D.ERAS).includes(q.category), q.id + ' category');
    for (const f of ['question', 'answer', 'source']) assert.ok(typeof q[f] === 'string' && q[f].trim().length > 0, q.id + ' ' + f);
    assert.ok(HTTPS(q.sourceUrl), q.id + ' sourceUrl must be https: ' + q.sourceUrl);
    assert.equal(q.question, q.q); assert.equal(q.answer, q.a); assert.equal(q.sourceUrl, q.url);
  }
});

test('Integrity: PRICE_DECK has exactly 150 unique 1950–1989 items with real prices and sources', () => {
  const P = D.PRICE_DECK;
  assert.equal(P, D.PRICE, 'PRICE_DECK is the deck the app uses');
  assert.equal(P.length, 150);
  assert.equal(new Set(P.map(p => p.id)).size, 150, 'unique ids');
  assert.equal(new Set(P.map(p => norm(p.name))).size, 150, 'unique item names');
  const by = {}; for (const p of P) by[p.decade] = (by[p.decade] || 0) + 1;
  for (const d of ['1950s', '1960s', '1970s', '1980s']) assert.ok(by[d] >= 35 && by[d] <= 40, d + ' has ' + by[d]);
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
test('v1.1.1 round lengths: defaults (v1.1.4: 6 trivia / 6 price) and clamping 1..150 (0 = no limit)', () => {
  const s = E.createInitialState();
  assert.equal(s.settings.triviaTotal, 6); assert.equal(s.settings.priceTotal, 6);
  assert.equal(E.DEFAULT_TRIVIA_TOTAL, 6); assert.equal(E.DEFAULT_PRICE_TOTAL, 6); assert.equal(E.ROUND_MAX, 150);
  assert.equal(E.clampTotal(12), 12); assert.equal(E.clampTotal('15'), 15); assert.equal(E.clampTotal(' 7 '), 7);
  assert.equal(E.clampTotal(999), 150); assert.equal(E.clampTotal(151), 150); assert.equal(E.clampTotal(-4), 1); assert.equal(E.clampTotal(2.6), 3);
  assert.equal(E.clampTotal(0), 0); assert.equal(E.clampTotal('Unlimited'), 0); assert.equal(E.clampTotal('All (150)'), 150);
  assert.throws(() => E.clampTotal('lots'), /1 to 150/); assert.throws(() => E.clampTotal(''), /1 to 150/);
  const st = E.createStore({ decks: D });
  assert.equal(st.dispatch('setTriviaTotal', 5), 5); assert.equal(st.dispatch('setPriceTotal', '300'), 150);
  assert.equal(st.getState().settings.triviaTotal, 5); assert.equal(st.getState().settings.priceTotal, 150);
  assert.throws(() => st.dispatch('setPriceTotal', 'abc'), /1 to 150/); assert.equal(st.getState().settings.priceTotal, 150, 'bad input leaves the setting alone');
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
  assert.equal(st.getState().settings.triviaTotal, 6); assert.equal(st.getState().settings.priceTotal, 150);
  const back = JSON.parse(st.exportJSON()).state; assert.equal(back.settings.priceTotal, 150, 'round lengths travel in the JSON backup');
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
  st.dispatch('loadSample');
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
  st.dispatch('triviaForward'); assert.equal(up(), false, 'Next Question clears it');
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
  assert.equal(st.dispatch('priceForward').id, porder[0]);
  st.dispatch('shufflePrice'); const po2 = st.getState().price.order;
  const first60s = po2.find(id => D.PRICE.find(p => p.id === id).decade === '1960s');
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
