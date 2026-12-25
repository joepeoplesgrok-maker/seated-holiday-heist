/* The Peoples Seated Holiday Heist — game engine (pure logic, no DOM).
 * Runs in the browser (window.HeistEngine) and in Node (module.exports) for unit tests.
 * Every mutating action takes a draft state `s` and mutates it; the Store clones,
 * applies, persists, and keeps a full-state undo stack.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'holiday_heist_v1';
  var ROUND_MAX = 300, DEFAULT_TRIVIA_TOTAL = 6, DEFAULT_PRICE_TOTAL = 6; // v1.1.4: 6 + 6 keeps chip stacks balanced (still 1–300 / no limit)
  var TV_KEY = 'holiday_heist_v1_tv';
  var UNDO_KEY = 'holiday_heist_v1_undo';
  var START_CHIPS = 5;
  var STEAL_COST = 4, SHIELD_COST = 5, LAST_CALL_MIN = 6, AUCTION_LOCK_COST = 3, COUNTER_SHIELD_COST = 5, SPOT_BONUS = 1; // v1.1.4 balance
  var WAGER_MIN = 1, WAGER_MAX = 5;
  var LCR_ROUNDS = 1, LCR_IN_FRONT = 3, LCR_ROLLS = 3; // v1.1.4: Holiday Dice = ONE trip around the circle, 3 rolls per player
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
      settings: defaultSettings(),
      tv: { overlay: null, ruleCard: 'overview', transition: null, scoreFlash: null, burst: null, bonusPrompt: false },
      lcr: { round: 1, pot: 0, rollerId: null, inPlay: {}, winners: [], lastRoll: null, done: false, rollInTurn: 1, circleDone: false, rolled: [], chipPrompt: false, startTotal: 0 },
      roundSnap: null,
      l2: { wagers: {}, results: {}, payoutMode: 'split' },
      trivia: { currentId: null, revealed: false, stage: 'wager', used: [], custom: [], eraFilter: 'all', bonusPot: 0, order: [], marks: {} },
      price: { currentId: null, revealed: false, used: [], guesses: {}, result: null, archive: {}, order: [], custom: [] },
      truths: { teamId: null, playerId: null, labels: ['', '', ''], prompt: null, showPrompt: false, lieIdx: null, revealed: false, outcome: null, done: [], spotted: {} },
      auction: { giftId: null, bid: 0, leaderId: null, lastSold: null },
      swap: { order: [], idx: 0, done: false, lastAction: null, orderMode: 'low', noStealBack: {} },
      lastcall: { queue: [], idx: 0, done: false, pending: null, lookFrom: -1, near: [] },
      rehearsal: null,
      quest: null,
      pie: { on: false, backAt: '', backAtMs: null, since: null, wasRunning: false },
      joinedChips: 0,
      prior: { trivia: [], price: [], year: null },
      stats: { spent: {}, steals: {}, shields: {}, timesStolenFrom: {} },
      flash: null,
      log: [],
      timer: { duration: 45, remaining: 45000, running: false, endsAt: null, label: 'Ready', startedOnce: false, dismissed: false, armedFor: null }
    };
  }

  function nextId(s, prefix) { return prefix + (s.seq++); }
  function log(s, msg, kind) {
    s.log.unshift({ t: Date.now(), msg: msg, k: kind || 'info' });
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
  function removePlayer(s, id, opts) {
    opts = opts || {};
    var i = seatIndex(s, id); if (i < 0) throw HeistError('Unknown player');
    var p = s.players[i], held = giftOf(s, id), started = (s.phase !== 'welcome' && s.phase !== 'lobby') || !!held;
    if (started && held && !opts.confirmed) {
      var e = HeistError(p.name + ' is holding Gift #' + held.num + (held.frozen ? ' (Frozen)' : '') + '. Removing them sends the gift back under the tree and moves their ' + p.chips + ' chips to the bank. Confirm to continue.');
      e.needsConfirm = true; throw e;
    }
    s.players.splice(i, 1);
    s.gifts.forEach(function (g) { if (g.ownerId === id) { g.ownerId = null; if (g.status === 'owned') g.status = 'wrapped'; g.frozen = false; g.chain = []; } });
    s.teams.forEach(function (t) { t.memberIds = t.memberIds.filter(function (m) { return m !== id; }); });
    if (started) { // mid-game: their chips go to the bank (never vanish) and every running turn order forgets them
      s.bank += p.chips; if (s.lcr) s.lcr.startTotal = Math.max(0, (s.lcr.startTotal || 0) - p.chips);
      log(s, p.name + ' leaves the game' + (held ? ' — Gift #' + held.num + ' goes back under the tree' : '') + (p.chips ? ' · ' + p.chips + ' chips to the bank' : ''), 'info');
    }
    if (s.lcr) {
      delete s.lcr.inPlay[id]; s.lcr.rolled = s.lcr.rolled.filter(function (x) { return x !== id; });
      if (s.lcr.rollerId === id) {
        var nxt = null, n = s.players.length;
        for (var k = 0; k < n; k++) { var c = s.players[(i + k) % n]; if ((s.lcr.inPlay[c.id] || 0) > 0) { nxt = c.id; break; } }
        s.lcr.rollerId = nxt; s.lcr.rollInTurn = 1;
        if (!nxt && s.phase === 'lcr' && !s.lcr.done && started) lcrFinish(s);
      }
    }
    var sw = s.swap; if (sw && sw.order.length) {
      var before = sw.order.slice(0, sw.idx).filter(function (x) { return x === id; }).length;
      sw.order = sw.order.filter(function (x) { return x !== id; }); sw.idx = Math.max(0, sw.idx - before);
      if (sw.lastAction && (sw.lastAction.pid === id || sw.lastAction.target === id)) sw.lastAction = null;
    }
    Object.keys(sw.noStealBack || {}).forEach(function (k) { var g = gift(s, sw.noStealBack[k]); if (k === id || !g || g.ownerId == null) delete sw.noStealBack[k]; });
    var lc = s.lastcall; if (lc && lc.queue.length) {
      var lb = lc.queue.slice(0, lc.idx).filter(function (x) { return x === id; }).length;
      var lookCut = lc.lookFrom >= 0 ? lc.queue.slice(0, lc.lookFrom).filter(function (x) { return x === id; }).length : 0;
      lc.queue = lc.queue.filter(function (x) { return x !== id; }); lc.idx = Math.max(0, lc.idx - lb);
      if (lc.lookFrom >= 0) lc.lookFrom = Math.max(0, lc.lookFrom - lookCut);
      if (lc.pending && (lc.pending.thief === id || lc.pending.victim === id)) lc.pending = null;
      if (lc.idx >= lc.queue.length) lc.done = true;
    }
    if (lc && Array.isArray(lc.near)) lc.near = lc.near.filter(function (x) { return x.id !== id; });
    if (s.auction) { if (s.auction.leaderId === id) s.auction.leaderId = null; if (s.auction.lastSold && s.auction.lastSold.pid === id) s.auction.lastSold = null; }
    if (s.truths && s.truths.playerId === id) s.truths.playerId = null;
    if (started && s.phase === 'swap' && s.swap.order.length && s.swap.idx >= s.swap.order.length && !s.swap.done) { s.swap.done = true; lastCallStart(s); s.phase = 'lastcall'; s.tv.overlay = null; }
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

  /* v1.4.0 Pause for Pie: a TV intermission. It pauses the timer, dims the card, plays music + the photo slideshow and shows a big
   * "back at" time. It never changes the phase, the round or any score, and the TV view carries nothing that was hidden before.
   * Resume puts the timer back exactly where it stopped. */
  function fmtClock(ms) { try { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  function pieStart(s, now, minutes) {
    if (s.pie && s.pie.on) throw HeistError('Pause for Pie is already on');
    now = now == null ? Date.now() : now;
    var mins = minutes == null ? 15 : Math.max(1, Math.min(180, int(minutes)));
    var was = !!s.timer.running; timerPause(s, now);
    s.pie = { on: true, backAt: fmtClock(now + mins * 60000), backAtMs: now + mins * 60000, since: now, wasRunning: was };
    log(s, 'Pause for Pie — back at ' + s.pie.backAt, 'info');
    return s.pie.backAt;
  }
  function pieSetBack(s, text) {
    if (!s.pie.on) throw HeistError('Start Pause for Pie first');
    text = String(text == null ? '' : text).trim().slice(0, 14);
    if (!text) throw HeistError('Type a time like 8:45 PM');
    s.pie.backAt = text; s.pie.backAtMs = null; return text;
  }
  function pieNudge(s, mins, now) {
    if (!s.pie.on) throw HeistError('Start Pause for Pie first');
    var base = s.pie.backAtMs || (now == null ? Date.now() : now);
    s.pie.backAtMs = base + int(mins) * 60000; s.pie.backAt = fmtClock(s.pie.backAtMs); return s.pie.backAt;
  }
  function pieEnd(s, now) {
    if (!s.pie.on) throw HeistError('Not on a pie break');
    var was = s.pie.wasRunning; s.pie = { on: false, backAt: '', backAtMs: null, since: null, wasRunning: false };
    if (was && s.timer.remaining > 0) timerStart(s, now == null ? Date.now() : now);
    log(s, 'Back from pie — the game picks up exactly where it stopped', 'info');
  }

  /* v1.4.0 gift steal-chain: who has held each gift, e.g. Mike → Ana → Chris */
  function chainMove(g, from, to) {
    if (!g.chain || !g.chain.length) g.chain = from ? [{ id: from.id, name: from.name }] : [];
    g.chain.push({ id: to.id, name: to.name }); if (g.chain.length > 12) g.chain.splice(1, g.chain.length - 12);
  }
  function chainNames(g) { return (g.chain || []).map(function (c) { return c.name; }); }

  /* v1.4.0 late arrivals, mid-game sit-outs and safe removal */
  function removeInfo(s, id) {
    var p = mustPlayer(s, id), g = giftOf(s, id);
    return { id: id, name: p.name, chips: p.chips, giftNum: g ? g.num : null, giftContents: g ? g.contents : '', frozen: !!(g && g.frozen), started: (s.phase !== 'welcome' && s.phase !== 'lobby') || !!g };
  }
  function joinMidGame(s, opts) {
    opts = opts || {};
    if (s.phase === 'welcome' || s.phase === 'lobby') throw HeistError('The game has not started — use Add players in the lobby');
    var name = String(opts.name || '').trim(); if (!name) throw HeistError('Late arrival needs a name');
    var chips = opts.chips == null || opts.chips === '' ? START_CHIPS : int(opts.chips);
    if (chips < 0 || chips > 60) throw HeistError('Starting chips: 0–60');
    var mode = opts.mode === 'watch' ? 'watch' : 'sit';
    if (mode === 'sit' && s.phase === 'lcr' && s.lcr.done) throw HeistError('Holiday Dice is finished — choose "Watch until next level"');
    if (opts.teamId && !team(s, opts.teamId)) throw HeistError('Unknown team');
    var og = null; if (opts.giftId) { og = gift(s, opts.giftId); if (!og || og.status !== 'wrapped') throw HeistError('That gift is not available'); }
    var p = addPlayer(s, name, { chips: chips, gen: opts.gen });
    if (opts.teamId) assignTeam(s, p.id, opts.teamId);
    s.joinedChips = (s.joinedChips || 0) + chips;
    var front = 0;
    if (s.phase === 'lcr') {
      front = mode === 'sit' ? Math.max(0, Math.min(chips, LCR_IN_FRONT, opts.front == null || opts.front === '' ? LCR_IN_FRONT : int(opts.front))) : 0;
      s.lcr.inPlay[p.id] = front; s.lcr.startTotal += chips;
      if (mode === 'sit' && front === 0) mode = 'watch';
    }
    if (mode === 'watch') p.sitOut = { kind: 'level', phase: s.phase };
    log(s, p.name + ' joins mid-game with ' + chips + ' chip' + (chips === 1 ? '' : 's') + (s.phase === 'lcr' && mode === 'sit' ? ' (' + front + ' in front for dice)' : mode === 'watch' ? ' — watching until the next level' : ''), 'info');
    if (og) claimLeftover(s, p.id, og.id, { override: true });
    return p;
  }
  function seatNow(s, pid) { var p = mustPlayer(s, pid); if (!p.sitOut) return false; delete p.sitOut; log(s, p.name + ' is back in the game', 'info'); return true; }
  function sitOutTurn(s) {
    var ph = s.phase, id, p;
    s.stats.sitOuts = s.stats.sitOuts || {};
    if (ph === 'lcr') {
      if (s.lcr.done) throw HeistError('Holiday Dice is finished');
      id = s.lcr.rollerId; if (!id) throw HeistError('No one is rolling yet');
      p = mustPlayer(s, id);
      bump(s.stats.sitOuts, id, 1);
      log(s, p.name + ' sits out this turn — keeps ' + (s.lcr.inPlay[id] || 0) + ' chips in front and their seat', 'pass');
      lcrPassDice(s); return id;
    }
    var msg;
    if (ph === 'swap') {
      id = swapActive(s); if (!id) throw HeistError('The circle is finished');
      p = mustPlayer(s, id); swapAction(s, 'pass'); msg = p.name + ' sits out this turn — keeps their gift and seat';
    } else if (ph === 'lastcall') {
      id = lastCallActive(s); if (!id) throw HeistError('Last Call is finished');
      if (s.lastcall.pending) throw HeistError('Finish the Counter-Shield choice first');
      p = mustPlayer(s, id); lastCallAction(s, 'pass'); msg = p.name + ' sits out this turn — keeps their gift and seat';
    } else throw HeistError('Sit out is for Holiday Dice and the steal rounds');
    bump(s.stats.sitOuts, id, 1);
    if (s.log.length) s.log[0].msg = msg; if (s.flash) s.flash.text = msg;
    return id;
  }

  /* ---------------- Phases ---------------- */
  /* v1.4.3 game picker. settings.games = which games are played tonight. Steal & Shield (and its Last Call / Last Look /
   * Lock at Auction) steals gifts that are won at the auction, so it is only ON when the Gift Auction is ON too. */
  var GAMES = [
    { id: 'dice', label: 'Holiday Dice', phases: ['lcr'] },
    { id: 'trivia', label: 'Christmas Trivia', phases: ['trivia'] },
    { id: 'price', label: 'Vintage Price Is Right', phases: ['price'] },
    { id: 'truths', label: 'Two Truths & a Holiday Lie', phases: ['truths'] },
    { id: 'auction', label: 'Gift Auction', phases: ['auction'] },
    { id: 'steal', label: 'Steal & Shield', phases: ['swap', 'lastcall'] }
  ];
  var JOSEPH_GAMES = { dice: true, trivia: true, price: true, truths: false, auction: true, steal: false };
  var PHASE_GAME = { lcr: 'dice', trivia: 'trivia', price: 'price', truths: 'truths', auction: 'auction', swap: 'steal', lastcall: 'steal' };
  var ENTER_LABEL = { lcr: 'Start Level 1 →', trivia: 'On to Trivia →', price: 'On to Price Is Right →', truths: 'On to Two Truths →', auction: 'On to the Auction →', swap: 'On to Steal & Shield →', lastcall: 'On to Last Call →', recap: 'Heist Recap →' };
  function allGames() { return { dice: true, trivia: true, price: true, truths: true, auction: true, steal: true }; }
  function defaultGames() { // HEIST_DEFAULT_GAMES is only set by the automated tests
    var o = typeof globalThis !== 'undefined' ? globalThis.HEIST_DEFAULT_GAMES : null; return clone(o || JOSEPH_GAMES);
  }
  function gamesOf(s) { // effective picks
    var g = (s && s.settings && s.settings.games) || allGames(), out = {};
    GAMES.forEach(function (x) { out[x.id] = g[x.id] !== false; });
    if (!out.auction) out.steal = false;
    return out;
  }
  function gameOn(s, id) { return gamesOf(s)[id] !== false; }
  function gameCount(s) { var g = gamesOf(s); return GAMES.filter(function (x) { return g[x.id]; }).length; }
  function phaseOn(s, phase) { var g = PHASE_GAME[phase]; return !g || gameOn(s, g); }
  function nextPhase(s, from) { // the first later phase whose game is on (recap is always on)
    var i = PHASES.indexOf(from);
    for (var k = i + 1; k < PHASES.length; k++) if (phaseOn(s, PHASES[k])) return PHASES[k];
    return 'recap';
  }
  function resolvePhase(s, phase) { return PHASES.indexOf(phase) >= 0 && !phaseOn(s, phase) ? nextPhase(s, phase) : phase; }
  function enterLabel(s, from) { return ENTER_LABEL[nextPhase(s, from)] || 'Next →'; }
  function undoLocks(s) { // Steal & Shield off → a Lock at Auction protects against nothing, so give the chips back
    s.gifts.forEach(function (g) {
      if (!g.lockedAtAuction) return;
      var p = player(s, g.frozenBy), paid = g.lockPaid != null ? g.lockPaid : AUCTION_LOCK_COST;
      if (p) { p.chips += paid; s.bank = Math.max(0, s.bank - paid); if (s.stats.spent[p.id]) s.stats.spent[p.id] = Math.max(0, s.stats.spent[p.id] - paid); if (s.stats.shields[p.id]) s.stats.shields[p.id] -= 1; }
      g.frozen = false; g.frozenBy = null; g.lockedAtAuction = false; delete g.lockPaid;
      log(s, 'Lock on Gift #' + g.num + ' refunded — Steal & Shield is off', 'info');
    });
  }
  function setGame(s, id, on) {
    if (s.quest && s.quest.on) throw HeistError('Exit Trivia Only first');
    if (!GAMES.some(function (x) { return x.id === id; })) throw HeistError('Unknown game ' + id);
    on = !!on;
    if (id === 'steal' && on && !gameOn(s, 'auction')) throw HeistError('Steal & Shield needs the Gift Auction — the gifts are won there');
    var draft = clone(s.settings.games || allGames()); draft[id] = on;
    var probe = { settings: { games: draft } };
    if (!gameCount(probe)) throw HeistError('Keep at least one game checked');
    if (!phaseOn(probe, s.phase)) throw HeistError('That game is on screen right now — finish it or jump to another round first');
    var had = gamesOf(s);
    s.settings.games = draft;
    if (had.steal && !gameOn(s, 'steal')) undoLocks(s);
    if (had.trivia && !gameOn(s, 'trivia') && s.trivia.bonusPot > 0) { s.lcr.pot = (s.lcr.pot || 0) + s.trivia.bonusPot; s.trivia.bonusPot = 0; }
    if (s.tv && s.tv.overlay === 'bonus' && !gameOn(s, 'trivia')) s.tv.overlay = null;
    if (s.tv && !ruleCardOn(s, s.tv.ruleCard)) s.tv.ruleCard = 'overview';
    return gamesOf(s);
  }
  function ruleCardOn(s, card) { return !card || card === 'overview' || phaseOn(s, card); }

  function setPhase(s, phase) {
    if (s.quest && s.quest.on) throw HeistError('Trivia Only is running — tap Exit Trivia Only to get back to your game');
    if (PHASES.indexOf(phase) < 0) throw HeistError('Unknown phase ' + phase);
    phase = resolvePhase(s, phase); // v1.4.3: an unchecked game is skipped
    var prev = s.phase; s.phase = phase;
    if (prev !== phase) s.players.forEach(function (q) { if (q.sitOut && q.sitOut.kind === 'level') delete q.sitOut; }); // late arrivals who were watching sit in at the next level
    if (prev !== phase) s.roundSnap = snapRound(s, phase);
    if (phase === 'lcr' && prev !== 'lcr' && !Object.keys(s.lcr.inPlay).length) lcrStartRound(s);
    if (phase === 'swap' && !s.swap.order.length) swapStart(s);
    if (phase === 'lastcall' && !s.lastcall.queue.length && !s.lastcall.done) lastCallStart(s);
    s.tv.overlay = null;
    if (prev !== phase && s.lcr) s.lcr.chipPrompt = false; // v1.3.0: the chip re-count can open in any phase — never carry it across
  }
  // v1.1.4: what the table looked like when this round started — "Reset This Round" puts it back
  function snapRound(s, phase) {
    var chips = {}; s.players.forEach(function (p) { chips[p.id] = p.chips; });
    return { phase: phase, chips: chips, bank: s.bank, gifts: clone(s.gifts), stats: clone(s.stats), bonusPot: s.trivia.bonusPot || 0 };
  }
  function restoreSnap(s, snap, gifts) {
    if (!snap) return;
    s.players.forEach(function (p) { if (snap.chips[p.id] != null) p.chips = snap.chips[p.id]; });
    if (gifts) { s.bank = snap.bank; s.stats = clone(snap.stats); var byId = {}; snap.gifts.forEach(function (g) { byId[g.id] = g; }); s.gifts = s.gifts.map(function (g) { return byId[g.id] ? clone(byId[g.id]) : g; }); }
  }
  function clearResults(s, prefix) { Object.keys(s.l2.results).forEach(function (k) { if (k.indexOf(prefix) === 0) delete s.l2.results[k]; }); }
  function resetRound(s) {
    var ph = s.phase, snap = s.roundSnap && s.roundSnap.phase === ph ? s.roundSnap : null, base = createInitialState();
    if (ph === 'lcr') { restoreSnap(s, snap); s.lcr = base.lcr; lcrStartRound(s); }
    else if (ph === 'trivia') { restoreSnap(s, snap); clearResults(s, 'trivia:'); s.l2.wagers = {}; var c = s.trivia.custom, f = s.trivia.eraFilter, o = s.trivia.order; s.trivia = base.trivia; s.trivia.custom = c; s.trivia.eraFilter = f; s.trivia.order = o; s.trivia.bonusPot = snap ? snap.bonusPot : 0; }
    else if (ph === 'price') { restoreSnap(s, snap); clearResults(s, 'price:'); s.l2.wagers = {}; var po = s.price.order, pc = s.price.custom; s.price = base.price; s.price.order = po; s.price.custom = pc || []; }
    else if (ph === 'truths') { restoreSnap(s, snap); clearResults(s, 'truths:'); s.l2.wagers = {}; s.truths = base.truths; if (s.teams.length) s.truths.teamId = s.teams[0].id; }
    else if (ph === 'auction') { restoreSnap(s, snap, true); s.auction = base.auction; }
    else if (ph === 'swap') { restoreSnap(s, snap, true); s.swap = base.swap; swapStart(s); }
    else if (ph === 'lastcall') { restoreSnap(s, snap, true); s.lastcall = base.lastcall; lastCallStart(s); }
    else throw HeistError('Nothing to reset on this screen');
    s.tv.overlay = null;
    log(s, 'Round reset — ' + ph + ' is back to its start', 'info');
    return ph;
  }
  // v1.1.4 Reset Whole Game: fresh night (5 chips each, back to the Lobby) — roster, teams, gifts and custom questions stay
  function resetGame(s) {
    var base = createInitialState();
    var keep = { players: s.players, teams: s.teams, gifts: s.gifts, seq: s.seq, settings: s.settings, custom: s.trivia.custom, priceCustom: s.price.custom, prior: s.prior };
    Object.keys(base).forEach(function (k) { s[k] = base[k]; });
    s.players = keep.players.map(function (p) { p.chips = START_CHIPS; return p; });
    s.teams = keep.teams; s.seq = keep.seq; s.settings = keep.settings; s.trivia.custom = keep.custom; s.price.custom = keep.priceCustom || []; s.prior = keep.prior || s.prior;
    s.gifts = keep.gifts.map(function (g) { g.ownerId = null; g.status = 'wrapped'; g.frozen = false; g.soldFor = null; g.leftover = false; g.stolenCount = 0; g.contents = ''; g.chain = []; return g; });
    s.phase = 'lobby';
    log(s, 'New game — everyone is back to ' + START_CHIPS + ' chips', 'info');
  }
  function showRules(s, card) { if (card && RULE_CARDS.indexOf(card) < 0) throw HeistError('Unknown rules card'); if (card && !ruleCardOn(s, card)) card = 'overview'; s.tv.overlay = 'rules'; if (card) s.tv.ruleCard = card; }
  function setOverlay(s, ov) { s.tv.overlay = ov || null; if (ov !== 'transition') s.tv.transition = null; }
  function defaultRuleCard(phase) { return { welcome: 'overview', lobby: 'overview', lcr: 'lcr', trivia: 'trivia', price: 'price', truths: 'truths', auction: 'auction', swap: 'swap', lastcall: 'swap', recap: 'overview' }[phase] || 'overview'; }
  function ruleCardFor(s) { var c = defaultRuleCard(s.phase); return ruleCardOn(s, c) ? c : 'overview'; }

  /* ---------------- Level 1: Left-Right-Center ---------------- */
  function lcrStartRound(s) {
    s.lcr.inPlay = {};
    s.players.forEach(function (p) { s.lcr.inPlay[p.id] = Math.min(LCR_IN_FRONT, p.chips); });
    s.lcr.lastRoll = null;
    var first = s.players.filter(function (p) { return s.lcr.inPlay[p.id] > 0; })[0];
    s.lcr.rollerId = first ? first.id : null;
    s.lcr.rollInTurn = 1; s.lcr.circleDone = false; s.lcr.done = false; s.lcr.rolled = []; s.lcr.chipPrompt = false; s.lcr.round = 1;
    s.lcr.startTotal = s.players.reduce(function (a, p) { return a + p.chips; }, 0) + (s.lcr.pot || 0);
  }
  function lcrSetRoller(s, pid) { mustPlayer(s, pid); if (s.lcr.done) throw HeistError('Holiday Dice is finished — use ← Prev or Undo to reopen it'); s.lcr.rollerId = pid; s.lcr.rollInTurn = 1; }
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
    if (s.lcr.done) throw HeistError('Holiday Dice is finished — everyone has rolled');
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
  /* v1.1.4: ONE trip around the circle. Each player takes 3 rolls (Roll 1 → 2 → 3), then the dice pass to the next
   * seat with chips in front. After the last player's Roll 3 of 3 Holiday Dice is finished and the
   * "Update Chip Totals" prompt opens (dice and chips are physical — the table's real counts win). */
  function lcrNextIndex(s) { // next seat with chips in front, and whether we wrapped past the end of the circle
    var n = s.players.length, i = seatIndex(s, s.lcr.rollerId);
    for (var k = 1; k <= n; k++) { var j = (i + k) % n; if ((s.lcr.inPlay[s.players[j].id] || 0) > 0) return { id: s.players[j].id, wrapped: i < 0 || j <= i }; }
    return { id: null, wrapped: true };
  }
  function lcrFinish(s) {
    s.lcr.done = true; s.lcr.circleDone = true; s.lcr.rollInTurn = lcrRolls(s); s.lcr.chipPrompt = true;
    log(s, 'Holiday Dice finished — everyone has rolled. Update the chip totals!', 'dice');
  }
  function lcrPassDice(s) {
    if (!s.players.length) throw HeistError('Add players first');
    if (s.lcr.done) throw HeistError('Holiday Dice is finished — everyone has rolled');
    if (!s.lcr.rollerId) { var f = s.players.filter(function (p) { return (s.lcr.inPlay[p.id] || 0) > 0; })[0]; s.lcr.rollerId = f ? f.id : s.players[0].id; s.lcr.rollInTurn = 1; return s.lcr.rollerId; }
    if (s.lcr.rolled.indexOf(s.lcr.rollerId) < 0) s.lcr.rolled.push(s.lcr.rollerId);
    var nx = lcrNextIndex(s);
    if (nx.wrapped) { lcrFinish(s); return s.lcr.rollerId; }
    s.lcr.rollerId = nx.id; s.lcr.rollInTurn = 1;
    return s.lcr.rollerId;
  }
  function lcrRollStep(s) {
    if (s.lcr.done) throw HeistError('Holiday Dice is finished — everyone has rolled');
    var r = s.lcr.rollInTurn || 1, pid = s.lcr.rollerId;
    if (pid && r < lcrRolls(s) && (s.lcr.inPlay[pid] || 0) > 0) { s.lcr.rollInTurn = r + 1; return s.lcr.rollInTurn; }
    lcrPassDice(s); return s.lcr.rollInTurn;
  }
  function lcrRollBack(s) { // Prev: Roll 3 → 2 → 1 → previous player's Roll 3 (chip moves are reversed with Undo)
    if (!s.players.length) throw HeistError('Add players first');
    if (s.lcr.done) { s.lcr.done = false; s.lcr.circleDone = false; s.lcr.chipPrompt = false; s.lcr.rolled = s.lcr.rolled.filter(function (id) { return id !== s.lcr.rollerId; }); return s.lcr.rollInTurn; }
    var r = s.lcr.rollInTurn || 1;
    if (r > 1) { s.lcr.rollInTurn = r - 1; return s.lcr.rollInTurn; }
    var n = s.players.length, i = seatIndex(s, s.lcr.rollerId);
    for (var k = 1; k < n; k++) { var j = i - k; if (j < 0) break; var pid = s.players[j].id; if ((s.lcr.inPlay[pid] || 0) > 0) { s.lcr.rollerId = pid; s.lcr.rollInTurn = lcrRolls(s); s.lcr.rolled = s.lcr.rolled.filter(function (id) { return id !== pid; }); return s.lcr.rollInTurn; } }
    throw HeistError('Already at Player 1 · Roll 1 of 3');
  }
  function lcrProgress(s) { // "Player 3 of 12 · Roll 2 of 3"
    var active = s.players.filter(function (p) { return s.lcr.rolled.indexOf(p.id) >= 0 || (s.lcr.inPlay[p.id] || 0) > 0 || p.id === s.lcr.rollerId; });
    var idx = 0; active.forEach(function (p, i) { if (p.id === s.lcr.rollerId) idx = i + 1; });
    return { player: idx || 1, players: active.length, roll: s.lcr.rollInTurn || 1, rolls: lcrRolls(s), last: lcrNextIndex(s).wrapped };
  }
  // v1.1.4 end-of-dice prompt
  function chipPrompt(s, open) { s.lcr.chipPrompt = !!open; }
  function saveChipTotals(s, counts, goTrivia) {
    var changed = 0;
    Object.keys(counts || {}).forEach(function (pid) {
      var p = mustPlayer(s, pid), n = Math.max(0, int(counts[pid]));
      if (isNaN(n)) throw HeistError('Chip counts must be numbers');
      if (p.chips !== n) changed++;
      p.chips = n;
      if (s.lcr.inPlay[pid] != null) s.lcr.inPlay[pid] = Math.min(s.lcr.inPlay[pid], n);
    });
    s.lcr.chipPrompt = false;
    log(s, 'Chip totals updated (' + changed + ' changed)', 'info');
    if (goTrivia) {
      if (s.lcr.pot > 0 && !gameOn(s, 'trivia')) throw HeistError('Award the Center Pot (' + s.lcr.pot + ' chips) first — pick who gets it');
      startTransition(s, nextPhase(s, 'lcr'));
    }
    return changed;
  }
  function lcrPotToBonus(s) {
    if (!gameOn(s, 'trivia')) throw HeistError('Trivia is off tonight — award the pot to the last player holding chips');
    var pot = s.lcr.pot; if (pot <= 0) throw HeistError('The Center Pot is empty');
    s.trivia.bonusPot = (s.trivia.bonusPot || 0) + pot; s.lcr.pot = 0;
    log(s, pot + ' chip' + (pot === 1 ? '' : 's') + ' rolled into the Trivia Bonus Pot', 'info');
    return s.trivia.bonusPot;
  }
  function triviaAwardBonus(s, tids) { // one team gets it all, or several teams split it (remainder stays in the pot)
    tids = [].concat(tids || []).filter(Boolean);
    if (!tids.length) throw HeistError('Pick a team');
    var pot = s.trivia.bonusPot || 0; if (pot <= 0) throw HeistError('The Trivia Bonus Pot is empty');
    var share = Math.floor(pot / tids.length); if (share <= 0) throw HeistError('Not enough chips to split ' + tids.length + ' ways');
    tids.forEach(function (tid) { distributeTeamDelta(s, tid, share); });
    s.trivia.bonusPot = pot - share * tids.length;
    log(s, 'Trivia Bonus Pot: ' + tids.map(function (t) { return team(s, t).name; }).join(' + ') + ' +' + share + (tids.length > 1 ? ' each' : ''), 'win');
    return share;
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
  function lcrSetRound(s, r) { // v1.1.4: Holiday Dice has a single round — kept for old buttons / saves
    r = int(r); if (r !== 1) throw HeistError('Holiday Dice is one trip around the circle (no Round ' + r + ')');
    lcrStartRound(s);
  }
  function lcrAdvanceRoller(s) { return lcrPassDice(s); } // Next Player / Skip Player
  function lcrSuggestWinner(s) {
    var holders = s.players.filter(function (p) { return (s.lcr.inPlay[p.id] || 0) > 0; });
    return holders.length === 1 ? holders[0].id : null;
  }
  function lcrAwardPot(s, pid) {
    var p = mustPlayer(s, pid);
    var pot = s.lcr.pot;
    p.chips += pot;
    s.lcr.winners.push({ round: s.lcr.round, pid: pid, pot: pot });
    log(s, p.name + ' wins the Center Pot (' + pot + ' chips)', 'win');
    s.lcr.pot = 0;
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
    // v1.1.4 wager floor: a team with 0 chips still plays a free 1-chip "house" wager (win +1, miss costs nothing)
    var house = teamChips(s, tid) === 0;
    if (house) w = WAGER_MIN;
    var delta = win ? w : (house ? 0 : -w);
    var applied = delta ? distributeTeamDelta(s, tid, delta) : {};
    res[tid] = { wager: w, win: !!win, delta: delta, applied: applied, house: house };
    // v1.4.0: remember how far under the price a scored team was (data for the "Sharpest Price Guesser" award)
    if (key.indexOf('price:') === 0 && key === 'price:' + s.price.currentId && s.price.result && s.price.result.diffs && s.price.result.diffs[tid] != null) {
      res[tid].diff = s.price.result.diffs[tid];
      if (s.price.result.item) res[tid].item = s.price.result.item.name;
    }
    log(s, t.name + (win ? ' WIN +' : ' miss −') + (house && !win ? '0 (free house wager)' : w) + (house && win ? ' (house wager)' : '') + (s.settings.payoutMode === 'each' ? ' each' : ''), win ? 'win' : 'lose');
    return res[tid];
  }
  function teamChips(s, tid) { var t = team(s, tid); return t ? t.memberIds.reduce(function (a, id) { var p = player(s, id); return a + (p ? p.chips : 0); }, 0) : 0; }
  function houseWager(s, tid) { return teamChips(s, tid) === 0; }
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
    s.trivia.currentId = id; s.trivia.revealed = false; s.trivia.stage = 'wager'; s.trivia.marks = {};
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
    var pool = inOrder(deck.filter(function (q) { return s.trivia.used.indexOf(q.id) < 0 && (era === 'all' || q.era === era); }), s.trivia.order);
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
  function triviaReveal(s, now) {
    if (!s.trivia.currentId) throw HeistError('Pick a question first');
    s.trivia.revealed = true; s.trivia.stage = 'answer';
    timerPause(s, now || Date.now());
  }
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
  function priceDeck(s, decks) { return s && s.price && s.price.custom && s.price.custom.length ? decks.PRICE.concat(s.price.custom) : decks.PRICE; }
  function priceFind(decks, id, s) { var d = priceDeck(s, decks); for (var i = 0; i < d.length; i++) if (d[i].id === id) return d[i]; return null; }
  // v1.4.0 custom Price Is Right items: name, year, real price and a fun fact. They are never "seen last year" and always stay in the pool.
  function addCustomPrice(s, it) {
    it = it || {}; var name = String(it.name || '').trim(), year = int(it.year), price = Number(String(it.price == null ? '' : it.price).replace(/[$,\s]/g, ''));
    if (!name) throw HeistError('Custom item needs a name');
    if (!(year >= 1900 && year <= 2100)) throw HeistError('Enter the year (like 1975)');
    if (!isFinite(price) || price <= 0 || String(it.price).trim() === '') throw HeistError('Enter the price in dollars');
    price = Math.round(price * 100) / 100;
    var fun = String(it.fun || '').trim(), id = nextId(s, 'xp');
    var item = { id: id, name: name, year: year, price: price, decade: Math.floor(year / 10) * 10 + 's', desc: fun || name + ' (' + year + ')',
      note: 'Family item: ' + name + ' cost $' + price.toFixed(2) + ' in ' + year + '.', source: 'Family lore (custom item)', url: '', tier: price < 5 ? 'tiny' : price < 25 ? 'small' : price < 100 ? 'mid' : price < 1000 ? 'big' : 'grand', lane: price < 100 ? 'stocking' : 'showcase', custom: true };
    item.clue = item.desc; item.sourceUrl = '';
    s.price.custom.push(item); log(s, 'Added custom price item: ' + name, 'info');
    return item;
  }
  function priceSelect(s, decks, id) {
    if (!priceFind(decks, id, s)) throw HeistError('Unknown item');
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
    if (i >= 0 && i < u.length - 1) { priceSelect(s, decks, u[i + 1]); return priceFind(decks, u[i + 1], s); }
    roundGuard(s, 'price');
    return priceNext(s, decks, decade, rand);
  }
  function priceHide(s) { s.price.revealed = false; s.price.result = null; }
  // Next unused item. decade = '1950s'…'1980s' to stay in one decade; otherwise rotate decades evenly
  // (the decade with the fewest items used so far goes next), picking at random within it.
  function priceNext(s, decks, decade, rand) {
    decade = decade && decade !== 'all' ? decade : null; rand = rand || Math.random;
    var shuffled = s.price.order && s.price.order.length;
    var lane = s.settings.priceLane || 'stocking';
    var pool = inOrder(priceDeck(s, decks).filter(function (p) { return s.price.used.indexOf(p.id) < 0 && (!decade || p.decade === decade) && (lane === 'mixed' || priceLaneOf(p) === lane); }), s.price.order);
    if (!pool.length) throw HeistError((decade ? 'No unused ' + decade + ' items left' : 'All price items used') + (lane === 'mixed' ? '' : ' in the ' + (lane === 'stocking' ? 'Stocking' : 'Showcase') + ' lane — switch lanes in ⚙ Settings to keep going'));
    if (!decade) {
      var used = {}; s.price.used.forEach(function (id) { var p = priceFind(decks, id, s); if (p) used[p.decade] = (used[p.decade] || 0) + 1; });
      var min = Math.min.apply(null, pool.map(function (p) { return used[p.decade] || 0; }));
      pool = pool.filter(function (p) { return (used[p.decade] || 0) === min; });
    }
    var pick = shuffled ? pool[0] : pool[Math.floor(rand() * pool.length) % pool.length]; // v1.1.4: a shuffled deck deals in its stored order
    priceSelect(s, decks, pick.id); return pick;
  }
  /* v1.1.4 Shuffle: a Fisher-Yates order stored in state (so Host + TV agree and it survives reloads).
   * The era / decade filters and the balanced rotation still apply — they just walk the shuffled order. */
  function inOrder(list, order) {
    if (!order || !order.length) return list;
    var rank = {}; order.forEach(function (id, i) { rank[id] = i; });
    return list.map(function (x, i) { return { x: x, r: rank[x.id] != null ? rank[x.id] : order.length + i }; }).sort(function (a, b) { return a.r - b.r; }).map(function (o) { return o.x; });
  }
  function fisherYates(ids, rand) {
    rand = rand || Math.random; var a = ids.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  /* v1.4.0 shuffle modes, price lanes and last-year memory.
   * Family mix leans toward easy questions and Traditions / Pop Culture; Trivia night is a harder, flatter mix. Both are weighted shuffles
   * (Efraimidis-Spirakis), so every question stays in the deck. Anything used at last year's party goes to the back of the line
   * (skipLastYear) unless the host forgets it. Custom family questions are never "seen before" and keep a strong weight. */
  var MIX_MODES = { family: 'Family mix', night: 'Trivia night' };
  function seenMap(s, kind) { var m = {}, a = (s.prior && s.prior[kind]) || []; for (var i = 0; i < a.length; i++) m[a[i]] = 1; return m; }
  function mixWeight(q, mode) {
    if (q.era === 'custom') return 4;
    var d = q.difficulty || 'medium';
    if (mode === 'night') return d === 'hard' ? 2 : d === 'medium' ? 1.5 : 0.9;
    var w = d === 'easy' ? 3 : d === 'medium' ? 1.6 : 0.7;
    if (q.topic === 'Traditions & History' || q.topic === 'Pop Culture') w *= 1.6;
    return w;
  }
  function weightedOrder(items, weightFn, rand) {
    rand = rand || Math.random;
    return items.map(function (x) { var u = rand(); if (!(u > 0)) u = 1e-9; return { id: x.id, k: Math.pow(u, 1 / weightFn(x)) }; })
      .sort(function (a, b) { return b.k - a.k; }).map(function (o) { return o.id; });
  }
  function unseenFirst(ids, seen) {
    return ids.filter(function (id) { return !seen[id]; }).concat(ids.filter(function (id) { return seen[id]; }));
  }
  function triviaOrderFor(s, decks, rand, items) {
    var mode = s.settings.triviaMix === 'night' ? 'night' : 'family';
    var o = weightedOrder(items, function (q) { return mixWeight(q, mode); }, rand);
    if (s.settings.skipLastYear !== false) o = unseenFirst(o, seenMap(s, 'trivia'));
    return o;
  }
  function priceOrderFor(s, decks, rand) {
    var o = fisherYates(priceDeck(s, decks).map(function (p) { return p.id; }), rand);
    if (s.settings.skipLastYear !== false) o = unseenFirst(o, seenMap(s, 'price'));
    return o;
  }
  function shuffleTrivia(s, decks, rand) {
    var keep = { custom: s.trivia.custom, eraFilter: s.trivia.eraFilter, bonusPot: s.trivia.bonusPot };
    s.trivia = createInitialState().trivia; s.trivia.custom = keep.custom; s.trivia.eraFilter = keep.eraFilter; s.trivia.bonusPot = keep.bonusPot || 0;
    s.trivia.order = triviaOrderFor(s, decks, rand, triviaDeck(s, decks));
    log(s, 'Trivia questions shuffled (' + MIX_MODES[s.settings.triviaMix === 'night' ? 'night' : 'family'] + ') — back to Question 1', 'info');
    return s.trivia.order;
  }
  function shufflePrice(s, decks, rand) {
    var pcus = s.price.custom || [];
    s.price = createInitialState().price; s.price.custom = pcus;
    s.price.order = priceOrderFor(s, decks, rand);
    log(s, 'Price Is Right items shuffled — back to Item 1', 'info');
    return s.price.order;
  }
  // Re-deal only what has not been shown yet (used questions keep their place) — after the host changes the mix or last-year memory mid-game.
  function reorderRemaining(s, decks, rand) {
    var tu = s.trivia.used, rest = triviaDeck(s, decks).filter(function (q) { return tu.indexOf(q.id) < 0; });
    s.trivia.order = tu.concat(triviaOrderFor(s, decks, rand, rest));
    var pu = s.price.used;
    s.price.order = pu.concat(priceOrderFor(s, decks, rand).filter(function (id) { return pu.indexOf(id) < 0; }));
  }
  function setTriviaMix(s, decks, mode, rand) {
    if (!MIX_MODES[mode]) throw HeistError('Pick Family mix or Trivia night');
    s.settings.triviaMix = mode; reorderRemaining(s, decks, rand);
    log(s, 'Trivia shuffle: ' + MIX_MODES[mode] + (mode === 'family' ? ' (leans easy + Traditions / Pop Culture)' : ' (harder, flatter mix)'), 'info');
    return mode;
  }
  function setPriceLane(s, lane) {
    if (['stocking', 'showcase', 'mixed'].indexOf(lane) < 0) throw HeistError('Pick Stocking, Showcase or Mixed');
    s.settings.priceLane = lane;
    log(s, 'Price lane: ' + ({ stocking: 'Stocking stuffers (under $100)', showcase: 'Showcase ($100 and up)', mixed: 'Mixed (everything)' })[lane], 'info');
    return lane;
  }
  function priceLaneOf(p) { return p.lane || 'stocking'; }
  function priceLaneCounts(s, decks) {
    var c = { stocking: { total: 0, left: 0 }, showcase: { total: 0, left: 0 } };
    priceDeck(s, decks).forEach(function (p) { var k = priceLaneOf(p); c[k].total++; if (s.price.used.indexOf(p.id) < 0) c[k].left++; });
    return c;
  }
  function setSkipLastYear(s, decks, on, rand) { s.settings.skipLastYear = !!on; reorderRemaining(s, decks, rand); return s.settings.skipLastYear; }
  // The ids shown this game, catalog items only (custom family questions are never remembered as "seen").
  function usedSummary(s, decks) {
    var tv = {}, pv = {}; decks.TRIVIA.forEach(function (q) { tv[q.id] = 1; }); decks.PRICE.forEach(function (p) { pv[p.id] = 1; });
    return { trivia: s.trivia.used.filter(function (id) { return tv[id]; }), price: s.price.used.filter(function (id) { return pv[id]; }) };
  }
  function setPrior(s, decks, data, rand) {
    data = data || {}; var tv = {}, pv = {}; decks.TRIVIA.forEach(function (q) { tv[q.id] = 1; }); decks.PRICE.forEach(function (p) { pv[p.id] = 1; });
    s.prior = { trivia: (data.trivia || []).filter(function (id) { return tv[id]; }), price: (data.price || []).filter(function (id) { return pv[id]; }), year: data.year || null };
    reorderRemaining(s, decks, rand);
    return s.prior;
  }
  function forgetPrior(s, decks, rand) {
    var n = s.prior.trivia.length + s.prior.price.length;
    s.prior = { trivia: [], price: [], year: null }; reorderRemaining(s, decks, rand);
    log(s, 'Forgot last year\'s questions and items (' + n + ') — repeats are allowed', 'info');
    return n;
  }
  function priceSetGuess(s, tid, val) {
    if (!team(s, tid)) throw HeistError('Unknown team');
    if (val === '' || val == null) { delete s.price.guesses[tid]; return; }
    var n = Number(String(val).replace(/[$,\s]/g, ''));
    if (!isFinite(n) || n < 0) throw HeistError('Enter a dollar amount');
    s.price.guesses[tid] = Math.round(n * 100) / 100;
  }
  function priceReveal(s, decks, now) {
    var item = priceFind(decks, s.price.currentId, s); if (!item) throw HeistError('Pick an item first');
    s.price.revealed = true;
    s.price.result = scorePrice(s.price.guesses, item.price);
    s.price.result.item = { id: item.id, name: item.name };
    timerPause(s, now || Date.now());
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
    s.truths.lieIdx = null; s.truths.revealed = false; s.truths.outcome = null; s.truths.labels = ['', '', '']; s.truths.spotted = {};
  }
  // v1.1.4: every guessing team that spots the lie earns +1 bonus chip (once per presenter)
  function truthsSpotted(s, tid) {
    var t = team(s, tid); if (!t) throw HeistError('Unknown team');
    if (!s.truths.teamId) throw HeistError('Choose the presenting team');
    if (tid === s.truths.teamId) throw HeistError('The presenting team can\'t spot their own lie');
    s.truths.spotted = s.truths.spotted || {};
    if (s.truths.spotted[tid]) throw HeistError(t.name + ' already got their Spotted Lie chip (use Undo to change)');
    var applied = distributeTeamDelta(s, tid, SPOT_BONUS);
    s.truths.spotted[tid] = { applied: applied };
    log(s, t.name + ' spotted the lie! +' + SPOT_BONUS + ' bonus chip', 'win');
    return applied;
  }
  function truthsSetLabel(s, i, text) { s.truths.labels[i] = String(text || '').slice(0, 40); }
  function truthsPrompt(s, prompt, show) { s.truths.prompt = prompt || null; s.truths.showPrompt = !!show && !!prompt; }
  function truthsSetLie(s, idx) { idx = int(idx); if (idx < 0 || idx > 2) throw HeistError('Pick #1–#3'); s.truths.lieIdx = idx; }
  function truthsReveal(s, now) {
    if (s.truths.lieIdx == null) throw HeistError('Mark which memory was the lie');
    s.truths.revealed = true;
    timerPause(s, now || Date.now());
  }
  function truthsResult(s, fooled) {
    if (!s.truths.teamId) throw HeistError('Choose the presenting team');
    var r = resolveTeam(s, s.truths.teamId, !!fooled, 'truths:' + s.truths.teamId);
    s.truths.outcome = fooled ? 'fooled' : 'caught';
    if (s.truths.done.indexOf(s.truths.teamId) < 0) s.truths.done.push(s.truths.teamId);
    burstScore(s, Date.now());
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
    // v1.4.0 house rule: with "Enforce minimum raise" on, a new bid must be at least current bid + the raise step (clearing to 0 is always fine)
    if (s.settings.enforceMinRaise && v > 0 && !(mode === 'add' && int(amount) < 0)) {
      var step = s.settings.bidStep || 1, min = s.auction.bid + step;
      if (v < min) throw HeistError('Bid too low — minimum raise is +' + step + ': bid at least ' + min + ' (current bid ' + s.auction.bid + ')');
    }
    s.auction.bid = Math.max(0, v); return s.auction.bid;
  }
  /* v1.4.3 one gift per person: whoever already has a gift cannot bid on later lots (no override); neither can a late arrival who is watching */
  function bidBlock(s, pid) {
    var p = player(s, pid); if (!p) return 'Unknown player';
    var g = giftOf(s, pid); if (g) return p.name + ' already won a gift (Gift #' + g.num + ') and cannot bid again';
    if (p.sitOut && p.sitOut.kind === 'level') return p.name + ' is watching until the next level';
    return null;
  }
  function eligibleBidders(s) { return s.players.filter(function (p) { return !bidBlock(s, p.id); }); }
  function lotOpen(s) { var g = gift(s, s.auction && s.auction.giftId); return g && g.status === 'wrapped' ? g : null; }
  function soleBidder(s) { var e = eligibleBidders(s); return e.length === 1 ? e[0] : null; }
  function solePrice(p) { return Math.min(1, p.chips); } // the minimum bid: 1 chip, free for a player with none
  function allBroke(list) { return list.length > 0 && list.every(function (p) { return p.chips === 0; }); }
  function auctionAwardSole(s) {
    if (!lotOpen(s)) throw HeistError('Show a gift first');
    var p = soleBidder(s); if (!p) throw HeistError('More than one player can still bid');
    return auctionSell(s, { pid: p.id, bid: solePrice(p) });
  }
  function auctionSetLeader(s, pid) {
    if (!pid) { s.auction.leaderId = null; return; }
    mustPlayer(s, pid);
    var why = bidBlock(s, pid); if (why) throw HeistError(why);
    s.auction.leaderId = pid;
  }
  function auctionSell(s, opts) {
    opts = opts || {};
    var g = gift(s, s.auction.giftId); if (!g) throw HeistError('Show a gift first');
    if (g.status !== 'wrapped') throw HeistError('Gift already sold');
    var pid = opts.pid || s.auction.leaderId; if (!pid) throw HeistError('Pick the winning bidder');
    var p = mustPlayer(s, pid);
    var why = bidBlock(s, pid); if (why) throw HeistError(why);
    var bid = opts.bid != null ? int(opts.bid) : s.auction.bid;
    if (bid < 0) throw HeistError('Bad bid');
    if (bid > p.chips && !opts.override) throw HeistError(p.name + ' only has ' + p.chips + ' chips');
    var paid = Math.min(bid, p.chips);
    p.chips -= paid; s.bank += paid; bump(s.stats.spent, pid, paid);
    g.ownerId = pid; g.status = 'owned'; g.soldFor = paid; g.contents = String(opts.contents || g.contents || '').slice(0, 60); g.chain = [{ id: p.id, name: p.name }];
    s.auction.lastSold = { giftId: g.id, pid: pid, bid: paid };
    s.auction.bid = 0; s.auction.leaderId = null; s.auction.giftId = null;
    log(s, 'SOLD! Gift #' + g.num + ' to ' + p.name + ' for ' + paid + ' chip' + (paid === 1 ? '' : 's'), 'sold');
    return g;
  }
  // v1.1.4 Lock at Auction: the winner can freeze the gift they just opened for 3 chips (2 less than a Part 2 Shield)
  function auctionLock(s, opts) {
    opts = opts || {};
    if (!gameOn(s, 'steal')) throw HeistError('Steal & Shield is off tonight — there is nothing to lock against');
    var ls = s.auction.lastSold; if (!ls) throw HeistError('Sell a gift first');
    var g = gift(s, ls.giftId), p = mustPlayer(s, ls.pid);
    if (!g || g.ownerId !== p.id) throw HeistError('That gift has changed hands');
    if (g.frozen) throw HeistError('Gift #' + g.num + ' is already Frozen');
    if (p.chips < AUCTION_LOCK_COST && !opts.override) throw HeistError('Lock at Auction needs ' + AUCTION_LOCK_COST + ' chips');
    var paid = Math.min(AUCTION_LOCK_COST, p.chips);
    p.chips -= paid; s.bank += paid; g.frozen = true; g.frozenBy = p.id; g.lockedAtAuction = true; g.lockPaid = paid;
    bump(s.stats.spent, p.id, paid); bump(s.stats.shields, p.id, 1);
    log(s, p.name + ' LOCKS Gift #' + g.num + ' at auction for ' + paid + ' chips — FROZEN!', 'shield');
    return { paid: paid };
  }
  function claimLeftover(s, pid, gid, opts) {
    opts = opts || {};
    var p = mustPlayer(s, pid);
    if (giftOf(s, pid)) throw HeistError(p.name + ' already has a gift');
    if (p.chips > 0 && !opts.override) throw HeistError('Leftover gifts are for players with 0 chips');
    var g = gid ? gift(s, gid) : s.gifts.filter(function (x) { return x.status === 'wrapped'; }).slice(-1)[0];
    if (!g || g.status !== 'wrapped') throw HeistError('No leftover gifts available');
    g.ownerId = pid; g.status = 'owned'; g.soldFor = 0; g.leftover = true; g.chain = [{ id: p.id, name: p.name }];
    if (opts.contents) g.contents = String(opts.contents).slice(0, 60);
    if (s.auction.giftId === g.id) { s.auction.giftId = null; s.auction.bid = 0; s.auction.leaderId = null; }
    if (s.auction.leaderId === pid) { s.auction.leaderId = null; s.auction.bid = 0; }
    log(s, p.name + ' gets leftover Gift #' + g.num + ' for free', 'sold');
    return g;
  }
  function autoAssignLeftovers(s) {
    var n = 0;
    s.players.forEach(function (p) {
      if (p.chips === 0 && !bidBlock(s, p.id) && s.gifts.some(function (g) { return g.status === 'wrapped'; })) { claimLeftover(s, p.id); n++; }
    });
    return n;
  }
  function giftlessPlayers(s) { return s.players.filter(function (p) { return !giftOf(s, p.id); }); }

  /* ---------------- Level 3B: Steal & Shield ---------------- */
  // v1.1.4: Part 2 goes lowest-chips-first (ties → seat order); Last Call goes highest-chips-first
  function chipOrder(s, list, dir) {
    return list.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) { return dir * (a.p.chips - b.p.chips) || a.i - b.i; }).map(function (o) { return o.p.id; });
  }
  function swapStart(s, mode) {
    mode = mode || s.swap.orderMode || 'low';
    var holders = s.players.filter(function (p) { return giftOf(s, p.id); });
    s.swap.order = mode === 'seat' ? holders.map(function (p) { return p.id; }) : chipOrder(s, holders, 1);
    s.swap.orderMode = mode; s.swap.noStealBack = {};
    s.swap.idx = 0; s.swap.done = s.swap.order.length === 0; s.swap.lastAction = null;
    s.lastcall = { queue: [], idx: 0, done: false, pending: null, lookFrom: -1, near: [] };
  }
  function swapSetOrder(s, mode) {
    if (s.swap.idx > 0 || s.swap.lastAction) throw HeistError('Turn order can only change before the first turn');
    swapStart(s, mode === 'seat' ? 'seat' : 'low'); return s.swap.order.slice();
  }
  function swapActive(s) { return s.swap.done ? null : s.swap.order[s.swap.idx] || null; }
  function lastLookTurn(s) { return s.phase === 'lastcall' && s.lastcall.lookFrom >= 0 && s.lastcall.idx >= s.lastcall.lookFrom && !s.lastcall.done; }
  function stealCost(s, actorId) { if (s.phase === 'lastcall' && !lastLookTurn(s)) { var a = player(s, actorId); return Math.max(LAST_CALL_MIN, a ? a.chips : 0); } return STEAL_COST; }
  function canSteal(s, actorId, targetId) {
    if (actorId === targetId) return { ok: false, why: 'Cannot steal from yourself' };
    var tg = giftOf(s, targetId); if (!tg) return { ok: false, why: 'Target has no gift' };
    if (tg.frozen) return { ok: false, why: 'Gift #' + tg.num + ' is FROZEN — locked' };
    if (!giftOf(s, actorId)) return { ok: false, why: 'Thief has no gift to swap' };
    var a = player(s, actorId); if (!a) return { ok: false, why: 'Unknown player' };
    var nb = (s.swap.noStealBack || {})[actorId];
    if (nb && nb === tg.id) return { ok: false, why: 'No immediate steal-back — Gift #' + tg.num + ' was just stolen from you', backsteal: true };
    var cost = stealCost(s, actorId);
    if (a.chips < cost) return { ok: false, why: 'Needs ' + cost + ' chips', chips: true };
    return { ok: true, cost: cost };
  }
  function doSteal(s, actorId, targetId, override) {
    var c = canSteal(s, actorId, targetId);
    if (!c.ok && !((c.chips || c.backsteal) && override)) throw HeistError(c.why);
    var a = mustPlayer(s, actorId), v = mustPlayer(s, targetId), STEAL_COST = stealCost(s, actorId);
    // Chip conservation (v1.0.1): exactly the chips that leave the thief arrive at the victim.
    // With host override and a short ledger, the thief pays everything they have (never below 0)
    // and the shortfall is logged — no chips are ever created.
    var paid = Math.min(STEAL_COST, a.chips), shortfall = STEAL_COST - paid;
    a.chips -= paid; v.chips += paid;
    var ga = giftOf(s, actorId), gv = giftOf(s, targetId);
    ga.ownerId = targetId; gv.ownerId = actorId; gv.stolenCount++; chainMove(gv, v, a); chainMove(ga, a, v);
    s.swap.noStealBack = s.swap.noStealBack || {}; s.swap.noStealBack[targetId] = gv.id; // the victim can't grab it straight back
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
    if (s.swap.noStealBack) delete s.swap.noStealBack[actor]; // their "next turn" has been used
    swapAdvance(s);
  }
  function lastCallStart(s) {
    s.lastcall.queue = chipOrder(s, s.players.filter(function (p) { return p.chips >= LAST_CALL_MIN && giftOf(s, p.id); }), -1);
    // v1.4.0: remember who just missed Last Call (gift holders under 6 chips) for the "Closest to Last Call" award
    s.lastcall.near = s.players.filter(function (p) { return giftOf(s, p.id) && p.chips < LAST_CALL_MIN && p.chips >= 1; }).map(function (p) { return { id: p.id, chips: p.chips }; });
    // v1.4.0 house rule "Last Look": gift holders on 4–5 chips who missed Last Call each get one optional 4-chip steal after it
    s.lastcall.lookFrom = -1;
    if (s.settings.lastLook) {
      var look = chipOrder(s, s.players.filter(function (p) { return giftOf(s, p.id) && p.chips >= STEAL_COST && p.chips < LAST_CALL_MIN; }), -1);
      if (look.length) { s.lastcall.lookFrom = s.lastcall.queue.length; s.lastcall.queue = s.lastcall.queue.concat(look); }
    }
    s.lastcall.idx = 0; s.lastcall.done = s.lastcall.queue.length === 0; s.lastcall.pending = null;
    return s.lastcall.queue.slice();
  }
  function lastCallActive(s) { return s.lastcall.done ? null : s.lastcall.queue[s.lastcall.idx] || null; }
  function lastCallAction(s, action, targetId, opts) {
    opts = opts || {};
    var actor = lastCallActive(s); if (!actor) throw HeistError('Last Call is finished');
    var pend = s.lastcall.pending;
    if (lastLookTurn(s)) { // Last Look: a plain 4-chip steal (paid to the victim, no Counter-Shield) or pass
      if (action === 'steal') {
        var lc = canSteal(s, actor, targetId);
        if (!lc.ok && !((lc.chips || lc.backsteal) && opts.override)) throw HeistError(lc.why);
        var lr = doSteal(s, actor, targetId, opts.override);
        log(s, 'LAST LOOK: ' + mustPlayer(s, actor).name + ' took one more look — ' + lr.msg.replace(/^.*? STEALS/, 'STEALS'), 'steal');
        s.swap.lastAction = { type: 'steal', pid: actor, target: targetId, look: true, r: lr };
      } else if (action === 'pass') { log(s, mustPlayer(s, actor).name + ' passes on Last Look', 'pass'); s.swap.lastAction = { type: 'pass', pid: actor, look: true }; }
      else throw HeistError('Last Look is a ' + STEAL_COST + '-chip steal or pass only');
      if (s.swap.noStealBack) delete s.swap.noStealBack[actor];
      s.lastcall.idx++;
      if (s.lastcall.idx >= s.lastcall.queue.length) s.lastcall.done = true;
      return;
    }
    if (pend && action !== 'counter' && action !== 'allow') throw HeistError(mustPlayer(s, pend.victim).name + ' must choose: Counter-Shield (' + COUNTER_SHIELD_COST + ') or let the All-In Steal happen');
    // v1.1.4: an All-In Steal costs ALL the thief's chips (6+) → victim, unless the victim pays 5 to Counter-Shield
    if (action === 'steal') {
      var c = canSteal(s, actor, targetId);
      if (!c.ok && !((c.chips || c.backsteal) && opts.override)) throw HeistError(c.why);
      var victim = mustPlayer(s, targetId);
      if (victim.chips >= COUNTER_SHIELD_COST) {
        s.lastcall.pending = { thief: actor, victim: targetId, override: !!opts.override, cost: stealCost(s, actor) };
        log(s, mustPlayer(s, actor).name + ' goes ALL-IN (' + stealCost(s, actor) + ' chips) for ' + victim.name + '\'s gift — Counter-Shield?', 'steal');
        return s.lastcall.pending;
      }
      s.swap.lastAction = { type: 'steal', pid: actor, target: targetId, allIn: true, r: doSteal(s, actor, targetId, opts.override) };
    } else if (action === 'allow') {
      if (!pend) throw HeistError('No steal waiting');
      s.lastcall.pending = null;
      s.swap.lastAction = { type: 'steal', pid: actor, target: pend.victim, allIn: true, r: doSteal(s, actor, pend.victim, pend.override) };
    } else if (action === 'counter') {
      if (!pend) throw HeistError('No steal waiting');
      var v = mustPlayer(s, pend.victim), g = giftOf(s, v.id);
      if (v.chips < COUNTER_SHIELD_COST && !opts.override) throw HeistError('Counter-Shield needs ' + COUNTER_SHIELD_COST + ' chips');
      var paid = Math.min(COUNTER_SHIELD_COST, v.chips);
      v.chips -= paid; s.bank += paid; g.frozen = true; g.frozenBy = v.id;
      bump(s.stats.spent, v.id, paid); bump(s.stats.shields, v.id, 1);
      s.lastcall.pending = null;
      s.swap.lastAction = { type: 'counter', pid: actor, target: v.id, r: { paid: paid } };
      log(s, v.name + ' COUNTER-SHIELDS Gift #' + g.num + ' (' + paid + ' chips) — the steal is cancelled!', 'shield');
    }
    else if (action === 'pass') { log(s, mustPlayer(s, actor).name + ' passes on Last Call', 'pass'); s.swap.lastAction = { type: 'pass', pid: actor }; }
    else throw HeistError('Last Call is All-In Steal or pass only');
    if (s.swap.noStealBack) delete s.swap.noStealBack[actor];
    s.lastcall.idx++;
    if (s.lastcall.idx >= s.lastcall.queue.length) s.lastcall.done = true;
  }

  // v1.1.0: Prev/Next turn from the TV dock. Next = the active player passes; Prev steps back one seat.
  function turnStep(s, dir) {
    if (s.phase === 'lastcall') {
      if (dir < 0) { if (s.lastcall.pending) { s.lastcall.pending = null; return; } if (s.lastcall.idx <= 0) throw HeistError('Already at the first Last Call turn'); s.lastcall.idx--; s.lastcall.done = false; return; }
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
  function maxAll(list, f) { var best = 0, out = []; list.forEach(function (x) { var v = f(x); if (v > best) { best = v; out = [x]; } else if (v === best && v > 0) out.push(x); }); return out.length ? { items: out, value: best } : null; }
  function namesOf(list, nameFn) { var n = list.map(nameFn); return n.length > 3 ? n.slice(0, 3).join(' & ') + ' +' + (n.length - 3) + ' more' : n.join(' & '); }
  function moneyStr(n) { return '$' + (Math.round(n * 100) % 100 ? n.toFixed(2) : String(Math.round(n))); }
  // v1.4.0: trivia tallies per team, in the order the questions were scored (older saves simply have fewer fields — everything is derived from l2.results)
  function triviaTallies(s) {
    var tally = {};
    Object.keys(s.l2.results || {}).forEach(function (key) {
      if (key.indexOf('trivia:') !== 0) return;
      var res = s.l2.results[key];
      Object.keys(res).forEach(function (tid) {
        var t = tally[tid] = tally[tid] || { right: 0, scored: 0, run: 0, best: 0 };
        t.scored++;
        if (res[tid].win) { t.right++; t.run++; if (t.run > t.best) t.best = t.run; } else t.run = 0;
      });
    });
    return tally;
  }
  function superlatives(s, decks) {
    var out = [];
    var sp = maxAll(s.players, function (p) { return s.stats.spent[p.id] || 0; });
    if (sp && gameOn(s, 'auction')) out.push({ key: 'spender', title: 'Biggest Spender', name: namesOf(sp.items, function (p) { return p.name; }), detail: sp.value + ' chips spent' });
    var ms = maxAll(s.gifts, function (g) { return g.stolenCount || 0; }); // v1.4.1: ties list every tied gift
    if (ms && gameOn(s, 'steal')) {
      var mv = ms.value, gl = function (g) { return 'Gift #' + g.num + (g.contents ? ' · ' + g.contents : ''); };
      if (ms.items.length === 1) { var g1 = ms.items[0], o = player(s, g1.ownerId); out.push({ key: 'stolen', title: 'Most Stolen Gift', name: gl(g1), detail: 'stolen ' + mv + '× — ' + (chainNames(g1).length > 1 ? chainNames(g1).join(' → ') : 'ends with ' + (o ? o.name : '—')), chain: chainNames(g1) }); }
      else out.push({ key: 'stolen', title: 'Most Stolen Gift', name: namesOf(ms.items, gl), detail: 'each stolen ' + mv + '×' + (ms.items.length <= 3 ? ' — ' + ms.items.map(function (g) { return '#' + g.num + ' ' + chainNames(g).join(' → '); }).join(' · ') : ''), chain: chainNames(ms.items[0]), chains: ms.items.map(chainNames), tied: ms.items.length });
    }
    var cb = maxAll(s.players, function (p) { return p.chips; });
    if (cb) out.push({ key: 'baron', title: 'Chip Baron', name: namesOf(cb.items, function (p) { return p.name; }), detail: cb.value + ' chips left' });
    var sm = maxAll(s.players, function (p) { return s.stats.shields[p.id] || 0; });
    if (sm && gameOn(s, 'steal')) out.push({ key: 'shield', title: 'Most Shielded', name: namesOf(sm.items, function (p) { return p.name; }), detail: sm.items.length === 1 && giftOf(s, sm.items[0].id) ? 'froze Gift #' + giftOf(s, sm.items[0].id).num + (sm.value > 1 ? ' · ' + sm.value + ' shields' : '') : sm.value + ' shield' + (sm.value === 1 ? '' : 's') });
    var th = maxAll(s.players, function (p) { return s.stats.steals[p.id] || 0; });
    if (th && gameOn(s, 'steal')) out.push({ key: 'thief', title: 'Biggest Thief', name: namesOf(th.items, function (p) { return p.name; }), detail: th.value + ' steal' + (th.value === 1 ? '' : 's') });
    // v1.4.0 data-backed awards — each shows only if it actually happened
    var tg = maxAll(s.players, function (p) { return s.stats.timesStolenFrom[p.id] || 0; });
    if (tg && gameOn(s, 'steal')) out.push({ key: 'targeted', title: 'Most Targeted', name: namesOf(tg.items, function (p) { return p.name; }), detail: 'stolen from ' + tg.value + '×' });
    var near = (s.lastcall && s.lastcall.near) || [];
    var nr = maxAll(near, function (x) { return x.chips; });
    if (nr && gameOn(s, 'steal')) {
      var np = nr.items.map(function (x) { return player(s, x.id); }).filter(Boolean);
      if (np.length) out.push({ key: 'lastcall', title: 'Closest to Last Call', name: namesOf(np, function (p) { return p.name; }), detail: nr.value + ' chips at Last Call — ' + (LAST_CALL_MIN - nr.value === 1 ? 'one chip' : (LAST_CALL_MIN - nr.value) + ' chips') + ' short' });
    }
    var tally = triviaTallies(s), tids = Object.keys(tally).filter(function (id) { return team(s, id); }).map(function (id) { return { id: id, t: tally[id] }; });
    var bt = maxAll(tids, function (x) { return x.t.right; });
    if (bt && gameOn(s, 'trivia')) out.push({ key: 'triviaTeam', title: 'Best Trivia Team', name: namesOf(bt.items, function (x) { return team(s, x.id).name; }), detail: bt.value + ' of ' + (bt.items[0].t.scored) + ' right' });
    var bs = maxAll(tids, function (x) { return x.t.best >= 2 ? x.t.best : 0; });
    if (bs && gameOn(s, 'trivia')) out.push({ key: 'triviaStreak', title: 'Best Trivia Streak', name: namesOf(bs.items, function (x) { return team(s, x.id).name; }), detail: bs.value + ' right in a row' });
    // Sharpest Price Guesser: the closest winning under-bid (an exact price is the sharpest of all)
    var pg = null;
    Object.keys(s.l2.results || {}).forEach(function (key) {
      if (key.indexOf('price:') !== 0) return;
      var res = s.l2.results[key];
      Object.keys(res).forEach(function (tid) {
        var r = res[tid]; if (!r || !r.win || typeof r.diff !== 'number' || r.diff > 0 || !team(s, tid)) return;
        var gap = Math.round(-r.diff * 100);
        if (!pg || gap < pg.gap) pg = { gap: gap, list: [{ tid: tid, item: r.item || '' }] };
        else if (gap === pg.gap) pg.list.push({ tid: tid, item: r.item || '' });
      });
    });
    if (pg && gameOn(s, 'price')) out.push({ key: 'price', title: 'Sharpest Price Guesser', name: namesOf(pg.list, function (x) { return team(s, x.tid).name; }), detail: (pg.gap === 0 ? 'Nailed the exact price' : moneyStr(pg.gap / 100) + ' under the price') + (pg.list.length === 1 && pg.list[0].item ? ' on ' + pg.list[0].item : '') });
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
    if (s.pie && s.pie.on) throw HeistError('Pause for Pie is on — press Resume first');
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

  /* ---------------- v1.2.0: Master Next, auto-timers, scoring marks, transitions, photo URLs ---------------- */
  var GAME_TITLE = 'The Peoples Seated Holiday Heist';
  var GAME_SHORT = 'Peoples Heist';
  var DEFAULT_TIMERS = { wager: 20, trivia: 45, price: 30, truths: 30, l3: 20 };
  var TRANSITIONS = {
    lobby: { kicker: 'Take Your Seats', title: GAME_TITLE, line: 'Find your seat · teams pair across generations for Level 2.' },
    lcr: { kicker: 'Level 1', title: 'Holiday Dice', line: 'One trip around the circle · 3 rolls each · 1 Left · 2 Right · 3 Center · 4–6 Keep.' },
    trivia: { kicker: 'Level 2 · The Parlor Gauntlet', title: 'Christmas Trivia', line: 'Lock in a 1–5 chip wager, then the question. Right: win your wager (+N). Wrong: lose it (−N). 0 chips = a free house wager.' },
    price: { kicker: 'Level 2 · Round B', title: 'Vintage Price Is Right', line: 'Closest without going over wins their wager (+N). Over the price = BUST.' },
    truths: { kicker: 'Level 2 · Round C', title: 'Two Truths & a Holiday Lie', line: 'Fool the majority to win your wager (+N). Each team that spots the lie earns +1.' },
    auction: { kicker: 'Level 3 · Part 1', title: 'The Blind Auction', line: 'Highest bid wins and opens it right away. Lock at Auction for 3 chips.' },
    swap: { kicker: 'Level 3 · Part 2', title: 'Steal & Shield', line: 'Lowest chips first · Steal 4 to the victim · Shield 5 to the bank · no instant steal-back.' },
    lastcall: { kicker: 'Level 3 · Last Call', title: 'Last Call', line: '6+ chips, highest first · All-In Steal costs every chip, unless the victim pays 5 to Counter-Shield.' },
    recap: { kicker: 'Grand Finale', title: 'The Heist Recap', line: 'Merry Christmas from the Peoples crew!' }
  };

  /* v1.4.3 one music source: every open window registers {role, ready, claim, at}; exactly one of them is allowed to play.
   * A window that can make sound beats one still waiting for a click, the TV beats the Host, then the newest one. The Clicker never plays. */
  var AUDIO_TTL = 70000; // background tabs may only beat once a minute
  function audioOwner(entries, now) {
    var rank = { tv: 2, host: 1 };
    var live = Object.keys(entries || {}).filter(function (id) { var e = entries[id]; return e && rank[e.role] && now - e.at < AUDIO_TTL; });
    live.sort(function (a, b) {
      var x = entries[a], y = entries[b];
      return (y.ready ? 1 : 0) - (x.ready ? 1 : 0) || rank[y.role] - rank[x.role] || (y.claim || 0) - (x.claim || 0) || (a < b ? -1 : 1);
    });
    return live[0] || null;
  }
  function defaultSettings() {
    return {
      games: defaultGames(), payoutMode: 'split', muted: false, snow: true, scenes: true, showLedgerOnTv: false,
      triviaTotal: DEFAULT_TRIVIA_TOTAL, priceTotal: DEFAULT_PRICE_TOTAL,
      autoTimers: true, autoAdvanceOnZero: false,
      diceRolls: 3, bidStep: 1, largeType: false, timesUpChime: true, // v1.3.0
      highContrast: false, hostBig: false, stings: true, diceTick: false, spareBackup: true, spareMinutes: 0, // v1.4.0 accessibility, audio stings, spare backup
      lastLook: false, enforceMinRaise: false, // v1.4.0 optional house rules (OFF by default)
      triviaMix: 'family', priceLane: 'stocking', skipLastYear: true, // v1.4.0 shuffle modes, price lanes, last-year memory
      timers: { wager: 20, trivia: 45, price: 30, truths: 30, l3: 20 },
      ribbon: 'top',
      photos: { urls: [], interval: 6, shuffle: false, kenBurns: true, show: true, failed: 0, idleWelcome: true, idleRecap: true },
      music: { on: true, volume: 0.4, source: 'builtin', playLobby: true, playRecap: true, playTransition: true }
    };
  }

  function isDropboxFolderLink(raw) {
    try {
      var url = new URL(String(raw || '').trim());
      var host = url.hostname.replace(/^www\./i, '');
      if (host.indexOf('dropbox') < 0) return false;
      return /\/scl\/fo\//.test(url.pathname) || /\/sh\//.test(url.pathname);
    } catch (e) { return false; }
  }

  // Turn a pasted share link into a direct image URL. Folder links return { folder: true }.
  // Dropbox: dl=0 → dl=1, keep rlkey on /scl/fi/ links. Also accepts already-direct https image URLs.
  function directImageUrl(raw) {
    var u = String(raw || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) return '';
    try {
      var url = new URL(u);
      var host = url.hostname.replace(/^www\./i, '').toLowerCase();
      if (isDropboxFolderLink(u)) return { folder: true, url: u };
      if (host === 'dropbox.com' || host === 'dl.dropbox.com' || host === 'dl.dropboxusercontent.com') {
        url.searchParams.set('dl', '1');
        url.searchParams.delete('raw');
        return url.toString();
      }
      if (host === 'drive.google.com' || host === 'docs.google.com') {
        var id = (url.pathname.match(/\/file\/d\/([^/]+)/) || [])[1] || url.searchParams.get('id');
        if (id) return 'https://drive.google.com/uc?export=view&id=' + encodeURIComponent(id);
      }
      if (/1drv\.ms$|onedrive\.live\.com$|sharepoint\.com$/.test(host)) {
        url.searchParams.set('download', '1');
        return url.toString();
      }
      return u;
    } catch (e) { return u; }
  }

  function parsePhotoUrls(text) {
    var lines = String(text || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    var urls = [], folders = 0, skipped = 0;
    lines.forEach(function (line) {
      var r = directImageUrl(line);
      if (r && r.folder) folders++;
      else if (r) urls.push(r);
      else skipped++;
    });
    return { urls: urls, folders: folders, skipped: skipped };
  }

  function setPhotoSettings(s, patch) {
    s.settings.photos = s.settings.photos || defaultSettings().photos;
    Object.keys(patch || {}).forEach(function (k) { s.settings.photos[k] = patch[k]; });
    if (s.settings.photos.interval != null) s.settings.photos.interval = Math.max(2, Math.min(60, int(s.settings.photos.interval) || 6));
    if (s.settings.photos.failed != null) s.settings.photos.failed = Math.max(0, int(s.settings.photos.failed));
    return s.settings.photos;
  }
  function setPhotoUrlList(s, text) {
    var p = parsePhotoUrls(text);
    s.settings.photos = s.settings.photos || defaultSettings().photos;
    s.settings.photos.urls = p.urls;
    s.settings.photos.failed = p.folders + p.skipped;
    return p;
  }
  function setMusicSettings(s, patch) {
    s.settings.music = s.settings.music || defaultSettings().music;
    Object.keys(patch || {}).forEach(function (k) { s.settings.music[k] = patch[k]; });
    if (s.settings.music.volume != null) s.settings.music.volume = Math.max(0, Math.min(1, Number(s.settings.music.volume)));
    if (s.settings.music.source !== 'files') s.settings.music.source = 'builtin';
    return s.settings.music;
  }
  function setAutoTimers(s, on) { s.settings.autoTimers = !!on; }
  function setAutoAdvanceOnZero(s, on) { s.settings.autoAdvanceOnZero = !!on; }
  function setTimerDefault(s, key, secs) {
    if (!DEFAULT_TIMERS[key]) throw HeistError('Unknown timer stage');
    s.settings.timers = s.settings.timers || clone(DEFAULT_TIMERS);
    s.settings.timers[key] = Math.max(5, Math.min(600, int(secs)));
    return s.settings.timers[key];
  }
  function setRibbon(s, pos) {
    if (['top', 'bottom', 'off'].indexOf(pos) < 0) throw HeistError('Ribbon is top, bottom, or off');
    s.settings.ribbon = pos;
  }

  function startTransition(s, phase, now) {
    phase = resolvePhase(s, phase);
    setPhase(s, phase);
    var card = TRANSITIONS[phase] || { kicker: '', title: phase, line: '' };
    s.tv.overlay = 'transition';
    var line = card.line;
    if (phase === 'auction' && !gameOn(s, 'steal')) line = 'Highest bid wins the gift and opens it right away. Winners keep their gifts.';
    if (phase === 'lobby' && !(gameOn(s, 'trivia') || gameOn(s, 'price') || gameOn(s, 'truths'))) line = 'Find your seat.';
    if (phase === 'lcr') { var nr = lcrRolls(s); line = line.replace('3 rolls each', nr + ' roll' + (nr === 1 ? '' : 's') + ' each'); }
    s.tv.transition = { phase: phase, kicker: card.kicker, title: card.title, line: line, until: (now || Date.now()) + 3000 };
    return { kind: 'transition', phase: phase };
  }
  function dismissTransition(s) {
    if (s.tv.overlay === 'transition') s.tv.overlay = null;
    s.tv.transition = null;
  }
  function transitionOpen(s) { return !!(s.tv && (s.tv.overlay === 'transition' || s.tv.transition)); }

  function flashScore(s, now) { s.tv.scoreFlash = { until: (now || Date.now()) + 2500 }; burstScore(s, now); }
  function clearScoreFlash(s) { s.tv.scoreFlash = null; s.tv.burst = null; }
  /* v1.3.0: the big +N / −N the room sees when marks apply — one row per scored team, straight from the results ledger */
  function burstScore(s, now) {
    var res = s.l2.results[roundKey(s)] || {}, rows = [];
    s.teams.forEach(function (t) { var r = res[t.id]; if (r) rows.push({ id: t.id, name: t.name, color: t.color, delta: r.delta, wager: r.wager, win: !!r.win, house: !!r.house }); });
    s.tv.burst = rows.length ? { until: (now || Date.now()) + 3200, rows: rows } : null;
    return rows;
  }

  function triviaMark(s, tid, win) {
    if (!team(s, tid)) throw HeistError('Unknown team');
    s.trivia.marks = s.trivia.marks || {};
    if (win === 'toggle') {
      if (s.trivia.marks[tid] === true) s.trivia.marks[tid] = false;
      else if (s.trivia.marks[tid] === false) delete s.trivia.marks[tid];
      else s.trivia.marks[tid] = true;
    } else {
      s.trivia.marks[tid] = !!win;
    }
    return s.trivia.marks[tid];
  }
  function triviaAllMarked(s) {
    var m = s.trivia.marks || {};
    return !!s.teams.length && s.teams.every(function (t) { return m[t.id] === true || m[t.id] === false; });
  }
  function triviaApplyMarks(s) {
    if (!s.trivia.currentId || triviaStage(s) !== 'answer') throw HeistError('Reveal the answer first');
    if (!triviaAllMarked(s)) throw HeistError('Mark each team Right or Wrong');
    var key = roundKey(s), out = [];
    s.teams.forEach(function (t) {
      if (!teamResult(s, t.id, key)) out.push(resolveTeam(s, t.id, s.trivia.marks[t.id], key));
    });
    return out;
  }
  function triviaAllScored(s) {
    var key = roundKey(s);
    return !!s.teams.length && s.teams.every(function (t) { return !!teamResult(s, t.id, key); });
  }
  function leadingTeams(s) {
    var best = -1, ids = [];
    s.teams.forEach(function (t) {
      var c = teamChips(s, t.id);
      if (c > best) { best = c; ids = [t.id]; }
      else if (c === best) ids.push(t.id);
    });
    return ids;
  }
  function awardBonusToLeaders(s) {
    var ids = leadingTeams(s);
    if (!(s.trivia.bonusPot > 0) || !ids.length) { if (s.tv.overlay === 'bonus') s.tv.overlay = null; s.tv.bonusPrompt = false; return 0; }
    var n = triviaAwardBonus(s, ids);
    s.tv.overlay = null; s.tv.bonusPrompt = false;
    return n;
  }
  function openBonusPrompt(s) { s.tv.overlay = 'bonus'; s.tv.bonusPrompt = true; }
  function skipBonusPrompt(s) { s.tv.overlay = null; s.tv.bonusPrompt = false; }

  function armAutoTimer(s, key, now) {
    if (s.settings.autoTimers === false) return null;
    var defs = s.settings.timers || DEFAULT_TIMERS;
    var secs = defs[key] || DEFAULT_TIMERS[key];
    if (!secs) return null;
    // v1.4.1: the token follows the CURRENT round's item (a stale Trivia id used to hide every new Price item from the re-arm check)
    var cur = s.phase === 'quest' ? (s.quest.seen[s.quest.idx] + ':' + s.quest.shown) : s.phase === 'trivia' ? s.trivia.currentId : s.phase === 'price' ? s.price.currentId : s.phase === 'truths' ? s.truths.teamId + ':' + s.truths.done.length : s.phase === 'auction' ? s.auction.giftId : s.phase === 'lastcall' ? s.lastcall.idx : s.swap.idx;
    var token = s.phase + ':' + key + ':' + (cur || 0);
    if (s.timer.armedFor === token && (s.timer.running || s.timer.startedOnce)) return token;
    var labels = { wager: 'Wagers', trivia: 'Answers', price: 'Guesses', truths: 'Vote', l3: s.phase === 'auction' ? 'Bidding' : 'Turn' };
    timerSet(s, secs, labels[key] || 'Timer', now);
    s.timer.armedFor = token;
    timerStart(s, now || Date.now());
    return token;
  }
  function stageTimerKey(s) {
    if (transitionOpen(s) || (s.tv && (s.tv.overlay === 'chips' || s.tv.overlay === 'bonus' || s.tv.overlay === 'rules' || s.tv.overlay === 'wizard'))) return null;
    if (s.phase === 'quest') return s.quest && s.quest.on && s.quest.timerOn && s.quest.stage === 'question' ? 'trivia' : null;
    if (s.phase === 'trivia') {
      if (!s.trivia.currentId) return null;
      var st = triviaStage(s);
      /* v1.4.1: the subject / wager screen has no timer — it starts when the question text appears */
      if (st === 'wager') return null;
      return st === 'question' ? 'trivia' : null;
    }
    if (s.phase === 'price' && s.price.currentId && !s.price.revealed) return 'price';
    if (s.phase === 'truths' && s.truths.teamId && !s.truths.revealed) return 'truths';
    if (s.phase === 'auction' && s.auction.giftId) {
      var g = gift(s, s.auction.giftId);
      if (g && g.status === 'wrapped') return 'l3';
    }
    if ((s.phase === 'swap' && swapActive(s)) || (s.phase === 'lastcall' && lastCallActive(s) && !s.lastcall.pending)) return 'l3';
    return null;
  }
  /* v1.4.1: the countdown exists only while a question (Trivia / Price / Two Truths prompt) or a Level 3 turn is on screen.
   * It never shows on Welcome, Lobby, Dice, Rules, transition cards, the Trivia subject / wager screen, Pause for Pie or the Recap. */
  function timerVisible(s) {
    if (!s || transitionOpen(s) || (s.pie && s.pie.on)) return false;
    switch (s.phase) {
      case 'quest': return !!(s.quest && s.quest.on && s.quest.timerOn && (s.quest.stage === 'question' || s.quest.stage === 'answer'));
      case 'trivia': return !!s.trivia.currentId && triviaStage(s) !== 'wager';
      case 'price': return !!s.price.currentId;
      case 'truths': return !!s.truths.teamId;
      case 'auction': { if (!s.auction.giftId) return false; var g = gift(s, s.auction.giftId); return !!(g && g.status === 'wrapped'); }
      case 'swap': return !!swapActive(s);
      case 'lastcall': return !!lastCallActive(s);
      default: return false;
    }
  }
  // Wherever the timer is not shown it is also stopped and cleared (a paused Pie keeps its own clock so Resume restores it).
  function timerSyncVisibility(s, now) {
    if (!s || !s.timer || (s.pie && s.pie.on) || timerVisible(s)) return false;
    var t = s.timer;
    if (!t.running && !t.startedOnce && !t.armedFor && !t.dismissed && t.remaining === t.duration * 1000 && t.label === 'Ready') return false;
    s.timer = { duration: t.duration || 45, remaining: (t.duration || 45) * 1000, running: false, endsAt: null, label: 'Ready', startedOnce: false, dismissed: false, armedFor: null };
    return true;
  }
  function armStageTimer(s, now) {
    var k = stageTimerKey(s);
    return k ? armAutoTimer(s, k, now) : null;
  }

  function stealTargetsOk(s, actor) {
    return s.players.some(function (p) { return p.id !== actor && canSteal(s, actor, p.id).ok; });
  }
  function swapShouldSkip(s) {
    var id = swapActive(s); if (!id) return false;
    return !stealTargetsOk(s, id) && !(function () {
      var p = player(s, id), g = giftOf(s, id);
      return p && g && !g.frozen && p.chips >= SHIELD_COST;
    }());
  }
  function lastCallShouldSkip(s) {
    var id = lastCallActive(s); if (!id || s.lastcall.pending) return false;
    return !stealTargetsOk(s, id);
  }
  function autoSkipTurns(s) {
    var n = 0;
    if (s.phase === 'swap') {
      while (swapActive(s) && swapShouldSkip(s) && n < 40) { swapAction(s, 'pass'); n++; }
    } else if (s.phase === 'lastcall') {
      while (lastCallActive(s) && lastCallShouldSkip(s) && n < 40) { lastCallAction(s, 'pass'); n++; }
    }
    return n;
  }

  function teamBalance(s) {
    var rows = s.teams.map(function (t) {
      var gens = { Grand: 0, Adult: 0, Kid: 0, '': 0 };
      t.memberIds.forEach(function (id) { var p = player(s, id); gens[(p && p.gen) || '']++; });
      return { id: t.id, name: t.name, size: t.memberIds.length, gens: gens, mixed: ((gens.Grand > 0) + (gens.Adult > 0) + (gens.Kid > 0)) >= 2 };
    });
    var sizes = rows.map(function (r) { return r.size; });
    var spread = sizes.length ? Math.max.apply(null, sizes) - Math.min.apply(null, sizes) : 0;
    return { teams: rows, spread: spread, balanced: spread <= 1, allMixed: rows.every(function (r) { return r.mixed || r.size < 2; }) };
  }
  function runOfShow(s) {
    var auction = s.gifts.filter(function (g) { return g.status === 'wrapped'; }).map(function (g) { return { id: g.id, num: g.num, clue: g.clue, bundle: g.bundle }; });
    var swapPreview = chipOrder(s, s.players.filter(function (p) { return giftOf(s, p.id) || true; }), 1).map(function (id) { var p = player(s, id); return p ? { id: p.id, name: p.name, chips: p.chips } : null; }).filter(Boolean);
    return { teams: s.teams.map(function (t) { return { id: t.id, name: t.name, color: t.color, members: t.memberIds.map(function (id) { var p = player(s, id); return p ? p.name + (p.gen ? ' (' + p.gen + ')' : '') : ''; }) }; }), auction: auction, swapPreview: swapPreview, balance: teamBalance(s) };
  }

  function scriptLabel(s, decks) {
    if (transitionOpen(s)) return 'Next →';
    if (s.tv && s.tv.overlay === 'bonus') return 'Award Bonus & Continue →';
    if (s.tv && s.tv.scoreFlash) return 'Next →';
    switch (s.phase) {
      case 'quest':
        if (!s.quest) return 'Next →';
        if (s.quest.stage === 'ready') return 'Start Trivia →';
        if (s.quest.stage === 'question') return 'Reveal Answer →';
        return s.quest.idx >= s.quest.seen.length - 1 && decks && !questUnseen(s, decks).length ? 'Play Again (Shuffle) →' : 'Next Question →';
      case 'welcome': return 'Take Your Seats →';
      case 'lobby': return gameOn(s, 'dice') ? 'Start Level 1 →' : enterLabel(s, 'lobby').replace('On to ', 'Start ');
      case 'lcr':
        if (s.lcr.done) return s.lcr.chipPrompt ? 'Save Chip Totals →' : 'Finish Holiday Dice →';
        return (s.lcr.rollInTurn >= lcrRolls(s) ? 'Pass the Dice →' : 'Next Roll →');
      case 'trivia':
        if (!s.trivia.currentId) return 'Deal Question →';
        var st = triviaStage(s);
        if (st === 'wager') return 'Show Question →';
        if (st === 'question') return 'Reveal Answer →';
        if (!triviaAllScored(s)) return 'Score & Continue →';
        if (roundInfo(s, 'trivia').complete) return s.trivia.bonusPot > 0 ? 'Award Bonus & Continue →' : enterLabel(s, 'trivia');
        return 'Next Question →';
      case 'price':
        if (!s.price.currentId) return 'Deal Item →';
        if (!s.price.revealed) return 'Reveal Price →';
        if (roundInfo(s, 'price').complete) return enterLabel(s, 'price');
        return 'Next Item →';
      case 'truths':
        if (!s.truths.teamId) return 'First Presenter →';
        if (!s.truths.revealed) return 'Reveal the Lie →';
        if (!s.truths.outcome) return 'Score Presenter →';
        return s.truths.done.length >= s.teams.length ? enterLabel(s, 'truths') : 'Next Presenter →';
      case 'auction':
        var el = eligibleBidders(s);
        if (!el.length) return enterLabel(s, 'auction');
        if (lotOpen(s)) {
          if (el.length === 1) return 'Award to ' + el[0].name + ' (' + solePrice(el[0]) + ' chip' + (solePrice(el[0]) === 1 ? '' : 's') + ') →';
          return allBroke(el) ? 'Hand out free leftovers →' : 'Waiting for SOLD';
        }
        if (s.gifts.some(function (x) { return x.status === 'wrapped'; })) return 'Next Gift →';
        return enterLabel(s, 'auction');
      case 'swap':
        if (s.swap.done || !swapActive(s)) return 'On to Last Call →';
        if (swapShouldSkip(s)) return 'Skip →';
        return 'Waiting for a move';
      case 'lastcall':
        if (s.lastcall.pending) return 'Waiting for Counter-Shield';
        if (s.lastcall.done || !lastCallActive(s)) return 'Heist Recap →';
        return 'Waiting for a move';
      case 'recap': return 'The End';
      default: return 'Next →';
    }
  }

  function scriptNext(s, decks, now) {
    now = now || Date.now();
    if (transitionOpen(s)) {
      var ph = s.tv.transition && s.tv.transition.phase;
      dismissTransition(s);
      if (ph === 'trivia' && !s.trivia.currentId) triviaNext(s, decks);
      if (ph === 'price' && !s.price.currentId) priceNext(s, decks);
      if (ph === 'truths' && !s.truths.teamId && s.teams.length) truthsStep(s, 1);
      if (ph === 'auction' && !s.auction.giftId && eligibleBidders(s).length) { try { auctionNext(s); } catch (e) {} }
      if (ph === 'swap') { if (!s.swap.order.length) swapStart(s); autoSkipTurns(s); if (s.swap.done) return startTransition(s, 'lastcall', now); }
      if (ph === 'lastcall') { if (!s.lastcall.queue.length && !s.lastcall.done) lastCallStart(s); autoSkipTurns(s); if (s.lastcall.done) return startTransition(s, 'recap', now); }
      armStageTimer(s, now);
      return { kind: 'dismiss-transition', phase: s.phase };
    }
    if (s.tv && s.tv.overlay === 'bonus') {
      awardBonusToLeaders(s);
      return startTransition(s, nextPhase(s, 'trivia'), now);
    }
    if (s.tv && (s.tv.scoreFlash || s.tv.burst)) clearScoreFlash(s);

    switch (s.phase) {
      case 'welcome': return startTransition(s, 'lobby', now);
      case 'lobby': return startTransition(s, nextPhase(s, 'lobby'), now);
      case 'lcr':
        if (!s.lcr.done) { lcrRollStep(s); return { kind: 'lcr-roll' }; }
        if (!s.lcr.chipPrompt) { chipPrompt(s, true); return { kind: 'chip-prompt' }; }
        throw HeistError('Update and save chip totals to continue');
      case 'quest': return questNext(s, decks, now);
      case 'trivia': return triviaScriptNext(s, decks, now);
      case 'price': return priceScriptNext(s, decks, now);
      case 'truths': return truthsScriptNext(s, now);
      case 'auction': return auctionScriptNext(s, now);
      case 'swap': return swapScriptNext(s, now);
      case 'lastcall': return lastCallScriptNext(s, now);
      case 'recap': return { kind: 'end' };
      default: return { kind: 'noop' };
    }
  }

  function triviaScriptNext(s, decks, now) {
    if (!s.trivia.currentId) { triviaNext(s, decks); return { kind: 'deal' }; }
    var st = triviaStage(s);
    if (st === 'wager') { triviaShowQuestion(s); armAutoTimer(s, 'trivia', now); return { kind: 'question' }; }
    if (st === 'question') { triviaReveal(s); return { kind: 'reveal' }; }
    if (!triviaAllScored(s)) {
      triviaApplyMarks(s);
      flashScore(s, now);
      if (roundInfo(s, 'trivia').complete && s.trivia.bonusPot > 0) { openBonusPrompt(s); return { kind: 'bonus-prompt' }; }
      if (roundInfo(s, 'trivia').complete) return startTransition(s, nextPhase(s, 'trivia'), now);
      return { kind: 'scored' };
    }
    if (roundInfo(s, 'trivia').complete) {
      if (s.trivia.bonusPot > 0) { openBonusPrompt(s); return { kind: 'bonus-prompt' }; }
      return startTransition(s, nextPhase(s, 'trivia'), now);
    }
    triviaForward(s, decks);
    return { kind: 'deal' };
  }
  function priceScriptNext(s, decks, now) {
    if (!s.price.currentId) { priceNext(s, decks); armAutoTimer(s, 'price', now); return { kind: 'deal' }; }
    if (!s.price.revealed) { priceAutoScore(s, decks); flashScore(s, now); return { kind: 'reveal' }; }
    if (roundInfo(s, 'price').complete) return startTransition(s, nextPhase(s, 'price'), now);
    priceForward(s, decks); armAutoTimer(s, 'price', now);
    return { kind: 'deal' };
  }
  function truthsScriptNext(s, now) {
    if (!s.teams.length) throw HeistError('Set up teams first');
    if (!s.truths.teamId) { truthsStep(s, 1); armAutoTimer(s, 'truths', now); return { kind: 'presenter' }; }
    if (!s.truths.revealed) {
      if (s.truths.lieIdx == null) throw HeistError('Mark which memory was the lie first');
      truthsReveal(s); return { kind: 'reveal' };
    }
    if (!s.truths.outcome) throw HeistError('Choose Fooled the Room or Caught');
    if (s.truths.done.length >= s.teams.length) return startTransition(s, nextPhase(s, 'truths'), now);
    var next = null;
    s.teams.forEach(function (t) { if (!next && s.truths.done.indexOf(t.id) < 0) next = t; });
    if (!next) return startTransition(s, nextPhase(s, 'truths'), now);
    truthsSetPresenter(s, next.id, next.memberIds[0] || null);
    armAutoTimer(s, 'truths', now);
    return { kind: 'presenter' };
  }
  function auctionScriptNext(s, now) {
    var el = eligibleBidders(s), wrapped = s.gifts.filter(function (x) { return x.status === 'wrapped'; });
    // everyone who can bid already has a gift (or there are no gifts left): the remaining lots are skipped — never a dead end
    if (!el.length || !wrapped.length) { s.auction.giftId = null; s.auction.bid = 0; s.auction.leaderId = null; return startTransition(s, nextPhase(s, 'auction'), now); }
    if (lotOpen(s)) {
      if (el.length === 1) { auctionAwardSole(s); return { kind: 'sole-award' }; }
      if (allBroke(el)) { s.auction.giftId = null; s.auction.bid = 0; s.auction.leaderId = null; autoAssignLeftovers(s); return { kind: 'leftovers' }; }
      throw HeistError('Set the leading bidder and tap SOLD');
    }
    auctionNext(s); armAutoTimer(s, 'l3', now); return { kind: 'gift' };
  }
  function swapScriptNext(s, now) {
    if (!s.swap.order.length) swapStart(s);
    autoSkipTurns(s);
    if (s.swap.done || !swapActive(s)) return startTransition(s, 'lastcall', now);
    armAutoTimer(s, 'l3', now);
    return { kind: 'await-turn', player: swapActive(s) };
  }
  function lastCallScriptNext(s, now) {
    if (!s.lastcall.queue.length && !s.lastcall.done) lastCallStart(s);
    if (s.lastcall.pending) throw HeistError('The victim chooses: Counter-Shield or let the All-In happen');
    autoSkipTurns(s);
    if (s.lastcall.done || !lastCallActive(s)) return startTransition(s, 'recap', now);
    armAutoTimer(s, 'l3', now);
    return { kind: 'await-turn', player: lastCallActive(s) };
  }

  // musicPlayable: true on welcome/lobby/recap and while a transition card is up — never during question timers or play rounds
  function musicPlayable(s) {
    if (!s || !s.settings || s.settings.muted) return false;
    var m = s.settings.music || defaultSettings().music;
    if (m.on === false) return false;
    if (s.pie && s.pie.on) return true; // Pause for Pie: music plays over the photo slideshow
    if (transitionOpen(s)) return m.playTransition !== false;
    if (s.phase === 'lobby' || s.phase === 'welcome') return m.playLobby !== false;
    if (s.phase === 'recap') return m.playRecap !== false;
    return false;
  }


  /* ---------------- v1.3.0 UX pass: objective line, host script, dice length, Last Call bubble ---------------- */
  function lcrRolls(s) { var n = s && s.settings ? Math.round(Number(s.settings.diceRolls)) : LCR_ROLLS; return n >= 1 && n <= 3 ? n : LCR_ROLLS; }
  function setDiceRolls(s, n) {
    n = Math.round(Number(n)); if (!(n >= 1 && n <= 3)) throw HeistError('Rolls per player: 1, 2 or 3');
    s.settings.diceRolls = n; if ((s.lcr.rollInTurn || 1) > n) s.lcr.rollInTurn = n; return n;
  }
  function setBidStep(s, n) { n = Math.round(Number(n)); if ([1, 2, 5].indexOf(n) < 0) throw HeistError('Bid step: 1, 2 or 5'); s.settings.bidStep = n; return n; }
  function setLargeType(s, on) { s.settings.largeType = !!on; }
  var TEAM_ICONS = ['🎄', '⭐', '🔔', '🍪', '🧦', '❄️', '🦌', '🎁'];
  function teamIcon(s, id) { var i = -1; (s.teams || []).forEach(function (t, k) { if (t.id === id) i = k; }); return TEAM_ICONS[(i < 0 ? 0 : i) % TEAM_ICONS.length]; }
  function setHighContrast(s, on) { s.settings.highContrast = !!on; }
  function setHostBig(s, on) { s.settings.hostBig = !!on; }
  function setStings(s, on) { s.settings.stings = !!on; }
  function setDiceTick(s, on) { s.settings.diceTick = !!on; }
  function setSpareBackup(s, on, minutes) { s.settings.spareBackup = !!on; if (minutes != null) { var m = Math.floor(Number(minutes)); s.settings.spareMinutes = m >= 1 && m <= 60 ? m : 0; } }
  function setEnforceMinRaise(s, on) { s.settings.enforceMinRaise = !!on; return s.settings.enforceMinRaise; }
  // Turning Last Look on/off while Last Call is still in its regular turns re-builds the Last Look queue from the current chips.
  function setLastLook(s, on) {
    s.settings.lastLook = !!on;
    if (s.phase === 'lastcall' && !s.lastcall.pending && !(s.lastcall.lookFrom >= 0 && s.lastcall.idx >= s.lastcall.lookFrom)) {
      var reg = s.lastcall.lookFrom >= 0 ? s.lastcall.queue.slice(0, s.lastcall.lookFrom) : s.lastcall.queue.slice();
      s.lastcall.queue = reg; s.lastcall.lookFrom = -1;
      if (s.settings.lastLook) {
        var look = chipOrder(s, s.players.filter(function (p) { return reg.indexOf(p.id) < 0 && giftOf(s, p.id) && p.chips >= STEAL_COST && p.chips < LAST_CALL_MIN; }), -1);
        if (look.length) { s.lastcall.lookFrom = reg.length; s.lastcall.queue = reg.concat(look); }
      }
      s.lastcall.done = s.lastcall.idx >= s.lastcall.queue.length;
    }
    return s.settings.lastLook;
  }
  function setTimesUpChime(s, on) { s.settings.timesUpChime = !!on; }

  // The one recommended ending for leftover Center Pot chips — quoted by the Rules Card, TV footer, chip modal and cheat sheet
  var POT_RULE = 'When the dice are done, count chips, save the totals, and pour any Center Pot into the Trivia Bonus Pot.';
  var POT_ALT = 'Alternate: award the pot to the last player holding chips.';

  // One couch-sized line for the TV: what should the ROOM be doing right now? Never reveals an answer, price or lie.
  function objective(s) {
    var o = function (k, t) { return { kicker: k, text: t }; }, n, ri, p;
    switch (s.phase) {
      case 'quest':
        if (!s.quest || s.quest.stage === 'ready') return o('Trivia Only · Side Quest', 'Just for fun — no teams, chips or winners');
        return o('Trivia Only · Question ' + (s.quest.idx + 1), s.quest.stage === 'question' ? 'Think it over — say your answer out loud' : 'Here\'s the answer — did you get it?');
      case 'welcome': return o('Welcome', 'Find a seat · the game is about to begin');
      case 'lobby': return o('Take your seats', 'Find your seat and your team');
      case 'lcr':
        n = lcrRolls(s);
        if (s.lcr.done) return o('Holiday Dice', s.lcr.chipPrompt ? 'Dice are done — count chips & save the totals' : 'Dice are done — ' + enterLabel(s, 'lcr').replace(' →', '').replace('On to', 'on to').replace('Heist Recap', 'on to the Recap'));
        p = player(s, s.lcr.rollerId);
        return o('Holiday Dice · Roll ' + (s.lcr.rollInTurn || 1) + ' of ' + n, p ? p.name + ', roll your dice' : 'Press Next to start rolling');
      case 'trivia':
        ri = roundInfo(s, 'trivia');
        var tk = 'Trivia' + (ri.number ? ' · ' + (ri.bonus ? 'Bonus question ' + ri.number : 'Question ' + ri.number + (ri.limit ? ' of ' + ri.limit : '')) : '');
        if (!s.trivia.currentId) return o(tk, 'Next question coming up');
        var st = triviaStage(s);
        if (st === 'wager') return o(tk, 'Lock a wager (' + WAGER_MIN + '–' + WAGER_MAX + ' chips)');
        if (st === 'question') return o(tk, 'Write your answer on the whiteboard');
        return o(tk, triviaAllScored(s) ? 'Scores are in — get ready for the next one' : 'Here\'s the answer — tap each team right or wrong');
      case 'price':
        ri = roundInfo(s, 'price');
        var pk = 'Price Is Right' + (ri.number ? ' · ' + (ri.bonus ? 'Bonus item ' + ri.number : 'Item ' + ri.number + (ri.limit ? ' of ' + ri.limit : '')) : '');
        if (!s.price.currentId) return o(pk, 'Next item coming up');
        return o(pk, s.price.revealed ? 'Here\'s the price — closest without going over wins' : 'Write a price — closest without going over');
      case 'truths':
        var tt = team(s, s.truths.teamId);
        if (!tt) return o('Two Truths & a Holiday Lie', 'Pick the first team to present');
        if (!s.truths.revealed) return o('Two Truths · ' + tt.name, 'Listen, then vote for the lie (#1, #2 or #3)');
        return o('Two Truths · ' + tt.name, s.truths.outcome ? 'Scored — on to the next team' : 'The lie is revealed — did they fool the room?');
      case 'auction':
        var g = gift(s, s.auction.giftId), left = s.gifts.filter(function (x) { return x.status === 'wrapped'; }).length;
        if (g && g.status === 'wrapped') return o('Blind Auction · Gift #' + g.num + ' · ' + left + ' left', 'Bid with your chips — highest bid wins');
        if (g && g.status === 'owned' && s.auction.lastSold) return o('Blind Auction', 'Sold! Open your gift now');
        return o('Blind Auction', left ? 'Next gift coming up' : 'All gifts are claimed');
      case 'swap':
        var ap = player(s, swapActive(s));
        if (!ap) return o('Steal & Shield', 'Circle complete');
        return o('Steal & Shield · Turn ' + Math.min(s.swap.idx + 1, s.swap.order.length) + ' of ' + s.swap.order.length, ap.name + ': steal, shield or pass');
      case 'lastcall':
        if (s.lastcall.pending) { var vp = player(s, s.lastcall.pending.victim); return o('Last Call', (vp ? vp.name : 'Victim') + ': Counter-Shield or let it happen'); }
        var lp = player(s, lastCallActive(s));
        if (!lp) return o(s.lastcall.lookFrom >= 0 ? 'Last Call & Last Look' : 'Last Call', s.lastcall.queue.length ? 'Last Call is complete' : 'No one has ' + LAST_CALL_MIN + '+ chips');
        if (lastLookTurn(s)) return o('Last Look', lp.name + ': optional ' + STEAL_COST + '-chip steal or pass');
        return o('Last Call', lp.name + ': all-in steal or pass');
      case 'recap': return o('Grand finale', 'Thank you for playing — Merry Christmas!');
      default: return o('', '');
    }
  }

  // Players one or two chips shy of Last Call (6+): "Dad has 5 — one chip short of Last Call."
  function lastCallBubble(s) {
    var out = [];
    s.players.forEach(function (p, i) {
      if (!giftOf(s, p.id) || p.chips >= LAST_CALL_MIN || p.chips < LAST_CALL_MIN - 2) return;
      out.push({ id: p.id, name: p.name, chips: p.chips, short: LAST_CALL_MIN - p.chips, seat: i });
    });
    out.sort(function (a, b) { return b.chips - a.chips || a.seat - b.seat; });
    return out.map(function (b) { return { id: b.id, name: b.name, chips: b.chips, short: b.short }; });
  }

  /* Host script — plain words to read aloud, and the Next press that follows. HOST_SCRIPT feeds the printed cheat sheet;
   * hostCoach(s) picks the line for the exact moment (Host console + clicker page). The numbers come from the rule constants. */
  var HOST_SCRIPT = [
    { key: 'welcome', title: 'Welcome', steps: [
      { say: 'Welcome to The Peoples Seated Holiday Heist! Everyone starts with 5 chips, and we stay seated all night — our runners pass the dice, chips and gifts.', next: 'Take Your Seats →' }] },
    { key: 'lobby', title: 'Lobby', steps: [
      { say: 'Find your seat and your team. Tonight goes Holiday Dice, then the Parlor Gauntlet, then the gift auction.', next: 'Start Level 1 →' }] },
    { key: 'lcr', title: 'Level 1 · Holiday Dice', steps: [
      { say: 'Put 3 chips in front of you and keep 2 in reserve. Roll one die per chip in front. 1 passes a chip left, 2 passes right, 3 goes in the Center Pot, 4 to 6 you keep.', next: 'Next Roll → / Pass the Dice →' },
      { say: 'Dice are done! Count your real chips. ' + POT_RULE, next: 'Save Chip Totals →' }] },
    { key: 'trivia', title: 'Level 2A · Trivia', steps: [
      { say: 'Here is the category. Teams, lock in a wager from ' + WAGER_MIN + ' to ' + WAGER_MAX + ' chips. Out of chips? You still play for 1, and a miss costs nothing.', next: 'Show Question →' },
      { say: 'Here is the question. Confer quietly and write your answer on the whiteboard.', next: 'Reveal Answer →' },
      { say: 'Here is the answer. Right: you win your wager. Wrong: you lose it. I will tap each team.', next: 'Score & Continue →' }] },
    { key: 'price', title: 'Level 2B · Price Is Right', steps: [
      { say: 'Write the original US retail price on your whiteboard. Closest without going over wins. Over the price is a bust.', next: 'Reveal Price →' },
      { say: 'Here is the real price. Closest without going over wins their wager.', next: 'Next Item →' }] },
    { key: 'truths', title: 'Level 2C · Two Truths', steps: [
      { say: 'Presenter, tell us three short holiday memories: two true, one made up. Everyone else, vote for the lie: number 1, 2 or 3.', next: 'Reveal the Lie →' },
      { say: 'Here is the lie! Did they fool most of the room? Teams that spotted it earn a bonus chip.', next: 'Score Presenter →' }] },
    { key: 'auction', title: 'Level 3A · Blind Auction', steps: [
      { say: 'Here is the clue — three words. Bid with your chips. Highest bid wins and opens the gift right now. Lock at Auction costs ' + AUCTION_LOCK_COST + ' more chips.', next: 'SOLD! then Next Gift →' }] },
    { key: 'swap', title: 'Level 3B · Steal & Shield', steps: [
      { say: 'Lowest chips go first. On your turn do one thing: Steal for ' + STEAL_COST + ' chips (paid to the victim), Shield for ' + SHIELD_COST + ' chips, or Pass.', next: 'Waiting for a move' }] },
    { key: 'lastcall', title: 'Last Call', steps: [
      { say: 'Last Call is for anyone with ' + LAST_CALL_MIN + ' or more chips, highest first. An All-In Steal costs every chip, unless the victim pays ' + COUNTER_SHIELD_COST + ' to Counter-Shield.', next: 'Heist Recap →' },
      { say: 'House rule — LAST LOOK: if you have ' + STEAL_COST + ' or ' + (LAST_CALL_MIN - 1) + ' chips and missed Last Call, you get one more look. Pay ' + STEAL_COST + ' chips to the victim and swap, or pass. No Counter-Shield.', next: 'Heist Recap →' }] },
    { key: 'quest', title: 'Trivia Only · Side Quest', steps: [
      { say: 'This is just for fun: no teams, no chips and no winners. Shout out your answers, or write them down, and see who knows it.', next: 'Start Trivia →' },
      { say: 'Here is the question. Take your time and say your answer out loud.', next: 'Reveal Answer →' },
      { say: 'And the answer is on the screen. Good guess? Tell us the story behind it, then on to the next one.', next: 'Next Question →' }] },
    { key: 'recap', title: 'Recap', steps: [
      { say: 'That is the Heist! Thank you all — Merry Christmas from the Peoples crew.', next: 'The End' }] }
  ];
  function potRule(s) { return gameOn(s, 'trivia') ? POT_RULE : 'When the dice are done, count chips, award any Center Pot to the last player holding chips, and save the totals.'; }
  function lobbyLine(s) {
    var g = gamesOf(s), parts = [];
    if (g.dice) parts.push('Holiday Dice');
    var team = [g.trivia && 'Trivia', g.price && 'Price Is Right', g.truths && 'Two Truths'].filter(Boolean);
    if (team.length) parts.push('the Parlor Gauntlet (' + team.join(', ') + ')');
    if (g.auction) parts.push(g.steal ? 'the gift auction and Steal & Shield' : 'the gift auction');
    return 'Find your seat' + (team.length ? ' and your team' : '') + '. Tonight goes ' + parts.join(', then ') + '.';
  }
  function hostScript(s) { // HOST_SCRIPT for tonight's games only
    return HOST_SCRIPT.filter(function (b) { return phaseOn(s, b.key); }).map(function (b) {
      var steps = b.steps.slice();
      if (b.key === 'lobby') steps = [{ say: lobbyLine(s), next: gameOn(s, 'dice') ? steps[0].next : enterLabel(s, 'lobby').replace('On to ', 'Start ') }];
      if (b.key === 'welcome' && !gameOn(s, 'dice')) steps = [{ say: steps[0].say.replace('pass the dice, chips and gifts', 'pass the chips and gifts'), next: steps[0].next }];
      if (b.key === 'lcr') steps = [steps[0], { say: 'Dice are done! Count your real chips. ' + potRule(s), next: steps[1].next }];
      if (b.key === 'auction' && !gameOn(s, 'steal')) steps = [{ say: 'Here is the clue — three words. Bid with your chips. Highest bid wins and opens the gift right now — and keeps it.', next: steps[0].next }];
      return { key: b.key, title: b.title, steps: steps };
    });
  }
  var UNDO_LINE = 'Wrong mark or tap? Back / Undo (← or Ctrl+Z) puts it right.';
  function hostCoach(s, decks) {
    var key = s.phase, idx = 0;
    if (key === 'lcr') idx = s.lcr.done ? 1 : 0;
    else if (key === 'quest') idx = s.quest ? { ready: 0, question: 1, answer: 2 }[s.quest.stage] || 0 : 0;
    else if (key === 'trivia') idx = !s.trivia.currentId ? 0 : { wager: 0, question: 1, answer: 2 }[triviaStage(s)] || 0;
    else if (key === 'price') idx = s.price.revealed ? 1 : 0;
    else if (key === 'truths') idx = s.truths.revealed ? 1 : 0;
    else if (key === 'lastcall') idx = lastLookTurn(s) ? 1 : 0;
    var all = hostScript(s), blk = all.filter(function (b) { return b.key === key; })[0] || all[0];
    var st = blk.steps[Math.min(idx, blk.steps.length - 1)];
    var label = '';
    try { label = scriptLabel(s, decks); } catch (e) { label = st.next; }
    return { title: blk.title, say: st.say, next: label || st.next, undo: key === 'quest' ? 'Back goes to the previous step or question — nothing here counts for points.' : UNDO_LINE };
  }

  /* ---------------- Public (TV) projection: NO answers, prices, or lie before reveal ---------------- */
  function publicView(s, decks) {
    var v = {
      phase: s.phase, timer: clone(s.timer), timerVisible: timerVisible(s), sideQuest: isQuest(s), tv: clone(s.tv), title: GAME_TITLE, shortTitle: GAME_SHORT,
      settings: { games: gamesOf(s), diceRolls: lcrRolls(s), bidStep: s.settings.bidStep || 1, lastLook: !!s.settings.lastLook, enforceMinRaise: !!s.settings.enforceMinRaise, largeType: !!s.settings.largeType, highContrast: !!s.settings.highContrast, stings: s.settings.stings !== false, diceTick: !!s.settings.diceTick, timesUpChime: s.settings.timesUpChime !== false, muted: s.settings.muted, snow: s.settings.snow, scenes: s.settings.scenes !== false, payoutMode: s.settings.payoutMode, showLedgerOnTv: s.settings.showLedgerOnTv, triviaTotal: roundLimit(s, 'trivia'), priceTotal: roundLimit(s, 'price'), autoTimers: s.settings.autoTimers !== false, autoAdvanceOnZero: !!s.settings.autoAdvanceOnZero, timers: clone(s.settings.timers || DEFAULT_TIMERS), ribbon: s.settings.ribbon || 'top', photos: clone(s.settings.photos || defaultSettings().photos), music: clone(s.settings.music || defaultSettings().music) },
      flash: s.flash ? clone(s.flash) : null, bank: s.bank,
      players: s.players.map(function (p) { var g = giftOf(s, p.id); return { id: p.id, name: p.name, chips: p.chips, teamId: p.teamId, gen: p.gen, giftNum: g ? g.num : null, sitOut: p.sitOut ? p.sitOut.kind : null }; }),
      teams: s.teams.map(function (t) { return { id: t.id, name: t.name, color: t.color, icon: teamIcon(s, t.id), memberIds: t.memberIds.slice(), wager: s.l2.wagers[t.id] || 1, chips: teamChips(s, t.id) }; }),
      gifts: s.gifts.map(function (g) { return { id: g.id, num: g.num, clue: g.clue, bundle: g.bundle, status: g.status, ownerId: g.ownerId, frozen: g.frozen, contents: g.status === 'owned' ? g.contents : '', soldFor: g.soldFor, leftover: g.leftover, stolenCount: g.stolenCount, chain: chainNames(g) }; }),
      giftCount: s.gifts.length,
      results: {}
    };
    v.pie = s.pie && s.pie.on ? { on: true, backAt: s.pie.backAt } : null;
    var key = roundKey(s); v.results = clone(s.l2.results[key] || {});
    if (s.phase === 'lcr') v.lcr = { round: s.lcr.round, rounds: LCR_ROUNDS, pot: s.lcr.pot, rollerId: s.lcr.rollerId, inPlay: clone(s.lcr.inPlay), winners: clone(s.lcr.winners), lastRoll: clone(s.lcr.lastRoll), done: s.lcr.done, dice: s.lcr.rollerId ? lcrDiceFor(s, s.lcr.rollerId) : 0, rollInTurn: s.lcr.rollInTurn || 1, rolls: lcrRolls(s), circleDone: !!s.lcr.circleDone, rolled: clone(s.lcr.rolled || []), chipPrompt: !!s.lcr.chipPrompt, progress: lcrProgress(s), startTotal: s.lcr.startTotal || 0 };
    v.bonusPot = s.trivia.bonusPot || 0;
    v.marks = clone(s.trivia.marks || {});
    v.script = { next: scriptLabel(s, decks), music: musicPlayable(s) };
    v.objective = objective(s);
    v.recount = !!(s.lcr && s.lcr.chipPrompt && s.phase !== 'lcr');
    if (s.phase === 'swap' || s.phase === 'lastcall') v.bubble = lastCallBubble(s);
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
      var it = priceFind(decks, s.price.currentId, s);
      v.price = { id: it.id, name: it.name, year: it.year, decade: it.decade, desc: it.desc, revealed: s.price.revealed, guesses: clone(s.price.guesses), number: s.price.used.indexOf(it.id) + 1, total: s.price.used.length };
      roundView(v.price, roundInfo(s, 'price'));
      if (s.price.revealed) { v.price.price = it.price; v.price.note = it.note; v.price.source = it.source; v.price.result = clone(s.price.result); }
    }
    if (s.phase === 'truths') {
      v.truths = { teamId: s.truths.teamId, playerId: s.truths.playerId, labels: s.truths.labels.slice(), prompt: s.truths.showPrompt ? s.truths.prompt : null, revealed: s.truths.revealed, outcome: s.truths.outcome, done: s.truths.done.slice(), spotted: Object.keys(s.truths.spotted || {}) };
      if (s.truths.revealed) v.truths.lieIdx = s.truths.lieIdx;
    }
    if (s.phase === 'auction') { v.auction = clone(s.auction); var eb = eligibleBidders(s); v.auction.eligible = eb.map(function (p) { return p.id; }); v.auction.sole = lotOpen(s) && eb.length === 1 ? { id: eb[0].id, price: solePrice(eb[0]) } : null; }
    if (s.phase === 'swap' || s.phase === 'lastcall') {
      v.swap = { order: s.swap.order.slice(), idx: s.swap.idx, done: s.swap.done, active: swapActive(s), lastAction: s.swap.lastAction ? { type: s.swap.lastAction.type, pid: s.swap.lastAction.pid, target: s.swap.lastAction.target || null } : null, orderMode: s.swap.orderMode || 'low', noStealBack: clone(s.swap.noStealBack || {}) };
      v.lastcall = { look: lastLookTurn(s), lookFrom: s.lastcall.lookFrom >= 0 ? s.lastcall.lookFrom : null, queue: s.lastcall.queue.slice(), idx: s.lastcall.idx, done: s.lastcall.done, active: lastCallActive(s), pending: s.lastcall.pending ? { thief: s.lastcall.pending.thief, victim: s.lastcall.pending.victim, cost: s.lastcall.pending.cost } : null };
    }
    if (s.phase === 'recap') v.superlatives = superlatives(s, decks);
    if (s.phase === 'quest' && s.quest && s.quest.on) {
      var Q = s.quest, qc = questCurrent(s, decks), pool = questPool(s, decks);
      v.quest = { stage: Q.stage, era: Q.era, difficulty: Q.difficulty, topic: Q.topic || 'all', useCustom: !!Q.useCustom, hasCustom: !!(Q.customQ && Q.customQ.length), timerOn: !!Q.timerOn, number: Q.idx + 1, asked: Q.seen.length, poolSize: pool.length, left: questUnseen(s, decks).length, skipped: Q.skipped, rounds: Q.rounds, canPrev: Q.idx > 0 || Q.stage === 'answer' || (Q.stage === 'question' && Q.idx === 0), topics: questTopics(s, decks) };
      if (qc && Q.stage !== 'ready') {
        v.quest.q = { id: qc.id, era: qc.era, eraLabel: decks.ERAS[qc.era] ? decks.ERAS[qc.era].label : 'Family Trivia', topic: triviaTopic(qc), period: triviaPeriod(qc), difficulty: qc.difficulty || '', q: qc.q, choices: qc.choices };
        if (Q.stage === 'answer') { v.quest.q.a = qc.a; v.quest.q.fact = qc.fact; v.quest.q.source = qc.source; }
      }
    }
    v.rehearsal = s.rehearsal && s.rehearsal.on ? { on: true, startedAt: s.rehearsal.startedAt, endsAt: s.rehearsal.endsAt, minutes: s.rehearsal.minutes } : null;
    return v;
  }

  function roundView(o, ri) { o.limit = ri.limit; o.last = ri.last; o.bonus = ri.bonus; o.atEnd = ri.atEnd; o.complete = ri.complete; }
  // Fill in anything an older save (v1.0 / v1.1) doesn't have, e.g. v1.1.1 round lengths.
  function migrateState(p) {
    var base = createInitialState();
    // v1.4.3: a save made before the game picker — not started (Welcome/Lobby) takes today's default picks; a game already under way keeps every game on
    if (p.settings && !p.settings.games) p.settings.games = (!p.phase || p.phase === 'welcome' || p.phase === 'lobby') ? defaultGames() : allGames();
    Object.keys(base).forEach(function (k) { if (p[k] == null) p[k] = base[k]; });
    Object.keys(base.settings).forEach(function (k) { if (p.settings[k] == null) p.settings[k] = base.settings[k]; });
    if (p.lcr) { // v1.1.3 had 3 rounds of dice; v1.1.4 is a single trip around the circle
      var L = p.lcr, bl = base.lcr;
      Object.keys(bl).forEach(function (k) { if (L[k] == null) L[k] = clone(bl[k]); });
      if (!(L.rollInTurn >= 1 && L.rollInTurn <= LCR_ROLLS)) L.rollInTurn = 1;
      if (typeof L.circleDone !== 'boolean') L.circleDone = false;
      if (!Array.isArray(L.rolled)) L.rolled = [];
      if (L.round !== 1) L.round = 1;
      if (L.circleDone) L.done = true;
      if (typeof L.chipPrompt !== 'boolean') L.chipPrompt = false;
      if (!L.startTotal) L.startTotal = (p.players || []).reduce(function (a, q) { return a + (q.chips || 0); }, 0) + (L.pot || 0);
    }
    if (p.auction && p.auction.leaderId && bidBlock(p, p.auction.leaderId)) p.auction.leaderId = null; // v1.4.3: a winner can never be the leading bidder
    if (p.trivia && !(p.trivia.bonusPot >= 0)) p.trivia.bonusPot = 0;
    if (p.trivia && !Array.isArray(p.trivia.order)) p.trivia.order = [];
    if (p.price && !Array.isArray(p.price.order)) p.price.order = [];
    if (p.price && !Array.isArray(p.price.custom)) p.price.custom = [];
    if (p.roundSnap === undefined) p.roundSnap = null;
    if (p.truths && !p.truths.spotted) p.truths.spotted = {};
    if (p.swap) { if (!p.swap.orderMode) p.swap.orderMode = 'seat'; if (!p.swap.noStealBack) p.swap.noStealBack = {}; } // older saves keep the order they started with
    if (p.lastcall && p.lastcall.pending === undefined) p.lastcall.pending = null;
    if (p.lastcall && typeof p.lastcall.lookFrom !== 'number') p.lastcall.lookFrom = -1;
    if (p.lastcall && !Array.isArray(p.lastcall.near)) p.lastcall.near = [];
    if (p.rehearsal === undefined) p.rehearsal = null;
    if (p.quest === undefined) p.quest = null;
    if (!p.pie || typeof p.pie.on !== 'boolean') p.pie = { on: false, backAt: '', backAtMs: null, since: null, wasRunning: false };
    if (!(p.joinedChips >= 0)) p.joinedChips = 0;
    if (!p.prior || !Array.isArray(p.prior.trivia) || !Array.isArray(p.prior.price)) p.prior = { trivia: [], price: [], year: null };
    if (p.settings.triviaMix !== 'night') p.settings.triviaMix = 'family';
    if (['stocking', 'showcase', 'mixed'].indexOf(p.settings.priceLane) < 0) p.settings.priceLane = 'stocking';
    if (typeof p.settings.skipLastYear !== 'boolean') p.settings.skipLastYear = true;
    ['lastLook', 'enforceMinRaise'].forEach(function (k) { if (typeof p.settings[k] !== 'boolean') p.settings[k] = false; });
    if (p.stats) ['spent', 'steals', 'shields', 'timesStolenFrom'].forEach(function (k) { if (!p.stats[k]) p.stats[k] = {}; });
    if (p.timer && typeof p.timer.dismissed !== 'boolean') p.timer.dismissed = false;
    if (p.timer && p.timer.armedFor === undefined) p.timer.armedFor = null;
    var ds = defaultSettings();
    if (!p.settings.timers) p.settings.timers = clone(ds.timers);
    Object.keys(ds.timers).forEach(function (k) { if (p.settings.timers[k] == null) p.settings.timers[k] = ds.timers[k]; });
    if (typeof p.settings.autoTimers !== 'boolean') p.settings.autoTimers = true;
    if (typeof p.settings.autoAdvanceOnZero !== 'boolean') p.settings.autoAdvanceOnZero = false;
    if (!p.settings.ribbon) p.settings.ribbon = 'top';
    if (!p.settings.photos) p.settings.photos = clone(ds.photos);
    Object.keys(ds.photos).forEach(function (k) { if (p.settings.photos[k] == null) p.settings.photos[k] = ds.photos[k]; });
    if (!p.settings.music) p.settings.music = clone(ds.music);
    Object.keys(ds.music).forEach(function (k) { if (p.settings.music[k] == null) p.settings.music[k] = ds.music[k]; });
    if (p.tv) { if (p.tv.transition === undefined) p.tv.transition = null; if (p.tv.scoreFlash === undefined) p.tv.scoreFlash = null; if (p.tv.burst === undefined) p.tv.burst = null; if (typeof p.tv.bonusPrompt !== 'boolean') p.tv.bonusPrompt = false; }
    if (p.trivia && !p.trivia.marks) p.trivia.marks = {};
    ['triviaTotal', 'priceTotal'].forEach(function (k) { try { p.settings[k] = clampTotal(p.settings[k]); } catch (e) { p.settings[k] = base.settings[k]; } });
    return p;
  }

  /* ---------------- Store: undo + persistence ---------------- */

  /* ---------------- v1.4.2 Trivia Only (Side Quest) ----------------
   * A stand-alone trivia game for passing the time: no roster, teams, chips, wagers, scoring or winners. It runs on its OWN state — the real
   * game is copied to a separate storage key first (and read back to prove it saved), Exit puts it back exactly as it was, and the
   * Heist's last-year memory is never touched. Questions already shown this session never repeat until Shuffle (a new random order). */
  var QUEST_BACKUP_KEY = 'holiday_heist_quest_backup_v1';
  var QUEST_DIFFS = ['all', 'easy', 'medium', 'hard'], QUEST_ERAS = ['all', 'classics', 'movies', 'modern', 'custom'];
  function isQuest(s) { return !!(s && s.quest && s.quest.on); }
  function questDeck(s, decks) {
    var q = s.quest, d = decks.TRIVIA.slice();
    if (q.useCustom && q.customQ && q.customQ.length) d = d.concat(q.customQ);
    return d;
  }
  function questMatches(q, f) {
    if (f.era !== 'all' && q.era !== f.era) return false;
    if (f.difficulty !== 'all' && q.era !== 'custom' && (q.difficulty || 'medium') !== f.difficulty) return false; // family questions have no difficulty — they always stay in
    if (f.topic && f.topic !== 'all' && triviaTopic(q) !== f.topic) return false;
    return true;
  }
  function questPool(s, decks) { return questDeck(s, decks).filter(function (q) { return questMatches(q, s.quest); }); }
  function questFind(s, decks, id) { var d = questDeck(s, decks); for (var i = 0; i < d.length; i++) if (d[i].id === id) return d[i]; return null; }
  function questTopics(s, decks) {
    var seen = {}, out = [];
    questDeck(s, decks).forEach(function (q) { var t = triviaTopic(q); if (t && !seen[t]) { seen[t] = 1; out.push(t); } });
    return out.sort();
  }
  function questUnseen(s, decks) { var seen = {}; s.quest.seen.forEach(function (id) { seen[id] = 1; }); return questPool(s, decks).filter(function (q) { return !seen[q.id]; }); }
  function questReshuffle(s, decks, rand) {
    var q = s.quest; q.order = fisherYates(questDeck(s, decks).map(function (x) { return x.id; }), rand);
  }
  function questCurrent(s, decks) { var q = s.quest; return q && q.idx >= 0 ? questFind(s, decks, q.seen[q.idx]) : null; }
  function makeQuestState(real, decks, now) {
    var s = createInitialState(); s.phase = 'quest'; s.log = [];
    ['muted', 'snow', 'scenes', 'largeType', 'timesUpChime', 'music', 'reduceMotion', 'highContrast', 'stings'].forEach(function (k) { if (real && real.settings && real.settings[k] != null) s.settings[k] = clone(real.settings[k]); });
    var custom = (real && real.trivia && real.trivia.custom) ? clone(real.trivia.custom) : [];
    s.quest = { on: true, startedAt: now, era: 'all', difficulty: 'all', topic: 'all', useCustom: custom.length > 0, customQ: custom, timerOn: true, seen: [], idx: -1, stage: 'ready', order: [], shown: 0, skipped: 0, rounds: 1 };
    if (decks) questReshuffle(s, decks);
    return s;
  }
  function questGuard(s) { if (!isQuest(s)) throw HeistError('Trivia Only is not running'); }
  function questDeal(s, decks, now) {
    var q = s.quest, left = questUnseen(s, decks);
    if (!left.length) throw HeistError(questPool(s, decks).length ? 'Every question in this set has been asked — tap Shuffle to play them again' : 'No questions match these filters — widen Era, Difficulty or Topic');
    var rank = {}; q.order.forEach(function (id, i) { rank[id] = i; });
    left.sort(function (a, b) { return (rank[a.id] == null ? 1e9 : rank[a.id]) - (rank[b.id] == null ? 1e9 : rank[b.id]); });
    q.seen.push(left[0].id); q.idx = q.seen.length - 1; q.stage = 'question'; q.shown++;
    s.timer.dismissed = false; armStageTimer(s, now);
    return left[0];
  }
  function questNext(s, decks, now) {
    questGuard(s); var q = s.quest;
    if (q.stage === 'ready') { questDeal(s, decks, now); return { kind: 'question' }; }
    if (q.stage === 'question') { questReveal(s, now); return { kind: 'reveal' }; }
    if (q.idx < q.seen.length - 1) { q.idx++; q.stage = 'question'; q.shown++; s.timer.dismissed = false; armStageTimer(s, now); return { kind: 'question' }; } // replaying history after Prev
    if (!questUnseen(s, decks).length) { questShuffle(s, decks); questDeal(s, decks, now); return { kind: 'reshuffled' }; }
    questDeal(s, decks, now); return { kind: 'question' };
  }
  function questReveal(s, now) {
    questGuard(s); var q = s.quest; if (q.idx < 0) throw HeistError('Start a question first');
    q.stage = 'answer'; timerPause(s, now || Date.now());
  }
  function questHideAnswer(s) { questGuard(s); if (s.quest.stage === 'answer') s.quest.stage = 'question'; }
  function questPrev(s, decks, now) {
    questGuard(s); var q = s.quest;
    if (q.stage === 'answer') { q.stage = 'question'; return 'question'; }
    if (q.idx <= 0) { if (q.stage === 'question') { q.stage = 'ready'; q.idx = -1; q.seen = []; return 'ready'; } throw HeistError('Already at the start'); }
    q.idx--; q.stage = 'question'; q.shown++; s.timer.dismissed = false; armStageTimer(s, now); return 'question';
  }
  function questSkip(s, decks, now) {
    questGuard(s); var q = s.quest; if (q.stage === 'ready') throw HeistError('Start first'); q.skipped++;
    if (q.idx < q.seen.length - 1) { q.idx++; q.stage = 'question'; q.shown++; s.timer.dismissed = false; armStageTimer(s, now); return; }
    questDeal(s, decks, now);
  }
  function questShuffle(s, decks, now, rand) {
    questGuard(s); var q = s.quest; q.seen = []; q.idx = -1; q.stage = 'ready'; q.skipped = 0; q.rounds++; questReshuffle(s, decks, rand);
  }
  function questSetFilter(s, decks, f, now) {
    questGuard(s); var q = s.quest; f = f || {};
    if (f.difficulty != null) { if (QUEST_DIFFS.indexOf(f.difficulty) < 0) throw HeistError('Difficulty must be all, easy, medium or hard'); q.difficulty = f.difficulty; }
    if (f.era != null) { if (QUEST_ERAS.indexOf(f.era) < 0) throw HeistError('Unknown era'); q.era = f.era; }
    if (f.topic != null) q.topic = String(f.topic || 'all');
    if (f.useCustom != null) q.useCustom = !!f.useCustom && !!(q.customQ && q.customQ.length);
    if (f.timerOn != null) q.timerOn = !!f.timerOn;
    if (!questPool(s, decks).length) throw HeistError('No questions match that mix — try a wider one');
    questReshuffleKeep(s, decks);
    // v1.4.2: a question already on screen that no longer fits the new mix is replaced by a fresh one that does (timer starts over)
    var cur = q.stage === 'ready' ? null : questFind(s, decks, q.seen[q.idx]);
    if (cur && !questMatches(cur, q) && (f.era != null || f.difficulty != null || f.topic != null || f.useCustom != null)) { try { questDeal(s, decks, now == null ? Date.now() : now); } catch (e) { /* nothing unseen in this mix: keep the card; Next offers Play Again */ } }
  }
  // after a filter change keep what was already asked, and put the new pool in a fresh random order
  function questReshuffleKeep(s, decks) { questReshuffle(s, decks); }

  /* v1.4.0 Rehearsal mode: a 5-minute dry run on sample family data. The real game is copied to its OWN storage key first (and read back to
   * prove it saved); Exit Rehearsal puts it back exactly as it was — roster, gifts, chips, phase and undo history. */
  var REHEARSAL_BACKUP_KEY = 'holiday_heist_real_backup_v1', REHEARSAL_MINUTES = 5;
  function isRehearsal(s) { return !!(s && s.rehearsal && s.rehearsal.on); }
  function rehearsalLeftMs(s, now) { return isRehearsal(s) ? Math.max(0, s.rehearsal.endsAt - (now == null ? Date.now() : now)) : 0; }
  function makeRehearsalState(real, now) {
    var s = createInitialState(); loadSample(s); s.phase = 'lobby'; s.log = [];
    ['muted', 'snow', 'scenes', 'largeType', 'timesUpChime', 'games'].forEach(function (k) { if (real && real.settings && real.settings[k] != null) s.settings[k] = real.settings[k]; });
    s.settings.triviaTotal = 2; s.settings.priceTotal = 2; s.settings.diceRolls = 1; // a short loop that fits in about five minutes
    s.rehearsal = { on: true, startedAt: now, endsAt: now + REHEARSAL_MINUTES * 60000, minutes: REHEARSAL_MINUTES };
    return s;
  }
  var TRANSIENT = { setGame: 1, chipPrompt: 1, timerDismiss: 1, timerSet: 1, timerStart: 1, timerPause: 1, timerReset: 1, timerAdd: 1, timerTick: 1, setMuted: 1, setSnow: 1, setScenes: 1, setAutoTimers: 1, setAutoAdvanceOnZero: 1, setTimerDefault: 1, setRibbon: 1, setPhotoSettings: 1, setMusicSettings: 1, dismissTransition: 1, clearScoreFlash: 1, armStageTimer: 1, armAutoTimer: 1, pieStart: 1, pieEnd: 1, pieSetBack: 1, pieNudge: 1 };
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
      timerSyncVisibility(draft, now());
      if (!TRANSIENT[name]) { history.push(JSON.stringify(state)); if (history.length > maxUndo) history.shift(); }
      state = draft;
      emit({ action: name, ret: ret });
      return ret;
    }
    function undo() {
      if (!history.length) return false;
      var timer = state.timer, settings = state.settings;
      state = JSON.parse(history.pop());
      state.timer = timer; state.settings.games = settings.games || state.settings.games; state.settings.muted = settings.muted; state.settings.snow = settings.snow;
      timerSyncVisibility(state, now());
      emit({ action: 'undo' }); return true;
    }
    function reset() { if (isQuest(state)) throw HeistError('Exit Trivia Only first — your real game is waiting safely'); if (isRehearsal(state)) throw HeistError('Exit Rehearsal first — your real game is waiting safely'); history.push(JSON.stringify(state)); var picks = state.settings.games; state = createInitialState(); if (picks) state.settings.games = picks; emit({ action: 'reset' }); }
    var memBackup = null;
    function startQuest() {
      if (isQuest(state)) throw HeistError('Trivia Only is already running');
      if (isRehearsal(state)) throw HeistError('Exit Rehearsal first — your real game is waiting safely');
      var payload = JSON.stringify({ v: 1, savedAt: now(), state: state, undo: history.slice(-40) });
      if (storage) {
        try { storage.setItem(QUEST_BACKUP_KEY, payload); } catch (e) { throw HeistError('Could not save your real game safely, so Trivia Only did not start'); }
        if (storage.getItem(QUEST_BACKUP_KEY) !== payload) throw HeistError('Could not save your real game safely, so Trivia Only did not start');
      }
      questMem = payload;
      state = makeQuestState(state, decks, now()); history = [];
      emit({ action: 'questStart' });
      return { pool: questPool(state, decks).length };
    }
    var questMem = null;
    function readQuestBackup() {
      var raw = null; try { raw = storage ? storage.getItem(QUEST_BACKUP_KEY) : null; } catch (e) { raw = null; }
      raw = raw || questMem; if (!raw) return null;
      try { var o = JSON.parse(raw); return o && o.state && o.state.v === 1 ? o : null; } catch (e) { return null; }
    }
    function exitQuest() {
      if (!isQuest(state)) throw HeistError('Trivia Only is not running');
      var b = readQuestBackup(), restored = !!b, asked = state.quest.seen.length;
      if (b) { state = migrate(b.state); history = Array.isArray(b.undo) ? b.undo : []; state.quest = null; }
      else { state = createInitialState(); history = []; }
      emit({ action: 'questExit' });
      try { if (storage && restored && storage.getItem(STORAGE_KEY)) storage.removeItem(QUEST_BACKUP_KEY); } catch (e) {}
      questMem = null;
      return { restored: restored, asked: asked, players: state.players.length, gifts: state.gifts.length, phase: state.phase };
    }
    function questBackupInfo() { var b = readQuestBackup(); return b ? { savedAt: b.savedAt, players: (b.state.players || []).length, gifts: (b.state.gifts || []).length, phase: b.state.phase } : null; }
    function startRehearsal() {
      if (isQuest(state)) throw HeistError('Exit Trivia Only first — your real game is waiting safely');
      if (isRehearsal(state)) throw HeistError('Rehearsal is already running');
      var payload = JSON.stringify({ v: 1, savedAt: now(), state: state, undo: history.slice(-40) });
      if (storage) {
        try { storage.setItem(REHEARSAL_BACKUP_KEY, payload); } catch (e) { throw HeistError('Could not save your real game safely, so rehearsal did not start'); }
        if (storage.getItem(REHEARSAL_BACKUP_KEY) !== payload) throw HeistError('Could not save your real game safely, so rehearsal did not start');
      }
      memBackup = payload;
      state = makeRehearsalState(state, now()); history = [];
      emit({ action: 'rehearsalStart' });
      return { minutes: REHEARSAL_MINUTES };
    }
    function readBackup() {
      var raw = null; try { raw = storage ? storage.getItem(REHEARSAL_BACKUP_KEY) : null; } catch (e) { raw = null; }
      raw = raw || memBackup;
      if (!raw) return null;
      try { var o = JSON.parse(raw); return o && o.state && o.state.v === 1 ? o : null; } catch (e) { return null; }
    }
    function exitRehearsal() {
      if (!isRehearsal(state)) throw HeistError('Not in rehearsal');
      var b = readBackup(), restored = !!b;
      if (b) { state = migrate(b.state); history = Array.isArray(b.undo) ? b.undo : []; state.rehearsal = null; }
      else { state = createInitialState(); history = []; }
      emit({ action: 'rehearsalExit' });
      try { if (storage && restored && storage.getItem(STORAGE_KEY)) storage.removeItem(REHEARSAL_BACKUP_KEY); } catch (e) {}
      memBackup = null;
      return { restored: restored, players: state.players.length, gifts: state.gifts.length, phase: state.phase };
    }
    function rehearsalBackupInfo() {
      var b = readBackup(); if (!b) return null;
      return { savedAt: b.savedAt, players: (b.state.players || []).length, gifts: (b.state.gifts || []).length, phase: b.state.phase };
    }
    function exportJSON() { return JSON.stringify({ app: 'holiday-heist', v: 1, exportedAt: new Date(now()).toISOString(), state: state }, null, 2); }
    function importJSON(text) {
      var obj = JSON.parse(text);
      if (isQuest(state)) throw HeistError('Exit Trivia Only first — your real game is waiting safely');
      if (isRehearsal(state)) throw HeistError('Exit Rehearsal first — your real game is waiting safely');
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
      startRehearsal: startRehearsal, exitRehearsal: exitRehearsal, rehearsalBackupInfo: rehearsalBackupInfo, startQuest: startQuest, exitQuest: exitQuest, questBackupInfo: questBackupInfo,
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
      setPhase: setPhase, setGame: setGame, auctionAwardSole: auctionAwardSole, showRules: showRules, setOverlay: setOverlay,
      lcrStartRound: lcrStartRound, lcrSetRoller: lcrSetRoller, lcrApplyRoll: lcrApplyRoll, lcrAddPot: lcrAddPot, lcrSetPot: lcrSetPot, lcrAwardPot: lcrAwardPot, lcrSetRound: lcrSetRound, lcrNextRoller: lcrAdvanceRoller, lcrRollStep: lcrRollStep, lcrRollBack: lcrRollBack, lcrSkipPlayer: lcrPassDice, chipPrompt: chipPrompt, saveChipTotals: saveChipTotals, lcrPotToBonus: lcrPotToBonus, triviaAwardBonus: triviaAwardBonus, auctionLock: auctionLock, swapSetOrder: swapSetOrder, truthsSpotted: truthsSpotted, resetRound: resetRound, resetGame: function (s) { resetGame(s); shuffleTrivia(s, d()); shufflePrice(s, d()); s.log.splice(0, 2); },
      shuffleTrivia: function (s) { return shuffleTrivia(s, d()); }, shufflePrice: function (s) { return shufflePrice(s, d()); },
      pieStart: function (s, mins) { return pieStart(s, now(), mins); }, pieEnd: function (s) { return pieEnd(s, now()); }, pieSetBack: pieSetBack, pieNudge: function (s, m) { return pieNudge(s, m, now()); },
      joinMidGame: joinMidGame, sitOutTurn: sitOutTurn, seatNow: seatNow,
      addCustomPrice: addCustomPrice,
      setTriviaMix: function (s, m) { return setTriviaMix(s, d(), m); }, setPriceLane: setPriceLane, setSkipLastYear: function (s, on) { return setSkipLastYear(s, d(), on); },
      setPrior: function (s, data) { return setPrior(s, d(), data); }, forgetPrior: function (s) { return forgetPrior(s, d()); },
      scriptNext: function (s) { return scriptNext(s, d(), now()); }, startTransition: startTransition, dismissTransition: dismissTransition,
      triviaMark: triviaMark, triviaApplyMarks: triviaApplyMarks, awardBonusToLeaders: awardBonusToLeaders, skipBonusPrompt: skipBonusPrompt,
      setDiceRolls: setDiceRolls, setBidStep: setBidStep, setLargeType: setLargeType, setTimesUpChime: setTimesUpChime, setLastLook: setLastLook, setEnforceMinRaise: setEnforceMinRaise, setHighContrast: setHighContrast, setHostBig: setHostBig, setStings: setStings, setDiceTick: setDiceTick, setSpareBackup: setSpareBackup,
      setAutoTimers: setAutoTimers, setAutoAdvanceOnZero: setAutoAdvanceOnZero, setTimerDefault: setTimerDefault, setRibbon: setRibbon,
      setPhotoSettings: setPhotoSettings, setPhotoUrlList: setPhotoUrlList, setMusicSettings: setMusicSettings,
      armStageTimer: function (s) { return armStageTimer(s, now()); }, armAutoTimer: function (s, key) { return armAutoTimer(s, key, now()); }, clearScoreFlash: clearScoreFlash,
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
      questNext: function (s) { return questNext(s, d(), now()); }, questReveal: function (s) { return questReveal(s, now()); }, questHideAnswer: questHideAnswer,
      questPrev: function (s) { return questPrev(s, d(), now()); }, questSkip: function (s) { return questSkip(s, d(), now()); }, questShuffle: function (s) { return questShuffle(s, d(), now()); },
      questSetFilter: function (s, f) { return questSetFilter(s, d(), f, now()); },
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
    resetRound: 1, resetGame: 1, saveChipTotals: 1, shuffleTrivia: 1, shufflePrice: 1, scriptNext: 1, questNext: 1, questPrev: 1, questSkip: 1, questReveal: 1, questShuffle: 1, startTransition: 1, triviaApplyMarks: 1, awardBonusToLeaders: 1, priceAutoScore: 1, lcrRollStep: 1, lcrRollBack: 1, lcrNextRoller: 1, lcrSkipPlayer: 1, lcrApplyRoll: 1, lcrSetRound: 1, lcrAwardPot: 1, truthsStep: 1, auctionStep: 1, auctionNext: 1, turnStep: 1, swapAction: 1, lastCallAction: 1 };

  var api = {
    QUEST_BACKUP_KEY: QUEST_BACKUP_KEY, isQuest: isQuest, questPool: questPool, questUnseen: questUnseen, makeQuestState: makeQuestState, questTopics: questTopics, questCurrent: questCurrent,
    REHEARSAL_BACKUP_KEY: REHEARSAL_BACKUP_KEY, REHEARSAL_MINUTES: REHEARSAL_MINUTES, isRehearsal: isRehearsal, rehearsalLeftMs: rehearsalLeftMs, lastLookTurn: lastLookTurn,
    STORAGE_KEY: STORAGE_KEY, TV_KEY: TV_KEY, UNDO_KEY: UNDO_KEY, START_CHIPS: START_CHIPS, STEAL_COST: STEAL_COST, SHIELD_COST: SHIELD_COST, AUCTION_LOCK_COST: AUCTION_LOCK_COST, COUNTER_SHIELD_COST: COUNTER_SHIELD_COST, SPOT_BONUS: SPOT_BONUS, teamChips: teamChips, houseWager: houseWager, stealCost: stealCost, auctionLock: auctionLock, swapSetOrder: swapSetOrder, truthsSpotted: truthsSpotted,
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
    GAME_TITLE: GAME_TITLE, GAME_SHORT: GAME_SHORT, DEFAULT_TIMERS: DEFAULT_TIMERS, TRANSITIONS: TRANSITIONS, defaultSettings: defaultSettings,
    directImageUrl: directImageUrl, isDropboxFolderLink: isDropboxFolderLink, parsePhotoUrls: parsePhotoUrls,
    scriptNext: scriptNext, scriptLabel: scriptLabel, startTransition: startTransition, dismissTransition: dismissTransition, transitionOpen: transitionOpen,
    triviaMark: triviaMark, triviaAllMarked: triviaAllMarked, triviaApplyMarks: triviaApplyMarks, triviaAllScored: triviaAllScored,
    leadingTeams: leadingTeams, awardBonusToLeaders: awardBonusToLeaders, flashScore: flashScore, clearScoreFlash: clearScoreFlash,
    timerVisible: timerVisible, timerSyncVisibility: timerSyncVisibility, armAutoTimer: armAutoTimer, armStageTimer: armStageTimer, stageTimerKey: stageTimerKey, swapShouldSkip: swapShouldSkip, lastCallShouldSkip: lastCallShouldSkip, autoSkipTurns: autoSkipTurns,
    teamBalance: teamBalance, runOfShow: runOfShow, musicPlayable: musicPlayable,
    setAutoTimers: setAutoTimers, setAutoAdvanceOnZero: setAutoAdvanceOnZero, setTimerDefault: setTimerDefault, setRibbon: setRibbon, setPhotoSettings: setPhotoSettings, setPhotoUrlList: setPhotoUrlList, setMusicSettings: setMusicSettings,
    bidBlock: bidBlock, eligibleBidders: eligibleBidders, soleBidder: soleBidder, GAMES: GAMES, JOSEPH_GAMES: JOSEPH_GAMES, gamesOf: gamesOf, gameOn: gameOn, gameCount: gameCount, phaseOn: phaseOn, nextPhase: nextPhase, enterLabel: enterLabel, ruleCardOn: ruleCardOn, ruleCardFor: ruleCardFor, hostScript: hostScript, potRule: potRule, lobbyLine: lobbyLine, audioOwner: audioOwner, AUDIO_TTL: AUDIO_TTL,
    superlatives: superlatives, timerSet: timerSet, timerStart: timerStart, timerPause: timerPause, timerReset: timerReset, timerAdd: timerAdd, timerTick: timerTick, timerDismiss: timerDismiss, lcrNextInfo: lcrNextIndex, lcrProgress: lcrProgress, saveChipTotals: saveChipTotals, lcrPotToBonus: lcrPotToBonus, triviaAwardBonus: triviaAwardBonus, resetRound: resetRound, resetGame: resetGame, chipPrompt: chipPrompt, shuffleTrivia: shuffleTrivia, shufflePrice: shufflePrice, fisherYates: fisherYates, lcrRollStep: lcrRollStep, lcrRollBack: lcrRollBack, lcrPassDice: lcrPassDice, LCR_ROLLS: LCR_ROLLS, timerRemaining: timerRemaining, timerState: timerState,
    TEAM_ICONS: TEAM_ICONS, teamIcon: teamIcon, lcrRolls: lcrRolls, setDiceRolls: setDiceRolls, setBidStep: setBidStep, setLargeType: setLargeType, setTimesUpChime: setTimesUpChime, setLastLook: setLastLook, setEnforceMinRaise: setEnforceMinRaise, setHighContrast: setHighContrast, setHostBig: setHostBig, setStings: setStings, setDiceTick: setDiceTick, setSpareBackup: setSpareBackup,
    objective: objective, lastCallBubble: lastCallBubble, hostCoach: hostCoach, HOST_SCRIPT: HOST_SCRIPT, UNDO_LINE: UNDO_LINE, POT_RULE: POT_RULE, POT_ALT: POT_ALT, burstScore: burstScore,
    publicView: publicView,
    pieStart: pieStart, pieEnd: pieEnd, pieSetBack: pieSetBack, pieNudge: pieNudge, chainNames: chainNames, removeInfo: removeInfo, joinMidGame: joinMidGame, sitOutTurn: sitOutTurn, seatNow: seatNow,
    addCustomPrice: addCustomPrice, priceDeck: priceDeck, MIX_MODES: MIX_MODES, mixWeight: mixWeight, weightedOrder: weightedOrder, setTriviaMix: setTriviaMix, setPriceLane: setPriceLane, setSkipLastYear: setSkipLastYear,
    setPrior: setPrior, forgetPrior: forgetPrior, usedSummary: usedSummary, priceLaneCounts: priceLaneCounts, priceLaneOf: priceLaneOf, shuffleTrivia: shuffleTrivia, shufflePrice: shufflePrice
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HeistEngine = api;
})(typeof self !== 'undefined' ? self : this);
