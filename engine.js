/* The Seated Holiday Heist — game engine (pure logic, no DOM).
 * Runs in the browser (window.HeistEngine) and in Node (module.exports) for unit tests.
 * Every mutating action takes a draft state `s` and mutates it; the Store clones,
 * applies, persists, and keeps a full-state undo stack.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'holiday_heist_v1';
  var ROUND_MAX = 150, DEFAULT_TRIVIA_TOTAL = 10, DEFAULT_PRICE_TOTAL = 8; // v1.1.1 round lengths
  var TV_KEY = 'holiday_heist_v1_tv';
  var UNDO_KEY = 'holiday_heist_v1_undo';
  var START_CHIPS = 5;
  var STEAL_COST = 3, SHIELD_COST = 5, LAST_CALL_MIN = 6;
  var WAGER_MIN = 1, WAGER_MAX = 5;
  var LCR_ROUNDS = 3, LCR_IN_FRONT = 3, LCR_ROLLS = 3; // v1.1.3: each player rolls 3 times, then passes the dice
  var PHASES = ['welcome', 'lobby', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall', 'recap'];
  var TEAM_PRESETS = [
    { name: 'Team Tinsel', color: '#e0b25c' },
    { name: 'Team Nutcracker', color: '#d2404f' },
    { name: 'Team Mistletoe', color: '#4fb07a' },
    { name: 'Team Snowglobe', color: '#8fd3f4' },
    { name: 'Team Gingerbread', color: '#c98a4b' },
    { name: 'Team Sugarplum', color: '#b78bdc' },
    { name: 'Team Peppermint', color: '#f27c8d' },
    { name: 'Team Evergreen', color: '#2f9e6f' }
  ];
  var RULE_CARDS = ['overview', 'lcr', 'trivia', 'price', 'truths', 'auction', 'swap'];

  function HeistError(msg) { var e = new Error(msg); e.name = 'HeistError'; e.heist = true; return e; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function int(n) { n = Math.round(Number(n)); return isFinite(n) ? n : 0; }

  function createInitialState() {
    return {
      v: 1,
      phase: 'welcome',
      seq: 1,
      players: [],
      teams: [],
      gifts: [],
      bank: 0,
      settings: { payoutMode: 'split', muted: false, snow: true, scenes: true, showLedgerOnTv: false, triviaTotal: DEFAULT_TRIVIA_TOTAL, priceTotal: DEFAULT_PRICE_TOTAL },
      tv: { overlay: null, ruleCard: 'overview' },
      lcr: { round: 1, pot: 0, rollerId: null, inPlay: {}, winners: [], lastRoll: null, done: false, rollInTurn: 1, circleDone: false },
      l2: { wagers: {}, results: {}, payoutMode: 'split' },
      trivia: { currentId: null, revealed: false, stage: 'wager', used: [], custom: [], eraFilter: 'all' },
      price: { currentId: null, revealed: false, used: [], guesses: {}, result: null, archive: {} },
      truths: { teamId: null, playerId: null, labels: ['', '', ''], prompt: null, showPrompt: false, lieIdx: null, revealed: false, outcome: null, done: [] },
      auction: { giftId: null, bid: 0, leaderId: null, lastSold: null },
      swap: { order: [], idx: 0, done: false, lastAction: null },
      lastcall: { queue: [], idx: 0, done: false },
      stats: { spent: {}, steals: {}, shields: {}, timesStolenFrom: {} },
      flash: null,
      log: [],
      timer: { duration: 45, remaining: 45000, running: false, endsAt: null, label: 'Ready', startedOnce: false, dismissed: false }
    };
  }

  function nextId(s, prefix) { return prefix + (s.seq++); }
  function log(s, msg, kind) {
    s.log.unshift({ t: Date.now(), msg: msg });
    if (s.log.length > 60) s.log.length = 60;
    s.flash = { id: s.seq++, text: msg, kind: kind || 'info' };
  }
  function player(s, id) {
    for (var i = 0; i < s.players.length; i++) if (s.players[i].id === id) return s.players[i];
    return null;
  }
  function mustPlayer(s, id) { var p = player(s, id); if (!p) throw HeistError('Unknown player'); return p; }
  function team(s, id) { for (var i = 0; i < s.teams.length; i++) if (s.teams[i].id === id) return s.teams[i]; return null; }
  function gift(s, id) { for (var i = 0; i < s.gifts.length; i++) if (s.gifts[i].id === id) return s.gifts[i]; return null; }
  function giftOf(s, pid) { for (var i = 0; i < s.gifts.length; i++) if (s.gifts[i].ownerId === pid) return s.gifts[i]; return null; }
  function seatIndex(s, pid) { for (var i = 0; i < s.players.length; i++) if (s.players[i].id === pid) return i; return -1; }
  function bump(map, k, n) { map[k] = (map[k] || 0) + n; }

  /* ---------------- Roster ---------------- */
  function addPlayer(s, name, opts) {
    name = String(name || '').trim();
    if (!name) throw HeistError('Player needs a name');
    opts = opts || {};
    var p = { id: nextId(s, 'p'), name: name.slice(0, 28), chips: opts.chips == null ? START_CHIPS : Math.max(0, int(opts.chips)), gen: opts.gen || '', teamId: null };
    s.players.push(p);
    return p;
  }
  function addPlayers(s, text) {
    var names = String(text || '').split(/[\n,]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    names.forEach(function (n) {
      var m = n.match(/^(.*?)\s*\((kid|teen|adult|parent|grand|grandparent|senior)\)$/i);
      addPlayer(s, m ? m[1] : n, { gen: m ? normGen(m[2]) : '' });
    });
    return names.length;
  }
  function normGen(g) { g = String(g || '').toLowerCase(); if (/kid|teen/.test(g)) return 'Kid'; if (/grand|senior/.test(g)) return 'Grand'; if (g) return 'Adult'; return ''; }
  function renamePlayer(s, id, name) { name = String(name || '').trim(); if (!name) throw HeistError('Name cannot be empty'); mustPlayer(s, id).name = name.slice(0, 28); }
  function setPlayerGen(s, id, gen) { mustPlayer(s, id).gen = normGen(gen); }
  function removePlayer(s, id) {
    var i = seatIndex(s, id); if (i < 0) throw HeistError('Unknown player');
    s.players.splice(i, 1);
    s.gifts.forEach(function (g) { if (g.ownerId === id) { g.ownerId = null; if (g.status === 'owned') g.status = 'wrapped'; } });
    s.teams.forEach(function (t) { t.memberIds = t.memberIds.filter(function (m) { return m !== id; }); });
    if (s.lcr.rollerId === id) s.lcr.rollerId = null;
  }
  function movePlayer(s, id, dir) {
    var i = seatIndex(s, id), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= s.players.length) return;
    var t = s.players[i]; s.players[i] = s.players[j]; s.players[j] = t;
  }
  function setChips(s, id, n) { mustPlayer(s, id).chips = Math.max(0, int(n)); }
  function adjustChips(s, id, delta) {
    var p = mustPlayer(s, id); p.chips = Math.max(0, p.chips + int(delta));
    if (s.phase === 'lcr' && s.lcr.inPlay[id] != null) s.lcr.inPlay[id] = Math.min(s.lcr.inPlay[id], p.chips);
    return p.chips;
  }
  function resetAllChips(s, n) { s.players.forEach(function (p) { p.chips = n == null ? START_CHIPS : int(n); }); }

  var SAMPLE = [
    ['Grandma Rose', 'Grand'], ['Grandpa Joe', 'Grand'], ['Aunt Linda', 'Adult'], ['Uncle Mike', 'Adult'],
    ['Mom', 'Adult'], ['Dad', 'Adult'], ['Cousin Sarah', 'Adult'], ['Cousin Dave', 'Adult'],
    ['Emma', 'Kid'], ['Jake', 'Kid'], ['Lily', 'Kid'], ['Noah', 'Kid']
  ];
  var SAMPLE_GIFTS = [
    ['Cozy • Caffeinated • Ceramic', 'single'], ['Glows • In • Dark', 'bundle'], ['Smells • Like • Pine', 'single'],
    ['Pocket • Sized • Fun', 'bundle'], ['Warm • Fuzzy • Feet', 'single'], ['Sweet • Salty • Crunchy', 'bundle'],
    ['Plays • Your • Tunes', 'single'], ['Game • Night • Hero', 'single'], ['Chef\'s • Secret • Weapon', 'bundle'],
    ['Tiny • Mighty • Gadget', 'single'], ['Read • By • Fire', 'single'], ['Sparkly • Not • Jewelry', 'bundle']
  ];
  function loadSample(s) {
    s.players = []; s.teams = []; s.gifts = [];
    SAMPLE.forEach(function (x) { addPlayer(s, x[0], { gen: x[1] }); });
    SAMPLE_GIFTS.forEach(function (g) { addGift(s, g[0], g[1]); });
    autoTeams(s, 4);
    log(s, 'Sample 12-player family loaded');
  }

  /* ---------------- Teams ---------------- */
  function autoTeams(s, n) {
    n = Math.max(2, Math.min(8, int(n) || Math.max(2, Math.round(s.players.length / 3))));
    if (n > s.players.length) n = Math.max(1, s.players.length);
    var old = s.teams;
    s.teams = [];
    for (var i = 0; i < n; i++) {
      var preset = TEAM_PRESETS[i % TEAM_PRESETS.length];
      var prev = old[i];
      s.teams.push({ id: prev ? prev.id : nextId(s, 't'), name: prev ? prev.name : preset.name, color: prev ? prev.color : preset.color, memberIds: [] });
    }
    // cross-generational: order Grand → Adult → Kid → untagged, then snake-deal
    var rank = { Grand: 0, Adult: 1, Kid: 2, '': 3 };
    var sorted = s.players.slice().sort(function (a, b) { return (rank[a.gen] - rank[b.gen]) || (seatIndex(s, a.id) - seatIndex(s, b.id)); });
    sorted.forEach(function (p, k) {
      var round = Math.floor(k / n), pos = k % n;
      var ti = round % 2 === 0 ? pos : n - 1 - pos;
      s.teams[ti].memberIds.push(p.id); p.teamId = s.teams[ti].id;
    });
    s.l2.wagers = {};
    s.teams.forEach(function (t) { s.l2.wagers[t.id] = 1; });
  }
  function addTeam(s, name) {
    var preset = TEAM_PRESETS[s.teams.length % TEAM_PRESETS.length];
    var t = { id: nextId(s, 't'), name: String(name || preset.name).slice(0, 24), color: preset.color, memberIds: [] };
    s.teams.push(t); s.l2.wagers[t.id] = 1; return t;
  }
  function removeTeam(s, id) {
    s.teams = s.teams.filter(function (t) { return t.id !== id; });
    s.players.forEach(function (p) { if (p.teamId === id) p.teamId = null; });
    delete s.l2.wagers[id];
  }
  function renameTeam(s, id, name) { var t = team(s, id); if (!t) throw HeistError('Unknown team'); t.name = String(name || t.name).slice(0, 24); }
  function setTeamColor(s, id, color) { var t = team(s, id); if (t && /^#[0-9a-f]{3,8}$/i.test(color)) t.color = color; }
  function assignTeam(s, pid, tid) {
    var p = mustPlayer(s, pid);
    s.teams.forEach(function (t) { t.memberIds = t.memberIds.filter(function (m) { return m !== pid; }); });
    p.teamId = null;
    var t = team(s, tid);
    if (t) { t.memberIds.push(pid); p.teamId = tid; }
  }
  function teamChips(s, tid) { var t = team(s, tid); if (!t) return 0; return t.memberIds.reduce(function (a, id) { var p = player(s, id); return a + (p ? p.chips : 0); }, 0); }

  /* ---------------- Gifts ---------------- */
  function addGift(s, clue, bundle) {
    var g = { id: nextId(s, 'g'), num: s.gifts.length + 1, clue: formatClue(clue), bundle: bundle === 'bundle' ? 'bundle' : 'single', contents: '', ownerId: null, status: 'wrapped', frozen: false, soldFor: null, leftover: false, stolenCount: 0, bringerId: null };
    s.gifts.push(g); return g;
  }
  function formatClue(c) {
    c = String(c || '').trim();
    if (!c) return 'Mystery • Wrapped • Gift';
    if (c.indexOf('•') >= 0) return c.split('•').map(function (w) { return w.trim(); }).filter(Boolean).join(' • ');
    var w = c.split(/[\s,\/|-]+/).filter(Boolean);
    return w.join(' • ');
  }
  function editGift(s, id, patch) {
    var g = gift(s, id); if (!g) throw HeistError('Unknown gift');
    if (patch.clue != null) g.clue = formatClue(patch.clue);
    if (patch.bundle != null) g.bundle = patch.bundle === 'bundle' ? 'bundle' : 'single';
    if (patch.contents != null) g.contents = String(patch.contents).slice(0, 60);
  }
  function removeGift(s, id) {
    s.gifts = s.gifts.filter(function (g) { return g.id !== id; });
    s.gifts.forEach(function (g, i) { g.num = i + 1; });
    if (s.auction.giftId === id) s.auction.giftId = null;
  }

  /* ---------------- Phases ---------------- */
  function setPhase(s, phase) {
    if (PHASES.indexOf(phase) < 0) throw HeistError('Unknown phase ' + phase);
    var prev = s.phase; s.phase = phase;
    if (phase === 'lcr' && prev !== 'lcr' && !Object.keys(s.lcr.inPlay).length) lcrStartRound(s);
    if (phase === 'swap' && !s.swap.order.length) swapStart(s);
    if (phase === 'lastcall' && !s.lastcall.queue.length && !s.lastcall.done) lastCallStart(s);
    s.tv.overlay = null;
  }
  function showRules(s, card) { if (card && RULE_CARDS.indexOf(card) < 0) throw HeistError('Unknown rules card'); s.tv.overlay = 'rules'; if (card) s.tv.ruleCard = card; }
  function setOverlay(s, ov) { s.tv.overlay = ov || null; }
  function defaultRuleCard(phase) { return { welcome: 'overview', lobby: 'overview', lcr: 'lcr', trivia: 'trivia', price: 'price', truths: 'truths', auction: 'auction', swap: 'swap', lastcall: 'swap', recap: 'overview' }[phase] || 'overview'; }

  /* ---------------- Level 1: Left-Right-Center ---------------- */
  function lcrStartRound(s) {
    s.lcr.inPlay = {};
    s.players.forEach(function (p) { s.lcr.inPlay[p.id] = Math.min(LCR_IN_FRONT, p.chips); });
    s.lcr.lastRoll = null;
    var first = s.players.filter(function (p) { return s.lcr.inPlay[p.id] > 0; })[0];
    s.lcr.rollerId = first ? first.id : null;
    s.lcr.rollInTurn = 1; s.lcr.circleDone = false;
  }
  function lcrSetRoller(s, pid) { mustPlayer(s, pid); s.lcr.rollerId = pid; s.lcr.rollInTurn = 1; s.lcr.circleDone = false; }
  function leftOf(s, pid) { var n = s.players.length, i = seatIndex(s, pid); return s.players[(i + 1) % n].id; }
  function rightOf(s, pid) { var n = s.players.length, i = seatIndex(s, pid); return s.players[(i - 1 + n) % n].id; }
  function lcrDiceFor(s, pid) { return Math.min(3, s.lcr.inPlay[pid] || 0); }
  function moveChip(s, fromId, toId) {
    var a = mustPlayer(s, fromId), b = mustPlayer(s, toId);
    if ((s.lcr.inPlay[fromId] || 0) <= 0) return false;
    a.chips--; s.lcr.inPlay[fromId]--; b.chips++; s.lcr.inPlay[toId] = (s.lcr.inPlay[toId] || 0) + 1; return true;
  }
  function lcrApplyRoll(s, faces, pid) {
    pid = pid || s.lcr.rollerId;
    var p = mustPlayer(s, pid);
    if (s.lcr.done) throw HeistError('All 3 dice rounds are finished');
    if (s.lcr.circleDone) throw HeistError('Round ' + s.lcr.round + ' is complete — award the Center Pot');
    var max = lcrDiceFor(s, pid);
    faces = (faces || []).map(int).filter(function (f) { return f >= 1 && f <= 6; });
    if (faces.length > max) throw HeistError(p.name + ' rolls only ' + max + ' dice');
    var summary = { L: 0, R: 0, C: 0, K: 0 };
    faces.forEach(function (f) {
      if (f === 1) { if (moveChip(s, pid, leftOf(s, pid))) summary.L++; }
      else if (f === 2) { if (moveChip(s, pid, rightOf(s, pid))) summary.R++; }
      else if (f === 3) { if (s.lcr.inPlay[pid] > 0) { p.chips--; s.lcr.inPlay[pid]--; s.lcr.pot++; summary.C++; } }
      else summary.K++;
    });
    s.lcr.lastRoll = { pid: pid, faces: faces, summary: summary };
    log(s, p.name + ' rolled ' + faces.join('-') + (summary.C ? ' · ' + summary.C + ' to the Pot' : ''), 'dice');
    if (s.lcr.rollerId === pid) lcrRollStep(s);
    return summary;
  }
  function lcrNextRoller(s) {
    var n = s.players.length; if (!n) return;
    var i = seatIndex(s, s.lcr.rollerId);
    for (var k = 1; k <= n; k++) {
      var cand = s.players[(i + k + n) % n];
      if ((s.lcr.inPlay[cand.id] || 0) > 0) { s.lcr.rollerId = cand.id; return; }
    }
  }
  /* v1.1.3: 3 rolls per player. Next Roll (2/3) → Next Roll (3/3) → Next Player (back to Roll 1 of 3).
   * When the dice come back around the circle the round counter moves on (1 → 2 → 3, the pot carries over);
   * after Round 3's last roll the round is flagged complete → award the Center Pot. */
  function lcrNextIndex(s) { // next seat with chips in front, and whether we wrapped past the end of the circle
    var n = s.players.length, i = seatIndex(s, s.lcr.rollerId);
    for (var k = 1; k <= n; k++) { var j = (i + k) % n; if ((s.lcr.inPlay[s.players[j].id] || 0) > 0) return { id: s.players[j].id, wrapped: i < 0 || j <= i }; }
    return { id: null, wrapped: true };
  }
  function lcrPassDice(s) {
    if (!s.players.length) throw HeistError('Add players first');
    if (s.lcr.done) throw HeistError('All 3 dice rounds are finished');
    if (s.lcr.circleDone) throw HeistError('Round ' + s.lcr.round + ' is complete — award the Center Pot');
    if (!s.lcr.rollerId) { var f = s.players.filter(function (p) { return (s.lcr.inPlay[p.id] || 0) > 0; })[0]; s.lcr.rollerId = f ? f.id : s.players[0].id; s.lcr.rollInTurn = 1; return s.lcr.rollerId; }
    var nx = lcrNextIndex(s);
    if (nx.wrapped) {
      if (s.lcr.round < LCR_ROUNDS) {
        s.lcr.round++; lcrStartRound(s);
        log(s, 'Dice went all the way around — Round ' + s.lcr.round + ' of ' + LCR_ROUNDS + ' (everyone re-sets 3 chips in front)', 'dice');
        return s.lcr.rollerId;
      }
      s.lcr.circleDone = true; s.lcr.rollInTurn = LCR_ROLLS;
      log(s, 'Round ' + s.lcr.round + ' of ' + LCR_ROUNDS + ' complete — award the Center Pot', 'dice');
      return s.lcr.rollerId;
    }
    s.lcr.rollerId = nx.id; s.lcr.rollInTurn = 1;
    return s.lcr.rollerId;
  }
  function lcrRollStep(s) {
    if (s.lcr.done) throw HeistError('All 3 dice rounds are finished');
    if (s.lcr.circleDone) throw HeistError('Round ' + s.lcr.round + ' is complete — award the Center Pot');
    var r = s.lcr.rollInTurn || 1, pid = s.lcr.rollerId;
    if (pid && r < LCR_ROLLS && (s.lcr.inPlay[pid] || 0) > 0) { s.lcr.rollInTurn = r + 1; return s.lcr.rollInTurn; }
    lcrPassDice(s); return s.lcr.rollInTurn;
  }
  function lcrRollBack(s) { // Prev: Roll 3 → 2 → 1 → previous player's Roll 3 (chip moves are reversed with Undo)
    if (!s.players.length) throw HeistError('Add players first');
    if (s.lcr.circleDone) { s.lcr.circleDone = false; return s.lcr.rollInTurn; }
    var r = s.lcr.rollInTurn || 1;
    if (r > 1) { s.lcr.rollInTurn = r - 1; return s.lcr.rollInTurn; }
    var n = s.players.length, i = seatIndex(s, s.lcr.rollerId);
    for (var k = 1; k < n; k++) { var j = i - k; if (j < 0) break; if ((s.lcr.inPlay[s.players[j].id] || 0) > 0) { s.lcr.rollerId = s.players[j].id; s.lcr.rollInTurn = LCR_ROLLS; return s.lcr.rollInTurn; } }
    throw HeistError('Already at the first roll of Round ' + s.lcr.round);
  }
  function lcrAddPot(s, n, fromPid) {
    n = int(n);
    if (fromPid) {
      var p = mustPlayer(s, fromPid);
      n = Math.min(n, p.chips); p.chips -= n;
      if (s.lcr.inPlay[fromPid] != null) s.lcr.inPlay[fromPid] = Math.max(0, Math.min(s.lcr.inPlay[fromPid] - n, p.chips));
    }
    s.lcr.pot = Math.max(0, s.lcr.pot + n);
    return s.lcr.pot;
  }
  function lcrSetPot(s, n) { s.lcr.pot = Math.max(0, int(n)); }
  function lcrSetRound(s, r) {
    r = int(r); if (r < 1 || r > LCR_ROUNDS) throw HeistError('Rounds are 1–' + LCR_ROUNDS);
    s.lcr.round = r; s.lcr.done = false; lcrStartRound(s);
  }
  function lcrAdvanceRoller(s) { return lcrPassDice(s); } // Next Player / Skip Player
  function lcrSuggestWinner(s) {
    var holders = s.players.filter(function (p) { return (s.lcr.inPlay[p.id] || 0) > 0; });
    return holders.length === 1 ? holders[0].id : null;
  }
  function lcrAwardPot(s, pid) {
    var p = mustPlayer(s, pid);
    if (s.lcr.done) throw HeistError('All 3 dice rounds are finished');
    var pot = s.lcr.pot;
    p.chips += pot;
    s.lcr.winners.push({ round: s.lcr.round, pid: pid, pot: pot });
    log(s, p.name + ' wins the Center Pot (' + pot + ' chips) — Round ' + s.lcr.round, 'win');
    s.lcr.pot = 0;
    if (s.lcr.round >= LCR_ROUNDS) { s.lcr.done = true; }
    else { s.lcr.round++; lcrStartRound(s); }
    return pot;
  }

  /* ---------------- Level 2: Team wagers ---------------- */
  function setWager(s, tid, n) {
    if (!team(s, tid)) throw HeistError('Unknown team');
    n = int(n);
    if (n < WAGER_MIN || n > WAGER_MAX) throw HeistError('Wagers are ' + WAGER_MIN + '–' + WAGER_MAX + ' chips');
    s.l2.wagers[tid] = n;
  }
  function setPayoutMode(s, mode) { s.settings.payoutMode = mode === 'each' ? 'each' : 'split'; }
  // Apply a team delta to member chips. split: +chips go one at a time to the poorest member,
  // −chips come one at a time from the richest. each: every member gets ±delta.
  function distributeTeamDelta(s, tid, delta) {
    var t = team(s, tid); if (!t) throw HeistError('Unknown team');
    var members = t.memberIds.map(function (id) { return player(s, id); }).filter(Boolean);
    var applied = {};
    if (!members.length) return applied;
    if (s.settings.payoutMode === 'each') {
      members.forEach(function (m) { var before = m.chips; m.chips = Math.max(0, m.chips + delta); applied[m.id] = m.chips - before; });
      return applied;
    }
    var steps = Math.abs(delta);
    for (var k = 0; k < steps; k++) {
      var pick = null;
      members.forEach(function (m) {
        if (delta > 0) { if (!pick || m.chips < pick.chips) pick = m; }
        else if (m.chips > 0 && (!pick || m.chips > pick.chips)) pick = m;
      });
      if (!pick) break;
      pick.chips += delta > 0 ? 1 : -1; applied[pick.id] = (applied[pick.id] || 0) + (delta > 0 ? 1 : -1);
    }
    return applied;
  }
  function roundKey(s) {
    if (s.phase === 'trivia') return 'trivia:' + (s.trivia.currentId || 'none');
    if (s.phase === 'price') return 'price:' + (s.price.currentId || 'none');
    if (s.phase === 'truths') return 'truths:' + (s.truths.teamId || 'none');
    return s.phase;
  }
  function resolveTeam(s, tid, win, key) {
    key = key || roundKey(s);
    var t = team(s, tid); if (!t) throw HeistError('Unknown team');
    var res = s.l2.results[key] = s.l2.results[key] || {};
    if (res[tid]) throw HeistError(t.name + ' is already scored for this one (use Undo to change)');
    var w = s.l2.wagers[tid] || WAGER_MIN;
    var delta = win ? w : -w;
    var applied = distributeTeamDelta(s, tid, delta);
    res[tid] = { wager: w, win: !!win, delta: delta, applied: applied };
    log(s, t.name + (win ? ' WIN +' : ' miss −') + w + (s.settings.payoutMode === 'each' ? ' each' : ''), win ? 'win' : 'lose');
    return res[tid];
  }
  function teamResult(s, tid, key) { var r = s.l2.results[key || roundKey(s)]; return r ? r[tid] || null : null; }

  /* v1.1.1 Round lengths: how many trivia questions / price items make one round (0 = no limit) */
  function clampTotal(v) {
    if (v === 0 || v === '0' || (typeof v === 'string' && /^\s*(no limit|unlimited|none|∞)\s*$/i.test(v))) return 0;
    if (typeof v === 'string' && /^\s*all/i.test(v)) return ROUND_MAX;
    var n = Math.round(Number(String(v == null ? '' : v).trim()));
    if (v === '' || v == null || !isFinite(n)) throw HeistError('Round length must be a number from 1 to ' + ROUND_MAX + ' (or 0 for no limit)');
    return Math.max(1, Math.min(ROUND_MAX, n));
  }
  function roundLimit(s, kind) {
    var v = s.settings && s.settings[kind === 'price' ? 'priceTotal' : 'triviaTotal'];
    return v == null ? (kind === 'price' ? DEFAULT_PRICE_TOTAL : DEFAULT_TRIVIA_TOTAL) : v;
  }
  function setRoundTotal(s, kind, v) {
    var n = clampTotal(v); s.settings[kind === 'price' ? 'priceTotal' : 'triviaTotal'] = n;
    log(s, (kind === 'price' ? 'Price Is Right' : 'Trivia') + ' round length: ' + (n ? n + (kind === 'price' ? ' items' : ' questions') : 'no limit'));
    return n;
  }
  // Where the current question/item sits in its round.
  function roundInfo(s, kind) {
    var R = kind === 'price' ? s.price : s.trivia, limit = roundLimit(s, kind);
    var number = R.used.indexOf(R.currentId) + 1, played = R.used.length, atEnd = !R.currentId || number === played;
    var revealed = kind === 'price' ? !!R.revealed : (R.currentId ? triviaStage(s) === 'answer' : false);
    return {
      limit: limit, played: played, number: number, atEnd: atEnd,
      last: !!limit && number === limit, bonus: !!limit && number > limit,
      full: !!limit && atEnd && played >= limit,
      complete: !!limit && !!R.currentId && atEnd && played >= limit && revealed
    };
  }
  function roundGuard(s, kind) {
    var ri = roundInfo(s, kind);
    if (ri.full) throw HeistError('Round complete — ' + ri.played + ' of ' + ri.limit + (kind === 'price' ? ' items' : ' questions') + ' played. Tap "Play 1 More" or raise the round length in Setup.');
  }
  function playMore(s, kind) {
    var ri = roundInfo(s, kind);
    if (ri.limit) s.settings[kind === 'price' ? 'priceTotal' : 'triviaTotal'] = Math.max(ri.limit, ri.played) + 1;
  }

  /* Trivia */
  function triviaDeck(s, decks) { return decks.TRIVIA.concat(s.trivia.custom); }
  function triviaFind(s, decks, id) { var d = triviaDeck(s, decks); for (var i = 0; i < d.length; i++) if (d[i].id === id) return d[i]; return null; }
  function triviaSelect(s, decks, id) {
    var q = triviaFind(s, decks, id); if (!q) throw HeistError('Unknown question');
    s.trivia.currentId = id; s.trivia.revealed = false; s.trivia.stage = 'wager';
    if (s.trivia.used.indexOf(id) < 0) s.trivia.used.push(id);
  }
  // v1.1.0 Final-Jeopardy flow: 'wager' (era + category only) → 'question' → 'answer'
  function triviaStage(s) { return s.trivia.stage || (s.trivia.revealed ? 'answer' : 'question'); }
  function triviaShowQuestion(s) { if (!s.trivia.currentId) throw HeistError('Deal a question first'); if (triviaStage(s) === 'wager') s.trivia.stage = 'question'; }
  function triviaHideQuestion(s) { if (!s.trivia.currentId) throw HeistError('Deal a question first'); s.trivia.stage = 'wager'; s.trivia.revealed = false; }
  // v1.1.0 history: Prev steps back through the order questions were first shown; Forward replays
  // later ones and only deals a fresh question at the end of the history.
  function triviaPrev(s, decks) {
    var u = s.trivia.used, i = u.indexOf(s.trivia.currentId);
    if (i <= 0) throw HeistError('Already at the first question');
    triviaSelect(s, decks, u[i - 1]); return u[i - 1];
  }
  function triviaForward(s, decks, era) {
    var u = s.trivia.used, i = u.indexOf(s.trivia.currentId);
    if (i >= 0 && i < u.length - 1) { triviaSelect(s, decks, u[i + 1]); return triviaFind(s, decks, u[i + 1]); }
    roundGuard(s, 'trivia');
    return triviaNext(s, decks, era);
  }
  // Short, spoiler-free category cue for the wager screen (derived from the question wording).
  function triviaTopic(q) {
    if (!q) return '';
    if (q.topic) return q.topic;
    if (q.era === 'custom') return 'Family Lore';
    var t = q.q;
    if (/\b(sang|sing|sings|singer|song|songs|recorded|recording|record|single|album|chart|charts|No\. 1|duet|band|carol|lyrics?|tune|hit)\b/i.test(t)) return 'Holiday Music';
    if (/\b(TV special|special|episode|series|sitcom|late-night|talk show|show)\b/i.test(t)) return 'TV Specials & Shows';
    if (/\b(film|films|movie|movies|stars?|starring|plays|played|co-stars|voiced|voice|animated|actor|actress|director|directed|Pixar|Disney|Netflix|cast)\b/i.test(t)) return 'Holiday Movies';
    return 'Traditions & Fun Facts';
  }
  function triviaPeriod(q) {
    if (!q || q.era === 'custom') return '';
    var m = String(q.q).match(/\b(19[5-9]\d|20[0-2]\d)\b/);
    return m ? m[1].slice(0, 3) + '0s' : '';
  }
  function triviaNext(s, decks, era) {
    era = era || s.trivia.eraFilter || 'all';
    var deck = triviaDeck(s, decks);
    var pool = deck.filter(function (q) { return s.trivia.used.indexOf(q.id) < 0 && (era === 'all' || q.era === era); });
    if (!pool.length) throw HeistError('No unused questions left' + (era !== 'all' ? ' in this category' : ''));
    var pick = pool[0];
    if (era === 'all') { // balanced: rotate eras by how many of each have been used
      var order = ['classics', 'movies', 'modern', 'custom'];
      var usedCount = {}; order.forEach(function (e) { usedCount[e] = 0; });
      s.trivia.used.forEach(function (id) { var q = triviaFind(s, decks, id); if (q) usedCount[q.era] = (usedCount[q.era] || 0) + 1; });
      var best = null;
      pool.forEach(function (q) { if (!best || (usedCount[q.era] || 0) < (usedCount[best.era] || 0)) best = q; });
      pick = best;
    }
    triviaSelect(s, decks, pick.id);
    return pick;
  }
  function triviaReveal(s) { if (!s.trivia.currentId) throw HeistError('Pick a question first'); s.trivia.revealed = true; s.trivia.stage = 'answer'; }
  function triviaHide(s) { s.trivia.revealed = false; if (s.trivia.currentId) s.trivia.stage = 'question'; }
  function addCustomTrivia(s, q) {
    if (!q || !String(q.q || '').trim() || !String(q.a || '').trim()) throw HeistError('Custom question needs a question and an answer');
    var item = { id: nextId(s, 'x'), era: 'custom', q: String(q.q).trim(), a: String(q.a).trim(), fact: String(q.fact || '').trim(), source: String(q.source || 'Family lore (custom question)').trim(), url: '', choices: null };
    s.trivia.custom.push(item); return item;
  }

  /* Vintage Price Is Right */
  function scorePrice(guesses, price) {
    var best = null, winners = [], bust = [], exact = [], diffs = {};
    Object.keys(guesses).forEach(function (tid) {
      var g = Number(guesses[tid]);
      if (guesses[tid] === '' || guesses[tid] == null || !isFinite(g)) return;
      var cents = Math.round(g * 100), pc = Math.round(price * 100);
      if (cents > pc) { bust.push(tid); diffs[tid] = (cents - pc) / 100; return; }
      var d = pc - cents; diffs[tid] = -d / 100;
      if (d === 0) exact.push(tid);
      if (best === null || d < best) { best = d; winners = [tid]; }
      else if (d === best) winners.push(tid);
    });
    return { winners: winners, bust: bust, exact: exact, diffs: diffs, allBust: winners.length === 0 && bust.length > 0 };
  }
  function priceFind(decks, id) { for (var i = 0; i < decks.PRICE.length; i++) if (decks.PRICE[i].id === id) return decks.PRICE[i]; return null; }
  function priceSelect(s, decks, id) {
    if (!priceFind(decks, id)) throw HeistError('Unknown item');
    // v1.1.0: whiteboard guesses are remembered per item, so Prev/Next never loses them
    s.price.archive = s.price.archive || {};
    if (s.price.currentId && Object.keys(s.price.guesses || {}).length) s.price.archive[s.price.currentId] = clone(s.price.guesses);
    s.price.currentId = id; s.price.revealed = false; s.price.guesses = s.price.archive[id] ? clone(s.price.archive[id]) : {}; s.price.result = null;
    if (s.price.used.indexOf(id) < 0) s.price.used.push(id);
  }
  function pricePrev(s, decks) {
    var u = s.price.used, i = u.indexOf(s.price.currentId);
    if (i <= 0) throw HeistError('Already at the first item');
    priceSelect(s, decks, u[i - 1]); return u[i - 1];
  }
  function priceForward(s, decks, decade, rand) {
    var u = s.price.used, i = u.indexOf(s.price.currentId);
    if (i >= 0 && i < u.length - 1) { priceSelect(s, decks, u[i + 1]); return priceFind(decks, u[i + 1]); }
    roundGuard(s, 'price');
    return priceNext(s, decks, decade, rand);
  }
  function priceHide(s) { s.price.revealed = false; s.price.result = null; }
  // Next unused item. decade = '1950s'…'1980s' to stay in one decade; otherwise rotate decades evenly
  // (the decade with the fewest items used so far goes next), picking at random within it.
  function priceNext(s, decks, decade, rand) {
    decade = decade && decade !== 'all' ? decade : null; rand = rand || Math.random;
    var pool = decks.PRICE.filter(function (p) { return s.price.used.indexOf(p.id) < 0 && (!decade || p.decade === decade); });
    if (!pool.length) throw HeistError(decade ? 'No unused ' + decade + ' items left' : 'All price items used');
    if (!decade) {
      var used = {}; s.price.used.forEach(function (id) { var p = priceFind(decks, id); if (p) used[p.decade] = (used[p.decade] || 0) + 1; });
      var min = Math.min.apply(null, pool.map(function (p) { return used[p.decade] || 0; }));
      pool = pool.filter(function (p) { return (used[p.decade] || 0) === min; });
    }
    var pick = pool[Math.floor(rand() * pool.length) % pool.length];
    priceSelect(s, decks, pick.id); return pick;
  }
  function priceSetGuess(s, tid, val) {
    if (!team(s, tid)) throw HeistError('Unknown team');
    if (val === '' || val == null) { delete s.price.guesses[tid]; return; }
    var n = Number(String(val).replace(/[$,\s]/g, ''));
    if (!isFinite(n) || n < 0) throw HeistError('Enter a dollar amount');
    s.price.guesses[tid] = Math.round(n * 100) / 100;
  }
  function priceReveal(s, decks) {
    var item = priceFind(decks, s.price.currentId); if (!item) throw HeistError('Pick an item first');
    s.price.revealed = true;
    s.price.result = scorePrice(s.price.guesses, item.price);
    return s.price.result;
  }
  function priceAutoScore(s, decks) {
    if (!s.price.revealed) priceReveal(s, decks);
    var r = s.price.result;
    Object.keys(s.price.guesses).forEach(function (tid) {
      if (!teamResult(s, tid)) resolveTeam(s, tid, r.winners.indexOf(tid) >= 0);
    });
    return r;
  }

  /* Two Truths & a Holiday Lie */
  function truthsSetPresenter(s, tid, pid) {
    if (tid && !team(s, tid)) throw HeistError('Unknown team');
    s.truths.teamId = tid || null; s.truths.playerId = pid || null;
    s.truths.lieIdx = null; s.truths.revealed = false; s.truths.outcome = null; s.truths.labels = ['', '', ''];
  }
  function truthsSetLabel(s, i, text) { s.truths.labels[i] = String(text || '').slice(0, 40); }
  function truthsPrompt(s, prompt, show) { s.truths.prompt = prompt || null; s.truths.showPrompt = !!show && !!prompt; }
  function truthsSetLie(s, idx) { idx = int(idx); if (idx < 0 || idx > 2) throw HeistError('Pick #1–#3'); s.truths.lieIdx = idx; }
  function truthsReveal(s) { if (s.truths.lieIdx == null) throw HeistError('Mark which memory was the lie'); s.truths.revealed = true; }
  function truthsResult(s, fooled) {
    if (!s.truths.teamId) throw HeistError('Choose the presenting team');
    var r = resolveTeam(s, s.truths.teamId, !!fooled, 'truths:' + s.truths.teamId);
    s.truths.outcome = fooled ? 'fooled' : 'caught';
    if (s.truths.done.indexOf(s.truths.teamId) < 0) s.truths.done.push(s.truths.teamId);
    return r;
  }

  /* ---------------- Level 3A: Blind Auction ---------------- */
  function auctionSelect(s, gid) {
    var g = gift(s, gid); if (!g) throw HeistError('Unknown gift');
    if (g.status !== 'wrapped') throw HeistError('Gift #' + g.num + ' is already claimed');
    s.auction.giftId = gid; s.auction.bid = 0; s.auction.leaderId = null; s.auction.lastSold = null;
  }
  function auctionNext(s) {
    var g = s.gifts.filter(function (x) { return x.status === 'wrapped'; })[0];
    if (!g) throw HeistError('No wrapped gifts left');
    auctionSelect(s, g.id); return g;
  }
  function auctionStep(s, dir) {
    var w = s.gifts.filter(function (x) { return x.status === 'wrapped'; }), n = w.length;
    if (!n) throw HeistError('No wrapped gifts left');
    var i = -1; w.forEach(function (x, k) { if (x.id === s.auction.giftId) i = k; });
    var j = i < 0 ? (dir < 0 ? n - 1 : 0) : (i + (dir < 0 ? -1 : 1) + n) % n;
    auctionSelect(s, w[j].id); return w[j];
  }
  function auctionBid(s, amount, mode) {
    var v = mode === 'add' ? s.auction.bid + int(amount) : int(amount);
    s.auction.bid = Math.max(0, v); return s.auction.bid;
  }
  function auctionSetLeader(s, pid) {
    if (!pid) { s.auction.leaderId = null; return; }
    var p = mustPlayer(s, pid);
    if (giftOf(s, pid)) throw HeistError(p.name + ' already won a gift');
    s.auction.leaderId = pid;
  }
  function auctionSell(s, opts) {
    opts = opts || {};
    var g = gift(s, s.auction.giftId); if (!g) throw HeistError('Show a gift first');
    if (g.status !== 'wrapped') throw HeistError('Gift already sold');
    var pid = opts.pid || s.auction.leaderId; if (!pid) throw HeistError('Pick the winning bidder');
    var p = mustPlayer(s, pid);
    if (giftOf(s, pid)) throw HeistError(p.name + ' already has a gift');
    var bid = opts.bid != null ? int(opts.bid) : s.auction.bid;
    if (bid < 0) throw HeistError('Bad bid');
    if (bid > p.chips && !opts.override) throw HeistError(p.name + ' only has ' + p.chips + ' chips');
    var paid = Math.min(bid, p.chips);
    p.chips -= paid; s.bank += paid; bump(s.stats.spent, pid, paid);
    g.ownerId = pid; g.status = 'owned'; g.soldFor = paid; g.contents = String(opts.contents || g.contents || '').slice(0, 60);
    s.auction.lastSold = { giftId: g.id, pid: pid, bid: paid };
    s.auction.bid = 0; s.auction.leaderId = null; s.auction.giftId = null;
    log(s, 'SOLD! Gift #' + g.num + ' to ' + p.name + ' for ' + paid + ' chip' + (paid === 1 ? '' : 's'), 'sold');
    return g;
  }
  function claimLeftover(s, pid, gid, opts) {
    opts = opts || {};
    var p = mustPlayer(s, pid);
    if (giftOf(s, pid)) throw HeistError(p.name + ' already has a gift');
    if (p.chips > 0 && !opts.override) throw HeistError('Leftover gifts are for players with 0 chips');
    var g = gid ? gift(s, gid) : s.gifts.filter(function (x) { return x.status === 'wrapped'; }).slice(-1)[0];
    if (!g || g.status !== 'wrapped') throw HeistError('No leftover gifts available');
    g.ownerId = pid; g.status = 'owned'; g.soldFor = 0; g.leftover = true;
    if (opts.contents) g.contents = String(opts.contents).slice(0, 60);
    if (s.auction.giftId === g.id) { s.auction.giftId = null; s.auction.bid = 0; s.auction.leaderId = null; }
    log(s, p.name + ' gets leftover Gift #' + g.num + ' for free', 'sold');
    return g;
  }
  function autoAssignLeftovers(s) {
    var n = 0;
    s.players.forEach(function (p) {
      if (p.chips === 0 && !giftOf(s, p.id) && s.gifts.some(function (g) { return g.status === 'wrapped'; })) { claimLeftover(s, p.id); n++; }
    });
    return n;
  }
  function giftlessPlayers(s) { return s.players.filter(function (p) { return !giftOf(s, p.id); }); }

  /* ---------------- Level 3B: Steal & Shield ---------------- */
  function swapStart(s) {
    s.swap.order = s.players.filter(function (p) { return giftOf(s, p.id); }).map(function (p) { return p.id; });
    s.swap.idx = 0; s.swap.done = s.swap.order.length === 0; s.swap.lastAction = null;
    s.lastcall = { queue: [], idx: 0, done: false };
  }
  function swapActive(s) { return s.swap.done ? null : s.swap.order[s.swap.idx] || null; }
  function canSteal(s, actorId, targetId) {
    if (actorId === targetId) return { ok: false, why: 'Cannot steal from yourself' };
    var tg = giftOf(s, targetId); if (!tg) return { ok: false, why: 'Target has no gift' };
    if (tg.frozen) return { ok: false, why: 'Gift #' + tg.num + ' is FROZEN — locked' };
    if (!giftOf(s, actorId)) return { ok: false, why: 'Thief has no gift to swap' };
    var a = player(s, actorId); if (!a) return { ok: false, why: 'Unknown player' };
    if (a.chips < STEAL_COST) return { ok: false, why: 'Needs ' + STEAL_COST + ' chips', chips: true };
    return { ok: true };
  }
  function doSteal(s, actorId, targetId, override) {
    var c = canSteal(s, actorId, targetId);
    if (!c.ok && !(c.chips && override)) throw HeistError(c.why);
    var a = mustPlayer(s, actorId), v = mustPlayer(s, targetId);
    // Chip conservation (v1.0.1): exactly the chips that leave the thief arrive at the victim.
    // With host override and a short ledger, the thief pays everything they have (never below 0)
    // and the shortfall is logged — no chips are ever created.
    var paid = Math.min(STEAL_COST, a.chips), shortfall = STEAL_COST - paid;
    a.chips -= paid; v.chips += paid;
    var ga = giftOf(s, actorId), gv = giftOf(s, targetId);
    ga.ownerId = targetId; gv.ownerId = actorId; gv.stolenCount++;
    bump(s.stats.spent, actorId, paid); bump(s.stats.steals, actorId, 1); bump(s.stats.timesStolenFrom, targetId, 1);
    var msg = a.name + ' STEALS Gift #' + gv.num + ' from ' + v.name + ' (+' + paid + ' chip' + (paid === 1 ? '' : 's') + ' to ' + v.name + ')';
    if (shortfall) msg += ' — host override: ledger was ' + shortfall + ' short, check the physical chips';
    log(s, msg, 'steal');
    return { from: targetId, gift: gv.id, msg: msg, paid: paid, shortfall: shortfall };
  }
  function doShield(s, actorId, override) {
    var a = mustPlayer(s, actorId), g = giftOf(s, actorId);
    if (!g) throw HeistError(a.name + ' has no gift to shield');
    if (g.frozen) throw HeistError('Gift #' + g.num + ' is already Frozen');
    if (a.chips < SHIELD_COST && !override) throw HeistError('Shield needs ' + SHIELD_COST + ' chips');
    // Chip conservation (v1.0.1): the bank receives exactly what leaves the player (override never mints chips).
    var paid = Math.min(SHIELD_COST, a.chips), shortfall = SHIELD_COST - paid;
    a.chips -= paid; s.bank += paid; g.frozen = true; g.frozenBy = actorId;
    bump(s.stats.spent, actorId, paid); bump(s.stats.shields, actorId, 1);
    log(s, a.name + ' SHIELDS Gift #' + g.num + ' — FROZEN!' + (shortfall ? ' (host override: paid ' + paid + ' of ' + SHIELD_COST + ', ledger ' + shortfall + ' short — check the physical chips)' : ''), 'shield');
    return { paid: paid, shortfall: shortfall };
  }
  function swapAdvance(s) {
    s.swap.idx++;
    if (s.swap.idx >= s.swap.order.length) { s.swap.done = true; lastCallStart(s); s.phase = 'lastcall'; s.tv.overlay = null; }
  }
  function swapAction(s, action, targetId, opts) {
    opts = opts || {};
    var actor = swapActive(s); if (!actor) throw HeistError('The circle is finished');
    var p = mustPlayer(s, actor);
    if (action === 'steal') s.swap.lastAction = { type: 'steal', pid: actor, target: targetId, r: doSteal(s, actor, targetId, opts.override) };
    else if (action === 'shield') { var sh = doShield(s, actor, opts.override); s.swap.lastAction = { type: 'shield', pid: actor, r: sh }; }
    else if (action === 'pass') { log(s, p.name + ' passes', 'pass'); s.swap.lastAction = { type: 'pass', pid: actor }; }
    else throw HeistError('Unknown action');
    swapAdvance(s);
  }
  function lastCallStart(s) {
    s.lastcall.queue = s.players.filter(function (p) { return p.chips >= LAST_CALL_MIN && giftOf(s, p.id); }).map(function (p) { return p.id; });
    s.lastcall.idx = 0; s.lastcall.done = s.lastcall.queue.length === 0;
    return s.lastcall.queue.slice();
  }
  function lastCallActive(s) { return s.lastcall.done ? null : s.lastcall.queue[s.lastcall.idx] || null; }
  function lastCallAction(s, action, targetId, opts) {
    opts = opts || {};
    var actor = lastCallActive(s); if (!actor) throw HeistError('Last Call is finished');
    if (action === 'steal') s.swap.lastAction = { type: 'steal', pid: actor, target: targetId, r: doSteal(s, actor, targetId, opts.override) };
    else if (action === 'pass') { log(s, mustPlayer(s, actor).name + ' passes on Last Call', 'pass'); s.swap.lastAction = { type: 'pass', pid: actor }; }
    else throw HeistError('Last Call is steal or pass only');
    s.lastcall.idx++;
    if (s.lastcall.idx >= s.lastcall.queue.length) s.lastcall.done = true;
  }

  // v1.1.0: Prev/Next turn from the TV dock. Next = the active player passes; Prev steps back one seat.
  function turnStep(s, dir) {
    if (s.phase === 'lastcall') {
      if (dir < 0) { if (s.lastcall.idx <= 0) throw HeistError('Already at the first Last Call turn'); s.lastcall.idx--; s.lastcall.done = false; return; }
      return lastCallAction(s, 'pass');
    }
    if (dir < 0) { if (s.swap.idx <= 0) throw HeistError('Already at the first turn'); s.swap.idx--; s.swap.done = false; if (s.phase !== 'swap') s.phase = 'swap'; return; }
    return swapAction(s, 'pass');
  }
  function truthsStep(s, dir) {
    var n = s.teams.length; if (!n) throw HeistError('Set up teams first');
    var i = -1; s.teams.forEach(function (t, k) { if (t.id === s.truths.teamId) i = k; });
    var j = i < 0 ? (dir < 0 ? n - 1 : 0) : (i + (dir < 0 ? -1 : 1) + n) % n, t = s.teams[j];
    truthsSetPresenter(s, t.id, t.memberIds[0] || null); return t.id;
  }

  /* ---------------- Recap ---------------- */
  function maxBy(list, f) { var best = null, bv = 0; list.forEach(function (x) { var v = f(x); if (v > bv) { bv = v; best = x; } }); return best ? { item: best, value: bv } : null; }
  function superlatives(s) {
    var out = [];
    var sp = maxBy(s.players, function (p) { return s.stats.spent[p.id] || 0; });
    if (sp) out.push({ key: 'spender', title: 'Biggest Spender', name: sp.item.name, detail: sp.value + ' chips spent' });
    var ms = maxBy(s.gifts, function (g) { return g.stolenCount || 0; });
    if (ms) { var o = player(s, ms.item.ownerId); out.push({ key: 'stolen', title: 'Most Stolen Gift', name: 'Gift #' + ms.item.num + (ms.item.contents ? ' · ' + ms.item.contents : ''), detail: 'stolen ' + ms.value + '× — ends with ' + (o ? o.name : '—') }); }
    var cb = maxBy(s.players, function (p) { return p.chips; });
    if (cb) out.push({ key: 'baron', title: 'Chip Baron', name: cb.item.name, detail: cb.value + ' chips left' });
    var sm = maxBy(s.players, function (p) { return s.stats.shields[p.id] || 0; });
    if (sm) out.push({ key: 'shield', title: 'Shield Master', name: sm.item.name, detail: 'froze Gift #' + (giftOf(s, sm.item.id) || {}).num });
    var th = maxBy(s.players, function (p) { return s.stats.steals[p.id] || 0; });
    if (th) out.push({ key: 'thief', title: 'Master Thief', name: th.item.name, detail: th.value + ' steal' + (th.value === 1 ? '' : 's') });
    return out;
  }

  /* ---------------- Timer (not part of undo history) ---------------- */
  function timerRemaining(t, now) {
    if (!t) return 0;
    if (t.running && t.endsAt) return Math.max(0, t.endsAt - now);
    return Math.max(0, t.remaining);
  }
  function timerSet(s, secs, label, now) {
    secs = Math.max(1, Math.min(3600, int(secs)));
    s.timer = { duration: secs, remaining: secs * 1000, running: false, endsAt: null, label: label || s.timer.label || 'Timer', startedOnce: false, dismissed: false };
  }
  function timerStart(s, now) {
    var t = s.timer; if (t.running) return;
    if (t.remaining <= 0) t.remaining = t.duration * 1000;
    t.running = true; t.endsAt = now + t.remaining; t.startedOnce = true; t.dismissed = false;
  }
  function timerPause(s, now) { var t = s.timer; if (!t.running) return; t.remaining = Math.max(0, t.endsAt - now); t.running = false; t.endsAt = null; }
  function timerReset(s) { var t = s.timer; t.running = false; t.endsAt = null; t.remaining = t.duration * 1000; t.startedOnce = false; t.dismissed = false; }
  function timerDismiss(s) { s.timer.dismissed = true; } // v1.1.3: ✕ on TIME'S UP!
  function timerAdd(s, secs, now) {
    var t = s.timer, ms = int(secs) * 1000; t.dismissed = false;
    if (t.running) { t.endsAt = Math.max(now, t.endsAt + ms); if (t.endsAt - now > t.duration * 1000) t.duration = Math.ceil((t.endsAt - now) / 1000); }
    else { t.remaining = Math.max(0, t.remaining + ms); if (t.remaining > t.duration * 1000) t.duration = Math.ceil(t.remaining / 1000); }
  }
  function timerTick(s, now) { var t = s.timer; if (t.running && t.endsAt <= now) { t.running = false; t.remaining = 0; t.endsAt = null; return true; } return false; }
  function timerState(t, now) {
    var ms = timerRemaining(t, now), sec = Math.ceil(ms / 1000);
    var expired = ms <= 0 && t.startedOnce, timesUp = expired && !t.dismissed;
    return { ms: ms, sec: sec, running: t.running, expired: expired, timesUp: timesUp, urgency: timesUp ? 'done' : expired ? 'over' : sec <= 5 && (t.running || t.startedOnce) ? 'crit' : sec <= 10 && (t.running || t.startedOnce) ? 'warn' : 'ok', label: t.label, duration: t.duration };
  }

  /* ---------------- Public (TV) projection: NO answers, prices, or lie before reveal ---------------- */
  function publicView(s, decks) {
    var v = {
      phase: s.phase, timer: clone(s.timer), tv: clone(s.tv), settings: { muted: s.settings.muted, snow: s.settings.snow, scenes: s.settings.scenes !== false, payoutMode: s.settings.payoutMode, showLedgerOnTv: s.settings.showLedgerOnTv, triviaTotal: roundLimit(s, 'trivia'), priceTotal: roundLimit(s, 'price') },
      flash: s.flash ? clone(s.flash) : null, bank: s.bank,
      players: s.players.map(function (p) { var g = giftOf(s, p.id); return { id: p.id, name: p.name, chips: p.chips, teamId: p.teamId, gen: p.gen, giftNum: g ? g.num : null }; }),
      teams: s.teams.map(function (t) { return { id: t.id, name: t.name, color: t.color, memberIds: t.memberIds.slice(), wager: s.l2.wagers[t.id] || 1, chips: teamChips(s, t.id) }; }),
      gifts: s.gifts.map(function (g) { return { id: g.id, num: g.num, clue: g.clue, bundle: g.bundle, status: g.status, ownerId: g.ownerId, frozen: g.frozen, contents: g.status === 'owned' ? g.contents : '', soldFor: g.soldFor, leftover: g.leftover, stolenCount: g.stolenCount }; }),
      giftCount: s.gifts.length,
      results: {}
    };
    var key = roundKey(s); v.results = clone(s.l2.results[key] || {});
    if (s.phase === 'lcr') v.lcr = { round: s.lcr.round, rounds: LCR_ROUNDS, pot: s.lcr.pot, rollerId: s.lcr.rollerId, inPlay: clone(s.lcr.inPlay), winners: clone(s.lcr.winners), lastRoll: clone(s.lcr.lastRoll), done: s.lcr.done, dice: s.lcr.rollerId ? lcrDiceFor(s, s.lcr.rollerId) : 0, rollInTurn: s.lcr.rollInTurn || 1, rolls: LCR_ROLLS, circleDone: !!s.lcr.circleDone };
    if (s.phase === 'trivia' && s.trivia.currentId) {
      var q = triviaFind(s, decks, s.trivia.currentId);
      var era = decks.ERAS[q.era] ? decks.ERAS[q.era].label : 'Family Trivia';
      var stg = triviaStage(s);
      v.trivia = { id: q.id, era: q.era, eraLabel: era, topic: triviaTopic(q), period: triviaPeriod(q), stage: stg, revealed: stg === 'answer', number: s.trivia.used.indexOf(q.id) + 1, total: s.trivia.used.length };
      roundView(v.trivia, roundInfo(s, 'trivia'));
      // Stage 1 (wager): era + category only — the question text stays off the TV
      if (stg !== 'wager') { v.trivia.q = q.q; v.trivia.choices = q.choices; }
      if (stg === 'answer') { v.trivia.a = q.a; v.trivia.fact = q.fact; v.trivia.source = q.source; }
    }
    if (s.phase === 'price' && s.price.currentId) {
      var it = priceFind(decks, s.price.currentId);
      v.price = { id: it.id, name: it.name, year: it.year, decade: it.decade, desc: it.desc, revealed: s.price.revealed, guesses: clone(s.price.guesses), number: s.price.used.indexOf(it.id) + 1, total: s.price.used.length };
      roundView(v.price, roundInfo(s, 'price'));
      if (s.price.revealed) { v.price.price = it.price; v.price.note = it.note; v.price.source = it.source; v.price.result = clone(s.price.result); }
    }
    if (s.phase === 'truths') {
      v.truths = { teamId: s.truths.teamId, playerId: s.truths.playerId, labels: s.truths.labels.slice(), prompt: s.truths.showPrompt ? s.truths.prompt : null, revealed: s.truths.revealed, outcome: s.truths.outcome, done: s.truths.done.slice() };
      if (s.truths.revealed) v.truths.lieIdx = s.truths.lieIdx;
    }
    if (s.phase === 'auction') v.auction = clone(s.auction);
    if (s.phase === 'swap' || s.phase === 'lastcall') {
      v.swap = { order: s.swap.order.slice(), idx: s.swap.idx, done: s.swap.done, active: swapActive(s), lastAction: s.swap.lastAction ? { type: s.swap.lastAction.type, pid: s.swap.lastAction.pid, target: s.swap.lastAction.target || null } : null };
      v.lastcall = { queue: s.lastcall.queue.slice(), idx: s.lastcall.idx, done: s.lastcall.done, active: lastCallActive(s) };
    }
    if (s.phase === 'recap') v.superlatives = superlatives(s);
    return v;
  }

  function roundView(o, ri) { o.limit = ri.limit; o.last = ri.last; o.bonus = ri.bonus; o.atEnd = ri.atEnd; o.complete = ri.complete; }
  // Fill in anything an older save (v1.0 / v1.1) doesn't have, e.g. v1.1.1 round lengths.
  function migrateState(p) {
    var base = createInitialState();
    Object.keys(base).forEach(function (k) { if (p[k] == null) p[k] = base[k]; });
    Object.keys(base.settings).forEach(function (k) { if (p.settings[k] == null) p.settings[k] = base.settings[k]; });
    if (p.lcr) { if (!(p.lcr.rollInTurn >= 1 && p.lcr.rollInTurn <= LCR_ROLLS)) p.lcr.rollInTurn = 1; if (typeof p.lcr.circleDone !== 'boolean') p.lcr.circleDone = false; }
    if (p.timer && typeof p.timer.dismissed !== 'boolean') p.timer.dismissed = false;
    ['triviaTotal', 'priceTotal'].forEach(function (k) { try { p.settings[k] = clampTotal(p.settings[k]); } catch (e) { p.settings[k] = base.settings[k]; } });
    return p;
  }

  /* ---------------- Store: undo + persistence ---------------- */
  var TRANSIENT = { timerDismiss: 1, timerSet: 1, timerStart: 1, timerPause: 1, timerReset: 1, timerAdd: 1, timerTick: 1, setMuted: 1, setSnow: 1, setScenes: 1 };
  function createStore(opts) {
    opts = opts || {};
    var storage = opts.storage || null, decks = opts.decks || null, now = opts.now || function () { return Date.now(); };
    var maxUndo = opts.maxUndo || 80;
    var state = null, history = [], listeners = [];
    function load() {
      try {
        var raw = storage && storage.getItem(STORAGE_KEY);
        if (raw) { var parsed = JSON.parse(raw); if (parsed && parsed.v === 1) state = migrate(parsed); }
        var h = storage && storage.getItem(UNDO_KEY);
        if (h) history = JSON.parse(h) || [];
      } catch (e) { state = null; history = []; }
      if (!state) state = createInitialState();
    }
    function migrate(p) { return migrateState(p); }
    function persist() {
      if (!storage) return;
      try {
        // v1.1.0: undo history + TV projection first, main state last — other windows sync on the main key
        storage.setItem(UNDO_KEY, JSON.stringify(history.slice(-40)));
        if (decks) storage.setItem(TV_KEY, JSON.stringify(publicView(state, decks)));
        storage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) { /* quota — ignore */ }
    }
    function emit(meta) { persist(); listeners.forEach(function (fn) { fn(state, meta || {}); }); }
    var actions = buildActions(function () { return decks; }, now);
    function dispatch(name) {
      var fn = actions[name]; if (!fn) throw HeistError('Unknown action ' + name);
      var args = Array.prototype.slice.call(arguments, 1);
      var draft = clone(state);
      var ret = fn.apply(null, [draft].concat(args));
      if (!TRANSIENT[name]) { history.push(JSON.stringify(state)); if (history.length > maxUndo) history.shift(); }
      state = draft;
      emit({ action: name, ret: ret });
      return ret;
    }
    function undo() {
      if (!history.length) return false;
      var timer = state.timer, settings = state.settings;
      state = JSON.parse(history.pop());
      state.timer = timer; state.settings.muted = settings.muted; state.settings.snow = settings.snow;
      emit({ action: 'undo' }); return true;
    }
    function reset() { history.push(JSON.stringify(state)); state = createInitialState(); emit({ action: 'reset' }); }
    function exportJSON() { return JSON.stringify({ app: 'holiday-heist', v: 1, exportedAt: new Date(now()).toISOString(), state: state }, null, 2); }
    function importJSON(text) {
      var obj = JSON.parse(text);
      var st = obj && obj.state ? obj.state : obj;
      if (!st || st.v !== 1 || !Array.isArray(st.players)) throw HeistError('Not a Holiday Heist backup');
      history.push(JSON.stringify(state)); state = migrate(st); emit({ action: 'import' });
    }
    function replace(st) { state = migrate(st); listeners.forEach(function (fn) { fn(state, { action: 'external' }); }); }
    load();
    return {
      getState: function () { return state; },
      dispatch: dispatch, undo: undo, reset: reset, canUndo: function () { return history.length > 0; },
      undoDepth: function () { return history.length; },
      exportJSON: exportJSON, importJSON: importJSON, replace: replace, reload: function () { load(); emit({ action: 'reload' }); },
      // v1.1.0: pick up a change another window (Host or TV) already saved — no re-persist, no echo
      adopt: function () { load(); listeners.forEach(function (fn) { fn(state, { action: 'external' }); }); },
      subscribe: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; },
      publicView: function () { return publicView(state, decks); },
      persist: persist
    };
  }
  function buildActions(getDecks, now) {
    function d() { return getDecks(); }
    var A = {
      addPlayer: addPlayer, addPlayers: addPlayers, renamePlayer: renamePlayer, setPlayerGen: setPlayerGen, removePlayer: removePlayer, movePlayer: movePlayer,
      setChips: setChips, adjustChips: adjustChips, resetAllChips: resetAllChips, loadSample: loadSample,
      autoTeams: autoTeams, addTeam: addTeam, removeTeam: removeTeam, renameTeam: renameTeam, setTeamColor: setTeamColor, assignTeam: assignTeam,
      addGift: addGift, editGift: editGift, removeGift: removeGift,
      setPhase: setPhase, showRules: showRules, setOverlay: setOverlay,
      lcrStartRound: lcrStartRound, lcrSetRoller: lcrSetRoller, lcrApplyRoll: lcrApplyRoll, lcrAddPot: lcrAddPot, lcrSetPot: lcrSetPot, lcrAwardPot: lcrAwardPot, lcrSetRound: lcrSetRound, lcrNextRoller: lcrAdvanceRoller, lcrRollStep: lcrRollStep, lcrRollBack: lcrRollBack, lcrSkipPlayer: lcrPassDice,
      setWager: setWager, setPayoutMode: setPayoutMode, resolveTeam: resolveTeam,
      triviaSelect: function (s, id) { return triviaSelect(s, d(), id); }, triviaNext: function (s, era) { roundGuard(s, 'trivia'); return triviaNext(s, d(), era); },
      setTriviaTotal: function (s, v) { return setRoundTotal(s, 'trivia', v); }, setPriceTotal: function (s, v) { return setRoundTotal(s, 'price', v); },
      triviaPlayMore: function (s, era) { playMore(s, 'trivia'); return triviaForward(s, d(), era); }, pricePlayMore: function (s, decade) { playMore(s, 'price'); return priceForward(s, d(), decade); },
      triviaReveal: triviaReveal, triviaHide: triviaHide, addCustomTrivia: addCustomTrivia, setEraFilter: function (s, e) { s.trivia.eraFilter = e || 'all'; },
      triviaShowQuestion: triviaShowQuestion, triviaHideQuestion: triviaHideQuestion, triviaPrev: function (s) { return triviaPrev(s, d()); }, triviaForward: function (s, era) { return triviaForward(s, d(), era); },
      pricePrev: function (s) { return pricePrev(s, d()); }, priceForward: function (s, decade) { return priceForward(s, d(), decade); }, priceHide: priceHide,
      auctionStep: auctionStep, turnStep: turnStep, truthsStep: truthsStep, setScenes: function (s, m) { s.settings.scenes = !!m; },
      priceSelect: function (s, id) { return priceSelect(s, d(), id); }, priceNext: function (s, decade) { roundGuard(s, 'price'); return priceNext(s, d(), decade); },
      priceSetGuess: priceSetGuess, priceReveal: function (s) { return priceReveal(s, d()); }, priceAutoScore: function (s) { return priceAutoScore(s, d()); },
      truthsSetPresenter: truthsSetPresenter, truthsSetLabel: truthsSetLabel, truthsPrompt: truthsPrompt, truthsSetLie: truthsSetLie, truthsReveal: truthsReveal, truthsResult: truthsResult,
      auctionSelect: auctionSelect, auctionNext: auctionNext, auctionBid: auctionBid, auctionSetLeader: auctionSetLeader, auctionSell: auctionSell,
      claimLeftover: claimLeftover, autoAssignLeftovers: autoAssignLeftovers,
      swapStart: swapStart, swapAction: swapAction, lastCallStart: lastCallStart, lastCallAction: lastCallAction,
      setMuted: function (s, m) { s.settings.muted = !!m; }, setSnow: function (s, m) { s.settings.snow = !!m; }, setLedgerOnTv: function (s, m) { s.settings.showLedgerOnTv = !!m; },
      timerSet: function (s, secs, label) { timerSet(s, secs, label, now()); }, timerStart: function (s) { timerStart(s, now()); }, timerPause: function (s) { timerPause(s, now()); },
      timerReset: timerReset, timerAdd: function (s, secs) { timerAdd(s, secs, now()); }, timerTick: function (s) { return timerTick(s, now()); }, timerDismiss: timerDismiss
    };
    // v1.1.3: moving the game on (Next Question / Next Item / Next Roll / next turn / new round) clears a finished TIME'S UP!
    Object.keys(A).forEach(function (k) {
      if (!CLEARS_TIMESUP[k]) return; var fn = A[k];
      A[k] = function (s) { var r = fn.apply(null, arguments); if (s.timer && timerRemaining(s.timer, now()) <= 0 && s.timer.startedOnce) s.timer.dismissed = true; return r; };
    });
    return A;
  }
  var CLEARS_TIMESUP = { setPhase: 1, triviaNext: 1, triviaForward: 1, triviaPrev: 1, triviaPlayMore: 1, triviaShowQuestion: 1, priceNext: 1, priceForward: 1, pricePrev: 1, pricePlayMore: 1,
    lcrRollStep: 1, lcrRollBack: 1, lcrNextRoller: 1, lcrSkipPlayer: 1, lcrApplyRoll: 1, lcrSetRound: 1, lcrAwardPot: 1, truthsStep: 1, auctionStep: 1, auctionNext: 1, turnStep: 1, swapAction: 1, lastCallAction: 1 };

  var api = {
    STORAGE_KEY: STORAGE_KEY, TV_KEY: TV_KEY, UNDO_KEY: UNDO_KEY, START_CHIPS: START_CHIPS, STEAL_COST: STEAL_COST, SHIELD_COST: SHIELD_COST,
    LAST_CALL_MIN: LAST_CALL_MIN, WAGER_MIN: WAGER_MIN, WAGER_MAX: WAGER_MAX, LCR_ROUNDS: LCR_ROUNDS, PHASES: PHASES, RULE_CARDS: RULE_CARDS, TEAM_PRESETS: TEAM_PRESETS,
    HeistError: HeistError, clone: clone, createInitialState: createInitialState, createStore: createStore,
    player: player, team: team, gift: gift, giftOf: giftOf, seatIndex: seatIndex, leftOf: leftOf, rightOf: rightOf, teamChips: teamChips, giftlessPlayers: giftlessPlayers,
    addPlayer: addPlayer, addPlayers: addPlayers, removePlayer: removePlayer, movePlayer: movePlayer, setChips: setChips, adjustChips: adjustChips, loadSample: loadSample,
    autoTeams: autoTeams, assignTeam: assignTeam, addGift: addGift, editGift: editGift, formatClue: formatClue, setPhase: setPhase, showRules: showRules, defaultRuleCard: defaultRuleCard,
    lcrStartRound: lcrStartRound, lcrApplyRoll: lcrApplyRoll, lcrAddPot: lcrAddPot, lcrAwardPot: lcrAwardPot, lcrSuggestWinner: lcrSuggestWinner, lcrDiceFor: lcrDiceFor,
    setWager: setWager, resolveTeam: resolveTeam, distributeTeamDelta: distributeTeamDelta, teamResult: teamResult, roundKey: roundKey,
    clampTotal: clampTotal, roundInfo: roundInfo, roundLimit: roundLimit, migrateState: migrateState, ROUND_MAX: ROUND_MAX, DEFAULT_TRIVIA_TOTAL: DEFAULT_TRIVIA_TOTAL, DEFAULT_PRICE_TOTAL: DEFAULT_PRICE_TOTAL,
    triviaSelect: triviaSelect, priceNext: priceNext, triviaNext: triviaNext, triviaReveal: triviaReveal, triviaHide: triviaHide, triviaStage: triviaStage, triviaShowQuestion: triviaShowQuestion, triviaHideQuestion: triviaHideQuestion, triviaPrev: triviaPrev, triviaForward: triviaForward, triviaTopic: triviaTopic, triviaPeriod: triviaPeriod,
    pricePrev: pricePrev, priceForward: priceForward, priceHide: priceHide, lcrSetRound: lcrSetRound, lcrAdvanceRoller: lcrAdvanceRoller, auctionStep: auctionStep, turnStep: turnStep, truthsStep: truthsStep, triviaFind: triviaFind, addCustomTrivia: addCustomTrivia,
    scorePrice: scorePrice, priceFind: priceFind, priceSelect: priceSelect, priceSetGuess: priceSetGuess, priceReveal: priceReveal, priceAutoScore: priceAutoScore,
    truthsSetPresenter: truthsSetPresenter, truthsSetLie: truthsSetLie, truthsReveal: truthsReveal, truthsResult: truthsResult,
    auctionSelect: auctionSelect, auctionNext: auctionNext, auctionBid: auctionBid, auctionSetLeader: auctionSetLeader, auctionSell: auctionSell, claimLeftover: claimLeftover, autoAssignLeftovers: autoAssignLeftovers,
    swapStart: swapStart, swapActive: swapActive, canSteal: canSteal, swapAction: swapAction, lastCallStart: lastCallStart, lastCallActive: lastCallActive, lastCallAction: lastCallAction,
    superlatives: superlatives, timerSet: timerSet, timerStart: timerStart, timerPause: timerPause, timerReset: timerReset, timerAdd: timerAdd, timerTick: timerTick, timerDismiss: timerDismiss, lcrNextInfo: lcrNextIndex, lcrRollStep: lcrRollStep, lcrRollBack: lcrRollBack, lcrPassDice: lcrPassDice, LCR_ROLLS: LCR_ROLLS, timerRemaining: timerRemaining, timerState: timerState,
    publicView: publicView
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HeistEngine = api;
})(typeof self !== 'undefined' ? self : this);
