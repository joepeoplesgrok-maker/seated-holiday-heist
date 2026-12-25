/* The Peoples Seated Holiday Heist — UI (Host Controller + TV Display). No build step, no CDN. */
(function () {
  'use strict';
  var E = window.HeistEngine, D = window.HeistDecks;
  var params = new URLSearchParams(location.search);
  var IS_TV = params.get('view') === 'tv';
  var IS_REMOTE = params.get('view') === 'remote';
  var GAME_TITLE = (window.HeistEngine && HeistEngine.GAME_TITLE) || 'The Peoples Seated Holiday Heist';
  var GAME_SHORT = (window.HeistEngine && HeistEngine.GAME_SHORT) || 'Peoples Heist';
  var CHANNEL = 'holiday_heist_sync';
  var $app = document.getElementById('app');

  /* ---------- helpers ---------- */
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // v1.1.1 round progress labels: "Question 3 of 10" / "Item 2 of 8" / "Bonus Question 11"
  function roundLabel(o, noun) {
    if (!o) return '';
    if (o.bonus) return 'Bonus ' + noun + ' ' + o.number;
    return noun + ' ' + o.number + (o.limit ? ' of ' + o.limit : '');
  }
  function roundBadge(o, noun) {
    if (!o || !o.limit) return '';
    if (o.complete) return '<span class="round-flag done" data-round-done>Round Complete! → Next Round</span>';
    if (o.last) return '<span class="round-flag last" data-round-last>Last ' + noun.toLowerCase() + ' of the round</span>';
    if (o.bonus) return '<span class="round-flag bonus">Bonus round</span>';
    return '';
  }
  function fmtTime(sec) { sec = Math.max(0, sec); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function args(a) { return esc(JSON.stringify(a)); }

  /* ---------- inline SVG iconography ---------- */
  var ICON = {
    gift: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="26" width="44" height="32" rx="4" fill="#c8243b"/><rect x="6" y="18" width="52" height="12" rx="3" fill="#e0384f"/><rect x="29" y="18" width="6" height="40" fill="#e8c27a"/><path d="M32 18c-6-11-19-13-19-5 0 5 9 6 19 5zm0 0c6-11 19-13 19-5 0 5-9 6-19 5z" fill="none" stroke="#e8c27a" stroke-width="4"/></svg>',
    dice: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="8" width="48" height="48" rx="10" fill="#fbf5e8"/><g fill="#c8243b"><circle cx="21" cy="21" r="5"/><circle cx="32" cy="32" r="5"/><circle cx="43" cy="43" r="5"/></g></svg>',
    ornament: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="26" y="6" width="12" height="9" rx="2" fill="#e8c27a"/><circle cx="32" cy="38" r="22" fill="#c8243b"/><path d="M12 34c12 6 28 6 40 0" stroke="#e8c27a" stroke-width="4" fill="none"/><path d="M13 44c12 5 26 5 38 0" stroke="#e8c27a" stroke-width="2" fill="none" opacity=".7"/><circle cx="24" cy="30" r="4" fill="#fff" opacity=".35"/></svg>',
    wreath: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="21" fill="none" stroke="#2f9e6f" stroke-width="11"/><circle cx="32" cy="32" r="21" fill="none" stroke="#1f6b4a" stroke-width="3" stroke-dasharray="4 6"/><g fill="#c8243b"><circle cx="18" cy="22" r="3.5"/><circle cx="46" cy="24" r="3.5"/><circle cx="44" cy="45" r="3.5"/><circle cx="20" cy="44" r="3.5"/></g><path d="M26 52l6-6 6 6-6 4z" fill="#c8243b"/></svg>',
    snow: '<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#a9e4ff" stroke-width="5" stroke-linecap="round" fill="none"><path d="M32 6v52M9.5 19l45 26M9.5 45l45-26"/><path d="M24 10l8 7 8-7M24 54l8-7 8 7M8 28l10 2-3 10M56 28l-10 2 3 10M8 36l10-2-3-10M56 36l-10-2 3-10"/></g></svg>',
    chip: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" fill="#c8243b"/><circle cx="32" cy="32" r="26" fill="none" stroke="#fbf5e8" stroke-width="7" stroke-dasharray="10 10.4"/><circle cx="32" cy="32" r="15" fill="#8f1426" stroke="#e8c27a" stroke-width="2.5"/></svg>',
    tv: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 21h8M12 17v4" stroke="currentColor" stroke-width="2"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-5a3 3 0 0 0-3 3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    steal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tree: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4l10 14h-5l9 13h-6l10 15H14l10-15h-6l9-13h-5z" fill="#2f9e6f"/><rect x="28" y="46" width="8" height="10" fill="#8a5a2b"/><g fill="#e8c27a"><circle cx="26" cy="28" r="2.4"/><circle cx="38" cy="36" r="2.4"/><circle cx="30" cy="40" r="2.4"/></g><circle cx="32" cy="5" r="3.5" fill="#f6dc9c"/></svg>',
    tag: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 30L30 6h24v24L30 54z" fill="#f3e3bf"/><circle cx="44" cy="16" r="4" fill="#0b1f17"/></svg>'
  };
  function lightsSVG(count) {
    count = count || 22;
    var colors = ['#ff4d5e', '#f6c75a', '#53d08a', '#7fd3ff', '#ff9ad1'];
    var w = 1000, out = '<svg class="lights" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 8 Q 25 34 50 14' ;
    for (var i = 1; i < 20; i++) out += ' T ' + (50 + i * 50) + ' 14';
    out += '" fill="none" stroke="#2a3b31" stroke-width="3"/>';
    for (var k = 0; k < count; k++) {
      var x = (k + 0.5) * (w / count), y = 22 + ((k % 2) ? 4 : 0);
      var c = colors[k % colors.length];
      out += '<g class="bulb b' + (k % 4) + '"><rect x="' + (x - 4) + '" y="' + (y - 8) + '" width="8" height="7" rx="1.5" fill="#566b5c"/><ellipse cx="' + x + '" cy="' + (y + 8) + '" rx="7" ry="11" fill="' + c + '"/><ellipse class="glow" cx="' + x + '" cy="' + (y + 8) + '" rx="16" ry="20" fill="' + c + '" opacity=".28"/></g>';
    }
    return out + '</svg>';
  }
  function snowLayer() {
    var s = '<div class="snow" aria-hidden="true">';
    for (var i = 0; i < 46; i++) {
      var left = (i * 37) % 100, delay = -((i * 1.7) % 14), dur = 9 + (i % 7) * 1.6, size = 0.25 + (i % 5) * 0.12, drift = (i % 2 ? 1 : -1) * (1 + i % 4);
      s += '<i style="left:' + left + '%;animation-delay:' + delay.toFixed(1) + 's;animation-duration:' + dur.toFixed(1) + 's;--sz:calc(' + size.toFixed(2) + ' * var(--u));--dx:calc(' + drift + ' * var(--u))"></i>';
    }
    return s + '</div>';
  }

  /* ---------- Rules Cards ---------- */
  var RULES = {
    overview: { kicker: 'How Our $40 Gift Exchange Works', title: 'The Peoples Seated Holiday Heist', icon: 'gift', items: [
      ['5', 'Everyone starts with <b>5 chips</b> and plays three seated party levels to earn more.'],
      ['SIT', 'Stay <b>seated</b> the whole time — designated <b>runners</b> pass the dice, chips &amp; gifts.'],
      ['$40', 'Bring <b>one $40 gift</b> or a bundle of <b>two $20 gifts</b> wrapped together, with a <b>3-word clue</b> on the tag.'],
      ['1·2·3', '<b>Level 1</b> Holiday Dice · <b>Level 2</b> The Parlor Gauntlet (6 trivia · 6 prices · Two Truths) · <b>Level 3</b> Blind Auction &amp; Final Swap.'],
      ['★', 'At the end your chips <b>bid on, steal (4), and lock down (5)</b> the gifts.']
    ] },
    lcr: { kicker: 'Level 1', title: 'Holiday Dice · Left-Right-Center', icon: 'dice', items: [
      ['3+2', 'Put <b>3 chips in front</b> of you and keep <b>2 in reserve</b>. Roll one die per chip in front (max 3).'],
      ['1·2·3', '<b>1</b> = pass a chip <b>LEFT</b> · <b>2</b> = pass <b>RIGHT</b> · <b>3</b> = into the <b>CENTER POT</b>'],
      ['4·5·6', '<b>KEEP</b> your chips'],
      ['×3', '<b>One trip around the circle:</b> each player takes <b>3 rolls</b>, then passes the dice to the next seat.'],
      ['★', 'Leftover <b>Center Pot</b>? <b>Recommended:</b> when the dice are done, count chips, <b>save the totals</b>, and pour any pot into the <b>Trivia Bonus Pot</b>. <i>Alternate: award it to the last player holding chips.</i>']
    ] },
    trivia: { kicker: 'Level 2 · Round A', title: 'Christmas Trivia', icon: 'ornament', items: [
      ['ERA', 'Final-Jeopardy style: first you see only the <b>era &amp; category</b> — 1950s–70s classics, holiday movies or modern hits.'],
      ['1–5', 'Your team <b>locks in a 1–5 chip wager up front</b>. Out of chips? You can still play a <b>free 1-chip house wager</b> — a miss costs nothing.'],
      ['✎', 'Then see the question, <b>confer quietly</b> and write your answer on the <b>whiteboard</b>.'],
      ['±N', 'Right: <b>win your wager (+N)</b>. Wrong: <b>lose your wager (−N)</b>. Your chips stay put until the answer is scored. <b>6 questions</b> per round.'],
      ['+', 'A <b>Trivia Bonus Pot</b> from Holiday Dice goes to the winning team (or is split).']
    ] },
    price: { kicker: 'Level 2 · Round B', title: 'Vintage Price Is Right', icon: 'tag', items: [
      ['$', 'Guess the <b>original US retail price</b> of an iconic 1950s–1980s toy, gadget or holiday staple.'],
      ['1–5', 'Wager <b>1 to 5 chips</b> (0 chips = free 1-chip house wager), then write your price on the whiteboard.'],
      ['≤', '<b>Closest without going over</b> wins their wager (<b>+N</b>). Over the price = <b>BUST</b> (<b>−N</b>).'],
      ['=', 'Exact ties both win. If every team busts, nobody wins that item. <b>6 items</b> per round.']
    ] },
    truths: { kicker: 'Level 2 · Round C', title: 'Two Truths &amp; a Holiday Lie', icon: 'wreath', items: [
      ['1', '<b>One speaker per team</b> shares three short holiday or childhood winter memories.'],
      ['2+1', '<b>Two are true.</b> One is <b>completely made up</b>. The room picks the lie: <b>#1, #2 or #3</b>.'],
      ['±N', 'Fool the <b>majority of the room</b> to <b>win your wager (+N)</b>. Caught = <b>lose your wager (−N)</b>.'],
      ['+1', 'Every guessing team that <b>spots the lie</b> earns a <b>+1 bonus chip</b>.']
    ] },
    auction: { kicker: 'Level 3 · Part 1', title: 'The Blind Auction', icon: 'gift', items: [
      ['CLUE', 'Each wrapped gift is held up and its <b>3-word clue</b> is read aloud.'],
      ['↑', '<b>Bid with your chips.</b> Highest bidder wins the gift and <b>opens it right away</b>.'],
      ['3', '<b>Lock at Auction:</b> love it? Pay <b>3 more chips</b> right then for a <b>Frozen</b> coaster — 2 less than a Shield later.'],
      ['1', 'One gift per person. Winning bids and locks go to the bank.'],
      ['0', '<b>Out of chips?</b> You automatically get one of the <b>leftover gifts for free</b>.']
    ] },
    swap: { kicker: 'Level 3 · Part 2', title: 'Steal, Shield &amp; Last Call', icon: 'snow', items: [
      ['↻', 'Once every gift is unwrapped we go around once, <b>lowest chips first</b>. Do ONE thing:'],
      ['4', '<b>STEAL</b> — pay <b>4 chips directly to the victim</b> and swap gifts. No stealing it straight back on your next turn.'],
      ['5', '<b>SHIELD</b> — pay <b>5 chips to the bank</b>; a <b>Frozen</b> coaster locks your gift permanently.'],
      ['—', '<b>PASS</b> — keep your gift and save your chips.'],
      ['6+', '<b>LAST CALL</b> (6+ chips, <b>highest first</b>): an <b>All-In Steal</b> costs <b>all your chips</b> — unless the victim pays <b>5 to Counter-Shield</b>.']
    ] }
  };
  var RULE_TABS = [['overview', 'Overview'], ['lcr', 'L1 Dice'], ['trivia', '2A Trivia'], ['price', '2B Price'], ['truths', '2C Truths'], ['auction', '3A Auction'], ['swap', '3B Steal & Shield']];
  /* v1.4.3 game picker: everything on screen follows tonight's picks */
  function gamesNow() { try { return E.gamesOf(S()); } catch (e) { return { dice: true, trivia: true, price: true, truths: true, auction: true, steal: true }; } }
  function ruleTabs() { var st = S(); return RULE_TABS.filter(function (t) { return E.ruleCardOn(st, t[0]); }); }
  function navList(s) { return PHASE_NAV.filter(function (p) { return E.phaseOn(s, p[0]); }); }
  var HOST_NEXT = { lcr: 'Start Level 1: Holiday Dice →', trivia: 'Start Level 2A: Trivia →', price: 'Round B: Vintage Price Is Right →', truths: 'Round C: Two Truths →', auction: 'Level 3: Blind Auction →', swap: 'Part 2: Steal &amp; Shield →', lastcall: 'Go to Last Call →', recap: 'Heist Recap →' };
  function hostNextBtn(s, from, cls, extra) { var p = E.nextPhase(s, from); return btn(HOST_NEXT[p], 'setPhase', [p], cls || 'gold', extra || ''); }
  function railNextLabel(s, from) { var p = E.nextPhase(s, from); return p === 'lcr' ? 'Next Round: Holiday Dice →' : 'Next: ' + PILL_LABEL[p].replace('&', '&amp;') + ' →'; }
  function gamePickerHTML(s, idp) {
    var on = E.gamesOf(s), n = E.gameCount(s);
    var h = '<fieldset class="game-pick" id="' + idp + '"><legend>Games tonight <small data-game-count>' + n + ' of ' + E.GAMES.length + '</small></legend><div class="gp-list">';
    E.GAMES.forEach(function (g) {
      var locked = g.id === 'steal' && !on.auction;
      h += '<label class="gp-item' + (on[g.id] ? ' on' : '') + (locked ? ' locked' : '') + '"><input type="checkbox" data-change="setGame" data-id="' + g.id + '" id="' + idp + '-' + g.id + '"' + (on[g.id] ? ' checked' : '') + (locked ? ' disabled' : '') + '><span>' + esc(g.label) + (locked ? ' <small>needs the Gift Auction</small>' : '') + '</span></label>';
    });
    return h + '</div><p class="gp-note">Unchecked games are skipped. Keep at least one. Steal &amp; Shield also covers Last Call and Lock at Auction.</p></fieldset>';
  }
  /* v1.4.3 one gift per person: who has already won (badge, greyed) and who can still bid. Works from the public projection. */
  function bidderStripHTML(v) {
    if (!v || !v.players || !v.players.length) return '';
    var A = v.auction || {};
    var h = '<div class="bidders" data-bidders aria-label="Who can still bid">';
    v.players.forEach(function (p) {
      var won = !!p.giftNum, watch = !won && p.sitOut === 'level';
      h += '<span class="bdr' + (won ? ' won' : '') + (watch ? ' watching' : '') + (A.leaderId === p.id ? ' lead' : '') + '" data-bidder="' + p.id + '"' + (won || watch ? ' aria-disabled="true"' : '') + ' title="' + esc(p.name) + (won ? ' already won Gift #' + p.giftNum + ' — cannot bid' : watch ? ' is watching — cannot bid yet' : ' can bid') + '">' +
        '<b>' + esc(p.name) + '</b>' + (won ? '<i class="bdr-gift">🎁#' + p.giftNum + '</i>' : watch ? '<i>watching</i>' : '<i>' + p.chips + '</i>') + '</span>';
    });
    if (A.sole) { var sp = byId(v.players, A.sole.id); if (sp) h += '<span class="bdr-sole" data-sole>Only <b>' + esc(sp.name) + '</b> can still bid — <b>Next</b> awards this gift for ' + plural(A.sole.price, 'chip') + '</span>'; }
    else if (A.eligible && !A.eligible.length) h += '<span class="bdr-sole" data-nobidders>Everyone who can bid has a gift — <b>Next</b> moves on</span>';
    return h + '</div>';
  }
  function bidderOptions(s, sel, placeholder) {
    var h = '<option value="">' + esc(placeholder || '— choose —') + '</option>';
    s.players.forEach(function (p) {
      var g = E.giftOf(s, p.id), why = E.bidBlock(s, p.id);
      h += '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + (why ? ' disabled' : '') + '>' + esc(p.name) + (g ? ' — 🎁 has Gift #' + g.num : why ? ' — watching' : ' (' + p.chips + ')') + '</option>';
    });
    return h;
  }
  function diceRollsNow() { try { return E.lcrRolls(S()); } catch (e) { return 3; } }
  function rulesCardHTML(key, big) {
    var r = RULES[key] || RULES.overview;
    var h = '<div class="rules-card' + (big ? ' big' : '') + '" data-card="' + key + '">';
    h += '<div class="rc-head"><span class="rc-icon">' + ICON[r.icon] + '</span><div><div class="rc-kicker">' + r.kicker + '</div><h2 class="rc-title">' + r.title + '</h2></div></div><ul class="rc-list">';
    var nr = diceRollsNow();
    var items = r.items.slice(), hs = {}; try { hs = S().settings || {}; } catch (e) { hs = {}; }
    var G = gamesNow(), swapItem = function (badge, txt) { items = items.map(function (it) { return it[0] === badge ? (txt ? [badge, txt] : null) : it; }).filter(Boolean); };
    if (key === 'overview') {
      var lv = [];
      if (G.dice) lv.push('<b>Level 1</b> Holiday Dice');
      var tg = [G.trivia && 'trivia', G.price && 'prices', G.truths && 'Two Truths'].filter(Boolean);
      if (tg.length) lv.push('<b>Level 2</b> The Parlor Gauntlet (' + tg.join(' · ') + ')');
      if (G.auction) lv.push('<b>Level 3</b> Blind Auction' + (G.steal ? ' &amp; Final Swap' : ''));
      swapItem('1·2·3', lv.join(' · ') + '.');
      if (lv.length < 3) items[0] = ['5', 'Everyone starts with <b>5 chips</b> and plays seated party games to earn more.'];
      swapItem('★', G.auction ? (G.steal ? 'At the end your chips <b>bid on, steal (4), and lock down (5)</b> the gifts.' : 'At the end your chips <b>bid on</b> the gifts — what you win, you keep.') : 'Most chips at the end wins the bragging rights.');
    }
    if (key === 'lcr' && !G.trivia) swapItem('★', 'Leftover <b>Center Pot</b>? When the dice are done, count chips, <b>award the pot to the last player holding chips</b>, then save the totals.');
    if (key === 'trivia' && !G.dice) swapItem('+', null);
    if (key === 'auction') {
      if (!G.steal) swapItem('3', null);
      swapItem('1', '<b>One gift per person</b> — winners sit out later lots. If only one player is left, they get the lot for 1 chip. ' + (G.steal ? 'Winning bids and locks go to the bank.' : 'Winning bids go to the bank.'));
    }
    if (key === 'swap' && hs.lastLook) items.push(['LL', '<b>LAST LOOK</b> <i>(house rule)</i>: players with <b>4–5 chips</b> who missed Last Call each get <b>one optional 4-chip steal</b> after it — paid to the victim, no Counter-Shield.']);
    if (key === 'auction' && hs.enforceMinRaise) items.push(['+N', '<b>Minimum raise</b> <i>(house rule)</i>: each bid must beat the current bid by at least the <b>raise step</b>.']);
    items.forEach(function (it) {
      var badge = it[0], txt = it[1];
      if (key === 'lcr' && nr !== 3) { if (badge === '×3') badge = '×' + nr; txt = txt.replace('<b>3 rolls</b>', '<b>' + nr + ' roll' + (nr === 1 ? '' : 's') + '</b>'); }
      h += '<li><span class="rc-badge">' + badge + '</span><span>' + txt + '</span></li>';
    });
    return h + '</ul></div>';
  }

  /* ---------- Sound (Web Audio, gesture-unlocked, never autoplays) ---------- */
  var SFX = (function () {
    var ctx = null, muted = false;
    function unlock() { if (ctx) return; try { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } catch (e) { ctx = null; } }
    function tone(freq, dur, type, gain, when) {
      if (!ctx || muted) return;
      var t0 = ctx.currentTime + (when || 0), o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain || 0.18, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    var log = [], stingsOn = true;
    function sting(name, fn) { if (muted || !stingsOn || reducedMotion()) return false; log.push(name); fn(); return true; }
    var api = {
      log: log,
      setStings: function (on) { stingsOn = on !== false; },
      fanfare: function () { return sting('fanfare', function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, i === 4 ? 0.9 : 0.28, 'triangle', 0.1, i * 0.11); }); }); },
      whoosh: function () { return sting('whoosh', function () { [330, 392, 494].forEach(function (f, i) { tone(f, 0.22, 'sine', 0.06, i * 0.05); }); }); },
      diceTick: function () { return sting('diceTick', function () { tone(900, 0.035, 'square', 0.04); tone(700, 0.035, 'square', 0.035, 0.07); }); },
      timesUp: function (withChime) { log.push(withChime ? 'timesUp+chime' : 'timesUp'); api.buzzer(); if (withChime) [659, 784, 988].forEach(function (f, i) { tone(f, 0.5, 'sine', 0.1, 0.95 + i * 0.12); }); },
      unlock: unlock, setMuted: function (m) { muted = !!m; }, ready: function () { return !!ctx; },
      tick: function () { tone(1250, 0.07, 'triangle', 0.09); },
      buzzer: function () { tone(196, 0.7, 'sawtooth', 0.12); tone(147, 0.8, 'square', 0.06, 0.05); },
      chime: function () { [784, 988, 1175, 1568].forEach(function (f, i) { tone(f, 0.55, 'sine', 0.12, i * 0.09); }); },
      gavel: function () { tone(140, 0.12, 'square', 0.2); tone(110, 0.18, 'square', 0.16, 0.16); },
      steal: function () { [523, 659, 880].forEach(function (f, i) { tone(f, 0.18, 'triangle', 0.12, i * 0.06); }); },
      shield: function () { [1568, 2093, 2637, 3136].forEach(function (f, i) { tone(f, 0.9, 'sine', 0.05, i * 0.07); }); },
      err: function () { log.push('err'); [262, 196].forEach(function (f, i) { tone(f, 0.16, 'square', 0.07, i * 0.12); }); }
    };
    return api;
  })();


  /* ---------- v1.2.0 media (IndexedDB photos + music) ---------- */
  var PHOTO_MAX = 1920, PHOTO_QUALITY = 0.85;
  var Media = (function () {
    var DB = 'holiday-heist-media-v1', photos = [], tracks = [], dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise(function (res, rej) {
        if (!window.indexedDB) { rej(new Error('IndexedDB unavailable')); return; }
        var r = indexedDB.open(DB, 1);
        r.onupgradeneeded = function () {
          var db = r.result;
          if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
          if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id', autoIncrement: true });
        };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
      return dbp;
    }
    function all(store) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var rq = db.transaction(store).objectStore(store).getAll();
          rq.onsuccess = function () { res(rq.result || []); };
          rq.onerror = function () { rej(rq.error); };
        });
      });
    }
    function put(store, rec) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var rq = db.transaction(store, 'readwrite').objectStore(store).put(rec);
          rq.onsuccess = function () { rec.id = rq.result; res(rec); };
          rq.onerror = function () { rej(rq.error); };
        });
      });
    }
    function clear(store) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var rq = db.transaction(store, 'readwrite').objectStore(store).clear();
          rq.onsuccess = function () { res(); };
          rq.onerror = function () { rej(rq.error); };
        });
      });
    }
    function del(store, id) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var rq = db.transaction(store, 'readwrite').objectStore(store).delete(id);
          rq.onsuccess = function () { res(); };
          rq.onerror = function () { rej(rq.error); };
        });
      });
    }
    function isImageName(name) { return /\.(jpe?g|png|gif|webp|bmp|avif|svg)$/i.test(name || ''); }
    function isAudioName(name) { return /\.(mp3|m4a|aac|ogg|wav|webm|flac)$/i.test(name || ''); }
    function downscale(file) {
      return new Promise(function (res) {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          var scale = Math.min(1, PHOTO_MAX / Math.max(w, h, 1));
          var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
          var c = document.createElement('canvas'); c.width = cw; c.height = ch;
          c.getContext('2d').drawImage(img, 0, 0, cw, ch);
          URL.revokeObjectURL(url);
          if (c.toBlob) c.toBlob(function (b) { res(b || dataUrlToBlob(c.toDataURL('image/jpeg', PHOTO_QUALITY))); }, 'image/jpeg', PHOTO_QUALITY);
          else res(dataUrlToBlob(c.toDataURL('image/jpeg', PHOTO_QUALITY)));
        };
        img.onerror = function () { URL.revokeObjectURL(url); res(null); };
        img.src = url;
      });
    }
    function dataUrlToBlob(d) {
      var m = d.match(/^data:([^;]+);base64,(.*)$/), b = atob(m[2]), u = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      return new Blob([u], { type: m[1] });
    }
    function fileList(input) {
      var out = [];
      if (!input) return out;
      if (input.length != null) { for (var i = 0; i < input.length; i++) out.push(input[i]); return out; }
      return out;
    }
    function addPhotos(files, mode) {
      var list = fileList(files), skip = 0;
      var work = Promise.resolve();
      if (mode === 'replace') work = clear('photos').then(function () { photos = []; });
      return work.then(function () {
        return list.reduce(function (p, f) {
          return p.then(function () {
            var name = f.webkitRelativePath || f.name || '';
            if (!isImageName(name) && !/^image\//.test(f.type || '')) { skip++; return; }
            return downscale(f).then(function (blob) {
              if (!blob) { skip++; return; }
              return put('photos', { name: name, type: 'image/jpeg', blob: blob, added: Date.now() }).then(function (rec) {
                rec.url = URL.createObjectURL(rec.blob); photos.push(rec);
              });
            });
          });
        }, Promise.resolve());
      }).then(function () { return { added: photos.length, skipped: skip, photos: photos }; });
    }
    function addTracks(files) {
      var list = fileList(files), skip = 0;
      return list.reduce(function (p, f) {
        return p.then(function () {
          var name = f.webkitRelativePath || f.name || '';
          if (!isAudioName(name) && !/^audio\//.test(f.type || '')) { skip++; return; }
          return put('tracks', { name: name, type: f.type || 'audio/mpeg', blob: f, added: Date.now() }).then(function (rec) {
            rec.url = URL.createObjectURL(rec.blob); tracks.push(rec);
          });
        });
      }, Promise.resolve()).then(function () { return { added: tracks.length, skipped: skip, tracks: tracks }; });
    }
    function load() {
      return all('photos').then(function (rows) {
        photos.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); });
        photos = rows.map(function (r) { r.url = r.blob ? URL.createObjectURL(r.blob) : ''; return r; });
        return all('tracks');
      }).then(function (rows) {
        tracks.forEach(function (t) { if (t.url) URL.revokeObjectURL(t.url); });
        tracks = rows.map(function (r) { r.url = r.blob ? URL.createObjectURL(r.blob) : ''; return r; });
        return { photos: photos, tracks: tracks };
      }).catch(function () { return { photos: photos, tracks: tracks }; });
    }
    function clearPhotos() { photos.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); }); photos = []; return clear('photos'); }
    function clearTracks() { tracks.forEach(function (t) { if (t.url) URL.revokeObjectURL(t.url); }); tracks = []; return clear('tracks'); }
    return {
      load: load, addPhotos: addPhotos, addTracks: addTracks, clearPhotos: clearPhotos, clearTracks: clearTracks,
      photos: function () { return photos; }, tracks: function () { return tracks; },
      isImageName: isImageName, isAudioName: isAudioName, photoCount: function () { return photos.length; }, trackCount: function () { return tracks.length; }
    };
  })();

  /* Public-domain carol melodies as music-box note sequences (no recordings). */
  var N = { R: 0, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
    Bb3: 233.08, Bb4: 466.16, Fs4: 369.99, Gs4: 415.30, As4: 466.16, Cs5: 554.37, Ds5: 622.25, Fs5: 739.99 };
  var CAROLS = [
    { name: 'Jingle Bells', bpm: 108, notes: [
      [N.E5,.5],[N.E5,.5],[N.E5,1],[N.E5,.5],[N.E5,.5],[N.E5,1],[N.E5,.5],[N.G5,.5],[N.C5,.5],[N.D5,.5],[N.E5,2],
      [N.F5,.5],[N.F5,.5],[N.F5,.5],[N.F5,.5],[N.F5,.5],[N.E5,.5],[N.E5,.5],[N.E5,.25],[N.E5,.25],[N.E5,.5],[N.D5,.5],[N.D5,.5],[N.E5,.5],[N.D5,1],[N.G5,1],
      [N.E5,.5],[N.E5,.5],[N.E5,1],[N.E5,.5],[N.E5,.5],[N.E5,1],[N.E5,.5],[N.G5,.5],[N.C5,.5],[N.D5,.5],[N.E5,2],
      [N.F5,.5],[N.F5,.5],[N.F5,.5],[N.F5,.5],[N.F5,.5],[N.E5,.5],[N.E5,.5],[N.E5,.25],[N.E5,.25],[N.G5,.5],[N.G5,.5],[N.F5,.5],[N.D5,.5],[N.C5,2]
    ]},
    { name: 'Deck the Halls', bpm: 112, notes: [
      [N.C5,.75],[N.B4,.25],[N.A4,.5],[N.G4,.5],[N.F4,.5],[N.E4,.5],[N.D4,.5],[N.C4,.5],
      [N.G4,.5],[N.A4,.5],[N.A4,.5],[N.G4,.5],[N.F4,.5],[N.E4,.5],[N.D4,1],
      [N.C5,.75],[N.B4,.25],[N.A4,.5],[N.G4,.5],[N.F4,.5],[N.E4,.5],[N.D4,.5],[N.C4,.5],
      [N.G4,.5],[N.A4,.5],[N.A4,.5],[N.G4,.5],[N.F4,.5],[N.E4,.5],[N.D4,1],
      [N.G4,.5],[N.G4,.5],[N.A4,.5],[N.B4,.5],[N.C5,1],[N.G4,1],
      [N.A4,.5],[N.B4,.5],[N.C5,1],[N.G4,1],
      [N.A4,.5],[N.G4,.5],[N.F4,.5],[N.E4,.5],[N.D4,.5],[N.C4,.5],[N.G4,1],
      [N.C5,.75],[N.B4,.25],[N.A4,.5],[N.G4,.5],[N.F4,.5],[N.E4,.5],[N.D4,.5],[N.C4,1.5]
    ]},
    { name: 'We Wish You a Merry Christmas', bpm: 100, notes: [
      [N.D4,.5],[N.G4,.5],[N.G4,.25],[N.A4,.25],[N.G4,.25],[N.Fs4,.25],[N.E4,.5],[N.E4,.5],
      [N.E4,.5],[N.A4,.5],[N.A4,.25],[N.B4,.25],[N.A4,.25],[N.G4,.25],[N.Fs4,.5],[N.D4,.5],
      [N.D4,.5],[N.B4,.5],[N.B4,.25],[N.C5,.25],[N.B4,.25],[N.A4,.25],[N.G4,.5],[N.E4,.5],
      [N.D4,.25],[N.D4,.25],[N.E4,.5],[N.A4,.5],[N.Fs4,.5],[N.G4,1.5],
      [N.D4,.5],[N.G4,.5],[N.G4,.5],[N.G4,.5],[N.Fs4,1],
      [N.Fs4,.5],[N.G4,.5],[N.Fs4,.5],[N.E4,.5],[N.D4,1],
      [N.A4,.5],[N.B4,.5],[N.A4,.5],[N.G4,.5],[N.D5,.5],[N.D4,.5],
      [N.D4,.25],[N.D4,.25],[N.E4,.5],[N.A4,.5],[N.Fs4,.5],[N.G4,2]
    ]},
    { name: 'O Christmas Tree', bpm: 88, notes: [
      [N.C4,.5],[N.F4,.75],[N.F4,.25],[N.F4,1],[N.G4,.5],[N.A4,.75],[N.A4,.25],[N.A4,1.5],
      [N.A4,.5],[N.G4,.5],[N.A4,.5],[N.Bb4,.5],[N.E4,.5],[N.G4,.5],[N.F4,1.5],
      [N.C5,.5],[N.C5,.5],[N.A4,.5],[N.D5,1],[N.C5,.5],[N.C5,.5],[N.Bb4,.5],[N.Bb4,1],
      [N.Bb4,.5],[N.Bb4,.5],[N.G4,.5],[N.C5,1],[N.Bb4,.5],[N.Bb4,.5],[N.A4,.5],[N.A4,1],
      [N.C4,.5],[N.F4,.75],[N.F4,.25],[N.F4,1],[N.G4,.5],[N.A4,.75],[N.A4,.25],[N.A4,1.5],
      [N.A4,.5],[N.G4,.5],[N.A4,.5],[N.Bb4,.5],[N.E4,.5],[N.G4,.5],[N.F4,2]
    ]},
    { name: 'Silent Night', bpm: 72, notes: [
      [N.G4,1.5],[N.A4,.5],[N.G4,1],[N.E4,2],
      [N.G4,1.5],[N.A4,.5],[N.G4,1],[N.E4,2],
      [N.D5,2],[N.D5,1],[N.B4,2],
      [N.C5,2],[N.C5,1],[N.G4,2],
      [N.A4,2],[N.A4,1],[N.C5,1.5],[N.B4,.5],[N.A4,1],
      [N.G4,1.5],[N.A4,.5],[N.G4,1],[N.E4,2],
      [N.A4,2],[N.A4,1],[N.C5,1.5],[N.B4,.5],[N.A4,1],
      [N.G4,1.5],[N.A4,.5],[N.G4,1],[N.E4,2],
      [N.D5,2],[N.D5,1],[N.F5,1.5],[N.D5,.5],[N.B4,1],
      [N.C5,3],[N.E5,2],
      [N.C5,1.5],[N.G4,.5],[N.E4,1],[N.G4,1.5],[N.F4,.5],[N.D4,1],
      [N.C4,4]
    ]}
  ];

  var Music = (function () {
    var ctx = null, master = null, playing = false, unlocked = false, wanted = false;
    var source = 'builtin', idx = 0, oscJob = null, fileAudio = null, fade = 1, label = '', shuffle = false;
    function ensure() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      return ctx;
    }
    function unlock() {
      ensure();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      unlocked = true;
      ctx.onstatechange = function () { AudioGuard.update(); };
      if (wanted) start();
    }
    function ready() { return !!(unlocked && ctx && ctx.state === 'running'); }
    function tryAuto() { // TV window: if the browser already allows sound, take the music over without waiting for a click
      ensure(); if (ctx && ctx.state === 'running') { unlocked = true; ctx.onstatechange = function () { AudioGuard.update(); }; return true; }
      return false;
    }
    function vol() {
      var s = (typeof S === 'function') ? S() : null;
      var m = s && s.settings && s.settings.music || { volume: 0.4 };
      return Math.max(0, Math.min(1, Number(m.volume != null ? m.volume : 0.4)));
    }
    function fadeTo(v, sec) {
      if (!master || !ctx) return;
      var g = master.gain, now = ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(Math.max(0.0001, v), now + (sec || 0.9));
    }
    function stopOsc() { if (oscJob) { clearTimeout(oscJob); oscJob = null; } }
    function stopFile() {
      if (fileAudio) { try { fileAudio.pause(); fileAudio.src = ''; } catch (e) {} fileAudio = null; }
    }
    function playCarol(c, ondone) {
      if (!ctx || !master) return;
      var beat = 60 / (c.bpm || 100), t0 = ctx.currentTime + 0.05, t = t0;
      c.notes.forEach(function (n) {
        var freq = n[0], beats = n[1] || 0.5, dur = beats * beat;
        if (freq) {
          var o = ctx.createOscillator(), g = ctx.createGain(), o2 = ctx.createOscillator(), g2 = ctx.createGain();
          o.type = 'triangle'; o.frequency.value = freq;
          o2.type = 'sine'; o2.frequency.value = freq * 2;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.12, dur * 0.95));
          g2.gain.setValueAtTime(0.0001, t);
          g2.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
          g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.1, dur * 0.7));
          o.connect(g); g.connect(master);
          o2.connect(g2); g2.connect(master);
          o.start(t); o.stop(t + dur + 0.05);
          o2.start(t); o2.stop(t + dur + 0.05);
        }
        t += dur;
      });
      oscJob = setTimeout(function () { oscJob = null; if (ondone) ondone(); }, Math.max(200, (t - t0) * 1000 + 80));
    }
    function nextIndex(listLen) {
      if (listLen <= 0) return 0;
      if (shuffle) return Math.floor(Math.random() * listLen);
      return (idx + 1) % listLen;
    }
    function playNext() {
      if (!playing) return;
      var s = (typeof S === 'function') ? S() : null;
      var src = (s && s.settings && s.settings.music && s.settings.music.source) || 'builtin';
      source = src;
      stopOsc(); stopFile();
      if (src === 'files') {
        var list = Media.tracks();
        if (!list.length) { label = 'No songs yet — pick a music folder'; paintMusic(); return; }
        idx = idx % list.length;
        var tr = list[idx];
        label = (tr.name || 'Track').split(/[/\\]/).pop();
        fileAudio = new Audio(tr.url);
        fileAudio.loop = false;
        try { fileAudio.volume = 1; } catch (e) {}
        var srcNode;
        try {
          if (ctx && ctx.createMediaElementSource) {
            srcNode = ctx.createMediaElementSource(fileAudio);
            srcNode.connect(master);
          }
        } catch (e) { /* one-element-one-source: play through element gain if already connected */ }
        fileAudio.onended = function () { idx = nextIndex(list.length); playNext(); };
        var p = fileAudio.play();
        if (p && p.catch) p.catch(function () { wanted = true; unlocked = false; paintMusic(); });
        fadeTo(vol(), 0.6);
        paintMusic();
        return;
      }
      idx = idx % CAROLS.length;
      var c = CAROLS[idx];
      label = c.name;
      playCarol(c, function () { if (playing) { idx = nextIndex(CAROLS.length); playNext(); } });
      fadeTo(vol(), 0.6);
      paintMusic();
    }
    function start() {
      if (!AudioGuard.isOwner()) return; // v1.4.3: only one window plays
      wanted = true;
      if (!ensure()) return;
      if (ctx.state === 'suspended') {
        var p = ctx.resume();
        if (p && p.then) p.then(function () { unlocked = true; start(); }).catch(function () { unlocked = false; paintMusic(); });
        return;
      }
      unlocked = true;
      if (playing) { fadeTo(vol(), 0.4); return; }
      playing = true;
      playNext();
    }
    function stop(sec) {
      playing = false;
      fadeTo(0.0001, sec || 0.9);
      setTimeout(function () { if (!playing) { stopOsc(); stopFile(); } }, ((sec || 0.9) * 1000) + 50);
    }
    function sync() {
      var s = (typeof S === 'function') ? S() : null;
      var playable = !!(s && E.musicPlayable(s)), mine = AudioGuard.isOwner();
      var should = playable && mine;
      wanted = should;
      if (should) {
        if (unlocked) start();
      } else if (playing) stop(mine ? 1.1 : 0.35); // another window took over: get out of its way quickly
      paintMusic();
    }
    function paintMusic() {
      var els = document.querySelectorAll('[data-nowplaying]');
      for (var i = 0; i < els.length; i++) els[i].textContent = label || (source === 'files' ? 'My music' : 'Built-in carols');
      var hints = document.querySelectorAll('[data-music-hint]');
      var st = (typeof S === 'function') ? S() : null;
      // a TV window that cannot make sound yet still asks for the click that moves the music to it
      var show = !playing && (IS_TV ? !ready() && !!(st && E.musicPlayable(st)) : wanted && !unlocked);
      for (var j = 0; j < hints.length; j++) { if (show) hints[j].removeAttribute('hidden'); else hints[j].setAttribute('hidden', ''); }
      var tog = document.querySelectorAll('[data-music-on]');
      var on = !!(typeof S === 'function' && S() && S().settings.music && S().settings.music.on !== false && !S().settings.muted);
      for (var k = 0; k < tog.length; k++) tog[k].setAttribute('aria-pressed', on && (playing || wanted) ? 'true' : 'false');
    }
    function next() { if (source === 'files') idx = nextIndex(Math.max(1, Media.tracks().length)); else idx = nextIndex(CAROLS.length); if (playing) playNext(); }
    function setShuffle(on) { shuffle = !!on; }
    return {
      ready: ready, tryAuto: tryAuto, unlock: unlock, sync: sync, start: start, stop: stop, next: next, setShuffle: setShuffle,
      label: function () { return label; }, unlocked: function () { return unlocked; }, playing: function () { return playing; },
      wanted: function () { return wanted; }, carols: CAROLS, paint: paintMusic, applyVolume: function () { if (playing) fadeTo(vol(), 0.2); }
    };
  })();

  /* v1.4.3 ONE music / sound source. Every open window of the game on this computer registers in localStorage; E.audioOwner picks
   * exactly one (able to play > TV > Host, then newest). The others fade out, and hand their sound effects to the owner. */
  var AudioGuard = (function () {
    var PFX = 'holiday_heist_audio:', ME = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    var role = IS_REMOTE ? 'remote' : IS_TV ? 'tv' : 'host', claim = Date.now(), mine = role !== 'remote', holdUntil = 0, started = false, gone = false;
    function store_() { try { return window.localStorage; } catch (e) { return null; } }
    function read() {
      var out = {}, ls = store_(); if (!ls) return out;
      try {
        for (var i = ls.length - 1; i >= 0; i--) {
          var k = ls.key(i); if (!k || k.indexOf(PFX) !== 0) continue;
          var e = JSON.parse(ls.getItem(k) || 'null');
          if (!e || Date.now() - e.at >= E.AUDIO_TTL) { ls.removeItem(k); continue; }
          out[k.slice(PFX.length)] = e;
        }
      } catch (e2) {}
      return out;
    }
    function write() {
      if (role === 'remote' || gone) return; var ls = store_(); if (!ls) return;
      try { ls.setItem(PFX + ME, JSON.stringify({ role: role, ready: Music.ready(), claim: claim, at: Date.now() })); } catch (e) {}
    }
    function evaluate() {
      if (role === 'remote' || !store_()) return;
      var all = read(), was = mine; mine = E.audioOwner(all, Date.now()) === ME;
      document.documentElement.setAttribute('data-audio-owner', mine ? '1' : '0');
      if (mine === was) return;
      if (mine && Object.keys(all).length > 1) { holdUntil = Date.now() + 450; setTimeout(function () { try { Music.sync(); } catch (e) {} }, 470); } // let the other window finish fading
      try { Music.sync(); } catch (e) {}
    }
    function update() { write(); evaluate(); try { if (role === 'tv') Music.sync(); Music.paint(); } catch (e) {} }
    function start() {
      if (started) return; started = true;
      if (role === 'remote') { mine = false; return; }
      write(); evaluate();
      setInterval(function () { write(); evaluate(); }, 1000);
      window.addEventListener('storage', function (ev) { if (ev.key === null || (ev.key && ev.key.indexOf(PFX) === 0)) evaluate(); });
      // closing fires pagehide and THEN visibilitychange: once gone, never write ourselves back
      window.addEventListener('pagehide', function () { gone = true; try { store_().removeItem(PFX + ME); } catch (e) {} });
      window.addEventListener('pageshow', function () { gone = false; update(); });
      document.addEventListener('visibilitychange', update);
    }
    return {
      start: start, update: update,
      gesture: function () { claim = Date.now(); if (started) update(); },
      isOwner: function () { return role !== 'remote' && mine && Date.now() >= holdUntil; },
      forwards: function () { return role === 'remote' || !mine; }
    };
  })();
  // sound effects: only the owner window makes them; others pass the name across, and the owner drops doubles
  (function () {
    var last = {};
    ['fanfare', 'whoosh', 'diceTick', 'timesUp', 'tick', 'buzzer', 'chime', 'gavel', 'steal', 'shield', 'err'].forEach(function (name) {
      var orig = SFX[name]; if (!orig) return;
      function play(arg, src) {
        var l = last[name], now = Date.now();
        if (l && l.src !== src && now - l.at < 700) return false;
        last[name] = { src: src, at: now };
        return orig(arg);
      }
      SFX[name] = function (arg) {
        if (AudioGuard.forwards()) { if (bc) try { bc.postMessage({ type: 'sfx', name: name, arg: arg }); } catch (e) {} return false; }
        return play(arg, 'local');
      };
      SFX[name].remote = function (arg) { if (!AudioGuard.isOwner()) return false; return play(arg, 'remote'); };
    });
  })();
  function onRemoteSfx(m) { if (m && m.type === 'sfx' && SFX[m.name] && SFX[m.name].remote) SFX[m.name].remote(m.arg); }

  var slideTimer = null, slideIdx = 0, slideFailed = {};
  function slideSources(v) {
    var local = Media.photos().map(function (p) { return { url: p.url, name: p.name, kind: 'file' }; });
    var urls = ((v.settings.photos || {}).urls || []).map(function (u) { return { url: u, name: u, kind: 'url' }; });
    var all = local.concat(urls).filter(function (x) { return x.url && !slideFailed[x.url]; });
    if ((v.settings.photos || {}).shuffle) {
      var a = all.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }
    return all;
  }
  function slideshowOn(v) {
    var ph = (v.settings && v.settings.photos) || {};
    if (ph.show === false) return false;
    if (v.pie && v.pie.on) return true;
    if (v.phase === 'lobby') return true;
    if (v.phase === 'welcome' && ph.idleWelcome !== false) return true;
    if (v.phase === 'recap' && ph.idleRecap !== false) return true;
    return false;
  }
  function slideshowHTML(v) {
    if (!slideshowOn(v)) return '';
    return '<div class="slideshow' + ((v.settings.photos || {}).kenBurns !== false && !reducedMotion() ? ' kenburns-on' : '') + '" data-slideshow aria-hidden="true"></div>';
  }
  function startSlideshow(root, v) {
    if (slideTimer) { clearInterval(slideTimer); slideTimer = null; }
    var box = (root || document).querySelector('[data-slideshow]');
    if (!box) return;
    var src = slideSources(v);
    if (!src.length) { box.innerHTML = ''; return; }
    var iv = Math.max(2, ((v.settings.photos || {}).interval || 6)) * 1000;
    slideIdx = slideIdx % src.length;
    function showFrame(a) {
      var mat = (root || document).querySelector('[data-lobby-frame] .pf-mat');
      if (!mat || !a) return;
      var cur = mat.querySelector('[data-lobby-photo].on, [data-lobby-photo]');
      if (cur && cur.getAttribute('src') === a.url && mat.querySelectorAll('[data-lobby-photo]').length === 1) {
        cur.classList.add('on');
        return;
      }
      var incoming = document.createElement('img');
      incoming.setAttribute('data-lobby-photo', '');
      incoming.alt = a.name || 'Family photo';
      incoming.src = a.url;
      incoming.className = 'in';
      mat.appendChild(incoming);
      var olds = mat.querySelectorAll('[data-lobby-photo]:not(.in)');
      setTimeout(function () {
        incoming.classList.remove('in'); incoming.classList.add('on');
        olds.forEach(function (o) { o.classList.add('out'); setTimeout(function () { o.remove(); }, 1400); });
      }, 40);
    }
    function show(i) {
      var a = src[i % src.length];
      var el = document.createElement('div');
      el.className = 'slide in';
      el.style.backgroundImage = 'url("' + a.url.replace(/"/g, '\\"') + '")';
      var img = new Image();
      img.onerror = function () {
        slideFailed[a.url] = true;
        if (a.kind === 'url' && typeof store !== 'undefined') {
          try { var n = ((S().settings.photos || {}).failed || 0) + 1; act('setPhotoSettings', { failed: n }); } catch (e) {}
        }
        el.remove();
        if (slideSources(v).length) show((i + 1) % Math.max(1, slideSources(v).length));
      };
      img.src = a.url;
      box.appendChild(el);
      showFrame(a);
      var olds = box.querySelectorAll('.slide:not(.in)');
      setTimeout(function () {
        el.classList.remove('in'); el.classList.add('on');
        olds.forEach(function (o) { o.classList.add('out'); setTimeout(function () { o.remove(); }, 1400); });
      }, 40);
    }
    show(slideIdx);
    slideTimer = setInterval(function () {
      var cur = slideSources(v);
      if (!cur.length) { clearInterval(slideTimer); slideTimer = null; box.innerHTML = ''; var mat = (root || document).querySelector('[data-lobby-frame] .pf-mat'); if (mat) mat.innerHTML = ''; return; }
      slideIdx = (slideIdx + 1) % cur.length;
      show(slideIdx);
    }, iv);
  }

  function ribbonHTML(v) {
    var pos = (v.settings && v.settings.ribbon) || 'top';
    if (pos === 'off' || !v.players.length) return '';
    var ps = v.players.slice().sort(function (a, b) { return b.chips - a.chips; });
    var cols = ps.length > 8 ? Math.ceil(ps.length / 2) : ps.length; // v1.3.1: 9–16 seats sit in two tidy rows, nobody scrolls
    var h = '<div class="chip-ribbon rib-' + pos + (ps.length > 8 ? ' rib-two' : '') + '" data-ribbon data-seats="' + ps.length + '" style="--rib-cols:' + cols + '"><ol>';
    ps.forEach(function (p, i) {
      var won = v.phase === 'auction' && p.giftNum;
      h += '<li class="' + (i < 3 ? 'top' : '') + (won ? ' won' : '') + '"' + (won ? ' data-won title="' + esc(p.name) + ' already won Gift #' + p.giftNum + '"' : '') + '><i>' + (i + 1) + '</i><b>' + (won ? '🎁 ' : '') + esc(p.name) + '</b><span>' + p.chips + '</span></li>';
    });
    return h + '</ol></div>';
  }
  function marksHTML(v) {
    if (v.phase !== 'trivia' || !v.trivia || v.trivia.stage !== 'answer') return '';
    var h = '<div class="score-taps" data-score-taps><div class="st-h">One-tap scoring</div><div class="st-grid">';
    v.teams.forEach(function (t) {
      var m = (v.marks || {})[t.id], r = v.results[t.id];
      h += '<div class="st" style="--tc:' + esc(t.color) + '"><span class="st-n">' + esc(t.name) + (E.houseWager && false ? '' : '') + '</span>';
      if (r) h += '<span class="st-res ' + (r.win ? 'win' : 'lose') + '">' + (r.house && !r.win ? 'MISS · house' : (r.win ? 'WIN +' : 'MISS −') + r.wager) + '</span>';
      else {
        h += '<button class="st-yes' + (m === true ? ' on' : '') + '" data-act="triviaMark" data-args=\'' + JSON.stringify([t.id, true]) + '\' id="markYes-' + t.id + '">✓ Right</button>';
        h += '<button class="st-no' + (m === false ? ' on' : '') + '" data-act="triviaMark" data-args=\'' + JSON.stringify([t.id, false]) + '\' id="markNo-' + t.id + '">✗ Wrong</button>';
      }
      h += '</div>';
    });
    return h + '</div></div>';
  }
  function keypadHTML(v) {
    if (v.phase !== 'price' || !v.price || v.price.revealed) return '';
    var h = '<div class="price-pad tvc" data-keypad data-ctl><div class="pk-h">Whiteboard guesses</div><div class="pk-teams">';
    v.teams.forEach(function (t, i) {
      var g = v.price.guesses[t.id];
      h += '<button type="button" class="pk-team' + (ui.padTeam === t.id || (!ui.padTeam && i === 0) ? ' on' : '') + '" data-ui="padTeam" data-id="' + t.id + '" style="--tc:' + esc(t.color) + '"><b>' + esc(t.name) + '</b><span data-guess="' + t.id + '">' + (g != null ? money(g) : '$ —') + '</span></button>';
    });
    h += '</div><div class="pk-keys" id="priceKeypad">';
    ['1','2','3','4','5','6','7','8','9','.','0','⌫'].forEach(function (k) {
      h += '<button type="button" data-ui="padKey" data-k="' + k + '" id="pad-' + (k === '⌫' ? 'bs' : k === '.' ? 'dot' : k) + '">' + k + '</button>';
    });
    h += '</div><div class="pk-row"><button type="button" data-ui="padKey" data-k="C" id="padClear">Clear</button><button type="button" data-ui="padKey" data-k="N" id="padNextTeam" class="gold">Next Team</button></div><div class="pk-off-note" role="note">Enter prices on the Host keypad</div></div>';
    return h;
  }
  function actionRailHTML(v, s) {
    var pulse = (s && s.timer && E.timerState(s.timer, Date.now()).timesUp) ? ' pulse' : '';
    var lab = (v.script && v.script.next) || 'Next →';
    var mid = '';
    if (s.phase === 'welcome') {
      mid += btn('Start Game →', 'setPhase', ['lobby'], 'gold', ' id="dkStartGame"');
      if (!s.players.length) mid += btn('Load sample family', 'loadSample');
      mid += uiBtn('Setup Drawer', 'tvDrawer', '', ' id="dkSetup2"');
      if (!E.isRehearsal(s)) mid += uiBtn('🎲 Trivia Only', 'questStart', '', ' id="dkQuest" title="Stand-alone trivia — no teams, chips or winners. Your game is untouched."');
    }
    if (s.phase === 'quest') {
      var QQ = s.quest;
      mid += '<button data-act="questSkip" id="dkQSkip"' + (QQ.stage === 'ready' ? ' disabled' : '') + ' title="Skip this question">Skip ↷</button>' +
        '<button data-act="questShuffle" id="dkQShuffle" title="Start a new shuffled round — back to the Start card">🔀 Shuffle</button>' + popBtn('Filters', 'qfilters', '', 'dkQFilters') +
        uiBtn('Exit Trivia', 'questExit', 'quest-exit', ' id="dkQuestExit" title="Back to your real game, exactly as it was"');
    }
    if (s.phase === 'lobby') {
      mid += '<span class="dk-k">' + s.players.length + ' players · ' + s.teams.length + ' teams · ' + s.gifts.length + ' gifts</span>';
      if (!s.players.length) mid += btn('Load sample 12-player family', 'loadSample');
      mid += uiBtn('Edit Players · Teams · Gifts', 'tvDrawer', '', ' id="dkSetup2"');
    }
    if (s.phase === 'lcr') {
      mid += '<button data-act="lcrRollBack" id="dkLcrPrev" title="Previous roll">← Prev</button>';

      if (!s.lcr.done) mid += '<button data-act="lcrRollStep" id="dkNextRoll" hidden>' + esc(lcrStepLabel(s)) + '</button>';
      if (!s.lcr.done) {
        mid += btn('Skip Player', 'lcrNextRoller', null, '', ' id="dkSkipPlayer" hidden') + btn('Skip Player', 'lcrNextRoller', null, '', ' id="dkNextRoller"');
        mid += popBtn('Award Pot', 'award', '', 'dkAward');
      } else {
        mid += uiBtn('Update Chips', 'chipOpen', 'gold', ' id="dkUpdateChips"');
        if (s.lcr.pot > 0) mid += popBtn('Award Pot', 'award', '', 'dkAward');
      }
      mid += '<span class="dk-seg rail-pot">' + btn('−1', 'lcrAddPot', [-1], '', ' id="dkPotMinus"') + btn('+1', 'lcrAddPot', [1], '', ' id="dkPot1"') + btn('+3', 'lcrAddPot', [3], '', ' id="dkPot3"') + '</span>';
    }
    if (s.phase === 'trivia') {
      mid += '<button data-act="triviaPrev" id="dkPrev"' + ((s.trivia.used || []).indexOf(s.trivia.currentId) > 0 ? '' : ' disabled') + '>← Prev</button>';
      mid += '<button data-act="triviaForward" id="dkFwd" hidden>Next Question</button>';
      var tst = E.triviaStage(s);
      if (tst === 'question') mid += btn('Hide Question', 'triviaHideQuestion', null, 'subtle', ' id="dkStepBack"');
      if (tst === 'answer') mid += btn('Hide Answer', 'triviaHide', null, 'subtle', ' id="dkStepBack"');
      mid += popBtn('Wagers', 'wagers', 'subtle', 'dkWagers');
      if (E.roundInfo(s, 'trivia').complete) mid += btn('Play 1 More', 'triviaPlayMore', null, '', ' id="dkPlayMore"');
      if (s.trivia.bonusPot > 0) mid += popBtn('Bonus Pot (' + s.trivia.bonusPot + ')', 'bonus', '', 'dkBonus');
    }
    if (s.phase === 'price') {
      mid += '<button data-act="pricePrev" id="dkPrev"' + ((s.price.used || []).indexOf(s.price.currentId) > 0 ? '' : ' disabled') + '>← Prev</button>';
      mid += btn('Next Item', 'priceForward', ui.priceDecade && ui.priceDecade !== 'all' ? [ui.priceDecade] : null, '', ' id="dkFwdPrice" hidden');
      if (s.price.revealed) mid += btn('Hide Price', 'priceHide', null, 'subtle', ' id="dkStepBack"');
      mid += popBtn('Guesses', 'guesses', '', 'dkGuesses') + popBtn('Wagers', 'wagers', 'subtle', 'dkWagers');
      if (E.roundInfo(s, 'price').complete) mid += btn('Play 1 More', 'pricePlayMore', null, '', ' id="dkPlayMore"');
    }
    if (s.phase === 'swap' || s.phase === 'lastcall') mid += '<button data-ui="tvStep" data-dir="-1" id="dkPrev"' + (((s.phase==='swap' && s.swap.idx>0) || (s.phase==='lastcall' && s.lastcall.idx>0)) ? '' : ' disabled') + '>← Prev</button>';
    if (s.phase === 'swap' && E.swapActive(s) && !s.lastcall.pending) {
      var ap = E.player(s, E.swapActive(s));
      mid += popBtn('STEAL (' + E.STEAL_COST + ')', 'steal', 'gold', 'dkSteal').replace('>', (ap && ap.chips < E.STEAL_COST && !ui.override ? ' disabled>' : '>'), 1);
      mid += btn('SHIELD (5)', 'swapAction', ['shield', null, { override: ui.override }], 'ice', ' id="dkShield"' + (ap && ap.chips < E.SHIELD_COST && !ui.override ? ' disabled' : ''));
      mid += btn('PASS', 'swapAction', ['pass'], '', ' id="dkPass"');
      if (s.swap.idx === 0 && !s.swap.lastAction) mid += '<span class="dk-seg">' + btn('Lowest First', 'swapSetOrder', ['low'], 'seg-b' + ((s.swap.orderMode || 'low') === 'low' ? ' on' : ''), ' id="dkOrderLow"') + btn('Seat Order', 'swapSetOrder', ['seat'], 'seg-b' + (s.swap.orderMode === 'seat' ? ' on' : ''), ' id="dkOrderSeat"') + '</span>';
    }
    if (s.phase === 'lastcall' && s.lastcall.pending) {
      var vp = E.player(s, s.lastcall.pending.victim);
      mid += '<span class="dk-k allin-k" data-allin>ALL-IN STEAL on ' + esc(vp ? vp.name : '') + '</span>';
      mid += btn('Counter-Shield (5)', 'lastCallAction', ['counter', null, { override: ui.override }], 'ice big', ' id="dkCounter"');
      mid += btn('Let It Happen · All-In (' + s.lastcall.pending.cost + ')', 'lastCallAction', ['allow'], 'gold', ' id="dkAllow"');
    } else if (s.phase === 'lastcall' && E.lastCallActive(s)) {
      mid += popBtn((E.lastLookTurn(s) ? 'LAST LOOK STEAL (' : 'ALL-IN STEAL (') + E.stealCost(s, E.lastCallActive(s)) + ')', 'steal', 'gold', 'dkSteal');
      mid += btn('PASS', 'lastCallAction', ['pass'], '', ' id="dkPass"');
    }
    if (s.phase === 'auction') {
      var A = s.auction, g = E.gift(s, A.giftId);
      if (g && g.status === 'wrapped') {
        mid += '<span class="dk-k">Bid <b data-dk-bid>' + A.bid + '</b></span>';
        var bs = s.settings.bidStep || 1;
        mid += btn('−1', 'auctionBid', [-1, 'add'], '', ' id="dkBidMinus"') + btn('+1', 'auctionBid', [1, 'add'], bs === 1 ? 'on' : '', ' id="dkBid1"') + btn('+2', 'auctionBid', [2, 'add'], bs === 2 ? 'on' : '', ' id="dkBid2"') + btn('+5', 'auctionBid', [5, 'add'], bs === 5 ? 'on' : '', ' id="dkBid5"');
        mid += '<select data-change="auctionSetLeader" id="dkLeader" aria-label="Leading bidder">' + bidderOptions(s, A.leaderId, 'Leading bidder…') + '</select>';
        mid += '<input id="tvContents" class="dk-text" placeholder="What\'s inside?" aria-label="Unwrapped gift name">';
        mid += uiBtn('SOLD!', 'tvSell', 'gold big', ' id="dkSold"');
      }
      var ls = A.lastSold, lg = ls && E.gift(s, ls.giftId);
      if (!E.gameOn(s, 'steal')) lg = null;
      if (lg && !lg.frozen && lg.ownerId === ls.pid && !(g && g.status === 'wrapped')) mid += btn('🔒 Lock at Auction (' + E.AUCTION_LOCK_COST + ')', 'auctionLock', [{ override: ui.override }], 'ice', ' id="dkAuctionLock"');
      else if (lg && lg.lockedAtAuction && !(g && g.status === 'wrapped')) mid += '<span class="pill ice" id="dkLockedPill">❄ Gift #' + lg.num + ' locked</span>';
    }
    if (s.phase === 'truths') {
      var T = s.truths;
      mid += '<button data-ui="tvStep" data-dir="-1" id="dkPrev">← Prev Presenter</button>'; // unique: not swap/lastcall
      mid += uiBtn('Draw Prompt Idea', 'tvPrompt', '', ' id="dkPrompt"') + popBtn('Story Labels', 'labels', '', 'dkLabels');
      mid += '<span class="dk-seg" role="group" aria-label="Reveal the lie">' + [0,1,2].map(function (k) { return '<button class="seg-b' + (T.revealed && T.lieIdx === k ? ' on' : '') + '" data-ui="tvRevealLie" data-i="' + k + '" id="dkLie' + (k + 1) + '">#' + (k + 1) + '</button>'; }).join('') + '</span>';
      if (T.revealed && !T.outcome) mid += btn('Fooled the Room', 'truthsResult', [true], 'win', ' id="dkFooled"') + btn('Caught', 'truthsResult', [false], 'lose', ' id="dkCaught"');
      if (T.revealed) mid += popBtn('+1 Spotted Lie', 'spotted', 'gold', 'dkSpotted');
      mid += popBtn('Wager', 'wagers', 'subtle', 'dkWagers');
    }
    if (s.phase === 'recap') {
      mid += uiBtn('New Game', 'tvNewGame', 'danger', ' id="dkNewGame"') + uiBtn('Export Backup', 'export', '', ' id="dkExport"') + btn('Back to Board', 'setPhase', ['welcome'], 'gold', ' id="dkBoard"');
    }
    if (s.phase !== 'quest') mid += uiBtn('⋯ More', 'tvPop', '', ' id="dkMore" data-pop="more" title="More actions"');
    mid += '<button data-ui="tvStep" data-dir="-1" id="dkPrevTurn" hidden>←</button>';
    return '<div class="action-rail tv-actions tvc" data-rail data-ctl>' +
      '<button data-ui="scriptBack" id="dkBack" class="rail-back" title="Back (← / Page Up)">← Back</button>' +
      '<div class="rail-mid">' + mid + '</div>' +
      '<button data-act="scriptNext" id="dkNext" class="gold big rail-next' + pulse + '" title="Next (Space / → / Page Down)">' + esc(lab) + '</button>' +
      '<button data-act="scriptNext" id="dkPrimary" hidden>' + esc(lab) + '</button>' +
      '</div>';
  }

  function transitionHTML(v) {
    var t = v.tv && v.tv.transition;
    if (!t && v.tv && v.tv.overlay !== 'transition') return '';
    t = t || {};
    return '<div class="tv-overlay ov-live trans-ov" data-overlay="transition" data-act="scriptNext" role="dialog" aria-modal="true" aria-label="Next round">' +
      '<div class="trans-card" data-ui="noop"><div class="rc-kicker">' + esc(t.kicker || '') + '</div><h2 class="trans-title">' + esc(t.title || '') + '</h2><p>' + esc(t.line || '') + '</p><button data-act="scriptNext" id="dkSkipTrans" class="gold big">Next →</button><small>Auto-continues in a moment · Space also skips</small></div></div>';
  }
  function bonusPromptHTML(v, s) {
    if (!(v.tv && (v.tv.overlay === 'bonus' || v.tv.bonusPrompt))) return '';
    var leads = s ? E.leadingTeams(s) : [], names = leads.map(function (id) { var t = byId(v.teams, id); return t ? t.name : ''; }).filter(Boolean);
    return '<div class="tv-overlay ov-live bonus-ov" data-overlay="bonus" data-ui="tvCloseOverlay" role="dialog" aria-modal="true" aria-label="Trivia Bonus Pot">' +
      '<div class="ov-box tvc" data-ui="noop"><div class="rc-kicker">Trivia Bonus Pot</div><h2>' + (v.bonusPot || 0) + ' chips</h2>' +
      '<p>Award to the leading team' + (names.length > 1 ? 's' : '') + ': <b>' + esc(names.join(' + ') || 'the leaders') + '</b>?</p>' +
      '<div class="row">' + btn('Award to ' + (names.join(' + ') || 'leaders') + ' &amp; continue', 'scriptNext', null, 'gold big', ' id="dkAwardLeaders"') +
      uiBtn('Skip &amp; continue', 'skipBonus', '', ' id="dkSkipBonus"') + '</div></div></div>';
  }

  /* ---------- Sync ---------- */
  var bc = null;
  try { if ('BroadcastChannel' in window) bc = new BroadcastChannel(CHANNEL); } catch (e) { bc = null; }

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !params.has('nosw')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  window.__heist = { isTV: IS_TV, Media: Media, Music: Music, SFX: SFX, Audio: AudioGuard };

  /* =====================================================================
   * TV DISPLAY renderer — renders ONLY from the public projection (no spoilers)
   * ===================================================================== */
  var PHASE_META = {
    welcome: { level: 'Merry Christmas', title: 'Welcome to the Parlor' },
    lobby: { level: 'Take Your Seats', title: 'Families &amp; Teams' },
    lcr: { level: 'Level 1', title: 'Holiday Dice' },
    trivia: { level: 'Level 2 · Parlor Gauntlet', title: 'Christmas Trivia' },
    price: { level: 'Level 2 · Parlor Gauntlet', title: 'Vintage Price Is Right' },
    truths: { level: 'Level 2 · Parlor Gauntlet', title: 'Two Truths &amp; a Holiday Lie' },
    auction: { level: 'Level 3 · Gift Auction', title: 'The Blind Auction' },
    swap: { level: 'Level 3 · Swap', title: 'Steal &amp; Shield' },
    lastcall: { level: 'Level 3 · Last Call', title: 'Last Call' },
    recap: { level: 'Grand Finale', title: 'The Heist Recap' },
    quest: { level: 'Side Quest', title: 'Trivia Only' }
  };
  var PILL_LABEL = { welcome: 'Welcome', lobby: 'Lobby', lcr: 'Dice', trivia: 'Trivia', price: 'Price Is Right', truths: 'Two Truths', auction: 'Auction', swap: 'Steal & Shield', lastcall: 'Last Call', recap: 'Recap', quest: 'Trivia Only' };
  var FOOT_TIP = {
    welcome: 'Everyone starts with 5 chips · Stay seated — runners handle dice, chips &amp; gifts',
    lobby: 'Find your seat · Teams pair up across generations for Level 2',
    lcr: 'One trip around · {rolls} each · 1 = Left · 2 = Right · 3 = Center Pot · 4–6 = Keep · leftover pot → count chips, save totals, pour it into the Trivia Bonus Pot',
    trivia: 'See the era &amp; category · lock in a 1–5 chip wager (out of chips? play a free 1-chip house wager) · whiteboard answers · right = win your wager (+N) · wrong = lose it (−N)',
    price: 'Original US retail price · closest WITHOUT going over wins their wager (+N) · over = BUST',
    truths: 'Two truths, one made-up memory · fool the room to win your wager (+N) · spot the lie = +1 chip',
    auction: 'Highest bid wins &amp; opens it right away · Lock at Auction = 3 more chips · 0 chips = free leftover gift',
    swap: 'Lowest chips first · STEAL 4 chips → to the victim (no instant steal-back) · SHIELD 5 chips → bank, Frozen forever · or PASS',
    lastcall: '6+ chips, highest first · ALL-IN STEAL = all your chips → victim · victim can Counter-Shield for 5 · Frozen gifts are safe',
    recap: 'Merry Christmas from the Heist crew!',
    quest: 'Just for fun · no teams, chips, wagers or winners · say your answer out loud · Space = Reveal / Next · ← = Back'
  };
  function footTip(v) {
    var tip = FOOT_TIP[v.phase] || '', G = (v.settings && v.settings.games) || {};
    if (v.phase === 'lcr' && G.trivia === false) tip = tip.replace('save totals, pour it into the Trivia Bonus Pot', 'award it to the last player holding chips');
    if (v.phase === 'auction' && G.steal === false) tip = tip.replace('Lock at Auction = 3 more chips', 'one gift per person');
    if (v.phase === 'lobby' && G.trivia === false && G.price === false && G.truths === false) tip = 'Find your seat';
    if (v.phase === 'welcome' && G.auction === false) tip = 'Everyone starts with 5 chips · Stay seated — runners handle dice &amp; chips';
    if (v.phase === 'lastcall' && v.settings && v.settings.lastLook) tip += ' · LAST LOOK: 4–5 chips get one optional 4-chip steal after';
    if (v.phase === 'auction' && v.settings && v.settings.enforceMinRaise) tip += ' · bids must raise by the step';
    if (v.phase === 'lcr') { var n = (v.settings && v.settings.diceRolls) || 3; tip = tip.replace('{rolls}', n + ' roll' + (n === 1 ? '' : 's')); }
    return tip;
  }

  function timerRing(t, C) {
    return '<div class="tv-timer' + (C ? ' tvc-ring' : '') + '" data-timer' + (C ? ' data-ui="tvTimerToggle" role="button" tabindex="0" id="dkRing" title="Click to start / pause the timer" aria-label="Timer — click to start or pause"' : '') + '><svg viewBox="0 0 120 120" class="ring" aria-hidden="true"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>' +
      '<div class="t-num" data-tnum>' + fmtTime(t.duration) + '</div><div class="t-label" data-tlabel>' + esc(t.label || 'Timer') + '</div></div>';
  }
  function teamChip(t, extra) { return '' + tdot(t) + '' + esc(t.name) + (extra || ''); }

  function tvLedger(v) {
    if (v.sideQuest) return '';
    if (!v.settings.showLedgerOnTv || !v.players.length) return '';
    var h = '<div class="ledger">';
    v.players.forEach(function (p) { h += '<span class="lg"><b>' + esc(p.name) + '</b><i>' + p.chips + '</i></span>'; });
    return h + '</div>';
  }


  /* ---------- v1.4.2 Trivia Only (Side Quest) ---------- */
  var Q_ERAS = [['all', 'All'], ['classics', 'Classics'], ['movies', 'Movies'], ['modern', 'Modern']], Q_DIFFS = [['all', 'All'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
  function questSummaryHTML(Q) {
    var era = (Q_ERAS.filter(function (e) { return e[0] === Q.era; })[0] || ['', 'Family'])[1], dif = (Q_DIFFS.filter(function (d) { return d[0] === Q.difficulty; })[0] || ['', 'All'])[1];
    return '<div class="qr-chips" data-quest-summary><span>' + Q.poolSize + ' questions</span><span>' + esc(era) + ' era</span><span>' + esc(dif) + ' difficulty</span>' + (Q.topic && Q.topic !== 'all' ? '<span>' + esc(Q.topic) + '</span>' : '') + (Q.useCustom ? '<span>+ family questions</span>' : '') + '<span>' + (Q.timerOn ? 'Timer on' : 'Timer off') + '</span></div>';
  }
  function questFiltersHTML(s, pre) {
    var Q = s.quest; if (!Q) return '';
    var seg = function (label, items, key, cur) { return '<div class="rl-row"><span class="rl-k">' + label + '</span><span class="rl-seg" role="group" aria-label="' + label + '">' + items.map(function (e) { var o = {}; o[key] = e[0]; return btn(e[1], 'questSetFilter', [o], 'seg-b' + (cur === e[0] ? ' on' : ''), ' id="' + pre + key + '-' + e[0] + '" aria-pressed="' + (cur === e[0]) + '"'); }).join('') + '</span></div>'; };
    var h = seg('Era', Q_ERAS.concat(Q.customQ && Q.customQ.length ? [['custom', 'Family']] : []), 'era', Q.era) + seg('Difficulty', Q_DIFFS, 'difficulty', Q.difficulty);
    var topics = E.questTopics(s, D);
    h += '<div class="rl-row"><span class="rl-k">Topic</span><select data-change="questTopic" id="' + pre + 'topic" aria-label="Topic"><option value="all">All topics</option>' + topics.map(function (t) { return '<option value="' + esc(t) + '"' + (Q.topic === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select></div>';
    h += '<div class="rl-row"><span class="rl-k">Extras</span><span class="rl-seg">' + btn(Q.timerOn ? 'Timer On' : 'Timer Off', 'questSetFilter', [{ timerOn: !Q.timerOn }], 'seg-b' + (Q.timerOn ? ' on' : ''), ' id="' + pre + 'timer" aria-pressed="' + !!Q.timerOn + '"') +
      (Q.customQ && Q.customQ.length ? btn(Q.useCustom ? 'Family Questions On' : 'Family Questions Off', 'questSetFilter', [{ useCustom: !Q.useCustom }], 'seg-b' + (Q.useCustom ? ' on' : ''), ' id="' + pre + 'custom" aria-pressed="' + !!Q.useCustom + '"') : '') + '</span></div>';
    return h;
  }

  /* ---------- v1.1.0 festive backdrop scenes (inline SVG, 100% offline) ----------
   * Illustrations hug the corners, sides and lower horizon; a soft evergreen scrim keeps the
   * centre (where every card sits) dark and high-contrast. Scene choice is deterministic. */
  var SCENE_KEYS = ['trees', 'snowman', 'hearth', 'cabin', 'candy', 'aurora'];
  var SCENE_NAMES = { trees: 'Christmas Pines', snowman: 'Snowman Meadow', hearth: 'Cozy Hearth', cabin: 'Starry Cabin & Sleigh', candy: 'Candy Canes & Holly', aurora: 'Northern Lights' };
  function hashStr(x) { var h = 2166136261; x = String(x || ''); for (var i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function sceneFor(v) {
    var base = { welcome: 'trees', lobby: 'hearth', lcr: 'candy', trivia: 'snowman', price: 'hearth', truths: 'cabin', auction: 'trees', swap: 'aurora', lastcall: 'aurora', recap: 'snowman' }[v.phase] || 'trees';
    var start = SCENE_KEYS.indexOf(base);
    // per question / item: seeded by the round + its place in the dealt history, so Prev/Next always changes scene
    var item = v.phase === 'trivia' ? v.trivia : v.phase === 'price' ? v.price : null;
    if (item && item.number) return SCENE_KEYS[(start + (hashStr(v.phase) % 2) + item.number) % SCENE_KEYS.length];
    if (v.phase === 'truths' && v.truths && v.truths.teamId) { var ti = 0; v.teams.forEach(function (t, i) { if (t.id === v.truths.teamId) ti = i; }); return SCENE_KEYS[(start + ti) % SCENE_KEYS.length]; }
    return base;
  }
  function star5(cx, cy, r, fill, extra) {
    var p = []; for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; p.push((cx + rr * Math.cos(a)).toFixed(1) + ',' + (cy + rr * Math.sin(a)).toFixed(1)); }
    return '<polygon points="' + p.join(' ') + '" fill="' + fill + '"' + (extra || '') + '/>';
  }
  function pine(cx, base, h, opts) {
    opts = opts || {}; var w = h * 0.62, g = '', col = opts.color || '#1f6b4a', dark = opts.dark || '#14513a';
    for (var t = 0; t < 3; t++) {
      var top = base - h + t * h * 0.26, bot = top + h * 0.42, half = w * (0.5 + t * 0.25) / 1.5;
      g += '<path d="M' + cx + ' ' + top.toFixed(1) + ' L' + (cx + half).toFixed(1) + ' ' + bot.toFixed(1) + ' L' + (cx - half).toFixed(1) + ' ' + bot.toFixed(1) + 'Z" fill="' + (t % 2 ? dark : col) + '"/>';
      g += '<path d="M' + (cx - half * 0.9).toFixed(1) + ' ' + (bot - 2).toFixed(1) + ' Q' + cx + ' ' + (bot + 10).toFixed(1) + ' ' + (cx + half * 0.9).toFixed(1) + ' ' + (bot - 2).toFixed(1) + '" stroke="#eef6ff" stroke-opacity=".55" stroke-width="5" fill="none"/>';
    }
    g += '<rect x="' + (cx - h * 0.045) + '" y="' + (base - h * 0.06) + '" width="' + (h * 0.09) + '" height="' + (h * 0.1) + '" fill="#6b4423"/>';
    if (opts.lit) {
      var cols = ['#ff5a6b', '#f6c75a', '#7fd3ff', '#ff9ad1', '#9dffb8'];
      for (var k = 0; k < 9; k++) {
        var yy = base - h * 0.78 + (k / 9) * h * 0.7, spread = (yy - (base - h)) / h * w * 0.55, xx = cx + ((k * 37) % 100 / 100 - 0.5) * spread * 1.4;
        g += '<circle cx="' + xx.toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="' + (h * 0.06).toFixed(1) + '" fill="url(#sc-glow)" opacity=".75"/><circle cx="' + xx.toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="' + (h * 0.022).toFixed(1) + '" fill="' + cols[k % cols.length] + '"/>';
      }
      g += '<circle cx="' + cx + '" cy="' + (base - h) + '" r="' + (h * 0.14) + '" fill="url(#sc-glow)"/>' + star5(cx, base - h, h * 0.07, '#ffd772');
    }
    return g;
  }
  function snowHills(y, op) { return '<path d="M0 ' + y + ' Q 260 ' + (y - 46) + ' 520 ' + (y - 8) + ' T 1060 ' + (y - 12) + ' T 1600 ' + (y - 30) + ' V900 H0Z" fill="url(#sc-snow)" opacity="' + (op || 0.42) + '"/>'; }
  function flake(cx, cy, r, op) {
    var g = '<g stroke="#d8f1ff" stroke-width="' + (r * 0.09).toFixed(1) + '" stroke-linecap="round" opacity="' + (op || 0.5) + '">';
    for (var i = 0; i < 6; i++) { var a = i * Math.PI / 3, x2 = cx + r * Math.cos(a), y2 = cy + r * Math.sin(a), mx = cx + r * 0.55 * Math.cos(a), my = cy + r * 0.55 * Math.sin(a);
      g += '<line x1="' + cx + '" y1="' + cy + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '"/>';
      [-1, 1].forEach(function (sgn) { var b = a + sgn * 0.7; g += '<line x1="' + mx.toFixed(1) + '" y1="' + my.toFixed(1) + '" x2="' + (mx + r * 0.28 * Math.cos(b)).toFixed(1) + '" y2="' + (my + r * 0.28 * Math.sin(b)).toFixed(1) + '"/>'; }); }
    return g + '</g>';
  }
  function snowman(cx, base, s) {
    var g = '<ellipse cx="' + cx + '" cy="' + (base + 4) + '" rx="' + (78 * s) + '" ry="' + (12 * s) + '" fill="#0b2318" opacity=".35"/>';
    g += '<circle cx="' + cx + '" cy="' + (base - 62 * s) + '" r="' + (64 * s) + '" fill="#f4f9ff"/><circle cx="' + cx + '" cy="' + (base - 165 * s) + '" r="' + (47 * s) + '" fill="#f7fbff"/><circle cx="' + cx + '" cy="' + (base - 238 * s) + '" r="' + (34 * s) + '" fill="#fbfdff"/>';
    g += '<path d="M' + (cx - 38 * s) + ' ' + (base - 205 * s) + ' Q' + cx + ' ' + (base - 190 * s) + ' ' + (cx + 38 * s) + ' ' + (base - 205 * s) + ' L' + (cx + 40 * s) + ' ' + (base - 190 * s) + ' Q' + cx + ' ' + (base - 175 * s) + ' ' + (cx - 40 * s) + ' ' + (base - 190 * s) + 'Z" fill="#c8243b"/>';
    g += '<rect x="' + (cx + 14 * s) + '" y="' + (base - 196 * s) + '" width="' + (14 * s) + '" height="' + (48 * s) + '" rx="' + (4 * s) + '" fill="#c8243b"/>';
    g += '<rect x="' + (cx - 30 * s) + '" y="' + (base - 300 * s) + '" width="' + (60 * s) + '" height="' + (44 * s) + '" fill="#1a1a1a"/><rect x="' + (cx - 46 * s) + '" y="' + (base - 262 * s) + '" width="' + (92 * s) + '" height="' + (10 * s) + '" fill="#1a1a1a"/><rect x="' + (cx - 30 * s) + '" y="' + (base - 274 * s) + '" width="' + (60 * s) + '" height="' + (8 * s) + '" fill="#2f9e6f"/>';
    g += '<circle cx="' + (cx - 12 * s) + '" cy="' + (base - 245 * s) + '" r="' + (4.5 * s) + '" fill="#1a1a1a"/><circle cx="' + (cx + 12 * s) + '" cy="' + (base - 245 * s) + '" r="' + (4.5 * s) + '" fill="#1a1a1a"/>';
    g += '<path d="M' + cx + ' ' + (base - 236 * s) + ' l' + (34 * s) + ' ' + (6 * s) + ' l-' + (34 * s) + ' ' + (6 * s) + 'z" fill="#f08a24"/>';
    g += '<path d="M' + (cx - 14 * s) + ' ' + (base - 222 * s) + ' Q' + cx + ' ' + (base - 214 * s) + ' ' + (cx + 14 * s) + ' ' + (base - 222 * s) + '" stroke="#1a1a1a" stroke-width="' + (3 * s) + '" fill="none" stroke-linecap="round"/>';
    [0, 1, 2].forEach(function (k) { g += '<circle cx="' + cx + '" cy="' + (base - (150 - k * 22) * s) + '" r="' + (5 * s) + '" fill="#1a1a1a"/>'; });
    g += '<path d="M' + (cx - 44 * s) + ' ' + (base - 170 * s) + ' l-' + (70 * s) + ' -' + (44 * s) + ' m' + (22 * s) + ' ' + (14 * s) + ' l-' + (10 * s) + ' -' + (22 * s) + ' M' + (cx + 44 * s) + ' ' + (base - 170 * s) + ' l' + (72 * s) + ' -' + (36 * s) + ' m-' + (24 * s) + ' ' + (12 * s) + ' l' + (6 * s) + ' -' + (24 * s) + '" stroke="#6b4423" stroke-width="' + (6 * s) + '" stroke-linecap="round" fill="none"/>';
    return g;
  }
  function stocking(x, y, s, col) {
    return '<path d="M' + x + ' ' + y + ' h' + (44 * s) + ' v' + (86 * s) + ' q0 ' + (34 * s) + ' -' + (34 * s) + ' ' + (34 * s) + ' h-' + (34 * s) + ' q-' + (22 * s) + ' 0 -' + (22 * s) + ' -' + (18 * s) + ' q0 -' + (18 * s) + ' ' + (24 * s) + ' -' + (18 * s) + ' h' + (12 * s) + 'z" fill="' + col + '"/><rect x="' + (x - 5 * s) + '" y="' + (y - 4 * s) + '" width="' + (54 * s) + '" height="' + (20 * s) + '" rx="' + (6 * s) + '" fill="#f4f9ff"/>';
  }
  function candyCane(x, base, h, flip) {
    var r = 42, d = 'M' + x + ' ' + base + ' V' + (base - h) + ' a' + r + ' ' + r + ' 0 0 ' + (flip ? 0 : 1) + ' ' + (flip ? -2 * r : 2 * r) + ' 0 v' + 24;
    return '<path d="' + d + '" stroke="#fbf5e8" stroke-width="30" fill="none" stroke-linecap="round"/><path d="' + d + '" stroke="#d62839" stroke-width="30" fill="none" stroke-dasharray="20 22" stroke-linecap="butt"/>';
  }
  function holly(cx, cy, s, rot) {
    var leaf = 'M0 0 q 20 -18 46 -10 q -6 6 -2 14 q -10 2 -12 12 q -8 -6 -16 0 q -2 -10 -16 -16z';
    return '<g transform="translate(' + cx + ' ' + cy + ') rotate(' + (rot || 0) + ') scale(' + s + ')"><path d="' + leaf + '" fill="#2f9e6f"/><path d="' + leaf + '" fill="#1f6b4a" transform="scale(-1 1)"/><circle cx="-6" cy="-6" r="8" fill="#d62839"/><circle cx="7" cy="-9" r="8" fill="#e0384f"/><circle cx="1" cy="4" r="8" fill="#c8243b"/></g>';
  }
  var SCENE_DEFS = '<defs><radialGradient id="sc-glow"><stop offset="0" stop-color="#fff6c8" stop-opacity=".9"/><stop offset=".45" stop-color="#f6c75a" stop-opacity=".35"/><stop offset="1" stop-color="#f6c75a" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="sc-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1f8ff"/><stop offset="1" stop-color="#9fbccf"/></linearGradient>' +
    '<radialGradient id="sc-fire" cx=".5" cy=".8" r=".7"><stop offset="0" stop-color="#fff2a8"/><stop offset=".4" stop-color="#ffb02e"/><stop offset="1" stop-color="#e0384f" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="sc-aur1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#53d08a" stop-opacity="0"/><stop offset=".3" stop-color="#53d08a"/><stop offset=".65" stop-color="#7fd3ff"/><stop offset="1" stop-color="#b48cff" stop-opacity="0"/></linearGradient>' +
    '<filter id="sc-blur" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="14"/></filter></defs>';
  var SCENE_CACHE = {};
  function sceneSVG(key) {
    if (SCENE_CACHE[key]) return SCENE_CACHE[key];
    var g = '';
    if (key === 'trees') {
      g = snowHills(830) + pine(120, 880, 420, { lit: true }) + pine(285, 885, 300, { color: '#2a7a56' }) + pine(40, 890, 250, { color: '#2a7a56' }) +
        pine(1480, 880, 430, { lit: true }) + pine(1320, 885, 280, { color: '#2a7a56' }) + pine(1580, 890, 240, { color: '#2a7a56' }) +
        '<g fill="#e0384f"><rect x="1370" y="842" width="56" height="44" rx="4"/><rect x="200" y="850" width="46" height="36" rx="4" fill="#2f9e6f"/></g><g fill="#e8c27a"><rect x="1394" y="842" width="8" height="44"/><rect x="219" y="850" width="8" height="36"/></g>';
    } else if (key === 'snowman') {
      g = snowHills(820, 0.5) + snowman(200, 868, 1.15) + pine(1440, 880, 330, { color: '#2a7a56' }) + pine(1560, 885, 250) + pine(1330, 890, 210, { color: '#2a7a56' }) +
        flake(1250, 300, 46, 0.3) + flake(80, 340, 34, 0.28) + flake(1520, 520, 30, 0.3);
    } else if (key === 'hearth') {
      g = '<rect x="0" y="560" width="360" height="340" fill="#5a2e22"/><g stroke="#3d1d15" stroke-width="4" opacity=".7"><path d="M0 610 H360 M0 670 H360 M0 730 H360 M0 790 H360 M0 850 H360"/><path d="M60 560 V610 M180 560 V610 M300 560 V610 M120 610 V670 M240 610 V670 M60 670 V730 M180 670 V730 M300 670 V730"/></g>' +
        '<rect x="-10" y="540" width="390" height="30" rx="6" fill="#3d2a1c"/><path d="M70 900 V720 Q180 640 290 720 V900Z" fill="#120806"/>' +
        '<ellipse cx="180" cy="860" rx="140" ry="90" fill="url(#sc-fire)"/><path d="M130 880 Q120 820 160 780 Q150 830 185 830 Q175 770 215 735 Q225 800 245 820 Q255 850 235 880Z" fill="#ffb02e"/><path d="M160 880 Q160 840 185 815 Q190 850 210 845 Q220 865 205 880Z" fill="#fff2a8"/>' +
        '<rect x="110" y="874" width="150" height="16" rx="8" fill="#6b4423"/>' +
        stocking(40, 572, 0.9, '#c8243b') + stocking(150, 572, 0.9, '#2f9e6f') + stocking(260, 572, 0.9, '#c8243b') +
        '<path d="M1600 520 Q1450 600 1300 560" stroke="#1f6b4a" stroke-width="22" fill="none" stroke-linecap="round"/>' + [1330, 1400, 1470, 1540].map(function (x, i) { return '<circle cx="' + x + '" cy="' + (566 + (i % 2) * 18) + '" r="9" fill="' + ['#ff5a6b', '#f6c75a', '#7fd3ff', '#ff9ad1'][i] + '"/><circle cx="' + x + '" cy="' + (566 + (i % 2) * 18) + '" r="26" fill="url(#sc-glow)" opacity=".6"/>'; }).join('') +
        stocking(1350, 600, 0.85, '#2f9e6f') + stocking(1460, 590, 0.85, '#c8243b') +
        '<rect x="1300" y="820" width="300" height="80" fill="#3d2a1c" opacity=".8"/><g transform="translate(1440 800)"><rect x="-10" y="0" width="20" height="40" fill="#fbf5e8"/><ellipse cx="0" cy="-8" rx="7" ry="12" fill="#ffd772"/><circle cx="0" cy="-8" r="34" fill="url(#sc-glow)"/></g>';
    } else if (key === 'cabin') {
      var st = ''; for (var i = 0; i < 46; i++) { var sx = (i * 263) % 1600, sy = 60 + (i * 97) % 300; if (sx > 380 && sx < 1220 && sy > 140) continue; st += '<circle cx="' + sx + '" cy="' + sy + '" r="' + (1.5 + (i % 3)) + '" fill="#fff6dc" opacity="' + (0.4 + (i % 4) * 0.15).toFixed(2) + '"/>'; }
      g = st + '<circle cx="1200" cy="150" r="46" fill="#fff6dc" opacity=".55"/><circle cx="1220" cy="140" r="44" fill="#0e2a1f" opacity=".9"/>' +
        '<g fill="#0a1912" opacity=".75" transform="translate(830 120) scale(.9)"><path d="M0 30 h70 q10 0 14 -14 l6 0 q-4 30 -26 30 h-64z"/><path d="M-6 40 h96" stroke="#0a1912" stroke-width="4"/><path d="M96 26 l40 -10 l4 -14 l6 12 l40 -6 l-36 18 l-4 12z"/><path d="M150 14 l36 -8 l4 -12 l6 10 l34 -4 l-32 16 l-4 10z"/></g>' +
        snowHills(835, 0.5) +
        '<g transform="translate(1250 650)"><rect x="0" y="80" width="240" height="140" fill="#5a3a24"/><path d="M-20 90 L120 0 L260 90Z" fill="#3d2a1c"/><path d="M-26 92 L120 -4 L266 92 L250 98 L120 14 L-10 98Z" fill="#f1f8ff"/><rect x="170" y="10" width="30" height="50" fill="#4a2f1d"/>' +
        '<rect x="40" y="120" width="56" height="48" fill="#ffd772"/><circle cx="68" cy="144" r="60" fill="url(#sc-glow)" opacity=".8"/><rect x="140" y="140" width="50" height="80" fill="#3d2a1c"/><path d="M68 120 v48 M40 144 h56" stroke="#5a3a24" stroke-width="5"/>' +
        '<circle cx="190" cy="-10" r="16" fill="#dfe8ee" opacity=".35"/><circle cx="205" cy="-40" r="22" fill="#dfe8ee" opacity=".25"/><circle cx="222" cy="-78" r="28" fill="#dfe8ee" opacity=".15"/></g>' +
        pine(1130, 880, 230, { color: '#2a7a56' }) + pine(90, 880, 320) + pine(230, 888, 220, { color: '#2a7a56' });
    } else if (key === 'candy') {
      g = candyCane(70, 920, 380, false) + candyCane(190, 930, 240, false) + candyCane(1530, 920, 380, true) + candyCane(1410, 930, 250, true) +
        holly(300, 860, 1.4, -10) + holly(1290, 860, 1.4, 12) +
        '<g transform="translate(1480 370)"><circle r="78" fill="none" stroke="#1f6b4a" stroke-width="34"/><circle r="78" fill="none" stroke="#2f9e6f" stroke-width="14" stroke-dasharray="10 14"/>' +
        [0, 1, 2, 3, 4, 5, 6, 7].map(function (k) { var a = k * Math.PI / 4; return '<circle cx="' + (78 * Math.cos(a)).toFixed(1) + '" cy="' + (78 * Math.sin(a)).toFixed(1) + '" r="9" fill="#d62839"/>'; }).join('') +
        '<path d="M-10 70 l-34 34 l20 4 l10 20z M10 70 l34 34 l-20 4 l-10 20z" fill="#c8243b"/><circle cx="0" cy="74" r="12" fill="#e0384f"/></g>' +
        holly(330, 470, 1, 30) + holly(1270, 520, 1, -30);
    } else if (key === 'aurora') {
      g = '<g filter="url(#sc-blur)" opacity=".55"><path d="M-50 260 C 300 120 520 330 820 210 S 1350 120 1650 230 L1650 330 C 1300 230 1050 380 800 300 S 300 250 -50 360Z" fill="url(#sc-aur1)"/>' +
        '<path d="M-50 150 C 360 60 600 230 900 130 S 1400 70 1650 140 L1650 200 C 1350 150 1100 260 860 200 S 350 140 -50 230Z" fill="url(#sc-aur1)" opacity=".7"/></g>' +
        '<path d="M0 900 L0 760 L140 650 L230 730 L360 610 L520 800 L620 900Z" fill="#cfe6f3" opacity=".28"/><path d="M980 900 L1100 760 L1240 640 L1330 720 L1460 600 L1600 740 L1600 900Z" fill="#cfe6f3" opacity=".28"/>' +
        '<path d="M360 610 L400 660 L370 650 L340 668 L320 650Z M1460 600 L1500 650 L1470 640 L1440 660 L1420 640Z" fill="#f1f8ff" opacity=".5"/>' +
        flake(110, 520, 70, 0.45) + flake(1490, 470, 80, 0.45) + flake(250, 340, 36, 0.3) + flake(1340, 330, 40, 0.3) + snowHills(860, 0.3);
    }
    var out = '<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + SCENE_DEFS + g + '</svg>';
    SCENE_CACHE[key] = out; return out;
  }
  function sceneHTML(key) { return '<div class="scene scene-' + key + '" data-scene="' + key + '" aria-hidden="true">' + sceneSVG(key) + '</div><div class="scene-scrim" aria-hidden="true"></div>'; }

  // C = integrated single-screen controls (v1.1.1) from ctlFor(); null on the Host preview / hidden-controls TV
  // live = an interactive TV surface (?view=tv or Presentation Mode) — overlays get ✕ / tabs / backdrop-close
  // even when the on-screen controls are hidden (C === null). The Host's small preview passes neither.
  /* ---------- v1.3.0 objective line, pass-the-dice beat, +N/−N burst ---------- */
  function reducedMotion() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function objectiveHTML(v) {
    var o = v.objective;
    if (!o || !o.text) return '';
    return '<div class="tv-objective" data-objective role="status" aria-live="polite"><span class="ob-k">' + esc(o.kicker || '') + '</span><span class="ob-t">' + esc(o.text) + '</span></div>';
  }
  var beatState = { last: undefined, pid: null, at: 0 };
  function trackBeat(v) {
    if (v.phase !== 'lcr' || !v.lcr) { beatState.last = undefined; return; }
    var L = v.lcr;
    if (!L.done && L.rollerId && beatState.last !== undefined && L.rollerId !== beatState.last && (L.rollInTurn || 1) === 1) { beatState.pid = L.rollerId; beatState.at = Date.now(); }
    beatState.last = L.done ? undefined : L.rollerId;
  }
  function beatActive() { return !!beatState.pid && Date.now() - beatState.at < 3000; }
  function lcrUpNext(v, n) {
    var L = v.lcr, ps = v.players, i = -1, out = [];
    ps.forEach(function (p, k) { if (p.id === L.rollerId) i = k; });
    for (var k = i + 1; k < ps.length && out.length < n; k++) {
      var p = ps[k]; // one trip around the circle — never wraps
      if ((L.inPlay[p.id] || 0) > 0 && (L.rolled || []).indexOf(p.id) < 0) out.push(p);
    }
    return out;
  }
  function burstHTML(b) {
    var h = '<div class="score-burst" data-score-burst role="status" aria-live="polite"><div class="sb-card' + (b.rows.length > 4 ? ' many' : '') + '">';
    b.rows.forEach(function (r) {
      var cls = r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : 'zero';
      var n = r.delta > 0 ? '+' + r.delta : r.delta < 0 ? '−' + Math.abs(r.delta) : (r.house ? 'free' : '0');
      h += '<div class="sb-row ' + cls + '" style="--tc:' + esc(r.color) + '"><span class="sb-name">' + esc(r.name) + '</span><b class="sb-n" data-sb="' + esc(r.id) + '">' + n + '</b></div>';
    });
    return h + '</div></div>';
  }
  var fxTimer = null;
  function scheduleFx(v) {
    clearTimeout(fxTimer);
    var now = Date.now(), due = [];
    if (beatActive()) due.push(beatState.at + 3000);
    if (v && v.tv && v.tv.burst && v.tv.burst.until > now) due.push(v.tv.burst.until);
    if (!due.length) return;
    fxTimer = setTimeout(function () { try { render(); } catch (e) {} }, Math.max(80, Math.min.apply(null, due) - now + 60));
  }
  function renderTV(v, C, live) {
    var meta = PHASE_META[v.phase] || PHASE_META.welcome;
    var sLive = (live && typeof store !== 'undefined' && store) ? S() : null;
    var rib = v.sideQuest ? 'off' : ((v.settings && v.settings.ribbon) || 'top');
    var title = (v.phase === 'lobby' || v.phase === 'welcome') ? GAME_TITLE : meta.title;
    var framed = slideshowOn(v) && slideSources(v).length;
    if (live) trackBeat(v);
    var obj = objectiveHTML(v);
    var h = '<div class="tv-stage phase-' + v.phase + (v.settings.largeType ? ' tv-large' : '') + (v.settings.scenes !== false ? ' has-scene' : '') + (C ? ' has-ctl has-rail' : '') + (v.pie ? ' pie-on' : '') + (slideshowOn(v) ? ' has-slides' : '') + (framed ? ' has-photo-frame' : '') + (rib !== 'off' ? ' has-ribbon' : '') + (rib === 'bottom' ? ' has-ribbon-bottom' : '') + '">';
    h += slideshowHTML(v);
    if (v.settings.scenes !== false) h += sceneHTML(sceneFor(v));
    h += '<div class="garland">' + lightsSVG(24) + '</div>';
    if (v.rehearsal) h += rehearsalBadgeHTML(v, false);
    if (v.settings.snow && !reducedMotion()) h += snowLayer();
    var tmOn = v.timerVisible !== false; // v1.4.1: no timer ring on Welcome / Lobby / Dice / Rules / transitions / Recap / Pie / the Trivia subject + wager screen
    h += '<header class="tv-head' + (obj ? ' has-obj' : '') + (tmOn ? '' : ' no-timer') + '"><div class="tv-brand"><span class="mini-ico">' + ICON.ornament + '</span><div><div class="tv-level">' + meta.level + (C ? C.round : '') + '</div><h1 class="tv-title">' + title + '</h1></div></div>' + obj + (C ? C.corner : '') + (tmOn ? timerRing(v.timer, C) : '') + '</header>';
    if (rib === 'top') h += ribbonHTML(v);
    if (C) C.used = true; // v1.2.0 action rail owns the control IDs — skip mid-stage strip
    var body = (TV[v.phase] || TV.welcome)(v, C);
    /* v1.2.1: team cards themselves are the trivia score taps — no duplicate row */
    if (v.phase === 'price' && C) body = body.replace(/<\/section>\s*$/, keypadHTML(v) + '</section>');
    h += '<main class="tv-main">' + body + '</main>';
    if (rib === 'bottom') h += ribbonHTML(v);
    if (C && sLive) h += actionRailHTML(v, sLive);
    h += '<footer class="tv-foot"><div class="tip">' + footTip(v) + '</div>' + tvLedger(v) + '</footer>';
    if (v.tv.overlay === 'transition' || (v.tv && v.tv.transition && !v.tv.overlay)) h += transitionHTML(v);
    if (v.tv && (v.tv.overlay === 'bonus' || v.tv.bonusPrompt)) h += bonusPromptHTML(v, sLive);
    if (v.tv.overlay === 'rules') h += live ? liveOverlay('rules', rulesCardHTML(v.tv.ruleCard || 'overview', true), ruleTabsHTML(v.tv.ruleCard || 'overview'), 'Close Rules') : '<div class="tv-overlay rules-ov" data-overlay="rules">' + rulesCardHTML(v.tv.ruleCard || 'overview', true) + '</div>';
    if (v.tv.overlay === 'leaderboard') h += live ? liveOverlay('leaderboard', leaderboardHTML(v), '', 'Close Leaderboard') : '<div class="tv-overlay" data-overlay="leaderboard">' + leaderboardHTML(v) + '</div>';
    if (live && ((v.phase === 'lcr' && v.lcr && v.lcr.chipPrompt) || v.recount)) h += chipPromptHTML(v, 'tv');
    if (live && v.tv && v.tv.burst && v.tv.burst.until > Date.now()) h += burstHTML(v.tv.burst);
    if (v.phase === 'trivia' && v.bonusPot > 0) h += '<div class="bonus-pot" data-bonus-pot>' + ICON.chip + '<span>Trivia Bonus Pot</span><b>' + v.bonusPot + '</b></div>';
    if (slideshowOn(v) || v.phase === 'lobby' || v.phase === 'welcome' || v.phase === 'recap') h += musicChrome(v);
    if (v.pie) h += pieHTML(v, !!live && !!C);
    h += '<div class="timesup" data-timesup hidden><div class="tu-box"><span>Time\'s Up!</span><button class="tu-x"' + (live ? ' id="tuClose"' : '') + ' data-ui="timesUpDismiss" aria-label="Dismiss time\'s up" title="Dismiss (Esc)">✕</button></div></div>';
    if ((IS_TV || ui.present) && (v.pie || h.indexOf('class="tv-overlay') >= 0)) h += '<div class="fs-over" data-fs-over>' + fsBtn('', 'ovFullscreen') + '</div>';
    if (C && C.layer) h += C.layer;
    return h + '</div>';
  }
  function musicChrome(v) {
    var on = v.settings.music && v.settings.music.on !== false && !v.settings.muted;
    // v1.4.2: the hint and the chip live in ONE row (.music-dock) so the hint can never sit on top of the Level cards
    return '<div class="music-dock" data-music-dock><div class="music-hint" data-music-hint data-ui="musicUnlock" hidden>Click to start music</div>' +
      '<button type="button" class="music-fab" data-ui="musicToggle" id="dkMusic" data-music-on aria-pressed="' + on + '" title="Lobby music">🎵 <span data-nowplaying></span></button></div>';
  }

  function onTimerExpired() {
    var s = S();
    var next = document.getElementById('dkNext');
    if (next) next.classList.add('pulse');
    if (s.settings.autoAdvanceOnZero) { try { act('scriptNext'); } catch (e) {} }
  }
  function padType(k) {
    var s = S();
    if (s.phase !== 'price' || !s.price.currentId || s.price.revealed) return;
    var tid = ui.padTeam || (s.teams[0] && s.teams[0].id);
    if (!tid) return;
    ui.padTeam = tid;
    var cur = s.price.guesses[tid];
    var str = cur == null ? '' : String(cur);
    if (k === 'C') str = '';
    else if (k === '⌫') str = str.slice(0, -1);
    else if (k === 'N') {
      var i = s.teams.map(function (t) { return t.id; }).indexOf(tid);
      ui.padTeam = s.teams[(i + 1) % s.teams.length].id;
      render(); return;
    } else if (k === '.') { if (str.indexOf('.') < 0) str += (str ? '.' : '0.'); }
    else if (/^\d$/.test(k)) { str = (str === '0' ? k : str + k); if (str.replace(/\D/g, '').length > 8) return; }
    if (str === '' || str === '.') { try { act('priceSetGuess', tid, ''); } catch (e) { } render(); return; }
    act('priceSetGuess', tid, str);
  }
  function autoTimerGearHTML(s) {
    var t = s.settings.timers || E.DEFAULT_TIMERS, G = E.gamesOf(s), keys = [G.trivia && ['trivia', 'Trivia answers'], G.price && ['price', 'Price guesses'], G.truths && ['truths', 'Two Truths vote'], G.steal && ['l3', 'Level 3 turn']].filter(Boolean);
    var h = '<div class="gear-sec" id="gearTimers"><div class="gear-h">Auto-timers</div><div class="pop-list">';
    h += btn(s.settings.autoTimers !== false ? 'Auto-timers On' : 'Auto-timers Off', 'setAutoTimers', [s.settings.autoTimers === false], s.settings.autoTimers !== false ? 'on' : '', ' id="dkAutoTimers"');
    h += btn(s.settings.autoAdvanceOnZero ? 'Auto-advance on zero: On' : 'At zero: show Time\'s Up + pulse Next', 'setAutoAdvanceOnZero', [!s.settings.autoAdvanceOnZero], s.settings.autoAdvanceOnZero ? 'on' : '', ' id="dkAutoAdv"');
    h += '</div>';
    keys.forEach(function (k) {
      h += '<label class="rl-num timer-def">' + k[1] + ' <input type="number" min="5" max="600" class="num" id="timerDef-' + k[0] + '" value="' + (t[k[0]] || E.DEFAULT_TIMERS[k[0]]) + '" data-change="setTimerDefault" data-id="' + k[0] + '"> s</label>';
    });
    var rib = s.settings.ribbon || 'top';
    h += '<div class="rl-row"><span class="rl-k">Leaderboard ribbon</span><span class="rl-seg">' +
      btn('Top', 'setRibbon', ['top'], rib === 'top' ? 'on' : '', ' id="dkRibbonTop"') +
      btn('Bottom', 'setRibbon', ['bottom'], rib === 'bottom' ? 'on' : '', ' id="dkRibbonBottom"') +
      btn('Off', 'setRibbon', ['off'], rib === 'off' ? 'on' : '', ' id="dkRibbonOff"') + '</span></div></div>';
    return h;
  }
  function photoGearHTML(s) {
    var ph = s.settings.photos || {}, n = Media.photoCount(), urls = ph.urls || [];
    var h = '<div class="gear-sec gear-photos" id="gearPhotos"><div class="gear-h">Lobby Photos</div>';
    h += '<p class="gear-note">Primary source: point <b>Pick photo folder</b> at a folder on this PC (including a locally synced Dropbox folder). Photos are saved on this device and work offline.</p>';
    h += '<label class="filebtn big" id="dkPhotoFolder">📁 Pick photo folder<input type="file" id="photoFolder" webkitdirectory directory multiple accept="image/*" data-ui-change="photoFolder" data-mode="replace"></label>';
    h += '<div class="drop-zone" id="photoDrop">or drag photos or a folder here</div>';
    h += '<div class="row"><label class="filebtn" id="dkPhotoAdd">Add more / Replace later<input type="file" id="photoAdd" webkitdirectory directory multiple accept="image/*" data-ui-change="photoFolder" data-mode="add"></label>';
    h += uiBtn('Clear photos', 'photoClear', n ? '' : '', ' id="dkPhotoClear"') + '</div>';
    h += '<p class="muted" id="photoCount">' + n + ' photo' + (n === 1 ? '' : 's') + ' on this device' + (urls.length ? ' · ' + urls.length + ' linked URL' + (urls.length === 1 ? '' : 's') : '') + (ph.failed ? ' · ' + ph.failed + ' links failed' : '') + (ui.photoSkip ? ' · skipped ' + ui.photoSkip + ' non-image' : '') + '</p>';
    h += '<p class="gear-note">A shared Dropbox <b>folder link</b> cannot be listed in the app without the Dropbox API. Paste individual photo links below (one per line), or use Pick photo folder on a synced folder.</p>';
    h += '<textarea id="photoUrls" rows="3" placeholder="https://www.dropbox.com/scl/fi/…/photo.jpg?rlkey=…&amp;dl=0" data-change="setPhotoUrlList">' + esc(urls.join('\n')) + '</textarea>';
    h += '<div class="row"><label>Interval <input type="number" min="2" max="60" class="num" id="photoInterval" value="' + (ph.interval || 6) + '" data-change="setPhotoInterval"> s</label>';
    h += btn(ph.shuffle ? 'Shuffle On' : 'Shuffle Off', 'setPhotoSettings', [{ shuffle: !ph.shuffle }], ph.shuffle ? 'on' : '', ' id="dkPhotoShuffle"');
    h += btn(ph.kenBurns !== false ? 'Ken Burns On' : 'Ken Burns Off', 'setPhotoSettings', [{ kenBurns: ph.kenBurns === false }], ph.kenBurns !== false ? 'on' : '', ' id="dkKenBurns"');
    h += btn(ph.show !== false ? 'Slideshow On' : 'Slideshow Off', 'setPhotoSettings', [{ show: ph.show === false }], ph.show !== false ? 'on' : '', ' id="dkPhotoShow"') + '</div></div>';
    return h;
  }
  function musicGearHTML(s) {
    var m = s.settings.music || {}, n = Media.trackCount();
    var h = '<div class="gear-sec gear-music" id="gearMusic"><div class="gear-h">Lobby Music</div>';
    h += '<div class="pop-list">' + btn(m.on !== false ? 'Music On' : 'Music Off', 'setMusicSettings', [{ on: m.on === false }], m.on !== false ? 'on' : '', ' id="dkMusicOn"');
    h += btn(m.source === 'files' ? 'Source: My music' : 'Source: Built-in carols', 'setMusicSettings', [{ source: m.source === 'files' ? 'builtin' : 'files' }], '', ' id="dkMusicSource"');
    h += uiBtn('Next track', 'musicNext', '', ' id="dkMusicNext"') + '</div>';
    h += '<label class="rl-num">Volume <input type="range" id="musicVol" min="0" max="100" value="' + Math.round((m.volume != null ? m.volume : 0.4) * 100) + '" data-change="setMusicVolume"> <span data-nowplaying></span></label>';
    h += '<p class="muted">Now playing: <b data-nowplaying>' + esc(Music.label() || (m.source === 'files' ? 'My music' : 'Built-in carols')) + '</b></p>';
    h += '<p class="gear-note">Built-in carols are gentle music-box arrangements of public-domain tunes, generated on this device — no downloads. Or pick your own mp3 / m4a / ogg / wav folder.</p>';
    h += '<label class="filebtn" id="dkMusicFolder">🎵 Pick music folder<input type="file" id="musicFolder" webkitdirectory directory multiple accept="audio/*,.mp3,.m4a,.ogg,.wav" data-ui-change="musicFolder"></label>';
    h += uiBtn('Clear my music', 'musicClear', '', ' id="dkMusicClear"');
    h += '<p class="muted" id="musicCount">' + n + ' song' + (n === 1 ? '' : 's') + ' on this device' + (ui.musicSkip ? ' · skipped ' + ui.musicSkip : '') + '</p></div>';
    return h;
  }
  function lobbyMediaHTML(s) {
    var n = Media.photoCount();
    var urls = ((s.settings.photos || {}).urls || []).length;
    var h = '<div class="sub-h">Lobby photos &amp; music</div>';
    if (!n && !urls) h += '<p class="host-photo-hint" id="hostPhotoHint">Add family photos in ⚙ — pick a folder on this computer (a synced Dropbox folder works) and they appear in a frame on the TV Lobby.</p>';
    h += '<p class="muted">The TV Lobby shows family photos in a framed panel (and softly behind the title). Pick a folder on this computer (a locally synced Dropbox folder works). ' + n + ' photo' + (n === 1 ? '' : 's') + ' saved on this device.</p>';
    h += '<div class="row"><label class="filebtn big" id="hostPhotoFolder">📁 Pick photo folder<input type="file" id="hostPhotoFolderInput" webkitdirectory directory multiple accept="image/*" data-ui-change="photoFolder" data-mode="replace"></label>';
    h += '<label class="filebtn" id="hostPhotoAdd">Add more<input type="file" id="hostPhotoAddInput" webkitdirectory directory multiple accept="image/*" data-ui-change="photoFolder" data-mode="add"></label>';
    h += uiBtn('Clear photos', 'photoClear') + '</div>';
    h += '<div class="row"><label class="filebtn" id="hostMusicFolder">🎵 Pick music folder<input type="file" id="hostMusicFolderInput" webkitdirectory directory multiple accept="audio/*,.mp3,.m4a,.ogg,.wav" data-ui-change="musicFolder"></label>';
    h += btn((s.settings.music || {}).on !== false ? '🎵 Music On' : '🎵 Music Off', 'setMusicSettings', [{ on: (s.settings.music || {}).on === false }], '', ' id="hostMusicToggle"') + '</div>';
    return h;
  }
  function wizardHTML(s) {
    var step = ui.wizard || 1, ros = E.runOfShow(s), bal = ros.balance;
    var h = '<div class="modal-back wizard-back" data-ui="wizardClose" role="dialog" aria-modal="true" aria-label="Run of Show"><div class="modal wizard-modal" data-ui="noop">';
    h += '<button class="ov-x" data-ui="wizardClose" id="wizardX" aria-label="Close Run of Show">✕</button>';
    h += '<div class="rc-kicker">Pre-game Run of Show</div><h2>Get the night ready</h2>';
    h += '<p class="wiz-lead" data-wiz-lead><b>Do this before people sit down.</b> Six quick steps — you can come back to any of them.</p>';
    h += '<div class="wiz-tabs">' + ['Players', 'Gifts', 'Teams', 'Order', 'Print', 'Questions'].map(function (nm, k) { var i = k + 1; return '<button data-ui="wizardStep" data-step="' + i + '" class="' + (step === i ? 'on' : '') + '" id="wizTab' + i + '" aria-label="Step ' + i + ': ' + nm + '"><i>' + i + '</i><span>' + nm + '</span></button>'; }).join('') + '</div>';
    if (step === 1) {
      h += gamePickerHTML(s, 'wizGames') + '<h3>Players &amp; generations</h3><p>Add everyone and tag Grand / Adult / Kid so teams can mix generations.</p>';
      h += '<div class="row"><textarea id="quickAdd" rows="3" placeholder="Grandma Rose (grand), Uncle Mike (adult), Emma (kid)"></textarea><button data-ui="quickAdd" class="gold">Add players</button></div>';
      var lr = lastRoster();
      if (lr && !s.players.length) h += '<div class="row"><button data-ui="useLastRoster" id="wizLastRoster">Start from last year\'s roster (' + lr.n + ' people)</button></div>';
      else if (lr) h += '<p class="muted" id="wizLastRosterNote">Last year\'s roster is saved (' + lr.n + ' people) — it can be loaded when the player list is empty.</p>';
      h += '<p class="muted">' + s.players.length + ' seated. ' + s.players.filter(function (p) { return p.gen; }).length + ' have a generation tag.</p>';
    } else if (step === 2) {
      h += '<h3>Gifts &amp; 3-word clues</h3><div class="row"><input id="giftClue" placeholder="Cozy Caffeinated Ceramic"><select id="giftBundle"><option value="single">$40 gift</option><option value="bundle">2×$20 bundle</option></select><button data-ui="addGift" class="gold">Add gift</button></div>';
      h += '<p class="muted">' + s.gifts.length + ' gifts under the tree.</p>';
    } else if (step === 3) {
      h += '<h3>Cross-generational teams</h3><div class="row"><button data-ui="autoTeams" class="gold" id="wizAutoTeams">Auto-build balanced teams</button></div>';
      h += '<p class="muted">' + (bal.balanced ? 'Sizes look balanced (spread ' + bal.spread + ').' : 'Sizes are uneven.') + (bal.allMixed ? ' Every team mixes generations.' : '') + '</p>';
      if (!bal.allMixed && ros.teams.length) h += '<div class="wiz-warn" id="wizMixWarn" role="alert"><b>Heads up:</b> some teams are all one generation. Retag players (Grand / Adult / Kid) and rebuild so Grandma and the kids team up.</div>';
      h += '<div class="teams">' + ros.teams.map(function (t) { return '<div class="tc"><b>' + esc(t.name) + '</b><div>' + t.members.map(function (m) { return esc(m); }).join('<br>') + '</div></div>'; }).join('') + '</div>';
    } else if (step === 4) {
      h += '<h3>Auction order &amp; Part 2 preview</h3>';
      h += '<ol class="wiz-ol" id="wizAuction">' + ros.auction.map(function (g) { return '<li>Gift #' + g.num + ' · ' + esc(g.clue) + (g.bundle === 'bundle' ? ' (2×$20)' : '') + '</li>'; }).join('') + '</ol>';
      h += E.gameOn(s, 'steal') ? '<p class="muted">Part 2 starts <b>lowest chips first</b> (ties break by seat). Last Call is <b>6+ chips, highest first</b>.</p>' : '<p class="muted">' + (E.gameOn(s, 'auction') ? 'Steal &amp; Shield is off tonight — winners keep their gifts.' : 'The Gift Auction is off tonight.') + '</p>';
    } else if (step === 6) {
      h += '<h3>Questions &amp; items</h3><p>Pick how the deck is dealt, and add your own family questions and price items.</p><div class="rl-grid">' + shuffleModesHTML(s) + '</div>' + customQHTML(s) + customPriceHTML(s);
    } else {
      h += '<h3>GM cheat sheet</h3><p>Print the host sheet: rules numbers, length at a glance, teams and gift order, then a <b>Say this → press Next</b> script. It opens the print dialog for this page (a print stylesheet hides the controls).</p>';
      h += '<div class="row"><button data-ui="wizardPrint" class="gold big" id="wizPrint">Print cheat sheet</button></div>';
      h += '<h3>Optional: lobby photos</h3><p class="muted">Pick a folder on this computer (a synced Dropbox folder works) and the TV Lobby shows them in a frame. Skip it if you like — you can add photos later in ⚙.</p>';
      h += '<div class="row"><label class="filebtn" id="wizPhotoFolder">📁 Pick photo folder<input type="file" id="wizPhotoFolderInput" webkitdirectory directory multiple accept="image/*" data-ui-change="photoFolder" data-mode="replace"></label><span class="muted">' + Media.photoCount() + ' saved on this device</span></div>';
    }
    h += '<div class="row end">' + (step > 1 ? '<button data-ui="wizardStep" data-step="' + (step - 1) + '">← Back</button>' : '') +
      (step < 6 ? '<button data-ui="wizardStep" data-step="' + (step + 1) + '" class="gold" id="wizNext">Next →</button>' : '') + '</div></div></div>';
    return h;
  }
  function mountCheatSheet(s) {
    var prev = document.getElementById('cheatSheet');
    if (prev && prev.parentNode) prev.parentNode.removeChild(prev);
    if (IS_TV || IS_REMOTE) return;
    var box = document.createElement('div');
    box.innerHTML = cheatSheetHTML(s);
    var el = box.firstElementChild;
    if (el) document.body.appendChild(el);
  }
  function cheatSheetHTML(s) {
    var ros = E.runOfShow(s), n = s.players.length, rolls = E.lcrRolls(s), tCount = s.teams.length, gCount = s.gifts.length;
    var h = '<section id="cheatSheet" class="cheat-sheet" aria-hidden="true">';
    h += '<h1>' + esc(GAME_TITLE) + '</h1><p class="muted">GM cheat sheet · everyone starts with 5 chips · stay seated</p>';
    h += '<h2>Rules numbers</h2><ul>';
    if (E.gameOn(s, 'dice')) h += '<li>Holiday Dice: one trip, ' + rolls + ' roll' + (rolls === 1 ? '' : 's') + ' each · 1 Left · 2 Right · 3 Center · 4–6 Keep.</li>';
    var G = E.gamesOf(s); if (G.dice) h += '<li><b>Dice ending:</b> ' + esc(E.potRule(s)) + (G.trivia ? ' ' + esc(E.POT_ALT) : '') + '</li>';
    if (G.trivia || G.price) h += '<li>' + [G.trivia && 'Trivia', G.price && 'Price'].filter(Boolean).join(' &amp; ') + ': 6 each, default · wagers 1–5 · right = win your wager (+N), wrong = lose it (−N) · 0 chips = free 1-chip house wager (a miss costs nothing).</li>';
    if (G.truths) h += '<li>Two Truths: fool the majority to win your wager · +1 if you spot the lie.</li>';
    if (G.auction) h += '<li>Auction: highest bid · one gift per person' + (G.steal ? ' · Lock at Auction = 3 chips. Steal = 4 to the victim · Shield = 5 to the bank. Last Call (6+, highest first): All-In, or Counter-Shield 5.' : '.') + '</li>';
    if (s.settings.lastLook && G.steal) h += '<li><b>House rule · Last Look:</b> gift holders with 4–5 chips who missed Last Call each get one optional 4-chip steal after it (no Counter-Shield).</li>';
    if (s.settings.enforceMinRaise && G.auction) h += '<li><b>House rule · Minimum raise:</b> every auction bid must beat the current bid by at least the raise step (+' + (s.settings.bidStep || 1) + ').</li>';
    h += '<li><b>Wrong mark? Back / Undo</b> (← key, the Back button, or Ctrl+Z) puts it right.</li></ul>';
    h += '<h2>Length at a glance</h2><ul class="len">';
    h += '<li>' + [n + ' players', G.dice && (n * rolls) + ' roll turns in Holiday Dice (' + n + ' × ' + rolls + '; a player with no chips in front skips)', G.auction && gCount + ' auction lot' + (gCount === 1 ? '' : 's'), G.truths && tCount + ' Two Truths presenter' + (tCount === 1 ? '' : 's'), G.steal && 'one Steal &amp; Shield circle, then Last Call'].filter(Boolean).join(' · ') + '.</li>';
    h += '<li>Planning estimate from the QA review (not measured): about 75–120 minutes for 12 players including talking and gift opening. Fewer players is punchier' + (G.dice ? '; Short dice (⚙ → Pace) trims Level 1' : '') + '.</li></ul>';
    h += '<h2>Teams</h2>' + ros.teams.map(function (t) { return '<h3>' + esc(t.name) + '</h3><p>' + t.members.map(function (m) { return esc(m); }).join(' · ') + '</p>'; }).join('');
    if (G.auction) h += '<h2>Gift / auction order</h2><ol>' + ros.auction.map(function (g) { return '<li>#' + g.num + ' · ' + esc(g.clue) + '</li>'; }).join('') + '</ol>';
    h += '<div class="cs-script"><h2>Host script — say this, then press Next</h2><p class="muted">Read the quoted line, then press <b>Next</b> (Space / → / Page Down on the TV). ' + esc(E.UNDO_LINE) + '</p><table class="cs-steps"><tbody>';
    E.hostScript(s).forEach(function (b) {
      if (b.key === 'quest') return; // v1.4.2: the Trivia Only side quest has its own on-screen coach; the printed sheet stays two pages
      b.steps.forEach(function (st, k) {
        h += '<tr><th>' + (k === 0 ? esc(b.title) : '') + '</th><td><b>Say:</b> “' + esc(st.say) + '”<br><span class="cs-next">Next → ' + esc(st.next) + '</span></td></tr>';
      });
    });
    h += '</tbody></table></div>';
    return h + '</section>';
  }
  function bootRemote() {
    AudioGuard.start(); // the Clicker never plays; its sounds go to the Host / TV window
    document.body.className = 'remote-mode';
    document.title = GAME_SHORT + ' · Clicker';
    $app.innerHTML = '<div class="remote" id="remoteApp"></div><div id="hostToast" class="host-toast"></div>';
    store = E.createStore({ storage: window.localStorage, decks: D });
    window.__heist.store = store;
    store.subscribe(function () { paintRemote(); });
    if (bc) {
      bc.onmessage = function (ev) { var m = ev.data || {}; if (m.type === 'view') syncFromStorage(); else if (m.type === 'hello') broadcast(); };
      bc.postMessage({ type: 'hello' });
    }
    window.addEventListener('storage', function (ev) { if (ev.key === E.STORAGE_KEY) syncFromStorage(); });
    paintRemote();
    bindEvents();
    document.addEventListener('keydown', function (ev) { if (tvKey(ev)) ev.preventDefault(); });
  }
  function paintRemote() {
    var s = S(), v = store.publicView(), lab = (v.script && v.script.next) || 'Next →', coach = E.hostCoach(s, D);
    var h = '<div class="remote-head"><div class="rh-t"><b>Clicker on this computer</b><small>' + esc(GAME_SHORT) + ' · ' + esc(((PHASE_META[s.phase] || {}).title || s.phase).replace(/&amp;/g, '&')) + '</small></div>' + fsBtn('', 'rmFullscreen') + '</div>';
    h += '<p class="remote-note" id="remoteNote"><b>This only works in another tab or window of the same browser on the same computer as the TV.</b> It will not control the game from a different phone.</p>';
    h += '<div class="remote-row"><button data-ui="launchTV" id="rmOpenTV" class="gold">Open TV display</button></div>';
    h += '<p class="remote-how" id="remoteHow">Laptop to TV: plug in an HDMI cable, choose <b>Extend</b> (or Mirror) in your display settings, drag the TV window onto the TV, then press F11.</p>';
    var st = E.timerState(s.timer, Date.now());
    if (E.timerVisible(s)) h += '<div class="remote-timer">' + st.sec + 's <small>' + esc(st.label || '') + '</small></div>';
    h += '<div class="remote-row"><button data-ui="scriptBack" id="rmBack">← Back</button><button data-act="scriptNext" id="rmNext" class="gold big">' + esc(lab) + '</button></div>';
    if (E.isQuest(s)) h += '<div class="remote-row remote-quest" id="remoteQuest"><button data-act="questSkip" id="rmSkip"' + (s.quest.stage === 'ready' ? ' disabled' : '') + '>Skip ↷</button><button data-act="questShuffle" id="rmShuffle">🔀 Shuffle</button><button data-ui="questExit" id="rmQuestExit" class="quest-exit">Exit Trivia</button></div>';
    if (s.phase === 'auction') h += '<div class="remote-row remote-bidders" id="remoteBidders">' + bidderStripHTML(v) + '</div>';
    h += '<div class="remote-say" id="remoteSay"><b>Say:</b> “' + esc(coach.say) + '”<small>' + esc(coach.undo) + '</small></div>';
    if (s.phase === 'trivia' && E.triviaStage(s) === 'answer' && !E.triviaAllScored(s)) {
      h += '<div class="remote-score">';
      s.teams.forEach(function (t) {
        var m = (s.trivia.marks || {})[t.id];
        h += '<div><b>' + esc(t.name) + '</b><button data-act="triviaMark" data-args=\'' + JSON.stringify([t.id, true]) + '\' class="' + (m === true ? 'on' : '') + '">✓ Right</button>';
        h += '<button data-act="triviaMark" data-args=\'' + JSON.stringify([t.id, false]) + '\' class="' + (m === false ? 'on' : '') + '">✗ Wrong</button></div>';
      });
      h += '</div>';
    }
    document.getElementById('remoteApp').innerHTML = h;
  }

  // v1.1.3 Holiday Dice roll progress: "Roll 2 of 3" + 3 pips, and the label of the primary button
  function rollPips(r, n) { var h = '<span class="roll-pips" aria-hidden="true">'; for (var i = 1; i <= n; i++) h += '<i class="' + (i < r ? 'done' : i === r ? 'cur' : '') + '"></i>'; return h + '</span>'; }
  function rollBadge(r, n, cls) { return '<span class="roll-badge' + (cls ? ' ' + cls : '') + '" data-roll="' + r + '">Roll ' + r + ' of ' + n + rollPips(r, n) + '</span>'; }
  function lcrStepLabel(s) {
    var L = s.lcr, r = L.rollInTurn || 1, n = E.lcrRolls(s);
    if (r < n && (L.inPlay[L.rollerId] || 0) > 0) return 'Next Roll (' + (r + 1) + '/' + n + ') →';
    var nx = E.lcrNextInfo(s);
    if (nx.wrapped) return 'Finish Holiday Dice →';
    return 'Next Player →';
  }
  // v1.1.4 "Update Chip Totals" — dice & chips are physical, so the table's real counts win
  function chipVal(p) { var d = (ui.chipDraft || {})[p.id]; return d == null || d === '' ? p.chips : d; }
  function chipExpected(v) { // v1.3.0: starting chips − Center Pot − Trivia Bonus = what the table should hold after the dice
    var L = v.lcr, start = L && L.startTotal || 0;
    return start ? start - ((L.pot || 0)) - (v.bonusPot || 0) : null;
  }
  function chipSumHTML(v) {
    var tot = 0; v.players.forEach(function (p) { var n = parseInt(chipVal(p), 10); tot += isNaN(n) ? 0 : n; });
    if (v.recount) return 'Table total <b data-chip-total>' + tot + '</b> chips' + (v.bank ? ' · bank ' + v.bank : '') + ' <span class="cp-note">— the table\'s count wins</span>';
    var pot = (v.lcr ? v.lcr.pot : 0) || 0, bonus = v.bonusPot || 0, start = v.lcr && v.lcr.startTotal || 0, diff = tot + pot + bonus - start, exp = chipExpected(v);
    return 'Table total <b data-chip-total>' + tot + '</b> chips' + (pot ? ' + pot ' + pot : '') + (bonus ? ' + Trivia bonus ' + bonus : '') +
      (start ? ' · should be <b data-chip-expected>' + exp + '</b> (started with ' + start + (pot ? ' − pot ' + pot : '') + (bonus ? ' − bonus ' + bonus : '') + ')' +
        (diff ? ' <span class="cp-diff">(' + (diff > 0 ? '+' : '') + diff + ' vs start — recount the highlighted rows; the table\'s count still wins)</span>' : ' <span class="cp-ok">✓ matches</span>') : '');
  }
  function chipPromptHTML(v, where) {
    var L = v.lcr || { pot: 0, inPlay: {} }, rc = !!v.recount;
    var start = L.startTotal || 0, off = !rc && start && (function () { var tot = 0; v.players.forEach(function (p) { var n = parseInt(chipVal(p), 10); tot += isNaN(n) ? 0 : n; }); return tot + (L.pot || 0) + (v.bonusPot || 0) !== start; })();
    var h = '<div class="cp-head"><div><div class="cp-kick">' + (rc ? 'Mid-game check' : 'Holiday Dice ' + (L.done ? 'complete' : 'in progress')) + '</div><h2 class="cp-title">' + (rc ? 'Re-count Chips' : 'Update Chip Totals') + '</h2><div class="cp-sub">Count the real chips at the table and type them in — the table is the truth.</div></div>' +
      '<button class="ov-x cp-x" id="chipX" data-ui="chipClose" aria-label="Close chip totals" title="Close (Esc)">✕</button></div>';
    if (!rc) h += '<div class="cp-rec" data-cp-rec><b>Recommended ending:</b> ' + esc(E.potRule(S()).replace(/^When the dice are done, /, '').replace(/^./, function (c) { return c.toUpperCase(); })) + '</div>';
    if (!rc && L.pot > 0) {
      var sug = null; v.players.forEach(function (p) { if ((L.inPlay[p.id] || 0) > 0) sug = sug === null ? p.id : false; });
      var noTrivia = !!(v.settings.games && v.settings.games.trivia === false);
      if (noTrivia && !sug && (L.inPlay[L.rollerId] || 0) > 0) sug = L.rollerId; // the last player to roll who still holds chips
      h += '<div class="cp-pot" data-cp-pot><span class="cp-pot-k">Center Pot <b>' + L.pot + '</b> chips</span>' +
        (noTrivia ? '<span class="cp-or">Award it:</span>' : '<button class="gold" data-act="lcrPotToBonus" id="chipPotBonus">Roll Pot into Trivia Bonus</button><span class="cp-rec-tag">Recommended</span><span class="cp-or">or, alternate:</span>') +
        '<select id="chipPotWinner" aria-label="Pot winner"><option value="">Pick last holder…</option>' +
        v.players.map(function (p) { return '<option value="' + p.id + '"' + (p.id === sug ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select>' +
        '<button data-ui="chipAward" id="chipAwardPot">Award Pot to Player</button></div>';
    } else if (!rc && v.bonusPot > 0) h += '<div class="cp-pot cp-pot-done" data-cp-bonus>✓ <b>' + v.bonusPot + '</b> chips are waiting in the <b>Trivia Bonus Pot</b></div>';
    h += '<div class="cp-grid' + (v.players.length > 12 ? ' many' : '') + '">' + v.players.map(function (p) {
      var val = chipVal(p), edited = String(val) !== String(p.chips);
      return '<div class="cp-row' + (edited ? ' edited' : '') + (edited && off ? ' warn' : '') + '"><span class="cp-name">' + esc(p.name) + '<small>' + (edited ? 'was ' + p.chips : 'now ' + p.chips) + '</small></span>' +
        '<button data-ui="chipStep" data-pid="' + p.id + '" data-d="-1" id="chipMinus-' + p.id + '" aria-label="' + esc(p.name) + ' minus 1">−1</button>' +
        '<input class="cp-in" id="chipIn-' + p.id + '" data-chip="' + p.id + '" inputmode="numeric" value="' + esc(String(val)) + '" aria-label="' + esc(p.name) + ' chips">' +
        '<button data-ui="chipStep" data-pid="' + p.id + '" data-d="1" id="chipPlus-' + p.id + '" aria-label="' + esc(p.name) + ' plus 1">+1</button></div>';
    }).join('') + '</div>';
    h += '<div class="cp-foot"><div class="cp-sum' + (off ? ' off' : '') + '" id="chipSum">' + chipSumHTML(v) + '</div><div class="cp-btns"><button data-ui="chipSave" data-go="0" id="chipSaveStay"' + (rc ? ' class="gold big"' : '') + '>' + (rc ? 'Save chip totals' : 'Save &amp; Stay') + '</button>' +
      (rc ? '' : '<button class="gold big" data-ui="chipSave" data-go="1" id="chipSaveGo">Save Chip Totals &amp; Go to Trivia →</button>') + '</div></div>';
    return where === 'host' ? '<div class="modal-back" data-ui="chipClose"></div><div class="modal chip-modal tvc" role="dialog" aria-modal="true" aria-label="' + (rc ? 'Re-count Chips' : 'Update Chip Totals') + '" data-chip-prompt>' + h + '</div>'
      : '<div class="tv-overlay ov-live chip-ov" data-overlay="chips" data-ui="chipClose" role="dialog" aria-modal="true" aria-label="' + (rc ? 'Re-count Chips' : 'Update Chip Totals') + '"><div class="ov-box chip-box tvc" data-ui="noop" data-chip-prompt>' + h + '</div></div>';
  }
  function chipPromptOpen(s) { return !!(s && s.lcr && s.lcr.chipPrompt); } // v1.3.0: also the mid-game Re-count, in any phase
  function ctlStrip(C) { if (!C || !C.strip || C.used) return ''; C.used = true; return actStrip(C.strip); }
  // v1.1.2: every TV overlay has a big ✕, a Close button, backdrop-click and Esc to dismiss
  function liveOverlay(kind, card, tabs, closeLabel) {
    var lbl = kind === 'rules' ? 'Close rules' : 'Close leaderboard';
    return '<div class="tv-overlay ov-live fit-ov' + (kind === 'rules' ? ' rules-ov' : '') + '" data-overlay="' + kind + '" data-ui="tvCloseOverlay" role="dialog" aria-modal="true" aria-label="' + (kind === 'rules' ? 'Rules Card' : 'Leaderboard') + '">' +
      '<div class="ov-box" data-ui="noop">' +
      '<button class="ov-x" data-ui="tvCloseOverlay" id="ovClose" aria-label="' + lbl + '" title="' + lbl + ' (Esc)">✕</button>' + card +
      '<div class="ov-tabs tvc">' + tabs + '<button class="gold" data-ui="tvCloseOverlay" id="ovCloseBottom" aria-label="' + lbl + '">' + closeLabel + ' <kbd>Esc</kbd></button></div>' +
      '</div></div>';
  }
  function ruleTabsHTML(cur) {
    return '<span class="ov-tablist" role="tablist" aria-label="Rules cards">' + ruleTabs().map(function (t) { return '<button role="tab" aria-selected="' + (cur === t[0]) + '" class="' + (cur === t[0] ? 'on' : '') + '" data-act="showRules" data-args=\'["' + t[0] + '"]\' id="rt-' + t[0] + '">' + esc(t[1]) + '</button>'; }).join('') + '</span>';
  }
  function actStrip(inner) { return '<div class="tv-actions tvc" data-ctl>' + inner + '</div>'; }
  function leaderboardHTML(v) {
    var ps = v.players.slice().sort(function (a, b) { return b.chips - a.chips; });
    var h = '<div class="board-card"><div class="rc-kicker">Chip Ledger</div><h2 class="rc-title">Leaderboard</h2><ol class="lb">';
    ps.forEach(function (p, i) { var t = byId(v.teams, p.teamId); h += '<li class="' + (i < 3 ? 'top' : '') + '"><span class="rank">' + (i + 1) + '</span><span class="nm">' + esc(p.name) + (t ? ' <small style="color:' + esc(t.color) + '">' + esc(t.name) + '</small>' : '') + '</span><span class="ch">' + p.chips + '</span></li>'; });
    return h + '</ol></div>';
  }
  function teamStrip(v, opts) {
    opts = opts || {};
    if (!v.teams.length) return '<div class="hint-tv">Teams appear here once the host sets them up.</div>';
    var canScore = v.phase === 'trivia' && v.trivia && (v.trivia.stage === 'answer' || v.trivia.revealed);
    var h = '<div class="team-strip">';
    v.teams.forEach(function (t) {
      var r = v.results[t.id], cls = r ? (r.win ? ' won' : ' lost') : '';
      if (opts.winners && opts.winners.indexOf(t.id) >= 0) cls += ' winner';
      if (opts.bust && opts.bust.indexOf(t.id) >= 0) cls += ' bust';
      var m = (v.marks || {})[t.id];
      var scoreable = canScore && !r;
      if (scoreable) cls += ' scoreable' + (m === true ? ' marked-win' : m === false ? ' marked-miss' : ' unmarked');
      var next = m === true ? false : true;
      var open = scoreable
        ? '<button type="button" class="ts' + cls + '" style="--tc:' + esc(t.color) + '" data-act="triviaMark" data-args=\'' + JSON.stringify([t.id, next]) + '\' id="markTeam-' + t.id + '" title="Tap to mark Right or Wrong">'
        : '<div class="ts' + cls + '" style="--tc:' + esc(t.color) + '">';
      var close = scoreable ? '</button>' : '</div>';
      h += open + '<div class="ts-name">' + esc(t.name) + '</div>';
      if (opts.guess) { var g = v.price && v.price.guesses[t.id]; h += '<div class="ts-guess">' + (g != null ? money(g) : '—') + '</div>'; }
      h += '<div class="ts-wager">Wager <b>' + t.wager + '</b></div>';
      var hw = t.chips === 0, ww = hw ? 1 : t.wager;
      if (r) h += '<div class="ts-res">' + (r.win ? 'WIN +' + r.wager : (r.house || r.delta === 0) ? 'MISS · free' : 'MISS −' + r.wager) + '</div>';
      else if (opts.winners && opts.winners.indexOf(t.id) >= 0) h += '<div class="ts-res">CLOSEST!</div>';
      else if (opts.bust && opts.bust.indexOf(t.id) >= 0) h += '<div class="ts-res">BUST</div>';
      else if (scoreable && m === true) h += '<div class="ts-res">WIN +' + ww + '</div>';
      else if (scoreable && m === false) h += '<div class="ts-res">' + (hw ? 'MISS · free' : 'MISS −' + ww) + '</div>';
      else if (scoreable) h += '<div class="ts-hint">Tap to score</div>';
      h += close;
    });
    return h + '</div>';
  }
  function giftBoard(v, activeId) {
    var owned = v.gifts.filter(function (g) { return g.status === 'owned'; });
    if (!owned.length) return '<div class="hint-tv">No gifts unwrapped yet.</div>';
    var h = '<div class="gift-board n' + Math.min(24, owned.length) + (owned.length > 12 ? ' compact' : '') + (owned.length > 18 ? ' tiny' : '') + '">';
    owned.forEach(function (g) {
      var o = byId(v.players, g.ownerId);
      h += '<div class="gb' + (g.frozen ? ' frozen' : '') + (g.ownerId === activeId ? ' active' : '') + '"><div class="gb-num">#' + g.num + '</div><div class="gb-what">' + esc(g.contents || 'Unwrapped gift') + '</div><div class="gb-owner">' + esc(o ? o.name : '—') + '</div>' +
        (v.settings && v.settings.games && v.settings.games.steal === false ? '<div class="badge open">OPENED</div>' : g.frozen ? '<div class="badge ice">' + ICON.snow + 'FROZEN</div>' : '<div class="badge open">OPEN TO STEAL</div>') + (g.stolenCount ? '<div class="gb-stolen">stolen ×' + g.stolenCount + '</div>' : '') + (g.chain && g.chain.length > 1 ? '<div class="gb-chain" title="Who has held this gift">' + g.chain.map(esc).join(' → ') + '</div>' : '') + '</div>';
    });
    return h + '</div>';
  }

  var TV = {
    quest: function (v, C) {
      var Q = v.quest; if (!Q) return '<section class="qa"></section>';
      if (Q.stage === 'ready') {
        return '<section class="qa quest-ready" data-stage="ready"><div class="qr-card"><div class="qr-kicker">Side Quest</div><div class="qr-title">Trivia Only</div>' +
          '<p class="qr-sub">Just for fun — no teams, no chips, no winners.</p>' + questSummaryHTML(Q) +
          '<div class="qr-go">Press <b>Space</b> or tap <b>Start Trivia</b></div></div></section>';
      }
      var q = Q.q || {}, h = '<section class="qa quest-qa" data-stage="' + esc(Q.stage) + '"><div class="q-meta"><span class="era era-' + esc(q.era) + '">' + esc(q.eraLabel) + '</span>' + (q.topic ? '<span class="q-topic">' + esc(q.topic) + '</span>' : '') +
        (q.difficulty ? '<span class="q-diff d-' + esc(q.difficulty) + '">' + esc(q.difficulty.charAt(0).toUpperCase() + q.difficulty.slice(1)) + '</span>' : '') + '<span class="qnum" data-qnum>Question ' + Q.number + '</span></div>';
      h += '<div class="q-text">' + esc(q.q) + '</div>';
      if (q.choices && Q.stage !== 'answer') h += '<div class="choices">' + q.choices.map(function (c, i) { return '<span><i>' + 'ABCD'[i] + '</i>' + esc(c) + '</span>'; }).join('') + '</div>';
      if (Q.stage === 'answer') h += '<div class="answer reveal-in" data-answer><div class="ans-k">Answer</div><div class="ans">' + esc(q.a) + '</div>' + (q.fact ? '<div class="fact">' + esc(q.fact) + '</div>' : '') + '<div class="src">Source: ' + esc(q.source) + '</div></div>';
      else h += '<div class="answer hidden-ans"><div class="ans-k">Answer hidden</div><div class="ans">Say it out loud!</div></div>';
      return h + '</section>';
    },
    welcome: function (v, C) {
      var h = '<section class="welcome"><div class="wl-hero"><div class="wl-kicker">Our $40 Christmas Gift Exchange</div><div class="wl-big">The Peoples Seated<br><em>Holiday Heist</em></div>';
      h += '<div class="wl-facts"><span><b>5</b> starting chips</span><span>Stay <b>seated</b> — runners do the walking</span><span><b>$40</b> gift or <b>2×$20</b> bundle + 3-word clue</span></div>' + (C ? '<div class="wl-host" data-welcome-host>Guests watch this screen. You run the night with <b>Next</b>.</div>' : '') + '</div>';
      h += '<div class="wl-levels">';
      (function (G) { var tg = [G.trivia !== false && 'Trivia', G.price !== false && 'Price Is Right', G.truths !== false && 'Two Truths'].filter(Boolean); return [G.dice !== false && ['dice', 'Level 1', 'Holiday Dice', 'Left · Right · Center — 3 rolls each, once around'], tg.length && ['ornament', 'Level 2', 'The Parlor Gauntlet', 'Team wagers: ' + tg.join(' · ')], G.auction !== false && ['gift', 'Level 3', G.steal !== false ? 'Auction &amp; Final Swap' : 'The Blind Auction', G.steal !== false ? 'Bid · Steal · Shield · Last Call' : 'Bid · Open · Keep — one gift each']].filter(Boolean); })((v.settings && v.settings.games) || {}).forEach(function (l) {
        h += '<div class="wl-card"><span class="wl-ico">' + ICON[l[0]] + '</span><div class="wl-lv">' + l[1] + '</div><div class="wl-name">' + l[2] + '</div><div class="wl-sub">' + l[3] + '</div></div>';
      });
      return h + '</div></section>';
    },
    lobby: function (v) {
      var photos = slideshowOn(v) ? slideSources(v) : [];
      var h = '<section class="lobby' + (photos.length ? ' has-photo' : '') + '"><div class="lobby-top"><div class="stat"><b>' + v.players.length + '</b> players seated</div><div class="stat"><b>' + v.giftCount + '</b> gifts under the tree</div><div class="stat"><b>' + v.teams.length + '</b> teams</div></div>';
      if (v.teams.length) {
        h += '<div class="lobby-teams">';
        v.teams.forEach(function (t) {
          h += '<div class="lt" style="--tc:' + esc(t.color) + '"><div class="lt-name">' + esc(t.name) + '</div><div class="lt-mem">' + t.memberIds.map(function (id) { var p = byId(v.players, id); return p ? esc(p.name) : ''; }).join('<br>') + '</div></div>';
        });
        h += '</div>';
      } else {
        h += '<div class="seat-list">' + v.players.map(function (p, i) { return '<span><i>' + (i + 1) + '</i>' + esc(p.name) + '</span>'; }).join('') + '</div>';
      }
      if (photos.length) {
        var first = photos[0];
        h += '<figure class="photo-frame" data-lobby-frame><div class="pf-mat"><img data-lobby-photo class="on" alt="' + esc(first.name || 'Family photo') + '" src="' + esc(first.url) + '"></div><figcaption>Family photos</figcaption></figure>';
      }
      return h + '</section>';
    },
    lcr: function (v, C) {
      var L = v.lcr || { round: 1, rounds: 3, pot: 0, inPlay: {}, winners: [] };
      var roller = byId(v.players, L.rollerId);
      var h = '<section class="lcr"><div class="dice-sheet">';
      [['1', 'Pass', 'LEFT', '←'], ['2', 'Pass', 'RIGHT', '→'], ['3', 'Center', 'POT', '●'], ['4 5 6', 'Keep', 'CHIPS', '✓']].forEach(function (d, i) {
        h += '<div class="die-tile d' + i + '"><div class="die-face">' + d[0] + '</div><div class="die-arrow">' + d[3] + '</div><div class="die-txt">' + d[1] + ' <b>' + d[2] + '</b></div></div>';
      });
      h += '<div class="dice-note">3 chips in front · 2 in reserve</div></div>';
      var P = L.progress || { player: 1, players: v.players.length, roll: L.rollInTurn || 1, rolls: 3 };
      h += '<div class="pot-col"><div class="circle-prog" data-lcr-progress>' + (L.done ? 'Everyone has rolled ✓' : 'Player <b>' + P.player + '</b> of ' + P.players + ' · Roll <b>' + P.roll + '</b> of ' + P.rolls) + '</div><div class="pot' + (C ? ' tvc pot-ctl' : '') + '">' + (C ? C.potMinus : '') + '<div class="pot-label">Center Pot</div><div class="pot-num" data-pot>' + L.pot + '</div><div class="pot-sub">chips</div>' + (C ? C.potPlus : '') + '</div>';
      if (L.done) h += '<div class="rolling round-up" data-lcr-complete>Holiday Dice complete!<span>' + (L.pot > 0 ? 'Award the Center Pot (or roll it into Trivia), then update chips' : 'Update everyone\'s chip totals') + '</span></div>';
      else if (roller) {
        var un = lcrUpNext(v, 2);
        h += '<div class="rolling" data-your-turn>Now rolling: <b>' + esc(roller.name) + '</b><span class="roll-line">' + rollBadge(L.rollInTurn || 1, L.rolls || 3, 'big') + '<small>' + plural(L.dice, 'die').replace('dies', 'dice') + '</small></span>' +
          '<span class="roll-next" data-roll-next>' + (un.length ? 'Up next: <b>' + un.map(function (p) { return esc(p.name); }).join('</b> · <b>') + '</b>' : 'Last roller this trip') + '</span></div>';
      }
      if (L.lastRoll) { var lr = byId(v.players, L.lastRoll.pid); h += '<div class="lastroll">' + esc(lr ? lr.name : '') + ' rolled ' + L.lastRoll.faces.map(function (f) { return '<i class="pip">' + f + '</i>'; }).join('') + '</div>'; }
      if (C && !C.used) { h += actStrip(C.strip); C.used = true; }
      h += '</div><div class="circle' + (v.players.length > 12 ? ' many' : '') + '">';
      var n = v.players.length;
      v.players.forEach(function (p, i) {
        var a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2, x = 50 + 40 * Math.cos(a), y = 50 + 43 * Math.sin(a);
        var inp = L.inPlay[p.id] || 0;
        var now = p.id === L.rollerId && !L.done;
        var fin = (L.rolled || []).indexOf(p.id) >= 0;
        h += '<div class="seat' + (now ? ' rolling-now' : '') + (fin && !now ? ' rolled' : '') + (inp === 0 ? ' out' : '') + (p.sitOut ? ' watching' : '') + '" data-ini="' + esc(initialsOf(p.name)) + '" style="left:' + x.toFixed(1) + '%;top:' + y.toFixed(1) + '%"' + (C && !L.done ? ' data-act="lcrSetRoller" data-args="' + args([p.id]) + '" role="button" tabindex="0" title="Make ' + esc(p.name) + ' the roller (Roll 1 of 3)"' : '') + '><b>' + (fin && !now ? '<i class="seat-done" aria-label="already rolled">✓</i>' : '') + esc(p.name) + '</b><span>' + inp + ' in front</span>' + (now && !L.circleDone ? '<em class="seat-roll" data-seat-roll>' + (L.rollInTurn || 1) + '/' + (L.rolls || 3) + rollPips(L.rollInTurn || 1, L.rolls || 3) + '</em>' : '') + '</div>';
      });
      if (L.winners.length) h += '<div class="circle-center">' + L.winners.map(function (w) { var p = byId(v.players, w.pid); return '<div>Pot · <b>' + esc(p ? p.name : '?') + '</b> +' + w.pot + '</div>'; }).join('') + '</div>';
      var bp = !L.done && beatActive() ? byId(v.players, beatState.pid) : null;
      if (bp) h += '<div class="pass-beat" data-pass-beat role="status">Pass the dice to <b>' + esc(bp.name) + '</b> →</div>';
      return h + '</div></section>';
    },
    trivia: function (v, C) {
      var q = v.trivia;
      if (!q) return '<section class="qa"><div class="q-wait">' + ICON.ornament + '<div>Christmas Trivia</div><small>Teams — set your wagers (1–5 chips)!</small></div>' + ctlStrip(C) + teamStrip(v) + '</section>';
      if (q.stage === 'wager') {
        // Stage 1 — Final-Jeopardy style: era + category only; question and answer stay off the TV
        var wh = '<section class="qa jeop" data-stage="wager"><div class="jp-board era-b-' + q.era + '"><div class="jp-kicker" data-qnum>' + esc(roundLabel(q, 'Question')) + ' · The Category Is…</div>' + (q.last || q.bonus ? '<div class="jp-flag">' + roundBadge(q, 'Question') + '</div>' : '');
        wh += '<div class="jp-era">' + esc(q.eraLabel) + '</div><div class="jp-cat">' + esc(q.topic || 'Christmas Trivia') + '</div>' + (q.period ? '<div class="jp-period">Time period · <b>' + esc(q.period) + '</b></div>' : '');
        wh += '<div class="jp-lock">' + ICON.chip + '<span>Lock in your wagers · <b>1–5 chips</b></span></div></div>';
        return wh + ctlStrip(C) + teamStrip(v) + '</section>';
      }
      var h = '<section class="qa" data-stage="' + esc(q.stage || 'question') + '"><div class="q-meta"><span class="era era-' + q.era + '">' + esc(q.eraLabel) + '</span>' + (q.topic ? '<span class="q-topic">' + esc(q.topic) + '</span>' : '') + '<span class="qnum" data-qnum>' + esc(roundLabel(q, 'Question')) + '</span>' + roundBadge(q, 'Question') + '</div>';
      h += '<div class="q-text">' + esc(q.q) + '</div>';
      if (q.choices && !q.revealed) h += '<div class="choices">' + q.choices.map(function (c, i) { var right = q.revealed && q.a.toLowerCase().indexOf(String(c).toLowerCase().replace(/^"|"$/g, '')) >= 0; return '<span class="' + (right ? 'right' : '') + '"><i>' + 'ABCD'[i] + '</i>' + esc(c) + '</span>'; }).join('') + '</div>';
      if (q.revealed) h += '<div class="answer reveal-in" data-answer><div class="ans-k">Answer</div><div class="ans">' + esc(q.a) + '</div>' + (q.fact ? '<div class="fact">' + esc(q.fact) + '</div>' : '') + '<div class="src">Source: ' + esc(q.source) + '</div></div>';
      else h += '<div class="answer hidden-ans"><div class="ans-k">Answer hidden</div><div class="ans">Write it on your whiteboard!</div></div>';
      return h + ctlStrip(C) + teamStrip(v) + '</section>';
    },
    price: function (v) {
      var p = v.price;
      if (!p) return '<section class="pir"><div class="q-wait">' + ICON.tag + '<div>Vintage Price Is Right</div><small>1950s–1980s originals · closest without going over</small></div>' + teamStrip(v) + '</section>';
      var r = p.result || {};
      var h = '<section class="pir"><div class="q-meta pir-meta"><span class="qnum" data-inum>' + esc(roundLabel(p, 'Item')) + '</span>' + roundBadge(p, 'Item') + '</div><div class="pir-card"><div class="pir-year"><span>' + p.year + '</span><small>' + esc(p.decade) + '</small></div><div class="pir-body"><div class="pir-name">' + esc(p.name) + '</div><div class="pir-desc">' + esc(p.desc) + '</div></div>';
      if (p.revealed) h += '<div class="pir-price reveal-in" data-price><small>Original price</small><b class="' + (money(p.price).length >= 9 ? 'len-l' : money(p.price).length >= 7 ? 'len-m' : '') + '">' + money(p.price) + '</b><div class="src">' + esc(p.note) + '<br>Source: ' + esc(p.source) + '</div></div>';
      else h += '<div class="pir-price hidden-ans"><small>Original price</small><b>$ ? ? ?</b><div class="src">Closest without going over!</div></div>';
      h += '</div>';
      if (p.revealed && r.allBust) h += '<div class="allbust">Everyone went over — BUST!</div>';
      return h + teamStrip(v, { guess: true, winners: p.revealed ? r.winners : null, bust: p.revealed ? r.bust : null }) + '</section>';
    },
    truths: function (v) {
      var t = v.truths || {}, team = byId(v.teams, t.teamId), pl = byId(v.players, t.playerId);
      var h = '<section class="truths">';
      if (!team) return h + '<div class="q-wait">' + ICON.wreath + '<div>Two Truths &amp; a Holiday Lie</div><small>Which team is up first?</small></div>' + teamStrip(v) + '</section>';
      h += '<div class="presenter" style="--tc:' + esc(team.color) + '"><small>Now presenting</small><b>' + esc(pl ? pl.name : team.name) + '</b><span>' + esc(team.name) + ' · wager ' + team.wager + '</span></div>';
      if (t.prompt) h += '<div class="prompt-card"><small>Memory prompt</small>' + esc(t.prompt) + '</div>';
      h += '<div class="memories">';
      for (var i = 0; i < 3; i++) {
        var cls = t.revealed ? (t.lieIdx === i ? ' lie' : ' truth') : '';
        h += '<div class="mem' + cls + '"><div class="mem-n">#' + (i + 1) + '</div><div class="mem-l">' + esc(t.labels[i] || 'Memory ' + (i + 1)) + '</div>' + (t.revealed ? '<div class="mem-tag">' + (t.lieIdx === i ? 'THE LIE' : 'TRUE') + '</div>' : '') + '</div>';
      }
      h += '</div>';
      if (t.outcome) h += '<div class="outcome ' + t.outcome + '">' + (t.outcome === 'fooled' ? 'Fooled the room! +' + team.wager : 'Caught! −' + team.wager) + '</div>';
      return h + '</section>';
    },
    auction: function (v) {
      var a = v.auction || {}, g = byId(v.gifts, a.giftId), lead = byId(v.players, a.leaderId);
      var wrapped = v.gifts.filter(function (x) { return x.status === 'wrapped'; });
      var h = '<section class="auction">';
      if (a.lastSold && !g) {
        var sg = byId(v.gifts, a.lastSold.giftId), sp = byId(v.players, a.lastSold.pid);
        h += '<div class="sold-banner reveal-in"><div class="sold-k">SOLD!</div><div class="sold-who">Gift #' + (sg ? sg.num : '') + ' → <b>' + esc(sp ? sp.name : '') + '</b> for ' + plural(a.lastSold.bid, 'chip') + '</div>' + (sg && sg.contents ? '<div class="sold-what">' + esc(sg.contents) + '</div>' : '') + '</div>';
      } else if (g) {
        h += '<div class="lot"><div class="lot-gift">' + ICON.gift + '<div class="lot-num">Gift #' + g.num + '</div>' + (g.bundle === 'bundle' ? '<div class="tagb bundle">2 × $20 Bundle</div>' : '<div class="tagb">$40 Gift</div>') + '</div>';
        h += '<div class="lot-clue">' + g.clue.split('•').map(function (w) { return '<span>' + esc(w.trim()) + '</span>'; }).join('<i>•</i>') + '</div>';
        h += '<div class="bid"><div class="bid-k">Current bid</div><div class="bid-n" data-bid>' + a.bid + '</div><div class="bid-who">' + (lead ? 'Leading: <b>' + esc(lead.name) + '</b>' : 'Who will open the bidding?') + '</div><div class="bid-step' + (v.settings && v.settings.enforceMinRaise ? ' enforced' : '') + '" data-bid-step>' + (v.settings && v.settings.enforceMinRaise ? 'Minimum raise <b>+' + ((v.settings && v.settings.bidStep) || 1) + '</b> · next bid at least <b data-min-bid>' + (a.bid + ((v.settings && v.settings.bidStep) || 1)) + '</b>' : 'Raise by <b>+' + ((v.settings && v.settings.bidStep) || 1) + '</b> or more') + '</div></div></div>';
      } else {
        h += '<div class="q-wait">' + ICON.gift + '<div>The Blind Auction</div><small>' + plural(wrapped.length, 'wrapped gift') + ' waiting · listen for the 3-word clue</small></div>';
      }
      h += bidderStripHTML(v);
      h += '<div class="lot-strip">' + v.gifts.map(function (x) { return '<span class="' + (x.status === 'owned' ? 'gone' : '') + (g && x.id === g.id ? ' cur' : '') + '">' + x.num + '</span>'; }).join('') + '</div>';
      return h + '</section>';
    },
    swap: function (v, C) { return swapTV(v, false, C); },
    lastcall: function (v, C) { return swapTV(v, true, C); },
    recap: function (v) {
      var h = '<section class="recap"><div class="sup' + ((v.superlatives || []).length > 5 ? ' dense' : '') + '">';
      (v.superlatives || []).forEach(function (s) { h += '<div class="sp sp-' + s.key + '"><small>' + esc(s.title) + '</small><b>' + esc(s.name) + '</b><span>' + esc(s.detail) + '</span></div>'; });
      h += '</div><div class="recap-grid">';
      v.players.forEach(function (p) {
        var g = v.gifts.filter(function (x) { return x.ownerId === p.id; })[0];
        h += '<div class="rg' + (g && g.frozen ? ' frozen' : '') + '"><b>' + esc(p.name) + '</b><span>' + (g ? '#' + g.num + ' ' + esc(g.contents || 'Gift') : '—') + '</span>' + (g && g.frozen ? '<i class="ice-mini">' + ICON.snow + '</i>' : '') + '<em>' + p.chips + '</em></div>';
      });
      return h + '</div></section>';
    }
  };
  function swapTV(v, last, C) {
    var s = v.swap || {}, lc = v.lastcall || {};
    var active = last ? lc.active : s.active, ap = byId(v.players, active);
    var h = '<section class="swap">';
    h += '<div class="turn">';
    if (ap) {
      h += '<div class="turn-now' + (last && lc.look ? ' look' : '') + '"' + (last && lc.look ? ' data-look' : '') + '><small>' + (last ? (lc.look ? 'Last Look' : 'Last Call') : 'Turn ' + (s.idx + 1) + ' of ' + s.order.length) + '</small><b>' + esc(ap.name) + '</b><span>' + plural(ap.chips, 'chip') + '</span>' + (C && !C.used ? '<div class="turn-opts tvc turn-ctl" data-ctl>' + C.strip + '</div>' : '') + '</div>';
      if (C) C.used = true;
      var queue = last ? lc.queue.slice(lc.idx + 1) : s.order.slice(s.idx + 1);
      h += '<div class="turn-next">Up next: ' + (queue.slice(0, 4).map(function (id) { var p = byId(v.players, id); return esc(p ? p.name : ''); }).join(' · ') || '—') + '</div>';
      if (!C) h += '<div class="turn-opts"><span class="o steal">' + (last && !lc.look ? 'ALL-IN ' : '') + 'STEAL <b>' + (last && !lc.look ? 'ALL' : E.STEAL_COST) + '</b></span>' + (last ? '' : '<span class="o shield">SHIELD <b>5</b></span>') + '<span class="o pass">PASS</span></div>';
    } else if (last) {
      h += '<div class="turn-now"><small>Last Call</small><b>' + (lc.queue.length ? 'Complete!' : 'No one has 6+ chips') + '</b><span>On to the recap</span></div>';
    } else h += '<div class="turn-now"><small>Steal &amp; Shield</small><b>Circle complete</b></div>';
    if (C && !C.used) { h += '<div class="turn-opts tvc turn-ctl" data-ctl>' + C.strip + '</div>'; C.used = true; }
    if (s.lastAction) {
      var la = s.lastAction, lp = byId(v.players, la.pid), tp = byId(v.players, la.target);
      var txt = la.type === 'steal' ? esc(lp ? lp.name : '') + ' stole from ' + esc(tp ? tp.name : '') : la.type === 'shield' ? esc(lp ? lp.name : '') + ' froze their gift' : esc(lp ? lp.name : '') + ' passed';
      h += '<div class="last-act ' + la.type + '">' + txt + '</div>';
    }
    if (last && v.settings && v.settings.lastLook) h += '<div class="lk-banner" data-lastlook><b>LAST LOOK</b> house rule · players with 4–5 chips who missed Last Call get <b>one optional ' + E.STEAL_COST + '-chip steal</b> after it' + (lc.look ? ' — <b>happening now</b>' : '') + '</div>';
    if (last && lc.queue.length) h += '<div class="lc-queue">' + lc.queue.map(function (id, i) { var p = byId(v.players, id); return '<span class="' + (i < lc.idx ? 'done' : i === lc.idx ? 'cur' : '') + (lc.lookFrom != null && i >= lc.lookFrom ? ' look' : '') + '">' + esc(p ? p.name : '') + '</span>'; }).join('') + '</div>';
    if (v.bubble && v.bubble.length) {
      h += '<div class="lc-bubble" data-bubble><span class="bb-k">On the bubble · Last Call needs ' + E.LAST_CALL_MIN + '+</span>' + v.bubble.slice(0, 3).map(function (b) {
        return '<span class="bb"><b>' + esc(b.name) + '</b> has ' + b.chips + ' — ' + (b.short === 1 ? 'one chip' : 'two chips') + ' short</span>';
      }).join('') + '</div>';
    }
    h += '</div>' + giftBoard(v, active);
    return h + '</section>';
  }

  /* =====================================================================
   * TV window boot
   * ===================================================================== */
  var lastView = null;
  function tvTimerLoop(getView, root) {
    var lastSec = null;
    function frame() {
      var v = getView();
      if (v) paintTimer(root, v.timer);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function paintTimer(root, t) {
    var st = E.timerState(t, Date.now());
    var els = root.querySelectorAll('[data-timer]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.getAttribute('data-base')) el.setAttribute('data-base', el.className.split(' ')[0] || 'tv-timer');
      el.className = el.getAttribute('data-base') + ' u-' + st.urgency + (st.running ? ' running' : ' paused');
      var num = el.querySelector('[data-tnum]'), fg = el.querySelector('.ring-fg'), lab = el.querySelector('[data-tlabel]');
      var txt = fmtTime(st.sec); if (num.textContent !== txt) num.textContent = txt;
      if (lab && lab.textContent !== (t.label || 'Timer')) lab.textContent = t.label || 'Timer';
      var frac = st.duration ? Math.max(0, Math.min(1, st.ms / (st.duration * 1000))) : 0;
      fg.setAttribute('stroke-dashoffset', String(100 - frac * 100));
    }
    var tu = root.querySelectorAll('[data-timesup]');
    for (var k = 0; k < tu.length; k++) { if (st.timesUp) { if (tu[k].hasAttribute('hidden')) tu[k].removeAttribute('hidden'); } else if (!tu[k].hasAttribute('hidden')) tu[k].setAttribute('hidden', ''); }
  }

  // Auto-fit: if a long question/answer/source would spill past the TV content area, gently zoom the
  // phase content down (never below 72%) so nothing is cut off — on the TV, preview and presentation stage.
  // v1.0.1 (QA M1): measured seat ring for the LCR TV. Seats are spread at equal arc length on the
  // largest ellipse that fits the circle box (inset by the widest/tallest chip), and the chips shrink
  // step by step until no two seat boxes intersect (checked pairwise, with a small gap).
  // v1.3.2: true when the stage is turned 90deg (upright phone), so measured widths/heights are swapped
  function isRot(el) { try { var tf = getComputedStyle(el).transform; return tf !== 'none' && Math.abs(new DOMMatrix(tf).b) > 0.5; } catch (e) { return false; } }
  // v1.4.0: two-letter badge for the crowded-table fallback (first + last word of the name; the full name stays in the title/aria text)
  function initialsOf(name) {
    var w = String(name || '').split(/[\s\-]+/).filter(Boolean);
    if (!w.length) return '?';
    var a = w[0].charAt(0), b = w.length > 1 ? w[w.length - 1].charAt(0) : '';
    return (a + b).toUpperCase();
  }
  function layoutSeats(root) {
    var circle = root && root.querySelector('.circle'); if (!circle) return;
    var rotd = isRot(root);
    var seats = Array.prototype.slice.call(circle.querySelectorAll('.seat')), n = seats.length; if (!n) return;
    circle.classList.remove('seat-lite'); circle.classList.remove('seat-mini');
    var scales = [1, .94, .88, .82, .76, .7, .64, .58, .52, .46, .4, .34], best = null;
    for (var si = 0; si < scales.length; si++) {
      circle.style.setProperty('--seat-scale', String(scales[si]));
      var cr = circle.getBoundingClientRect(), W = rotd ? cr.height : cr.width, H = rotd ? cr.width : cr.height; if (!W || !H) return;
      var dims = seats.map(function (el) { var r = el.getBoundingClientRect(); return rotd ? [r.height, r.width] : [r.width, r.height]; });
      var mw = Math.max.apply(null, dims.map(function (d) { return d[0]; })), mh = Math.max.apply(null, dims.map(function (d) { return d[1]; }));
      var rx = Math.max(0, (W - mw) / 2 - 2), ry = Math.max(0, (H - mh) / 2 - 2);
      // equal arc-length positions on the ellipse, seat 1 at 12 o'clock, clockwise
      var K = 720, pts = [], cum = [0];
      for (var k = 0; k <= K; k++) { var t = -Math.PI / 2 + (k / K) * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t); pts.push([W / 2 + rx * ct, H / 2 + ry * st]); if (k) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); }
      var total = cum[K], pos = [], j = 0;
      for (var i = 0; i < n; i++) { var target = total * i / n; while (j < K && cum[j + 1] < target) j++; pos.push(pts[j]); }
      if (circle.classList.contains('seat-mini')) {
        // v1.4.0: last-resort tier. A ring of 16 tiles that are each held to 36 screen px does not physically fit around a 320px phone's table, so the tiles
        // line up along the table's two long edges (seat 1 at the top-left, going clockwise), leaving the middle free for the centre pot text.
        // v1.4.1: when one row per edge is too long for the table (a taller stage now leaves a narrower table), each edge wraps to 2 rows
        var gp = Math.max(2, W * 0.004), tw = mw + gp * 2, topN = Math.ceil(n / 2), botN = n - topN, cols = Math.max(1, Math.floor((W - 4) / tw));
        var rowsE = Math.ceil(topN / cols), rh = mh + gp * 2;
        if (2 * rowsE * rh + gp * 2 <= H) {
          var span = W - mw - 4, ym = mh / 2 + 2, perRow = Math.ceil(topN / rowsE);
          pos = [];
          for (var u = 0; u < n; u++) {
            var inTop = u < topN, ix = inTop ? u : u - topN, cnt = inTop ? topN : botN;
            var row = Math.floor(ix / perRow), inRow = Math.min(perRow, cnt - row * perRow), cx = ix - row * perRow, fx = inRow > 1 ? cx / (inRow - 1) : 0.5;
            var y = inTop ? ym + row * rh : H - ym - row * rh;
            pos.push([W / 2 - span / 2 + (inTop ? fx : 1 - fx) * span, y]);
          }
        } else if (Math.ceil(n / cols) * rh <= H) {
          // still too narrow: a plain tile grid across the whole table (seat 1 top-left, row by row)
          var gr = Math.ceil(n / cols), gc = Math.ceil(n / gr), gspan = W - mw - 4, gx0 = W / 2 - gspan / 2, gy0 = (H - gr * rh) / 2 + rh / 2;
          pos = [];
          for (var g2 = 0; g2 < n; g2++) { var gri = Math.floor(g2 / gc), gci = g2 - gri * gc; pos.push([gx0 + (gc > 1 ? gci / (gc - 1) : .5) * gspan, gy0 + gri * rh]); }
        }
      }
      var gap = Math.max(2, W * 0.004), ok = true;
      for (var a = 0; a < n && ok; a++) for (var b = a + 1; b < n; b++) {
        if (Math.abs(pos[a][0] - pos[b][0]) * 2 < dims[a][0] + dims[b][0] + gap * 2 && Math.abs(pos[a][1] - pos[b][1]) * 2 < dims[a][1] + dims[b][1] + gap * 2) { ok = false; break; }
      }
      best = { pos: pos, W: W, H: H };
      if (ok) break;
      // v1.3.4: even the smallest scale collides (16+ players on a phone, or a browser with a minimum font size): drop each seat to its name only and try again
      if (si === scales.length - 1 && !circle.classList.contains('seat-lite')) { circle.classList.add('seat-lite'); si = -1; }
      // v1.4.0: still colliding with every seat held to the 36 screen-px floor (16 on a 320px phone): two-letter initial tiles, full name kept in the label
      else if (si === scales.length - 1 && !circle.classList.contains('seat-mini')) { circle.classList.add('seat-mini'); si = -1; }
    }
    seats.forEach(function (el, i) { el.style.left = (best.pos[i][0] / best.W * 100).toFixed(2) + '%'; el.style.top = (best.pos[i][1] / best.H * 100).toFixed(2) + '%'; });
  }
  function fitTV(root) {
    var main = root && root.querySelector('.tv-main'), kid = main && main.firstElementChild;
    if (!kid) return;
    kid.style.zoom = ''; kid.style.removeProperty('--fz');
    // v1.3.2: if the action rail wraps onto extra rows (narrow phone), reserve exactly the room it needs so it never covers the main card
    var stg = root.querySelector('.tv-stage'), rl = stg && stg.querySelector('.action-rail');
    if (stg) {
      // v1.3.4: stages under ~400px tall (tiny phones, or an upright phone's rotated stage) switch on a denser layout
      if (document.body.classList.contains('tv-mode') && stg.clientHeight < 400) stg.setAttribute('data-tiny', ''); else stg.removeAttribute('data-tiny');
      stg.style.paddingBottom = '';
      if (rl && rl.offsetParent) stg.style.setProperty('--rail-top', (stg.clientHeight - rl.offsetTop) + 'px'); else stg.style.removeProperty('--rail-top');
      if (rl && rl.offsetParent) { var need = Math.ceil(stg.clientHeight - rl.offsetTop + 4); if (need > parseFloat(getComputedStyle(stg).paddingBottom || 0) + 1) stg.style.paddingBottom = need + 'px'; }
    }
    layoutSeats(root);
    // v1.3.2: on an upright phone the stage is rotated 90deg, so "bottom" is measured in the stage's own frame
    var rot = isRot(root);
    var wr = root.getBoundingClientRect();
    function bot(r) { return rot ? wr.right - r.left : r.bottom; }
    function over() {
      var mr = main.getBoundingClientRect(), max = -Infinity;
      Array.prototype.forEach.call(main.querySelectorAll('*'), function (e) { var r = e.getBoundingClientRect(); if (r.width && r.height && bot(r) > max) max = bot(r); });
      return max - bot(mr);
    }
    // v1.3.2: the Final-Jeopardy card sits in a grid row above the team bar; when it is taller than its row it spills over the ribbon and the team cards
    function top(r) { return rot ? wr.right - r.right : r.top; }
    function over2() {
      var jb = main.querySelector('.jp-board'), tsr = main.querySelector('.jeop .team-strip'); if (!jb || !tsr) return 0;
      var b = jb.getBoundingClientRect(), t = tsr.getBoundingClientRect(), mr = main.getBoundingClientRect();
      return Math.max(bot(b) - top(t), top(mr) - top(b));
    }
    var zmin = stg && stg.clientHeight < 400 ? 0.4 : stg && stg.clientHeight < 520 ? 0.5 : 0.6; // short phone screens may shrink a little more before anything is clipped
    var hasCircle = !!root.querySelector('.circle');
    function shrink(z0) { for (var z = z0, n = 0; n < 24 && (over() > 1 || over2() > 1); n++) { z = Math.max(zmin, z - 0.04); kid.style.zoom = String(z); kid.style.setProperty('--fz', String(z)); if (hasCircle) layoutSeats(root); /* v1.4.0: seat floors are measured in screen px (36px / --fz), so re-place the seats at every zoom step */ if (z <= zmin) break; } return z; }
    shrink(1);
    // v1.3.3: the TV price keypad must have real 44px keys on touch + short screens (CSS keeps keys 44px/zoom). If it cannot fit even at the zoom floor, swap it for a note.
    if (stg) {
      stg.classList.remove('pad-off');
      var padEl = stg.querySelector('.price-pad');
      if (padEl && window.matchMedia && window.matchMedia('(pointer: coarse) and (max-height: 520px), (pointer: coarse) and (max-width: 600px) and (orientation: portrait)').matches) {
        var small = false;
        Array.prototype.forEach.call(padEl.querySelectorAll('button'), function (b) { var r = b.getBoundingClientRect(); if (r.width && Math.min(r.width, r.height) < 43.5) small = true; });
        if (small || over() > 1) { stg.classList.add('pad-off'); kid.style.zoom = ''; kid.style.removeProperty('--fz'); shrink(1); }
      }
    }
    if (kid.style.zoom) layoutSeats(root);
    // v1.3.5: on touch, a seat that cannot be a real 44px target (a crowded table on a small or zoomed stage) is display-only; the 44px rail has Prev / Skip Player
    var circ = root.querySelector('.circle');
    if (circ) {
      var ro = false;
      if (window.matchMedia && document.body.classList.contains('tv-mode') && window.matchMedia('(pointer: coarse)').matches) Array.prototype.forEach.call(circ.querySelectorAll('.seat[data-act]'), function (el) { var r = el.getBoundingClientRect(); if (r.width && Math.min(r.width, r.height) < 43.5) ro = true; });
      circ.classList.toggle('seat-ro', ro);
      Array.prototype.forEach.call(circ.querySelectorAll('.seat[data-act]'), function (el) { if (ro) { el.setAttribute('aria-disabled', 'true'); el.setAttribute('tabindex', '-1'); } else { el.removeAttribute('aria-disabled'); el.setAttribute('tabindex', '0'); } });
    }
  }
  window.addEventListener('resize', function () { ['tvWrap', 'presentStage', 'tvPreview'].forEach(function (id) { var el = document.getElementById(id); if (el) fitTV(el); }); });

  // v1.1.0: the TV owns a full store (same localStorage) so it can be operated on its own; it still
  // RENDERS only store.publicView(), and stays in lock-step with an open Host via storage + BroadcastChannel.
  var lastRaw = null, tvWrapEl = null;
  function rawState() { try { return localStorage.getItem(E.STORAGE_KEY); } catch (e) { return null; } }
  function syncFromStorage() { var raw = rawState(); if (!raw || raw === lastRaw) return; lastRaw = raw; store.adopt(); }
  function tvRenderStage() {
    var v = store.publicView(), prevFlash = lastView && lastView.flash ? lastView.flash.id : null;
    lastView = v;
    tvWrapEl.innerHTML = renderTV(v, ctlFor(S(), 'tv'), true);
    fitTV(tvWrapEl);
    paintTimer(tvWrapEl, v.timer);
    afterStagePaint(tvWrapEl, v);
    if (v.flash && v.flash.id !== prevFlash && prevFlash !== null) toast(tvWrapEl.querySelector('.tv-stage'), v.flash);
  }
  function afterStagePaint(root, v) {
    try { fitTitles(root); } catch (e) {}
    startSlideshow(root, v);
    if (root === tvWrapEl || root.id === 'presentStage') scheduleFx(v);
    Music.sync();
    Music.paint();
    var t = v && v.tv && v.tv.transition;
    clearTimeout(afterStagePaint._tr);
    if (t && t.until) {
      afterStagePaint._tr = setTimeout(function () {
        if (S().tv && S().tv.overlay === 'transition') act('scriptNext');
      }, Math.max(60, t.until - Date.now()));
    }
  }
  function tvRenderNow() {
    var s = S(), fEl = document.activeElement, fKey = focusKey(fEl), fVal = null, fSel = null;
    if (fKey && /INPUT|TEXTAREA/.test(fEl.tagName) && !/checkbox|radio|file|color/.test(fEl.type)) { fVal = fEl.value; try { fSel = [fEl.selectionStart, fEl.selectionEnd]; } catch (e) { fSel = null; } }
    var dock = document.getElementById('tvDock'), drawer = document.getElementById('tvDrawer');
    document.body.classList.toggle('dock-hidden', !!ui.dockHidden);
    dock.className = 'tv-dock collapsed';
    dock.innerHTML = restoreHTML();
    drawer.hidden = !tvui.drawer; drawer.innerHTML = tvui.drawer ? drawerHTML(s) : '';
    setDockH(null);
    tvRenderStage();
    if (fKey) {
      var nEl = null; try { nEl = document.querySelector(fKey); } catch (e) { nEl = null; }
      if (nEl) { if (fVal != null && nEl.value !== fVal) nEl.value = fVal; nEl.focus({ preventScroll: true }); if (fSel && fSel[0] != null) try { nEl.setSelectionRange(fSel[0], fSel[1]); } catch (e) {} }
    }
  }
  function bootTV() {
    document.body.className = 'tv-mode';
    document.title = 'TV · ' + (window.HeistEngine && HeistEngine.GAME_TITLE || 'The Peoples Seated Holiday Heist');
    $app.innerHTML = '<div class="tv-topbar" id="tvTopbar"><button type="button" data-ui="backToSetup" id="backToSetup" title="Leave TV mode and go back to the main setup page — your game is saved">← Back to Setup</button></div><div class="tv-area" id="tvArea"><div class="tv-wrap" id="tvWrap"></div></div><div class="tv-dock" id="tvDock"></div><aside class="tv-drawer" id="tvDrawer" hidden></aside><div id="hostToast" class="host-toast tv-toast"></div>';
    tvWrapEl = document.getElementById('tvWrap');
    store = E.createStore({ storage: window.localStorage, decks: D });
    SFX.setMuted(S().settings.muted);
    ui.dockHidden = params.get('dock') === '0';
    applyPriorFromStorage();
    spareLastPhase = S().phase; applyDisplayPrefs(S()); SFX.setStings(S().settings.stings !== false); writeSpare('opened'); startSpareTimer();
    lastRaw = rawState();
    store.subscribe(function (st, meta) {
      if (meta.action === 'external') { SFX.setMuted(S().settings.muted); SFX.setStings(S().settings.stings !== false); applyDisplayPrefs(S()); render(); return; }
      lastRaw = rawState();
      broadcast();
      sfxFor(meta.action, meta);
      render(); // v1.1.1: controls live on the stage, so always re-render with focus/caret preservation
    });
    if (bc) {
      bc.onmessage = function (ev) { var m = ev.data || {}; if (m.type === 'view') syncFromStorage(); else if (m.type === 'hello') broadcast(); else onRemoteSfx(m); };
      bc.postMessage({ type: 'hello' });
    }
    window.addEventListener('storage', function (ev) { if (ev.key === E.STORAGE_KEY) syncFromStorage(); });
    if (Music.tryAuto()) SFX.unlock();
    AudioGuard.start();
    Media.load().then(function () { render(); }).catch(function () { render(); });
    bindEvents();
    (function frame() {
      var s = S();
      if (s.timer.running && s.timer.endsAt <= Date.now()) { if (act('timerTick') === true) { SFX.timesUp(S().settings.timesUpChime !== false); onTimerExpired(); } }
      paintTimer(tvWrapEl, S().timer);
      requestAnimationFrame(frame);
    })();
    document.getElementById('tvArea').addEventListener('dblclick', function (ev) {
      if (ev.target.closest && ev.target.closest('button,input,select,label,[data-ctl],[data-ui],[data-act]')) return; toggleFullscreen(); });
    window.addEventListener('resize', function () { fitTV(tvWrapEl); });
    window.__heist.store = store;
    window.__heist.tvView = function () { return lastView; };
  }
  function toast(stage, flash) {
    if (!stage || !flash || !/steal|shield|sold|win/.test(flash.kind)) return;
    var el = document.createElement('div');
    el.className = 'flash k-' + flash.kind; el.textContent = flash.text;
    stage.appendChild(el);
    setTimeout(function () { el.classList.add('out'); }, 2600);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }

  /* =====================================================================
   * HOST CONTROLLER
   * ===================================================================== */
  var store, ui = { present: false, gmCollapsed: false, rulesOpen: false, rulesCard: 'overview', menu: false, override: false, toastMsg: null, ledgerOpen: true, dice: [], search: {}, priceDecade: 'all', padTeam: null, wizard: 0, photoSkip: 0, musicSkip: 0 };
  var PHASE_NAV = [['welcome', 'Welcome'], ['lobby', 'Lobby'], ['lcr', 'L1 Dice'], ['trivia', '2A Trivia'], ['price', '2B Price'], ['truths', '2C Truths'], ['auction', '3A Auction'], ['swap', '3B Steal/Shield'], ['lastcall', 'Last Call'], ['recap', 'Recap']];
  var PRESETS = {
    welcome: [[60, 'Find Your Seats'], [120, 'Snack Break']], lobby: [[60, 'Find Your Seats'], [120, 'Snack Break']],
    lcr: [[15, 'Roll!'], [60, 'Round Break']],
    trivia: [[30, 'Confer'], [45, 'Trivia'], [60, 'Final Answers']],
    price: [[60, 'Price Guess'], [30, 'Confer']],
    truths: [[90, 'Two Truths Story'], [30, 'Vote']],
    auction: [[20, 'Going Once…'], [15, 'Last Bids'], [30, 'Bidding']],
    swap: [[30, 'Steal / Shield Turn'], [20, 'Decide!']], lastcall: [[30, 'Last Call Steal'], [20, 'Decide!']], recap: [[60, 'Photos!']]
  };

  function S() { return store.getState(); }
  function act(name) {
    try {
      var r = store.dispatch.apply(null, arguments);
      if (name === 'setPhase' && !S().timer.running) {
        if (S().settings.autoTimers !== false) store.dispatch('armStageTimer');
        else if (E.timerVisible(S())) { var pre = (PRESETS[S().phase] || [])[0]; if (pre) store.dispatch('timerSet', pre[0], pre[1]); }
      } else if (S().settings.autoTimers !== false && !/^timer|setMuted|setSnow|setScenes|setAuto|setPhoto|setMusic|setRibbon|chipPrompt|dismissTransition|clearScoreFlash|armStage|pie/.test(name)) {
        store.dispatch('armStageTimer');
      }
      try { Music.sync(); } catch (e2) {}
      return r === undefined ? true : r;
    }
    catch (e) {
      showToast(e.heist ? e.message : 'Oops: ' + e.message, true); if (!e.heist) console.warn(e);
      if (e.heist && /^Bid too low/.test(e.message)) { try { document.querySelectorAll('[data-bid],[data-dk-bid],.bid-big,[data-bid-step]').forEach(function (n) { n.classList.remove('bid-reject'); void n.offsetWidth; n.classList.add('bid-reject'); }); try { SFX.err && SFX.err(); } catch (e3) {} } catch (e2) {} }
      return undefined;
    }
  }
  function showToast(msg, bad) {
    var el = document.getElementById('hostToast'); if (!el) { el = document.createElement('div'); el.id = 'hostToast'; el.className = 'host-toast'; document.body.appendChild(el); }
    el.textContent = msg; el.className = 'host-toast show' + (bad ? ' bad' : '');
    clearTimeout(showToast._t); showToast._t = setTimeout(function () { el.className = 'host-toast'; }, 2600);
  }
  function broadcast() { if (bc) try { bc.postMessage({ type: 'view', view: store.publicView() }); } catch (e) {} }

  function bootHost() {
    store = E.createStore({ storage: window.localStorage, decks: D });
    SFX.setMuted(S().settings.muted);
    applyPriorFromStorage();
    spareLastPhase = S().phase; applyDisplayPrefs(S()); SFX.setStings(S().settings.stings !== false); writeSpare('opened'); startSpareTimer();
    lastRaw = rawState();
    store.subscribe(function (st, meta) {
      if (meta.action === 'external') { SFX.setMuted(S().settings.muted); SFX.setStings(S().settings.stings !== false); applyDisplayPrefs(S()); render(); return; } // a change made on the TV
      lastRaw = rawState();
      broadcast();
      sfxFor(meta.action, meta);
      if (ui.quiet && !ui.present) refreshPreview(); else render();
    });
    if (bc) bc.onmessage = function (ev) { var m = ev.data || {}; if (m.type === 'hello') broadcast(); else if (m.type === 'view') syncFromStorage(); else onRemoteSfx(m); };
    AudioGuard.start();
    window.addEventListener('storage', function (ev) { if (ev.key === E.STORAGE_KEY) syncFromStorage(); });
    document.body.className = 'host-mode';
    Media.load().then(function () { render(); }).catch(function () { render(); });
    store.persist(); broadcast();
    bindEvents();
    hostLoop();
    try { var fl = sessionStorage.getItem('holiday_heist_setup_flash'); if (fl) { sessionStorage.removeItem('holiday_heist_setup_flash'); showToast(fl); } } catch (e) {}
    document.title = GAME_TITLE + ' · Host';
    window.__heist.store = store;
  }
  var ROSTER_KEY = 'holiday_heist_last_roster';
  function rememberRoster() { // v1.3.0: when the night ends, keep the roster so next year starts from it
    try {
      var s = S(); if (s.phase !== 'recap' || s.players.length < 2 || E.isRehearsal(s)) return; // a rehearsal's sample roster is never saved as next year's roster
      var txt = s.players.map(function (p) { return p.name + (p.gen ? ' (' + p.gen.toLowerCase() + ')' : ''); }).join(', ');
      var prev = localStorage.getItem(ROSTER_KEY);
      if (!prev || JSON.parse(prev).text !== txt) localStorage.setItem(ROSTER_KEY, JSON.stringify({ text: txt, n: s.players.length, savedAt: Date.now() }));
    } catch (e) {}
  }
  function lastRoster() { try { var r = JSON.parse(localStorage.getItem(ROSTER_KEY) || 'null'); return r && r.text ? r : null; } catch (e) { return null; } }
  function sfxFor(action) {
    rememberRoster(); rememberUsed(); if (action === 'resetGame') applyPriorFromStorage(true);
    try { var st = S(); applyDisplayPrefs(st); SFX.setStings(st.settings.stings !== false);
      if (st.phase !== spareLastPhase) {
        var from = spareLastPhase; spareLastPhase = st.phase;
        if (from != null) { writeSpare('phase change'); if (st.phase === 'recap') SFX.fanfare(); else if (action && !/^(undo|reload|external)/.test(action)) SFX.whoosh(); }
      }
      if (action === 'lcrApplyRoll' && st.settings.diceTick) SFX.diceTick();
    } catch (e0) {}
    if (!action) return;
    if (/triviaReveal|priceReveal|truthsReveal|triviaApplyMarks|priceAutoScore|awardBonusToLeaders/.test(action)) SFX.chime();
    else if (action === 'auctionSell' || action === 'claimLeftover' || action === 'lcrAwardPot' || action === 'awardBonusToLeaders') SFX.gavel();
    else if (action === 'swapAction' || action === 'lastCallAction') {
      var la = S().swap.lastAction; if (la && la.type === 'steal') SFX.steal(); else if (la && (la.type === 'shield' || la.type === 'counter')) SFX.shield();
    }
    if (action === 'triviaApplyMarks' || action === 'priceAutoScore') { try { SFX.chime(); } catch (e) {} }
    if (action === 'setMuted') { SFX.setMuted(S().settings.muted); Music.sync(); }
  }
  function hostLoop() {
    var lastSec = null;
    function frame() {
      var s = S(), now = Date.now(), st = E.timerState(s.timer, now);
      if (s.timer.running) {
        if (st.sec !== lastSec && st.sec <= 5 && st.sec >= 1) SFX.tick();
        if (s.timer.endsAt <= now) { act('timerTick'); SFX.timesUp(S().settings.timesUpChime !== false); onTimerExpired(); }
      }
      lastSec = st.sec;
      paintTimer(document, s.timer);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* =====================================================================
   * v1.1.0 SINGLE-SCREEN TV CONTROL DOCK (used on ?view=tv and in Presentation Mode)
   * Built from game state but shows NO answers, prices or lies — those stay in publicView until Reveal.
   * ===================================================================== */
  var tvui = { pop: null, popPhase: null, drawer: false };
  function setDockH(el) {
    var h = el && !ui.dockHidden ? Math.ceil(el.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--dock-h', h + 'px');
  }
  function parseTime(str) {
    str = String(str || '').trim().toLowerCase();
    var m = str.match(/^(\d{1,3}):([0-5]?\d)$/); if (m) return Number(m[1]) * 60 + Number(m[2]);
    m = str.match(/^(\d{1,4})\s*s?$/); if (m) return Number(m[1]);
    m = str.match(/^(\d{1,3})\s*m(?:in)?$/); if (m) return Number(m[1]) * 60;
    return null;
  }
  function segBtn(label, on, attrs) { return '<button class="seg-b' + (on ? ' on' : '') + '" aria-pressed="' + !!on + '" ' + attrs + '>' + label + '</button>'; }
  function uiBtn(label, name, cls, extra) { return '<button class="' + (cls || '') + '" data-ui="' + name + '"' + (extra || '') + '>' + label + '</button>'; }
  function popBtn(label, pop, cls, id) { return '<button class="' + (cls || '') + (tvui.pop === pop ? ' on' : '') + '" data-ui="tvPop" data-pop="' + pop + '" aria-expanded="' + (tvui.pop === pop) + '"' + (id ? ' id="' + id + '"' : '') + '>' + label + ' ' + (tvui.pop === pop ? '▾' : '▴') + '</button>'; }
  function triviaPrimaryLabel(s) {
    if (!s.trivia.currentId) return 'Deal First Question →';
    var st = E.triviaStage(s);
    return st === 'wager' ? 'Show Question →' : st === 'question' ? 'Reveal Answer' : E.roundInfo(s, 'trivia').complete ? 'Round Complete → Next Round' : 'Next Question →';
  }
  function pricePrimaryLabel(s) { return !s.price.currentId ? 'Deal First Item →' : E.roundInfo(s, 'price').complete ? 'Round Complete → Next Round' : s.price.revealed ? 'Next Item →' : 'Reveal Price'; }
  var NEXT_ROUND = { trivia: ['price', 'Price Is Right'], price: ['truths', 'Two Truths'] };
  function playMoreBtn(kind) { return btn('Play 1 More', kind === 'price' ? 'pricePlayMore' : 'triviaPlayMore', kind === 'price' ? (ui.priceDecade && ui.priceDecade !== 'all' ? [ui.priceDecade] : null) : null, 'gold-o', ' id="dkPlayMore" title="Add a bonus ' + (kind === 'price' ? 'item' : 'question') + ' to this round"'); }
  function roundCount(s, kind) { var ri = E.roundInfo(s, kind); return ri.number ? '<span class="dk-k dk-count" id="dkCount" title="Round progress">' + (ri.bonus ? 'Bonus ' : '') + ri.number + (ri.limit ? '/' + ri.limit : '') + '</span>' : ''; }
  var DOCK = {
    quest: function () { return ''; },
    welcome: function (s) {
      return btn('Start Game →', 'setPhase', ['lobby'], 'gold', ' id="dkStartGame"') + (s.players.length ? '' : btn('Load sample family', 'loadSample')) + uiBtn('Setup Drawer', 'tvDrawer', '', ' id="dkSetup2"') + (E.isRehearsal(s) ? '' : uiBtn('🎲 Trivia Only', 'questStart', '', ' id="dkQuestDock"') + uiBtn('Rehearsal', 'rehearsalStart', '', ' id="dkRehearseDock" title="5-minute dry run on sample data — your real game is kept safe"'));
    },
    lobby: function (s) {
      return '<span class="dk-k">' + s.players.length + ' players · ' + s.teams.length + ' teams · ' + s.gifts.length + ' gifts</span>' + (s.players.length ? '' : btn('Load sample 12-player family', 'loadSample')) +
        uiBtn('Edit Players · Teams · Gifts', 'tvDrawer', '', ' id="dkSetup2"') + btn(railNextLabel(s, 'lobby'), 'setPhase', [E.nextPhase(s, 'lobby')], 'gold');
    },
    lcr: function (s) {
      var L = s.lcr, h = '';
      h += '<span class="dk-k">Pot <b data-dk-pot>' + L.pot + '</b></span>' + btn('−1', 'lcrAddPot', [-1], '', ' id="dkPotMinus"') + btn('+1', 'lcrAddPot', [1], '', ' id="dkPot1"') + btn('+3', 'lcrAddPot', [3], '', ' id="dkPot3"');
      var roller = E.player(s, L.rollerId);
      h += '<span class="dk-k">Rolling: <b>' + esc(roller ? roller.name : '—') + '</b> · Roll ' + (L.rollInTurn || 1) + ' of 3</span>' + btn('← Prev', 'lcrRollBack', null, '', ' id="dkLcrPrev"') + btn(L.done ? 'Everyone has rolled' : lcrStepLabel(s), 'lcrRollStep', null, '', ' id="dkNextRoll"' + (L.done ? ' disabled' : '')) + btn('Skip Player', 'lcrNextRoller', null, '', ' id="dkNextRoller"' + (L.done || L.circleDone ? ' disabled' : ''));
      h += uiBtn('Update Chips', 'chipOpen', L.done ? 'gold' : '', ' id="dkUpdateChips"') + (L.done ? btn(railNextLabel(s, 'lcr'), 'setPhase', [E.nextPhase(s, 'lcr')], 'gold') : popBtn('Award Pot to Winner', 'award', 'gold', 'dkAward'));
      return h;
    },
    trivia: function (s) {
      var i = s.trivia.used.indexOf(s.trivia.currentId), st = s.trivia.currentId ? E.triviaStage(s) : null;
      var h = '<button data-ui="tvStep" data-dir="-1" id="dkPrev" title="Previous question (←)"' + (i > 0 ? '' : ' disabled') + '>← Prev</button>';
      h += uiBtn(triviaPrimaryLabel(s), 'tvPrimary', 'gold big', ' id="dkPrimary" title="Enter"');
      if (E.roundInfo(s, 'trivia').complete) h += playMoreBtn('trivia');
      h += '<button data-ui="tvStep" data-dir="1" id="dkNext" title="Next question (→)">Next →</button>';
      if (st === 'question') h += btn('Hide Question', 'triviaHideQuestion', null, 'subtle', ' id="dkStepBack"');
      if (st === 'answer') h += btn('Hide Answer', 'triviaHide', null, 'subtle', ' id="dkStepBack"');
      return h + popBtn('Wagers', 'wagers', 'subtle', 'dkWagers') + (s.trivia.bonusPot > 0 ? popBtn('Bonus Pot (' + s.trivia.bonusPot + ')', 'bonus', 'gold-o', 'dkBonus') : '');
    },
    price: function (s) {
      var i = s.price.used.indexOf(s.price.currentId);
      var h = '<button data-ui="tvStep" data-dir="-1" id="dkPrev" title="Previous item (←)"' + (i > 0 ? '' : ' disabled') + '>← Prev</button>';
      h += uiBtn(pricePrimaryLabel(s), 'tvPrimary', 'gold big', ' id="dkPrimary" title="Enter"');
      if (E.roundInfo(s, 'price').complete) h += playMoreBtn('price');
      h += popBtn('Guesses', 'guesses', s.price.currentId && !s.price.revealed ? 'gold-o' : 'subtle', 'dkGuesses');
      h += '<button data-ui="tvStep" data-dir="1" id="dkNext" title="Next item (→)">Next →</button>';
      if (s.price.revealed) h += btn('Hide Price', 'priceHide', null, 'subtle', ' id="dkStepBack"') + btn('Auto-score', 'priceAutoScore', null, 'subtle', ' id="dkAutoScore"');
      return h + popBtn('Wagers', 'wagers', 'subtle', 'dkWagers');
    },
    truths: function (s) {
      var T = s.truths, t = E.team(s, T.teamId), r = t ? E.teamResult(s, t.id, 'truths:' + t.id) : null;
      var nx = '<button data-ui="tvStep" data-dir="1" id="dkNext">Next Presenter →</button>';
      var h = '<button data-ui="tvStep" data-dir="-1" id="dkPrev">← Prev Presenter</button>';
      if (!t) return h + nx;
      h += uiBtn('Draw Prompt Idea', 'tvPrompt', '', ' id="dkPrompt"') + popBtn('Story Labels', 'labels', '', 'dkLabels');
      h += '<span class="dk-seg" role="group" aria-label="Reveal the lie"><span class="dk-k">Reveal Lie</span>' + [0, 1, 2].map(function (k) { return '<button class="seg-b' + (T.revealed && T.lieIdx === k ? ' on' : '') + '" data-ui="tvRevealLie" data-i="' + k + '" id="dkLie' + (k + 1) + '"' + (T.revealed ? ' disabled' : '') + '>#' + (k + 1) + '</button>'; }).join('') + '</span>';
      if (T.revealed && !r) h += btn('Fooled the Room (+wager)', 'truthsResult', [true], 'win', ' id="dkFooled"') + btn('Caught (−wager)', 'truthsResult', [false], 'lose', ' id="dkCaught"');
      if (r) h += '<span class="pill ' + (r.win ? 'gold' : 'bad') + '">' + (r.win ? 'Fooled the room +' : 'Caught −') + r.wager + '</span>';
      if (T.revealed) h += popBtn('+1 Spotted Lie', 'spotted', 'gold', 'dkSpotted');
      return h + popBtn('Wager', 'wagers', 'subtle', 'dkWagers') + nx;
    },
    auction: function (s) {
      var A = s.auction, g = E.gift(s, A.giftId), wrapped = s.gifts.filter(function (x) { return x.status === 'wrapped'; });
      var h = '<button data-ui="tvStep" data-dir="-1" id="dkPrev"' + (wrapped.length ? '' : ' disabled') + '>← Gift</button>', nx = '<button data-ui="tvStep" data-dir="1" id="dkNext"' + (wrapped.length ? '' : ' disabled') + ' class="' + (g ? '' : 'gold big') + '">' + (g ? 'Gift →' : 'Show First Gift →') + '</button>';
      if (g && g.status === 'wrapped') {
        h += '<span class="dk-k">Gift #' + g.num + ' · Bid <b data-dk-bid>' + A.bid + '</b></span>' + btn('−1', 'auctionBid', [-1, 'add'], '', ' id="dkBidMinus"') + btn('+1', 'auctionBid', [1, 'add'], '', ' id="dkBid1"') + btn('+2', 'auctionBid', [2, 'add'], '', ' id="dkBid2"') + btn('+5', 'auctionBid', [5, 'add'], '', ' id="dkBid5"');
        h += '<select data-change="auctionSetLeader" id="dkLeader" aria-label="Leading bidder">' + bidderOptions(s, A.leaderId, 'Leading bidder…') + '</select>';
        h += '<input id="tvContents" class="dk-text" placeholder="What\'s inside?" aria-label="Unwrapped gift name">' + uiBtn('SOLD!', 'tvSell', 'gold big', ' id="dkSold"');
      }
      var ls = A.lastSold, lg = ls && E.gift(s, ls.giftId);
      if (E.gameOn(s, 'steal') && lg && !lg.frozen && lg.ownerId === ls.pid && !(g && g.status === 'wrapped')) h += btn('🔒 Lock at Auction (' + E.AUCTION_LOCK_COST + ')', 'auctionLock', [{ override: ui.override }], 'ice', ' id="dkAuctionLock" title="Freeze Gift #' + lg.num + ' now for 3 chips"');
      else if (lg && lg.lockedAtAuction && !(g && g.status === 'wrapped')) h += '<span class="pill ice" id="dkLockedPill">❄ Gift #' + lg.num + ' locked</span>';
      return h + nx + uiBtn('Free Leftover', 'tvLeftover', 'subtle', ' id="dkLeftover"');
    },
    swap: function (s) { return turnDock(s, false); },
    lastcall: function (s) { return turnDock(s, true); },
    recap: function () {
      return uiBtn('New Game', 'tvNewGame', 'danger', ' id="dkNewGame"') + uiBtn('Export Backup', 'export', '', ' id="dkExport"') + btn('Back to Board', 'setPhase', ['welcome'], 'gold', ' id="dkBoard"');
    }
  };
  function turnDock(s, last) {
    var active = last ? E.lastCallActive(s) : E.swapActive(s), ap = E.player(s, active), idx = last ? s.lastcall.idx : s.swap.idx;
    var h = '<button data-ui="tvStep" data-dir="-1" id="dkPrev"' + (idx > 0 ? '' : ' disabled') + ' title="Previous turn (←)">← Prev</button>';
    if (!ap) return h + btn(last ? 'Recap →' : 'Last Call →', 'setPhase', [last ? 'recap' : 'lastcall'], 'gold big');
    var pend = last && s.lastcall.pending;
    if (pend) { var vp = E.player(s, pend.victim);
      return h + '<span class="dk-k allin-k" data-allin>ALL-IN STEAL on ' + esc(vp ? vp.name : '') + '</span>' + btn('Counter-Shield (5)', 'lastCallAction', ['counter', null, { override: ui.override }], 'ice big', ' id="dkCounter"') + btn('Let It Happen · All-In (' + pend.cost + ')', 'lastCallAction', ['allow'], 'gold', ' id="dkAllow"'); }
    if (!last && idx === 0 && !s.swap.lastAction) h += '<span class="dk-seg" role="group" aria-label="Turn order">' + btn('Lowest First', 'swapSetOrder', ['low'], 'seg-b' + ((s.swap.orderMode || 'low') === 'low' ? ' on' : ''), ' id="dkOrderLow"') + btn('Seat Order', 'swapSetOrder', ['seat'], 'seg-b' + (s.swap.orderMode === 'seat' ? ' on' : ''), ' id="dkOrderSeat"') + '</span>';
    h += popBtn(last ? (E.lastLookTurn(s) ? 'LAST LOOK STEAL (' : 'ALL-IN STEAL (') + E.stealCost(s, active) + ')' : 'STEAL (' + E.STEAL_COST + ')', 'steal', 'gold', 'dkSteal');
    if (!last) h += btn('SHIELD (5)', 'swapAction', ['shield', null, { override: ui.override }], 'ice', ' id="dkShield"');
    h += btn('PASS', last ? 'lastCallAction' : 'swapAction', ['pass'], '', ' id="dkPass"');
    return h + '<button data-ui="tvStep" data-dir="1" id="dkNext" title="Next turn = pass (→)">Next →</button>';
  }
  function popHTML(s, pop) {
    var h = popHead(({ qfilters: 'Trivia filters', wagers: 'Team wagers &amp; scoring', guesses: 'Whiteboard price guesses', labels: 'Story labels (shown on TV)', award: 'Award the Center Pot', bonus: 'Trivia Bonus Pot', steal: s.phase === 'lastcall' ? 'All-In Steal (every chip → victim)' : 'Steal a gift (4 chips → victim)', spotted: 'Who spotted the lie? (+1 each)', more: 'More actions' }[pop] || ''));
    if (pop === 'qfilters') return h + '<div class="quest-filters">' + questFiltersHTML(s, 'qf-') + '<div class="gear-note">Changing a filter re-deals from the questions you have not seen yet.</div></div>';
    if (pop === 'more') {
      h += '<div class="pop-list">';
      h += uiBtn('Undo', 'undo', '', ' id="moreUndo"');
      if (s.phase === 'lcr') h += btn('Award Pot', 'lcrAwardPot', [E.lcrSuggestWinner(s)], '', ' id="moreAward"') + uiBtn('Update Chips', 'chipOpen', '', ' id="moreChips"');
      if (s.phase === 'trivia') h += popBtn('Wagers', 'wagers', 'subtle', 'moreWagers') + (s.trivia.bonusPot > 0 ? popBtn('Bonus Pot', 'bonus', '', 'moreBonus') : '');
      if (s.phase === 'price') h += popBtn('Guesses', 'guesses', '', 'moreGuesses') + popBtn('Wagers', 'wagers', 'subtle', 'moreWagers');
      if (s.phase === 'truths') h += popBtn('Story Labels', 'labels', '', 'moreLabels') + popBtn('Wager', 'wagers', 'subtle', 'moreWagersP') + popBtn('+1 Spotted Lie', 'spotted', 'gold', 'moreSpotted');
      h += uiBtn('Rules', 'tvRules') + uiBtn('⚙ Settings', 'tvPop', '', ' data-pop="gear" id="moreGear"');
      return h + '</div>';
    }

    if (pop === 'wagers') {
      var key = E.roundKey(s), scoring = s.phase !== 'truths';
      if (!s.teams.length) return h + '<p class="muted">No teams yet — open Setup.</p>';
      h += '<div class="pop-grid">' + s.teams.map(function (t) {
        var r = E.teamResult(s, t.id, key), w = E.houseWager(s, t.id) ? 1 : s.l2.wagers[t.id] || 1;
        return '<div class="pw" style="--tc:' + esc(t.color) + '"><span class="pw-n">' + tdot(t) + '' + esc(t.name) + (E.houseWager(s, t.id) ? ' <em class="house" title="0 chips — a free 1-chip house wager">House 1</em>' : '') + '</span><span class="dk-seg">' + [1, 2, 3, 4, 5].map(function (i) { return btn(String(i), 'setWager', [t.id, i], 'seg-b' + (w === i ? ' on' : ''), r ? ' disabled' : ''); }).join('') + '</span>' +
          (r ? '<span class="pill ' + (r.win ? 'gold' : 'bad') + '">' + (r.house && !r.win ? 'MISS · free house chip' : (r.win ? 'WIN +' : 'MISS −') + r.wager) + '</span>' : scoring ? btn('Win', 'resolveTeam', [t.id, true], 'win xs') + btn('Miss', 'resolveTeam', [t.id, false], 'lose xs') : '') + '</div>';
      }).join('') + '</div>';
    } else if (pop === 'guesses') {
      if (!s.price.currentId) return h + '<p class="muted">Deal an item first.</p>';
      h += '<div class="pop-grid">' + s.teams.map(function (t) {
        var g = s.price.guesses[t.id];
        return '<label class="pw" style="--tc:' + esc(t.color) + '"><span class="pw-n">' + tdot(t) + '' + esc(t.name) + '</span><span class="dollar">$<input class="dk-guess" inputmode="decimal" value="' + (g != null ? g : '') + '" data-change="priceSetGuess" data-id="' + t.id + '" placeholder="0.00" aria-label="' + esc(t.name) + ' guess"' + (s.price.revealed ? ' disabled' : '') + '></span></label>';
      }).join('') + '</div><p class="muted">Type each team\'s whiteboard number, then press Reveal Price. Closest without going over lights up — over is BUST.</p>';
    } else if (pop === 'labels') {
      h += '<div class="pop-grid">' + [0, 1, 2].map(function (i) { return '<input class="dk-text" placeholder="#' + (i + 1) + ' e.g. The 1978 blizzard" value="' + esc(s.truths.labels[i]) + '" maxlength="40" data-live="truthsSetLabel" data-id="' + i + '" aria-label="Memory ' + (i + 1) + ' label">'; }).join('') + '</div>';
    } else if (pop === 'bonus') {
      var bk = E.roundKey(s), winners = s.teams.filter(function (t) { var r = E.teamResult(s, t.id, bk); return r && r.win; }).map(function (t) { return t.id; });
      h += '<p class="muted">Trivia Bonus Pot: <b>' + (s.trivia.bonusPot || 0) + '</b> chips. Give it to one team, or split it.</p><div class="pop-list">' + s.teams.map(function (t) { return btn(esc(t.name), 'triviaAwardBonus', [[t.id]], '', ' style="--tc:' + esc(t.color) + '"'); }).join('') + '</div><div class="pop-list">' +
        (winners.length > 1 ? btn('Split between this question\'s winners', 'triviaAwardBonus', [winners], 'gold', ' id="bonusSplitWinners"') : '') + btn('Split between all teams', 'triviaAwardBonus', [s.teams.map(function (t) { return t.id; })], '', ' id="bonusSplitAll"') + '</div>';
    } else if (pop === 'award') {
      var sug = E.lcrSuggestWinner(s);
      h += '<div class="pop-list">' + s.players.map(function (p) { return '<button data-ui="tvAward" data-pid="' + p.id + '" class="' + (p.id === sug ? 'gold' : '') + '">' + esc(p.name) + ' <small>' + (s.lcr.inPlay[p.id] || 0) + ' in front</small></button>'; }).join('') + '</div>';
    } else if (pop === 'spotted') {
      var T = s.truths, sp = T.spotted || {};
      h += '<div class="pop-list">' + s.teams.filter(function (t) { return t.id !== T.teamId; }).map(function (t) {
        return sp[t.id] ? '<span class="pill gold">✓ ' + esc(t.name) + ' +1</span>' : btn('+1 Spotted Lie · ' + esc(t.name), 'truthsSpotted', [t.id], '', ' id="spot-' + t.id + '"');
      }).join('') + '</div><p class="muted">Every guessing team that picked the lie earns +1 bonus chip.</p>';
    } else if (pop === 'steal') {
      var last = s.phase === 'lastcall', active = last ? E.lastCallActive(s) : E.swapActive(s);
      h += '<div class="pop-list">' + s.players.filter(function (p) { return p.id !== active && E.giftOf(s, p.id); }).map(function (p) {
        var g = E.giftOf(s, p.id), c = E.canSteal(s, active, p.id), dis = !c.ok && !((c.chips || c.backsteal) && ui.override);
        return '<button class="tgt' + (g.frozen ? ' frozen' : '') + (c.backsteal ? ' nsb' : '') + '" data-act="' + (last ? 'lastCallAction' : 'swapAction') + '" data-args="' + args(['steal', p.id, { override: ui.override }]) + '"' + (dis ? ' disabled title="' + esc(c.why) + '"' : '') + ' data-target="' + p.id + '"><b>#' + g.num + ' ' + esc(g.contents || 'Gift') + '</b> <small>' + esc(p.name) + (g.frozen ? ' · FROZEN' : '') + '</small>' + (c.backsteal ? '<em class="nsb-badge" title="' + esc(c.why) + '">No steal-back</em>' : '') + '</button>';
      }).join('') + '</div><label class="chk"><input type="checkbox" data-ui-change="override" ' + (ui.override ? 'checked' : '') + '> host override (chips differ)</label>';
    }
    return h;
  }
  // v1.1.1 INTEGRATED controls: woven into the TV stage itself (no separate bottom bar).
  //   C.round  → round pill beside the level kicker (top-left)       C.corner → Rules / ⚙ + timer pills (top-right)
  //   C.strip  → the round's action strip under its card               C.layer  → popovers + the ⚙ Gear menu
  function ctlFor(s, mode) {
    if (ui.dockHidden) return null;
    if (tvui.popPhase !== s.phase) { if (tvui.pop !== 'gear') tvui.pop = null; tvui.popPhase = s.phase; }
    if (tvui.pop !== 'gear') tvui.confirm = null;
    var nav = PHASE_NAV.filter(function (p) { return p[0] === s.phase; })[0];
    var C = { used: false }, tmOn = E.timerVisible(s);
    if (!tmOn && tvui.pop === 'timer') tvui.pop = null;
    C.round = E.isQuest(s) ? '<span class="tvc-pill round-pill quest-pill" id="dkRound">Trivia Only</span>' : '<button class="tvc-pill round-pill" data-ui="tvPop" data-pop="rounds" id="dkRound" aria-expanded="' + (tvui.pop === 'rounds') + '" title="Jump to another round">' + esc(PILL_LABEL[s.phase] || (nav ? nav[1] : s.phase)) + ' ▾</button>';
    C.corner = '<div class="tv-corner tvc" data-ctl><div class="tc-row tc-util">' + (E.isRehearsal(s) ? uiBtn('Exit Rehearsal', 'rehearsalExit', 'rehearsal-exit', ' id="dkRehExit2" title="Leave the practice run — your real game comes back exactly as it was"') : '') + (E.isQuest(s) ? uiBtn('Exit Trivia', 'questExit', 'rehearsal-exit quest-exit', ' id="dkQuestExit2" title="Leave Trivia Only — your real game comes back exactly as it was"') : uiBtn('? Rules', 'tvRules', 'subtle', ' id="dkRules" title="Rules Card (R)"')) + fsBtn('subtle', 'dkFullscreen') +
      '<button class="gear' + (tvui.pop === 'gear' ? ' on' : '') + '" data-ui="tvPop" data-pop="gear" id="dkGear" title="Settings &amp; more" aria-label="Settings" aria-expanded="' + (tvui.pop === 'gear') + '">⚙</button></div>' +
      (tmOn ? '<div class="tc-row tc-timer" role="group" aria-label="Timer controls">' + (s.timer.running ? btn('❚❚ Pause', 'timerPause', null, '', ' id="dkPause" title="Space"') : btn('▶ Start', 'timerStart', null, 'go', ' id="dkStart" title="Space"')) +
      btn('+15s', 'timerAdd', [15], '', ' id="dkPlus"') + btn('Reset', 'timerReset', null, 'subtle', ' id="dkReset"') +
      '<button data-ui="tvPop" data-pop="timer" id="dkTimeBtn" class="' + (tvui.pop === 'timer' ? 'on' : 'subtle') + '" title="Type a time or pick a preset" aria-expanded="' + (tvui.pop === 'timer') + '">⏱ Set</button></div>' : '') + '</div>';
    if (s.phase === 'lcr') {
      var L = s.lcr, roller = E.player(s, L.rollerId);
      C.potMinus = '<div class="pot-btns l">' + btn('−1', 'lcrAddPot', [-1], '', ' aria-label="Pot minus 1"') + '</div>';
      C.potPlus = '<div class="pot-btns r">' + btn('+1', 'lcrAddPot', [1], '', ' aria-label="Pot plus 1"') + btn('+3', 'lcrAddPot', [3], '', ' aria-label="Pot plus 3"') + '</div>';
      C.strip = btn('← Prev', 'lcrRollBack', null, '', ' id="dkLcrPrev" title="Previous roll (←)"') +
        (L.done ? uiBtn('Update Chips', 'chipOpen', 'gold big', ' id="dkUpdateChips"') + (L.pot > 0 ? popBtn('Award Pot', 'award', '', 'dkAward') : '') + btn(railNextLabel(s, 'lcr'), 'setPhase', [E.nextPhase(s, 'lcr')], '', ' id="dkToTrivia"') :
          btn(lcrStepLabel(s), 'lcrRollStep', null, 'gold big', ' id="dkNextRoll" title="Next roll (→ / Enter)"' + (roller ? '' : ' disabled')) +
          btn('Skip Player', 'lcrNextRoller', null, 'subtle', ' id="dkNextRoller" title="Pass the dice now (Roll 1 of 3 for the next player)"' + (roller ? '' : ' disabled')) + popBtn('Award Pot', 'award', '', 'dkAward'));
    } else if (s.phase === 'swap' || s.phase === 'lastcall') C.strip = turnDock(s, s.phase === 'lastcall');
    else C.strip = (DOCK[s.phase] || DOCK.welcome)(s);
    var restore = '';
    if (tvui.pop === 'steal' && (s.lastcall.pending || (s.phase === 'swap' ? !E.swapActive(s) : s.phase === 'lastcall' ? !E.lastCallActive(s) : true))) tvui.pop = null; // v1.1.4: the victim's choice replaces the target list
    C.layer = (tvui.pop ? '<div class="tv-pop tvc pop-' + tvui.pop + '" data-pop="' + tvui.pop + '" data-ctl>' + (tvui.pop === 'gear' ? gearHTML(s, mode) : tvui.pop === 'rounds' ? roundsHTML(s) : tvui.pop === 'timer' ? timerPopHTML(s) : popHTML(s, tvui.pop)) + '</div>' : '') + restore;
    return C;
  }
  function popHead(title) { return '<div class="pop-head"><b>' + title + '</b><button data-ui="tvPop" data-pop="" class="pop-x" aria-label="Close" title="Close (Esc)" id="dkPopClose">✕</button></div>'; }
  function roundsHTML(s) {
    return popHead('Jump to a round') + '<div class="pop-list rounds-list">' + navList(s).map(function (p) { return btn(p[1], 'setPhase', [p[0]], p[0] === s.phase ? 'on' : '', ' id="go-' + p[0] + '"'); }).join('') + '</div>';
  }
  function timerPopHTML(s) {
    return popHead('Timer') + '<div class="row tp-row"><input id="tvTime" class="dk-time" inputmode="numeric" placeholder="1:15" aria-label="Timer — type seconds or m:ss, then Enter">' + uiBtn('Set', 'tvTimeSet', 'gold', ' id="dkTimeSet"') + '</div>' +
      '<div class="row tp-row">' + [30, 45, 60, 90].map(function (p) { return '<button data-ui="tvPreset" data-secs="' + p + '" class="preset" id="dkPre' + p + '">' + p + 's</button>'; }).join('') + btn('−10s', 'timerAdd', [-10], '', ' id="dkMinus"') + btn('+15s', 'timerAdd', [15], '') + '</div>' +
      '<p class="muted">Type <b>75</b>, <b>1:15</b> or <b>2m</b> and press Enter. Click the timer ring (or Space) to start / pause.</p>';
  }
  /* v1.4.1: Full Screen on every view (TV, Host, Clicker) */
  var FS_IOS_HINT = 'Full screen isn\'t available in this browser. On iPhone or iPad: tap Share → Add to Home Screen, then open the game from your Home Screen.';
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsCan() { var d = document.documentElement; return !!(d.requestFullscreen || d.webkitRequestFullscreen); }
  function fsLabel(on) { return on ? 'Exit Full Screen' : 'Full Screen'; }
  function fsBtn(cls, id) {
    var on = !!fsEl();
    return '<button type="button" class="fs-btn ' + (cls || '') + (on ? ' on' : '') + '" id="' + (id || 'dkFullscreen') + '" data-ui="fullscreen" aria-pressed="' + on + '" aria-label="' + fsLabel(on) + '" title="' + fsLabel(on) + ' (F)"><span class="fs-ico" aria-hidden="true">' + (on ? '⤡' : '⤢') + '</span><span class="fs-lab">' + fsLabel(on) + '</span></button>';
  }
  function fsSync() {
    var on = !!fsEl();
    Array.prototype.forEach.call(document.querySelectorAll('.fs-btn'), function (b) {
      b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', fsLabel(on)); b.setAttribute('title', fsLabel(on) + ' (F)'); b.classList.toggle('on', on);
      var i = b.querySelector('.fs-ico'), l = b.querySelector('.fs-lab'); if (i) i.textContent = on ? '⤡' : '⤢'; if (l) l.textContent = fsLabel(on);
    });
    try { window.__heist.fsOn = on; } catch (e) {}
  }
  function toggleFullscreen() {
    var d = document.documentElement;
    try {
      if (fsEl()) { var x = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen && document.webkitExitFullscreen(); if (x && x.catch) x.catch(function () {}); return true; }
      if (!fsCan()) { showToast(FS_IOS_HINT, true); return false; }
      var r = d.requestFullscreen ? d.requestFullscreen() : d.webkitRequestFullscreen();
      if (r && r.catch) r.catch(function () { showToast('Full screen was blocked here — try the button again, or press F11.', true); });
      return true;
    } catch (e) { showToast(fsCan() ? 'Full screen was blocked here — try again, or press F11.' : FS_IOS_HINT, true); return false; }
  }
  function syncFsOver() {
    var need = !!document.querySelector('.modal-back, .sheet-back'), el = document.getElementById('fsOver');
    if (need && !el) { var d = document.createElement('div'); d.id = 'fsOver'; d.className = 'fs-over fs-fixed'; d.innerHTML = fsBtn('', 'fsOverBtn'); document.body.appendChild(d); }
    else if (!need && el) el.parentNode.removeChild(el);
  }
  function startFsWatch() {
    ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (n) { document.addEventListener(n, fsSync); });
    var q = 0; try { new MutationObserver(function () { if (q) return; q = requestAnimationFrame(function () { q = 0; syncFsOver(); }); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    fsSync(); syncFsOver();
  }
  /* v1.4.1: keep a long title inside its column instead of sliding under the controls */
  function fitTitles(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('.tv-title'), function (el) {
      el.style.fontSize = ''; var base = parseFloat(getComputedStyle(el).fontSize) || 0, f = base, lim = base * 0.55, guard = 0;
      while (base && el.scrollWidth > el.clientWidth + 1 && f > lim && guard++ < 40) { f -= Math.max(1, base * 0.03); el.style.fontSize = f + 'px'; }
    });
  }

  /* v1.4.0 part 2C: spare backup, display preferences (high contrast, larger host text), team icons, log filter */
  var SPARE_KEY = 'holiday_heist_spare_backup_v1', spareLastPhase = null, spareTimer = null;
  function spareInfo() { try { var r = JSON.parse(localStorage.getItem(SPARE_KEY) || 'null'); return r && r.json ? r : null; } catch (e) { return null; } }
  function spareTime(at) { try { return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  function writeSpare(reason, force) {
    try {
      if (typeof store === 'undefined' || !store) return false; var s = S();
      if ((s.settings.spareBackup === false && !force) || (s.rehearsal && s.rehearsal.on) || E.isQuest(s)) return false;
      if (!s.players.length && !force) return false;
      localStorage.setItem(SPARE_KEY, JSON.stringify({ at: Date.now(), reason: reason || 'manual', phase: s.phase, players: s.players.length, json: store.exportJSON() }));
      var chip = document.getElementById('spareChip'); if (chip) chip.textContent = spareChipText();
      return true;
    } catch (e) { return false; }
  }
  function spareChipText() {
    var s = S(), r = spareInfo(); if (s.settings.spareBackup === false) return 'Spare backup is off';
    return r ? 'Spare backup is current as of ' + spareTime(r.at) : 'No spare backup yet';
  }
  function spareChipHTML(s) { return '<button class="spare-chip" id="spareChip" data-ui="spareOpen" title="An automatic spare copy of scores, gifts and your questions, saved at every round change">' + esc(spareChipText()) + '</button>'; }
  function startSpareTimer() {
    if (spareTimer) return;
    spareTimer = setInterval(function () { try { var s = S(), m = s.settings.spareMinutes || 0; if (!m || s.settings.spareBackup === false) return; var r = spareInfo(); if (!r || Date.now() - r.at >= m * 60000) writeSpare('timer'); } catch (e) {} }, 30000);
  }
  function spareSheetHTML() {
    var s = S(), r = spareInfo();
    return '<div class="rc-kicker">Spare backup</div><h2>Your game is saved twice</h2>' +
      '<p id="spareStatus"><b>' + esc(spareChipText()) + '</b>' + (r ? ' · ' + esc(r.reason) + ' · ' + esc(r.phase) + ' · ' + r.players + ' players' : '') + '</p>' +
      '<p class="muted">A spare copy of the scores, gifts and your custom questions is saved on this computer at every round change' + (s.settings.spareMinutes ? ' and every ' + s.settings.spareMinutes + ' minutes' : '') + '. <b>Photos and music stay on this one laptop</b> — a JSON backup restores scores, gifts and questions only, so keep the photos folder and music files handy.</p>' +
      '<div class="rl-row"><span class="rl-k">Also every</span><span class="rl-seg">' + [[0, 'Rounds only'], [5, '5 min'], [10, '10 min']].map(function (o) { return btn(o[1], 'setSpareBackup', [s.settings.spareBackup !== false, o[0]], (s.settings.spareMinutes || 0) === o[0] ? 'on' : '', ' id="spareEvery' + o[0] + '"'); }).join('') + btn(s.settings.spareBackup === false ? 'Turn spare backup On' : 'Turn spare backup Off', 'setSpareBackup', [s.settings.spareBackup === false, s.settings.spareMinutes || 0], '', ' id="spareToggle"') + '</span></div>' +
      '<div class="row end"><button data-ui="sheetClose">Close</button>' + (r ? '<button data-ui="spareRestore" id="spareRestore" class="danger">Restore the spare…</button>' : '') + '<button data-ui="spareNow" id="spareNow">Save a fresh spare now</button><button data-ui="spareDownload" id="spareDownload" class="gold">Download spare file</button></div>';
  }
  function applyDisplayPrefs(s) {
    if (!s || !s.settings || !document.body) return;
    document.body.classList.toggle('hc', !!s.settings.highContrast);
    document.body.classList.toggle('host-big', !!s.settings.hostBig && !IS_TV);
  }
  var TEAM_ICON_FALLBACK = ['🎄', '⭐', '🔔', '🍪', '🧦', '❄️', '🦌', '🎁'];
  function ticon(t) {
    if (t && t.icon) return t.icon;
    try { return E.teamIcon(S(), t.id); } catch (e) { return TEAM_ICON_FALLBACK[0]; }
  }
  function tdot(t) { return '<span class="team-dot" data-ti="' + esc(ticon(t)) + '" style="--tc:' + esc(t.color) + '"></span>'; }
  function displayPrefsHTML(s) {
    return '<div class="gear-sec" id="displayPrefs"><div class="gear-h">Display &amp; sound</div><div class="pop-list">' +
      btn(s.settings.highContrast ? 'High contrast + team icons On' : 'High contrast + team icons Off', 'setHighContrast', [!s.settings.highContrast], s.settings.highContrast ? 'on' : '', ' id="dkContrast" title="Bolder colors, a bigger objective line, and an icon + stripe pattern beside every team color"') +
      btn(s.settings.hostBig ? 'Larger host text On' : 'Larger host text Off', 'setHostBig', [!s.settings.hostBig], s.settings.hostBig ? 'on' : '', ' id="dkHostBig"') +
      btn(s.settings.stings !== false ? 'Transition sounds On' : 'Transition sounds Off', 'setStings', [s.settings.stings === false], s.settings.stings !== false ? 'on' : '', ' id="dkStings" title="A short whoosh between rounds and a fanfare at the Recap — silent when Sound is off or the device asks for reduced motion"') +
      btn(s.settings.diceTick ? 'Soft dice tick On' : 'Soft dice tick Off', 'setDiceTick', [!s.settings.diceTick], s.settings.diceTick ? 'on' : '', ' id="dkDiceTick"') +
      uiBtn('Backup &amp; spare…', 'spareOpen', '', ' id="dkSpare"') + uiBtn('Download backup now', 'export', '', ' id="dkExport"') + '</div>' +
      '<div class="gear-note">' + esc(spareChipText()) + '. Photos and music stay on this laptop.</div></div>';
  }
  function logHTML(s) {
    var f = ui.logFilter || 'all', rows = s.log.slice();
    function kindOf(l) { return l.k || (/STEALS|ALL-IN/.test(l.msg) ? 'steal' : /^SOLD|LOCKS|SHIELDS|COUNTER-SHIELDS|gets leftover/.test(l.msg) ? 'sold' : 'info'); }
    if (f === 'gifts') rows = rows.filter(function (l) { return /^(sold|steal|shield)$/.test(kindOf(l)); }).slice(0, 20);
    else if (f === 'steals') rows = rows.filter(function (l) { return kindOf(l) === 'steal'; }).slice(0, 20);
    else rows = rows.slice(0, 12);
    return '<section class="panel log"><div class="pv-head"><b>Game Log</b><span class="log-f">' + [['all', 'All'], ['gifts', 'Gifts only'], ['steals', 'Last 20 steals']].map(function (o) { return '<button class="xs' + (f === o[0] ? ' on' : '') + '" data-ui="logFilter" data-v="' + o[0] + '" id="logF-' + o[0] + '" aria-pressed="' + (f === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</span></div><ol>' + (rows.length ? rows.map(function (l) { return '<li>' + esc(l.msg) + '</li>'; }).join('') : '<li class="muted">Nothing here yet</li>') + '</ol></section>';
  }

  /* v1.4.0 part 2B: sheets, Pause for Pie, late arrivals, sit-outs, safe removal, recap poster */
  function openSheet(html, cls) {
    closeSheet();
    var d = document.createElement('div'); d.id = 'sheetBack'; d.className = 'modal-back sheet-back'; d.setAttribute('data-ui', 'sheetClose'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    d.innerHTML = '<div class="modal sheet-modal ' + (cls || '') + '" data-ui="noop"><button class="ov-x" data-ui="sheetClose" id="sheetX" aria-label="Close">✕</button>' + html + '</div>';
    document.body.appendChild(d);
    var f = d.querySelector('input:not([type=checkbox]):not([type=radio]),select'); if (f && f.focus) { try { f.focus({ preventScroll: true }); } catch (e) {} }
    return d;
  }
  function closeSheet() { var d = document.getElementById('sheetBack'); if (d && d.parentNode) d.parentNode.removeChild(d); }
  function sheetVal(f) { var el = document.querySelector('#sheetBack [data-f="' + f + '"]'); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; }

  // Pause for Pie
  function pieHTML(v, live) {
    var p = v.pie; if (!p || !p.on) return '';
    return '<div class="pie-ov" data-pie role="status" aria-label="Pause for Pie — back at ' + esc(p.backAt) + '"><div class="pie-box"><div class="pie-ico" aria-hidden="true">🥧</div><div class="pie-k">Pause for Pie</div>' +
      '<div class="pie-back"><small>We\'ll be right back at</small><b data-pie-back id="pieBackAt">' + esc(p.backAt) + '</b></div>' +
      (live ? '<div class="pie-ctl"><input class="pie-in" id="pieBackIn" data-change="pieSetBack" value="' + esc(p.backAt) + '" aria-label="Back-at time (edit it)" maxlength="14">' + btn('−5 min', 'pieNudge', [-5], 'xs', ' id="pieMinus"') + btn('+5 min', 'pieNudge', [5], 'xs', ' id="piePlus"') + btn('Resume the game', 'pieEnd', null, 'gold big', ' id="pieResume"') + '</div>' : '') + '</div></div>';
  }
  function pieBarHTML(s) {
    if (!s.pie || !s.pie.on) return '';
    return '<div class="pie-bar" id="pieBar" role="status"><b>🥧 Pause for Pie</b> · the TV shows “back at” <input class="pie-in" id="hostPieIn" data-change="pieSetBack" value="' + esc(s.pie.backAt) + '" aria-label="Back-at time" maxlength="14"> ' + btn('−5', 'pieNudge', [-5], 'xs', ' id="hostPieMinus"') + btn('+5', 'pieNudge', [5], 'xs', ' id="hostPiePlus"') +
      btn('Resume the game', 'pieEnd', null, 'gold', ' id="hostPieResume"') + '<span class="muted"> Timer, card and round are exactly as you left them.</span></div>';
  }
  function hostQuickGear(s) { return hostQuickHTML(s).replace(/ id="host(Pie|Join|SitOut)"/g, function (m, k) { return ' id="dk' + k + '"'; }) + uiBtn('Recap poster (PNG)…', 'posterOpen', '', ' id="dkPoster"'); }
  function sitOutLabel(s) {
    var id = s.phase === 'lcr' && !s.lcr.done ? s.lcr.rollerId : s.phase === 'swap' ? E.swapActive(s) : s.phase === 'lastcall' ? E.lastCallActive(s) : null, p = id ? E.player(s, id) : null;
    return p ? 'Sit out this turn (' + p.name + ')' : '';
  }
  function hostQuickHTML(s) {
    if (s.phase === 'welcome' && !s.players.length) return '';
    var lab = sitOutLabel(s);
    return (s.pie && s.pie.on ? '' : btn('🥧 Pause for Pie', 'pieStart', null, '', ' id="hostPie" title="TV intermission: pauses the timer, dims the card, plays music and photos and shows when we are back"')) +
      (s.phase !== 'welcome' && s.phase !== 'lobby' ? uiBtn('＋ Late arrival', 'joinOpen', '', ' id="hostJoin" title="Someone just arrived — seat them with chips, a team and a place in the game"') : '') +
      (lab ? uiBtn('Sit out turn', 'sitOutUi', '', ' id="hostSitOut" title="' + esc(lab) + ' — keeps the gift, seat and chips"') : '');
  }
  function joinSheetHTML(s) {
    var lcr = s.phase === 'lcr' && !s.lcr.done, wrapped = s.gifts.filter(function (g) { return g.status === 'wrapped'; });
    var smallest = s.teams.slice().sort(function (a, b) { return a.memberIds.length - b.memberIds.length; })[0];
    var h = '<div class="rc-kicker">Late arrival</div><h2>Join mid-game</h2><p class="muted">Seats them at the end of the circle. Their chips are new to the game and are counted, so the totals still add up.</p>';
    h += '<div class="grid2 join-grid"><input data-f="name" id="joinName" placeholder="Name" aria-label="Name" maxlength="28"><select data-f="gen" aria-label="Generation"><option value="">gen?</option><option>Grand</option><option>Adult</option><option>Kid</option></select>' +
      '<label class="lbl">Starting chips <input data-f="chips" id="joinChips" type="number" min="0" max="60" value="' + E.START_CHIPS + '"></label>' +
      '<label class="lbl">Team <select data-f="team" id="joinTeam"><option value="">no team</option>' + s.teams.map(function (t) { return '<option value="' + esc(t.id) + '"' + (smallest && smallest.id === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></label></div>';
    h += '<div class="join-mode"><label><input type="radio" name="joinMode" data-f="mode" value="sit" checked> Sit in now' + (lcr ? ' — with <select data-f="front" id="joinFront"><option>3</option><option>2</option><option>1</option></select> chips in front for dice' : '') + '</label>' +
      '<label><input type="radio" name="joinMode" data-f="mode" value="watch" id="joinWatch"> Watch until the next level</label></div>';
    if (wrapped.length && (s.phase === 'auction' || s.phase === 'swap' || s.phase === 'lastcall')) h += '<label class="lbl">Offer a leftover gift <select data-f="gift" id="joinGift"><option value="">No gift</option>' + wrapped.map(function (g) { return '<option value="' + esc(g.id) + '">#' + g.num + ' · ' + esc(g.clue) + '</option>'; }).join('') + '</select></label>';
    return h + '<div class="row end"><button data-ui="sheetClose">Cancel</button><button data-ui="joinSubmit" class="gold" id="joinGo">Add to the game</button></div>';
  }
  function removeSheetHTML(info) {
    return '<div class="rc-kicker">Careful</div><h2>Remove ' + esc(info.name) + '?</h2><p id="removeWarn"><b>' + esc(info.name) + '</b> is holding <b>Gift #' + info.giftNum + (info.giftContents ? ' · ' + esc(info.giftContents) : '') + '</b>' + (info.frozen ? ' (Frozen)' : '') + '. Removing them sends the gift back under the tree' + (info.chips ? ' and moves their <b>' + info.chips + '</b> chips to the bank' : '') + '. Turn orders are fixed up automatically.</p>' +
      '<div class="row end"><button data-ui="sheetClose" class="gold" id="removeKeep">Keep ' + esc(info.name) + '</button><button data-ui="removeConfirm" data-id="' + esc(info.id) + '" class="danger" id="removeGo">Remove &amp; return the gift</button></div>';
  }

  // Recap poster (canvas → PNG)
  var posterState = { fmt: 'wide', frame: false };
  function shortNames(name) { var parts = String(name).split(/ & | \+ /); if (parts.length > 2) return parts.slice(0, 2).join(' & ') + ' +' + (parts.length - 2) + ' more'; return name; }
  function posterData(s) {
    var ranked = s.players.slice().sort(function (a, b) { return b.chips - a.chips; });
    var teams = s.teams.map(function (t) { return { name: t.name, color: t.color, chips: E.teamChips(s, t.id) }; }).sort(function (a, b) { return b.chips - a.chips; });
    var gifts = s.players.map(function (p) { var g = E.giftOf(s, p.id); return { name: p.name, gift: g ? '#' + g.num + ' ' + (g.contents || 'Gift') : '—' }; });
    return { year: new Date().getFullYear(), leaders: ranked.slice(0, 3), teams: teams, sups: E.superlatives(s, D).map(function (a) { return { title: a.title, name: shortNames(a.name), detail: a.detail }; }), gifts: gifts, title: GAME_TITLE };
  }
  function pfit(ctx, text, maxW, px, weight, family) {
    var f = px; ctx.font = (weight || '600') + ' ' + f + 'px ' + (family || 'Georgia, serif');
    while (f > 18 && ctx.measureText(text).width > maxW) { f -= 1; ctx.font = (weight || '600') + ' ' + f + 'px ' + (family || 'Georgia, serif'); }
    var t = String(text); if (ctx.measureText(t).width > maxW) { while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1); t += '…'; }
    return t;
  }
  var posterLayout = {}; // v1.4.2: geometry of the last awards block drawn on the 16:9 poster (read by the tests)
  window.__heist.posterLayout = posterLayout;
  function pwrap(ctx, text, maxW, maxLines, font) {
    ctx.font = font; var words = String(text).split(' '), out = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { out.push(cur); cur = w; } });
    if (cur) out.push(cur);
    if (out.length > maxLines) { var rest = out.slice(maxLines - 1).join(' '); out = out.slice(0, maxLines - 1); out.push(rest); }
    return out.map(function (ln) { if (ctx.measureText(ln).width <= maxW) return ln; var t = ln; while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; });
  }
  function drawPosterOn(canvas, s, opts, img) {
    var sq = opts.fmt === 'square', W = sq ? 1080 : 1920, H = sq ? 1080 : 1080; canvas.width = W; canvas.height = H;
    var c = canvas.getContext('2d'), d = posterData(s), SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    var g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0b2a1a'); g.addColorStop(1, '#4a0f18'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    c.fillStyle = 'rgba(255,255,255,.55)'; for (var i = 0; i < 120; i++) { c.beginPath(); c.arc(rnd() * W, rnd() * H, 1 + rnd() * 3, 0, 6.3); c.fill(); }
    c.fillStyle = '#f4c95d'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillText(pfit(c, d.title, W - 120, sq ? 64 : 84, '700'), W / 2, sq ? 96 : 112);
    c.fillStyle = '#e9efe9'; c.font = '500 ' + (sq ? 28 : 34) + 'px ' + SANS; c.fillText('Merry Christmas from the Peoples crew! · ' + d.year, W / 2, sq ? 142 : 166);
    c.textAlign = 'left';
    function label(txt, x, y) { c.fillStyle = '#f4c95d'; c.font = '700 ' + (sq ? 24 : 28) + 'px ' + SANS; c.fillText(txt.toUpperCase(), x, y); }
    function leaders(x, y, w) {
      label('Chip leaders', x, y); var medals = ['🥇', '🥈', '🥉'];
      d.leaders.forEach(function (p, i) { var yy = y + 52 + i * 58; c.font = '38px ' + SANS; c.fillStyle = '#fff'; c.fillText(medals[i], x, yy); c.fillStyle = '#fff'; c.fillText(pfit(c, p.name, w - 190, 38, '600', SANS), x + 58, yy); c.fillStyle = '#f4c95d'; c.textAlign = 'right'; c.font = '700 38px ' + SANS; c.fillText(p.chips, x + w, yy); c.textAlign = 'left'; });
      return y + 52 + d.leaders.length * 58;
    }
    function teams(x, y, w) {
      label('Teams', x, y);
      d.teams.slice(0, 6).forEach(function (t, i) { var yy = y + 46 + i * 50; c.fillStyle = t.color || '#888'; c.fillRect(x, yy - 28, 14, 36); c.fillStyle = '#fff'; c.font = '600 32px ' + SANS; c.fillText(pfit(c, t.name, w - 150, 32, '600', SANS), x + 28, yy); c.fillStyle = '#f4c95d'; c.textAlign = 'right'; c.font = '700 32px ' + SANS; c.fillText(t.chips + ' chips', x + w, yy); c.textAlign = 'left'; });
      return y + 46 + Math.min(6, d.teams.length) * 50;
    }
    function awards(x, y, w, cols, rowH, max) {
      label('Awards', x, y); var cw = (w - (cols - 1) * 16) / cols;
      d.sups.slice(0, max).forEach(function (a, i) {
        var cx = x + (i % cols) * (cw + 16), cy = y + 20 + Math.floor(i / cols) * (rowH + 14);
        c.fillStyle = 'rgba(255,255,255,.10)'; c.fillRect(cx, cy, cw, rowH); c.fillStyle = '#f4c95d'; c.font = '700 20px ' + SANS; c.fillText(pfit(c, a.title.toUpperCase(), cw - 24, 20, '700', SANS), cx + 12, cy + 30);
        c.fillStyle = '#fff'; c.fillText(pfit(c, a.name, cw - 24, 30, '700', SANS), cx + 12, cy + 68);
        c.fillStyle = '#cfe0d4'; c.fillText(pfit(c, a.detail, cw - 24, 20, '500', SANS), cx + 12, cy + 98);
      });
    }
    // v1.4.2 wide poster: variable-height award cards — long names (a two-gift Most Stolen tie) wrap to a second line instead of crowding the next card
    function awardsWide(x, y, w, maxY, max) {
      label('Awards', x, y);
      var items = d.sups.slice(0, max), tw = w - 28, top = y + 14, avail = maxY - top, PAD = 10, rects = [];
      function lay(maxName, maxDet) {
        return items.map(function (a) {
          c.font = '700 28px ' + SANS; var fits = c.measureText(a.name).width <= tw, npx = fits ? 28 : 26;
          var nm = fits ? [a.name] : maxName > 1 ? pwrap(c, a.name, tw, maxName, '700 26px ' + SANS) : [pfit(c, a.name, tw, 28, '700', SANS)];
          c.font = '500 19px ' + SANS; var dt = c.measureText(a.detail).width <= tw ? [a.detail] : maxDet > 1 ? pwrap(c, a.detail, tw, maxDet, '500 19px ' + SANS) : [pfit(c, a.detail, tw, 19, '500', SANS)];
          return { a: a, nm: nm, dt: dt, npx: npx, h: 8 + 20 + nm.length * 32 + 6 + dt.length * 24 + PAD };
        });
      }
      var rows = lay(2, 2), gap = 10, sum = function () { return rows.reduce(function (t, r) { return t + r.h; }, 0) + gap * Math.max(0, rows.length - 1); };
      if (sum() > avail) gap = 6;
      if (sum() > avail) { rows = lay(2, 1); }
      if (sum() > avail) { rows = lay(1, 1); gap = 6; }
      var cy = top;
      rows.forEach(function (r) {
        var a = r.a, ty = cy + 8 + 18, rect = { title: a.title, x: x, y: cy, w: w, h: r.h, text: [] };
        c.fillStyle = 'rgba(255,255,255,.10)'; c.fillRect(x, cy, w, r.h);
        c.fillStyle = '#f4c95d'; c.font = '700 18px ' + SANS; c.fillText(pfit(c, a.title.toUpperCase(), tw, 18, '700', SANS), x + 14, ty); rect.text.push({ y: ty - 16, h: 20, s: a.title });
        var ny = ty + 6;
        c.fillStyle = '#fff'; c.font = '700 ' + r.npx + 'px ' + SANS;
        r.nm.forEach(function (ln, k) { var by = ny + 26 + k * 32; c.fillText(ln, x + 14, by); rect.text.push({ y: by - r.npx + 4, h: r.npx + 8, s: ln, kind: 'name' }); });
        var dy = ny + r.nm.length * 32 + 20;
        c.fillStyle = '#cfe0d4'; c.font = '500 19px ' + SANS;
        r.dt.forEach(function (ln, k) { var by = dy + k * 24; c.fillText(ln, x + 14, by); rect.text.push({ y: by - 17, h: 22, s: ln, kind: 'detail' }); });
        rects.push(rect); cy += r.h + gap;
      });
      posterLayout.awards = rects; posterLayout.awardsBottom = cy - gap;
    }
    function giftsCol(x, y, w, max, rowH) {
      label('Gifts', x, y);
      d.gifts.slice(0, max).forEach(function (r, i) { var yy = y + 44 + i * rowH; c.fillStyle = '#fff'; c.font = '600 24px ' + SANS; c.fillText(pfit(c, r.name, w * 0.38, 24, '600', SANS), x, yy); c.fillStyle = '#cfe0d4'; c.fillText(pfit(c, r.gift, w * 0.58, 24, '500', SANS), x + w * 0.4, yy); });
      if (d.gifts.length > max) { c.fillStyle = '#cfe0d4'; c.font = '500 22px ' + SANS; c.fillText('+ ' + (d.gifts.length - max) + ' more', x, y + 44 + max * rowH); }
    }
    if (!sq) {
      var y1 = leaders(70, 250, 540); teams(70, y1 + 60, 540);
      awardsWide(660, 250, 600, H - 52, 7);
      giftsCol(1320, 250, 540, 14, 44);
    } else {
      var ya = leaders(60, 230, 460); teams(560, 230, 460);
      awards(60, 500, 960, 2, 92, 6);
      giftsCol(60, 500 + 20 + 3 * 106 + 50, 960, 3, 34);
    }
    posterLayout.fmt = sq ? 'square' : 'wide'; posterLayout.W = W; posterLayout.H = H; if (sq) { posterLayout.awards = null; }
    if (img && opts.frame) { // optional family-photo frame
      var fw = sq ? 250 : 420, fh = sq ? 190 : 300, fx = sq ? W - fw - 50 : 70, fy = sq ? H - fh - 70 : H - fh - 80;
      c.save(); c.translate(fx + fw / 2, fy + fh / 2); c.rotate(-0.04); c.fillStyle = '#fff'; c.fillRect(-fw / 2 - 12, -fh / 2 - 12, fw + 24, fh + 52);
      var r = Math.max(fw / img.width, fh / img.height), iw = img.width * r, ih = img.height * r; c.beginPath(); c.rect(-fw / 2, -fh / 2, fw, fh); c.clip(); c.drawImage(img, -iw / 2, -ih / 2, iw, ih); c.restore();
    }
    c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '500 20px ' + SANS; c.textAlign = 'center'; c.fillText('Seated Holiday Heist · made on our family laptop', W / 2, H - 22);
  }
  function drawPoster() {
    var cv = document.getElementById('posterCanvas'); if (!cv) return Promise.resolve(false);
    var s = S(), ph = posterState.frame ? Media.photos()[0] : null;
    return new Promise(function (res) {
      if (!ph) { drawPosterOn(cv, s, posterState, null); res(true); return; }
      var im = new Image(), done = false; function fin(ok) { if (done) return; done = true; drawPosterOn(cv, s, posterState, ok ? im : null); res(true); }
      im.onload = function () { fin(true); }; im.onerror = function () { fin(false); }; setTimeout(function () { fin(false); }, 1500); im.src = ph.url;
    });
  }
  function posterSheetHTML() {
    return '<div class="rc-kicker">Recap poster</div><h2>Share the night</h2><p class="muted">A picture of the winners, awards and gifts you can text to the family.</p>' +
      '<div class="row poster-opts">' + segBtn('16:9 · TV / laptop', posterState.fmt === 'wide', 'data-ui="posterFmt" data-v="wide" id="posterFmtWide"') + segBtn('Square · phones', posterState.fmt === 'square', 'data-ui="posterFmt" data-v="square" id="posterFmtSquare"') +
      '<label class="chk"><input type="checkbox" id="posterFrame" data-ui="posterFrameToggle"' + (posterState.frame ? ' checked' : '') + (Media.photoCount() ? '' : ' disabled') + '> Family-photo frame' + (Media.photoCount() ? '' : ' <span class="muted">(add photos in ⚙ first)</span>') + '</label></div>' +
      '<canvas id="posterCanvas" class="poster-canvas" width="1920" height="1080" aria-label="Recap poster preview"></canvas>' +
      '<div class="row end"><button data-ui="sheetClose">Close</button><button data-ui="posterDownload" class="gold" id="posterDownload">Download PNG</button></div>';
  }
  function openPoster() { openSheet(posterSheetHTML(), 'poster-sheet'); drawPoster(); }

  /* v1.4.0 part 2: shuffle modes, price lanes, last-year memory, family questions + items */
  var USED_KEY = 'holiday_heist_used_history';
  function usedHistory() { try { var r = JSON.parse(localStorage.getItem(USED_KEY) || 'null'); return r && Array.isArray(r.trivia) ? r : null; } catch (e) { return null; } }
  function rememberUsed() { // when the night ends keep which catalog questions + items were shown, so next year's shuffle skips them
    try {
      var s = S(); if (s.phase !== 'recap' || E.isRehearsal(s)) return;
      var u = E.usedSummary(s, D); if (u.trivia.length + u.price.length < 2) return;
      var prev = usedHistory(), same = prev && prev.trivia.join() === u.trivia.join() && prev.price.join() === u.price.join();
      if (!same) localStorage.setItem(USED_KEY, JSON.stringify({ year: new Date().getFullYear(), savedAt: Date.now(), trivia: u.trivia, price: u.price }));
    } catch (e) {}
  }
  function applyPriorFromStorage(force) { // a brand-new game starts with last year's ids loaded (skipped by the default shuffle)
    try {
      var s = S(), h = usedHistory(); if (!h || E.isRehearsal(s)) return;
      if (!force && (s.prior.year || s.trivia.used.length || s.price.used.length)) return;
      if (s.prior.year === h.year && s.prior.trivia.length === h.trivia.length) return;
      store.dispatch('setPrior', h);
    } catch (e) {}
  }
  function mixHTML(s) {
    var m = s.settings.triviaMix === 'night' ? 'night' : 'family';
    return '<div class="rl-row" id="mixRow"><span class="rl-k">Trivia mix</span><span class="rl-seg">' + [['family', 'Family mix', 'Leans easy + Traditions / Pop Culture'], ['night', 'Trivia night', 'Harder, flatter mix of easy / medium / hard']].map(function (e) {
      return btn(e[1], 'setTriviaMix', [e[0]], 'seg-b' + (m === e[0] ? ' on' : ''), ' id="mix-' + e[0] + '" aria-pressed="' + (m === e[0]) + '" title="' + e[2] + '"'); }).join('') + '</span></div>';
  }
  function laneHTML(s) {
    var l = s.settings.priceLane || 'stocking', c = E.priceLaneCounts(s, D);
    return '<div class="rl-row" id="laneRow"><span class="rl-k">Price lane</span><span class="rl-seg">' + [['stocking', 'Stocking (under $100)', c.stocking], ['showcase', 'Showcase ($100+)', c.showcase], ['mixed', 'Mixed', null]].map(function (e) {
      return btn(e[1] + (e[2] ? ' · ' + e[2].left : ''), 'setPriceLane', [e[0]], 'seg-b' + (l === e[0] ? ' on' : ''), ' id="lane-' + e[0] + '" aria-pressed="' + (l === e[0]) + '" title="' + (e[0] === 'mixed' ? 'Everything together — a 98-cent toy can sit beside a $25,000 car' : 'Only ' + e[0] + ' items are dealt') + '"'); }).join('') + '</span></div>';
  }
  function lastYearHTML(s) {
    var n = s.prior.trivia.length + s.prior.price.length, skip = s.settings.skipLastYear !== false;
    if (!n) return '<div class="rl-row" id="lastYearRow"><span class="rl-k">Last year</span><span class="muted">Nothing saved yet — after the recap, this laptop remembers which questions and items were used so next year skips them.</span></div>';
    return '<div class="rl-row" id="lastYearRow"><span class="rl-k">Last year</span><span class="rl-seg">' + btn(skip ? 'Skipping ' + n + ' seen' : 'Repeats allowed', 'setSkipLastYear', [!skip], 'seg-b' + (skip ? ' on' : ''), ' id="dkSkipLast" aria-pressed="' + skip + '" title="Questions and items used at last year\'s party go to the back of the deck"') +
      uiBtn('Forget last year', 'forgetPriorUi', '', ' id="dkForgetPrior" title="Clear the remembered list so any question can come up again"') + '</span></div>';
  }
  function shuffleModesHTML(s) { return mixHTML(s) + laneHTML(s) + lastYearHTML(s); }
  function diffPill(q) { return q && q.difficulty ? '<span class="pill diff diff-' + q.difficulty + '">' + q.difficulty + '</span>' : ''; }
  function customQHTML(s) {
    var list = s.trivia.custom;
    return '<div class="custom-q custom-box" data-cq-box id="customQ"><div class="gear-h">Your family questions <span class="muted">(' + list.length + ')</span></div><p class="muted">Questions only your family can answer. They join the deck, always stay in the pool and are never skipped as "seen last year".</p>' +
      '<div class="grid2"><input data-f="q" placeholder="Question" aria-label="Family question"><input data-f="a" placeholder="Answer" aria-label="Answer"><input data-f="f" placeholder="Fun fact (optional)" aria-label="Fun fact"><input data-f="s" placeholder="Source (optional, e.g. Grandma)" aria-label="Source"></div><button data-ui="addCustom" class="gold" id="addCustomQ">Add question</button>' +
      (list.length ? '<ul class="custom-list" id="customQList">' + list.map(function (q) { return '<li>' + esc(q.q) + ' → <b>' + esc(q.a) + '</b></li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function customPriceHTML(s) {
    var list = s.price.custom || [];
    return '<div class="custom-q custom-box" data-cp-box id="customP"><div class="gear-h">Your family price items <span class="muted">(' + list.length + ')</span></div><p class="muted">Add an item with its real price — "Dad\'s first bike, 1974, $49.95". It joins the deck for Price Is Right.</p>' +
      '<div class="grid2"><input data-f="n" placeholder="Item name" aria-label="Item name"><input data-f="y" type="number" min="1900" max="2100" placeholder="Year (1974)" aria-label="Year"><input data-f="p" type="number" min="0" step="0.01" placeholder="Price in $ (49.95)" aria-label="Price in dollars"><input data-f="u" placeholder="Fun fact / clue (optional)" aria-label="Fun fact"></div><button data-ui="addCustomPrice" class="gold" id="addCustomP">Add item</button>' +
      (list.length ? '<ul class="custom-list" id="customPList">' + list.map(function (p) { return '<li>' + esc(p.name) + ' · ' + p.year + ' · $' + p.price.toFixed(2) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function questionToolsHTML(s) {
    return '<div class="sub-h">Questions &amp; items</div><div class="rl-grid question-tools" id="questionTools">' + shuffleModesHTML(s) + '</div>' + customQHTML(s) + customPriceHTML(s);
  }
  // v1.4.0 optional house rules (OFF by default) and Rehearsal mode controls
  function houseRulesHTML(s) {
    var ll = !!s.settings.lastLook, mr = !!s.settings.enforceMinRaise, G = E.gamesOf(s);
    if (!G.auction && !G.steal) return '';
    return '<div class="house-rules" id="houseRules"><div class="gear-h">House rules <span class="muted">· optional · off by default</span></div><div class="pop-list">' +
      (!G.steal ? '' : btn(ll ? 'Last Look: On' : 'Last Look: Off', 'setLastLook', [!ll], ll ? 'on' : '', ' id="dkLastLook" aria-pressed="' + ll + '" title="4–5 chip players who missed Last Call get one optional 4-chip steal after it"')) +
      (!G.auction ? '' : btn(mr ? 'Enforce min raise: On' : 'Enforce min raise: Off', 'setEnforceMinRaise', [!mr], mr ? 'on' : '', ' id="dkMinRaise" aria-pressed="' + mr + '" title="Reject auction bids below current bid + the raise step"')) +
      '</div><div class="gear-note">' + (G.steal ? '<b>Last Look</b> — gift holders on 4–5 chips who missed Last Call each get one optional ' + E.STEAL_COST + '-chip steal right after it (paid to the victim, no Counter-Shield). ' : '') + (G.auction ? '<b>Min raise</b> — an auction bid below current bid + the raise step is rejected with a message.' : '') + '</div></div>';
  }
  function questBtnHTML(s, gold, id) {
    if (E.isRehearsal(s)) return '';
    return E.isQuest(s) ? uiBtn('Exit Trivia Only', 'questExit', 'gold', ' id="' + (id || 'hostQuestExit') + '"')
      : uiBtn('🎲 Trivia Only · side quest', 'questStart', gold ? 'gold-o' : '', ' id="' + (id || 'hostQuest') + '" title="Stand-alone trivia — no teams, chips, wagers or winners. Your real game is saved untouched and comes back when you exit."');
  }
  function questStart() {
    try { store.startQuest(); ui.menu = false; tvui.pop = null; tvui.drawer = false; ui.rulesOpen = false; ui.wizard = false; showToast('Trivia Only — your real game is saved safely'); }
    catch (e) { showToast(e.heist ? e.message : 'Oops: ' + e.message, true); }
    render();
  }
  function questExit() {
    try { var r = store.exitQuest(); ui.menu = false; tvui.pop = null; showToast(r && r.restored ? 'Welcome back — your game is exactly as you left it' : 'Trivia Only closed'); }
    catch (e) { showToast(e.heist ? e.message : 'Oops: ' + e.message, true); }
    render();
  }
  function rehearsalBtnHTML(s, gold) {
    return E.isRehearsal(s) ? uiBtn('Exit Rehearsal', 'rehearsalExit', 'gold', ' id="dkRehExit"')
      : uiBtn('Rehearsal mode · 5-min dry run', 'rehearsalStart', gold ? 'gold-o' : '', ' id="dkRehearse" title="Practice on sample family data — your real roster, gifts and progress are saved untouched and come back when you exit"');
  }
  function rehearsalNote(s) { return E.isRehearsal(s) ? '' : '<p class="muted reh-note">Rehearsal runs a 5-minute practice on a sample family. Your real roster, gifts and progress are saved first and restored exactly when you press <b>Exit Rehearsal</b>.</p>'; }
  function rehearsalLeftText(s) {
    var ms = E.rehearsalLeftMs(s, Date.now()); if (!E.isRehearsal(s)) return '';
    if (ms <= 0) return 'time is up';
    var sec = Math.ceil(ms / 1000); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2) + ' left';
  }
  function rehearsalBadgeHTML(v, withExit) {
    var left = ''; if (v.rehearsal && v.rehearsal.endsAt != null) { var ms = Math.max(0, v.rehearsal.endsAt - Date.now()), sec = Math.ceil(ms / 1000); left = ms <= 0 ? 'time is up' : Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2) + ' left'; }
    return '<div class="rehearsal-badge" data-rehearsal role="status" aria-label="Rehearsal mode — practice data, not your real game"><b>REHEARSAL</b><span data-rehearsal-left>' + left + '</span>' + (withExit ? '<button type="button" data-ui="rehearsalExit" id="dkRehExit2">Exit Rehearsal</button>' : '') + '</div>';
  }
  function paceGearHTML(s) {
    var rolls = E.lcrRolls(s), step = s.settings.bidStep || 1;
    var g = '<div class="gear-sec" id="gearPace"><div class="gear-h">Pace &amp; display</div>';
    if (E.gameOn(s, 'dice')) g += '<div class="rl-row"><span class="rl-k">Dice rolls each</span><span class="rl-seg">' + [1, 2, 3].map(function (n) { return btn(n + (n === 1 ? ' · short' : n === 3 ? ' · full' : ''), 'setDiceRolls', [n], 'seg-b' + (rolls === n ? ' on' : ''), ' id="dkDice' + n + '"'); }).join('') + '</span></div>';
    if (E.gameOn(s, 'auction')) g += '<div class="rl-row"><span class="rl-k">Auction raise</span><span class="rl-seg">' + [1, 2, 5].map(function (n) { return btn('+' + n, 'setBidStep', [n], 'seg-b' + (step === n ? ' on' : ''), ' id="dkStep' + n + '"'); }).join('') + '</span></div>';
    g += '<div class="pop-list">' + btn(s.settings.largeType ? 'Large TV type On' : 'Large TV type Off', 'setLargeType', [!s.settings.largeType], s.settings.largeType ? 'on' : '', ' id="dkLargeType"') +
      btn(s.settings.timesUpChime !== false ? 'Time\'s-up chime On' : 'Time\'s-up chime Off', 'setTimesUpChime', [s.settings.timesUpChime === false], s.settings.timesUpChime !== false ? 'on' : '', ' id="dkChime"') +
      uiBtn('Re-count Chips', 'chipOpen', '', ' id="dkRecount" title="Check the real chips at the table any time — the table is the truth"') + '</div>';
    return g + '<div class="gear-note">Short dice: fewer rolls each for big groups (players with no chips in front always skip). The raise is the suggested bid step shown on the TV.</div>' + houseRulesHTML(s) + '</div>' + displayPrefsHTML(s);
  }
  function questGearHTML(s, mode) {
    var g = popHead('⚙ Trivia Only');
    g += '<div class="gear-sec"><div class="gear-h">Filters</div>' + questFiltersHTML(s, 'qg-') + '</div>';
    g += '<div class="gear-sec"><div class="gear-h">Display &amp; audio</div><div class="pop-list">' +
      btn(s.settings.muted ? 'Sound Off' : 'Sound On', 'setMuted', [!s.settings.muted], s.settings.muted ? '' : 'on', ' id="dkSound"') +
      btn(s.settings.snow ? 'Snow On' : 'Snow Off', 'setSnow', [!s.settings.snow], s.settings.snow ? 'on' : '', ' id="dkSnow"') +
      btn(s.settings.scenes !== false ? 'Scenes On' : 'Scenes Off', 'setScenes', [s.settings.scenes === false], s.settings.scenes !== false ? 'on' : '', ' id="dkScenes"') +
      uiBtn('Hide On-Screen Controls <kbd>H</kbd>', 'dockToggle', '', ' id="dkHide"') +
      (mode === 'tv' ? uiBtn('Switch to Host Console', 'tvHost', '', ' id="dkHost"') : uiBtn('Exit Presentation', 'present', '', ' id="dkExit"')) + '</div></div>';
    g += '<div class="gear-sec"><div class="gear-h">Leave</div><div class="pop-list">' + uiBtn('Exit Trivia Only — back to my game', 'questExit', 'gold', ' id="dkQuestExit3"') + '</div><div class="gear-note">Your roster, chips, gifts and progress were saved first and come back exactly as they were.</div></div>';
    return g + paceGearHTML(s) + autoTimerGearHTML(s) + musicGearHTML(s);
  }
  function gearHTML(s, mode) {
    if (E.isQuest(s)) return questGearHTML(s, mode);
    var g = popHead('⚙ Settings &amp; Controls');
    g += '<div class="gear-sec"><div class="gear-h">Game &amp; round settings</div>' + roundLengthsHTML(s, true);
    var G = E.gamesOf(s);
    if (G.trivia || G.price) g += '<div class="rl-row shuffle-row"><span class="rl-k">Shuffle</span><span class="rl-seg">' + (!G.trivia ? '' : btn('🔀 Shuffle Trivia', 'shuffleTrivia', null, '', ' id="dkShuffleTrivia" title="New random question order · back to Question 1"')) + (!G.price ? '' : btn('🔀 Shuffle Price Items', 'shufflePrice', null, '', ' id="dkShufflePrice" title="New random item order · back to Item 1"')) + '</span></div>';
    if (G.trivia) g += '<div class="rl-row"><span class="rl-k">Trivia era</span><span class="rl-seg">' + [['all', 'All'], ['classics', 'Classics'], ['movies', 'Movies'], ['modern', 'Modern']].map(function (e) { return btn(e[1], 'setEraFilter', [e[0]], 'seg-b' + ((s.trivia.eraFilter || 'all') === e[0] ? ' on' : ''), ' id="era-' + e[0] + '"'); }).join('') + '</span></div>';
    if (G.price) g += '<div class="rl-row"><span class="rl-k">Price decade</span><span class="rl-seg">' + [['all', 'All'], ['1950s', '50s'], ['1960s', '60s'], ['1970s', '70s'], ['1980s', '80s']].map(function (d) { return segBtn(d[1], (ui.priceDecade || 'all') === d[0], 'data-ui="tvDecade" data-v="' + d[0] + '" id="dec-' + d[0] + '"'); }).join('') + '</span></div>';
    g += (G.trivia || G.price ? shuffleModesHTML(s) : '') + '</div>';
    g += '<div class="gear-sec"><div class="gear-h">Rounds</div><div class="pop-list rounds-list">' + navList(s).map(function (p) { return btn(p[1], 'setPhase', [p[0]], p[0] === s.phase ? 'on' : '', ' id="gp-' + p[0] + '"'); }).join('') + '</div></div>';
    g += '<div class="gear-sec"><div class="gear-h">Setup</div><div class="pop-list">' + uiBtn('Players · Teams · Gifts…', 'tvDrawer', 'gold-o', ' id="dkSetup"') + uiBtn('＋ Family questions &amp; items…', 'openQuestions', '', ' id="dkQuestions"') + questBtnHTML(s, false, 'dkQuestGear') + hostQuickGear(s) + uiBtn('Rules Cards', 'tvRules') + rehearsalBtnHTML(s) + '</div></div>';
    g += '<div class="gear-sec"><div class="gear-h">Display, audio &amp; backup</div><div class="pop-list">' +
      btn(s.settings.muted ? 'Sound Off' : 'Sound On', 'setMuted', [!s.settings.muted], s.settings.muted ? '' : 'on', ' id="dkSound"') +
      btn(s.settings.snow ? 'Snow On' : 'Snow Off', 'setSnow', [!s.settings.snow], s.settings.snow ? 'on' : '', ' id="dkSnow"') +
      btn(s.settings.scenes !== false ? 'Scenes On' : 'Scenes Off', 'setScenes', [s.settings.scenes === false], s.settings.scenes !== false ? 'on' : '', ' id="dkScenes"') +
      uiBtn('Hide On-Screen Controls <kbd>H</kbd>', 'dockToggle', '', ' id="dkHide"') + uiBtn('Undo <kbd>Ctrl+Z</kbd>', 'undo', '', ' id="dkUndo"' + (store.canUndo() ? '' : ' disabled')) +
      uiBtn('Export Backup', 'export', '', ' id="dkExportGear"') + '<label class="filebtn" id="dkImport">Import Backup<input type="file" accept="application/json,.json" data-ui-change="import"></label>' +
      (mode === 'tv' ? uiBtn('Switch to Host Console', 'tvHost', '', ' id="dkHost"') : uiBtn('Exit Presentation', 'present', '', ' id="dkExit"')) + '</div></div>';
    g += paceGearHTML(s) + autoTimerGearHTML(s) + photoGearHTML(s) + musicGearHTML(s);
    // v1.1.4 Reset — 2-click confirm, both undoable
    var canRound = ['lcr', 'trivia', 'price', 'truths', 'auction', 'swap', 'lastcall'].indexOf(s.phase) >= 0, cf = tvui.confirm;
    g += '<div class="gear-sec gear-reset"><div class="gear-h">Reset</div><div class="pop-list">' +
      (cf === 'round' ? uiBtn('Confirm Reset Round?', 'resetRoundGo', 'danger', ' id="dkResetRoundGo"') + uiBtn('Cancel', 'resetCancel', 'subtle', ' id="dkResetCancel"')
        : uiBtn('Reset This Round', 'resetAsk', '', ' id="dkResetRound" data-kind="round"' + (canRound ? ' title="Put ' + esc((PHASE_META[s.phase] || {}).title || 'this round') + ' back to its start (Undo-able)"' : ' disabled title="Nothing to reset on this screen"'))) +
      (cf === 'game' ? uiBtn('Confirm Reset Game?', 'resetGameGo', 'danger', ' id="dkResetGameGo"') + uiBtn('Cancel', 'resetCancel', 'subtle', ' id="dkResetCancel"')
        : uiBtn('Reset Whole Game', 'resetAsk', '', ' id="dkResetGame" data-kind="game" title="Everyone back to 5 chips, back to the Lobby — roster, teams &amp; gifts stay (Undo-able)"')) +
      '</div><div class="gear-note">' + (cf === 'round' ? 'Puts this round back to its start — chips too. You can Undo it.' : cf === 'game' ? 'Everyone back to 5 chips and the Lobby. Players, teams &amp; gifts stay. You can Undo it.' : 'Both ask to confirm and can be undone.') + '</div></div>';
    return g;
  }
  // Pure display mode (H): only a faint ⚙ handle in the corner, outside the 16:9 stage
  function restoreHTML() { return ui.dockHidden ? '<button data-ui="dockToggle" class="gm-handle dock-toggle" id="dkToggle" title="Show on-screen controls (H)" aria-expanded="false">⚙ Controls</button>' + fsBtn('fs-handle', 'dkFullscreen') : ''; }

  function drawerHTML(s) {
    return '<div class="drawer-head"><b>Setup · Players, Teams &amp; Gifts</b><button data-ui="tvDrawer" id="dkDrawerClose" class="drawer-x" aria-label="Close setup" title="Close (Esc)">Close ✕</button></div><div class="drawer-body panel">' + PANELS.lobby(s) + '</div>';
  }
  function tvStep(dir) {
    var s = S(), p = s.phase;
    if (p === 'trivia') return dir < 0 ? act('triviaPrev') : act('triviaForward');
    if (p === 'price') return dir < 0 ? act('pricePrev') : act('priceForward', ui.priceDecade && ui.priceDecade !== 'all' ? ui.priceDecade : undefined);
    if (p === 'truths') return act('truthsStep', dir);
    if (p === 'auction') return act('auctionStep', dir);
    if (p === 'swap' || p === 'lastcall') return act('turnStep', dir);
    if (p === 'lcr') { if (s.lcr.done && dir > 0) return; return act(dir < 0 ? 'lcrRollBack' : 'lcrRollStep'); }
  }
  function showQuestion() { if (act('triviaShowQuestion') && !S().timer.running) act('timerSet', 45, 'Confer & Write'); }
  function tvPrimary() {
    var s = S();
    if (s.phase === 'trivia') {
      if (!s.trivia.currentId) return act('triviaForward');
      var st = E.triviaStage(s);
      if (st === 'wager') return showQuestion();
      if (st === 'question') return act('triviaReveal');
      if (E.roundInfo(s, 'trivia').complete) return act('setPhase', 'price');
      return act('triviaForward');
    }
    if (s.phase === 'price') {
      if (E.roundInfo(s, 'price').complete) return act('setPhase', 'truths');
      if (!s.price.currentId || s.price.revealed) return tvStep(1);
      return act('priceReveal');
    }
    if (s.phase === 'lcr') {
      if (s.lcr.done) return s.lcr.chipPrompt ? undefined : act('chipPrompt', true);
      return act('lcrRollStep');
    }
  }
  // Keyboard on the TV (and in Presentation Mode). Ignored while typing in a field.
  function tvKey(ev) {
    var tg = ev.target || {}, tag = tg.tagName || '';
    if (ev.key === 'Escape' && chipPromptOpen(S())) { ev.preventDefault(); act('chipPrompt', false); return true; }
    if (ev.key === 'Enter' && tg.hasAttribute && tg.hasAttribute('data-chip')) { ev.preventDefault(); var ins = Array.prototype.slice.call(document.querySelectorAll('[data-chip]')), nx = ins[ins.indexOf(tg) + 1]; if (nx) { nx.focus(); nx.select(); } return true; }
    if (tg.id === 'tvTime' && ev.key === 'Enter') { ev.preventDefault(); UI.tvTimeSet(); return true; }
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    var k = ev.key;
    if (k === ' ' || k === 'Spacebar' || k === 'PageDown' || k === 'ArrowRight') { ev.preventDefault(); Music.unlock(); act('scriptNext'); return true; }
    if (k === 'PageUp' || k === 'ArrowLeft') { ev.preventDefault(); UI.scriptBack(); return true; }
    if (k === 'Enter') { ev.preventDefault(); Music.unlock(); act('scriptNext'); return true; }
    if (k === 'h' || k === 'H') { ev.preventDefault(); UI.dockToggle(); return true; }
    if ((k === 'r' || k === 'R') && IS_TV) { ev.preventDefault(); UI.tvRules(); return true; }
    if (k === 'Escape' && timesUpNow()) { act('timerDismiss'); return true; }
    if (k === 'Escape' && (tvui.pop || tvui.drawer)) { tvui.pop = null; tvui.drawer = false; render(); return true; }
    if (k === 'Escape' && (IS_TV || !ui.rulesOpen) && S().tv.overlay) { act('setOverlay', null); return true; }
    return false;
  }
  function timesUpNow() { var s = S(); return !!(s && s.timer && E.timerState(s.timer, Date.now()).timesUp); }
  var TV_UI = {
    chipOpen: function () { if (E.isQuest(S())) return; tvui.pop = null; act('chipPrompt', true); },
    chipClose: function () { act('chipPrompt', false); },
    chipStep: function (el) {
      var pid = el.getAttribute('data-pid'), p = E.player(S(), pid); if (!p) return;
      ui.chipDraft = ui.chipDraft || {};
      var cur = parseInt(chipVal(p), 10); if (isNaN(cur)) cur = p.chips;
      ui.chipDraft[pid] = Math.max(0, cur + parseInt(el.getAttribute('data-d'), 10)); render();
    },
    chipAward: function () { var sel = document.getElementById('chipPotWinner'), pid = sel && sel.value; if (!pid) return showToast('Pick who wins the Center Pot', true); if (ui.chipDraft) delete ui.chipDraft[pid]; act('lcrAwardPot', pid); },
    chipSave: function (el) {
      var s = S(), counts = {}, bad = null;
      s.players.forEach(function (p) { var raw = String(chipVal(p)).trim(), n = parseInt(raw, 10); if (raw === '' || isNaN(n) || n < 0 || !/^\d+$/.test(raw)) bad = bad || p.name; counts[p.id] = n; });
      if (bad) return showToast('Type a whole number of chips for ' + bad, true);
      var go = el.getAttribute('data-go') === '1';
      if (act('saveChipTotals', counts, go) !== undefined) { ui.chipDraft = {}; showToast(go ? 'Chip totals saved — ' + (E.gameOn(S(), 'trivia') ? 'on to Trivia!' : 'next round!') : 'Chip totals saved'); }
    },
    resetAsk: function (el) { tvui.confirm = el.getAttribute('data-kind'); render(); },
    resetCancel: function () { tvui.confirm = null; render(); },
    resetRoundGo: function () { tvui.confirm = null; var r = act('resetRound'); if (r) { tvui.pop = null; showToast('Round reset — Undo (Ctrl+Z / ⚙ Undo) brings it back'); } render(); },
    resetGameGo: function () { tvui.confirm = null; if (act('resetGame') !== undefined) { tvui.pop = null; ui.chipDraft = {}; if (setupAfterReset('New game — everyone has 5 chips. Undo brings the night back')) return; } render(); },
    timesUpDismiss: function () { act('timerDismiss'); paintTimer(document, S().timer); },
    dockToggle: function () { ui.dockHidden = !ui.dockHidden; ui.gmCollapsed = ui.dockHidden; tvui.pop = null; render(); },
    tvCloseOverlay: function () { tvui.pop = null; if (ui.rulesOpen) ui.rulesOpen = false; act('setOverlay', null); },
    noop: function () {},
    tvTimerToggle: function () { act(S().timer.running ? 'timerPause' : 'timerStart'); },
    tvPop: function (el) { var p = el.getAttribute('data-pop'); tvui.pop = !p || tvui.pop === p ? null : p; tvui.popPhase = S().phase; render(); },
    tvDrawer: function () { tvui.drawer = !tvui.drawer; if (tvui.drawer) tvui.pop = null; render(); },
    tvHost: function () { location.href = location.pathname + (params.has('nosw') ? '?nosw=1' : ''); },
    tvMode: function () { location.href = location.pathname + '?view=tv' + (params.has('nosw') ? '&nosw=1' : ''); },
    tvTimeSet: function () {
      var el = document.getElementById('tvTime'), secs = parseTime(el && el.value);
      if (!secs || secs > 3600) { showToast('Type seconds (45) or minutes:seconds (1:30), up to 60:00', true); return; }
      if (el) el.value = '';
      act('timerSet', secs, S().timer.label && !/^Custom/.test(S().timer.label) ? S().timer.label : 'Timer');
    },
    tvPreset: function (el) { act('timerSet', Number(el.getAttribute('data-secs')), S().timer.label || 'Timer'); },
    tvStep: function (el) { tvStep(Number(el.getAttribute('data-dir'))); },
    tvPrimary: function () { tvPrimary(); },
    showQuestion: function () { showQuestion(); },
    tvDecade: function (el) { ui.priceDecade = el.getAttribute('data-v'); render(); },
    tvRevealLie: function (el) { if (act('truthsSetLie', Number(el.getAttribute('data-i')))) act('truthsReveal'); },
    tvPrompt: function () { var p = D.TRUTH_PROMPTS[Math.floor(Math.random() * D.TRUTH_PROMPTS.length)]; act('truthsPrompt', p, true); },
    tvSell: function () { var c = document.getElementById('tvContents'); act('auctionSell', { contents: c ? c.value : '', override: ui.override }); },
    tvLeftover: function () {
      var s = S(), broke = s.players.filter(function (p) { return p.chips === 0 && !E.giftOf(s, p.id); });
      if (!broke.length) { showToast('Free leftovers are for 0-chip players without a gift', true); return; }
      act('autoAssignLeftovers');
    },
    tvAward: function (el) { if (act('lcrAwardPot', el.getAttribute('data-pid'))) { tvui.pop = null; render(); } },
    scriptBack: function () { if (E.isQuest(S())) { var QS = S().quest; if (QS.stage === 'answer') act('questHideAnswer'); else if (QS.idx > 0 && QS.stage !== 'ready') act('questPrev'); else showToast('This is the first question'); return; } if (S().tv && S().tv.overlay === 'transition') { act('scriptNext'); return; } if (store.undo()) showToast('Undone'); else showToast('Nothing to undo'); },
    skipBonus: function () { act('skipBonusPrompt'); act('startTransition', 'price'); },
    musicToggle: function () {
      Music.unlock();
      var on = !(S().settings.music && S().settings.music.on === false);
      act('setMusicSettings', { on: !on });
      if (!on) Music.start(); else Music.stop(0.6);
    },
    musicUnlock: function () { Music.unlock(); Music.start(); Music.paint(); },
    musicNext: function () { Music.unlock(); Music.next(); },
    padTeam: function (el) { ui.padTeam = el.getAttribute('data-id'); render(); },
    padKey: function (el) { padType(el.getAttribute('data-k')); },
    photoClear: function () { Media.clearPhotos().then(function () { ui.photoSkip = 0; render(); showToast('Photos cleared'); }); },
    musicClear: function () { Media.clearTracks().then(function () { ui.musicSkip = 0; render(); showToast('Music files cleared'); }); },
    sheetClose: function () { closeSheet(); },
    fullscreen: function () { toggleFullscreen(); },
    logFilter: function (el) { ui.logFilter = el.getAttribute('data-v') || 'all'; render(); },
    spareOpen: function () { openSheet(spareSheetHTML(), 'spare-sheet'); },
    spareNow: function () { var ok = writeSpare('manual', true); showToast(ok ? 'Spare saved' : 'Could not save the spare', !ok); if (document.getElementById('sheetBack')) openSheet(spareSheetHTML(), 'spare-sheet'); },
    spareDownload: function () {
      var r = spareInfo(); if (!r) { writeSpare('manual', true); r = spareInfo(); } if (!r) { showToast('No spare to download', true); return; }
      var blob = new Blob([r.json], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'holiday-heist-spare-' + new Date(r.at).toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); showToast('Spare file downloaded');
    },
    spareRestore: function (el) {
      var r = spareInfo(); if (!r) return;
      if (!el.getAttribute('data-sure')) { el.setAttribute('data-sure', '1'); el.textContent = 'Really restore? This replaces the current game'; return; }
      try { store.importJSON(r.json); closeSheet(); showToast('Spare restored — scores, gifts and questions only; photos and music are unchanged'); } catch (e) { showToast(e.message, true); }
    },
    joinOpen: function () { openSheet(joinSheetHTML(S()), 'join-sheet'); },
    joinSubmit: function () {
      var mode = (document.querySelector('#sheetBack [data-f="mode"]:checked') || {}).value || 'sit';
      var r = act('joinMidGame', { name: sheetVal('name'), gen: sheetVal('gen'), chips: sheetVal('chips'), teamId: sheetVal('team') || null, mode: mode, front: sheetVal('front') || null, giftId: sheetVal('gift') || null });
      if (r) { closeSheet(); showToast('Welcome! They are in the game'); }
    },
    sitOutUi: function () { if (act('sitOutTurn')) showToast('Sat out this turn — gift, seat and chips are safe'); },
    removePlayerUi: function (el) {
      var id = el.getAttribute('data-id'), s = S(), info; try { info = E.removeInfo(s, id); } catch (e) { return; }
      if (info.started && info.giftNum) openSheet(removeSheetHTML(info), 'remove-sheet'); else act('removePlayer', id);
    },
    removeConfirm: function (el) { var id = el.getAttribute('data-id'); if (act('removePlayer', id, { confirmed: true })) { closeSheet(); showToast('Removed — the gift is back under the tree'); } },
    posterOpen: function () { openPoster(); },
    posterFmt: function (el) { posterState.fmt = el.getAttribute('data-v') === 'square' ? 'square' : 'wide'; var d = document.getElementById('sheetBack'); if (d) { openSheet(posterSheetHTML(), 'poster-sheet'); drawPoster(); } },
    posterFrameToggle: function (el) { posterState.frame = !!el.checked; drawPoster(); },
    posterDownload: function () {
      drawPoster().then(function () {
        var cv = document.getElementById('posterCanvas'); if (!cv) return;
        cv.toBlob(function (b) { if (!b) { showToast('Could not make the poster', true); return; } var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'holiday-heist-recap-' + new Date().getFullYear() + (posterState.fmt === 'square' ? '-square' : '') + '.png'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); showToast('Poster saved to Downloads'); }, 'image/png');
      });
    },
    wizardOpen: function () { ui.wizard = 1; render(); },
    wizardClose: function () { ui.wizard = 0; render(); },
    wizardStep: function (el) { ui.wizard = Math.max(1, Math.min(6, Number(el.getAttribute('data-step') || 1))); render(); },
    wizardPrint: function () { window.print(); },
    photoDrop: function () {},

    tvRules: function () { var s = S(); if (E.isQuest(s)) return; tvui.pop = null; tvui.drawer = false; if (s.tv.overlay === 'rules') act('setOverlay', null); else act('showRules', E.ruleCardFor(s)); },
    tvNewGame: function () { if (window.confirm('Start a brand-new game? (You can Undo once.)')) { store.reset(); setupAfterReset('New game'); } }
  };

  /* ---------- host rendering ---------- */
  // v1.0.1 (QA M2): never rebuild the host DOM while a pointer is down (that swallowed the click on the
  // button being pressed), and keep the focused field, its in-progress text and caret across re-renders.
  function focusKey(el) {
    if (!el || el === document.body || !el.getAttribute) return null;
    var keys = ['data-live', 'data-change', 'data-search', 'data-ui-change'];
    for (var i = 0; i < keys.length; i++) if (el.hasAttribute(keys[i])) return '[' + keys[i] + '="' + el.getAttribute(keys[i]) + '"]' + (el.hasAttribute('data-id') ? '[data-id="' + el.getAttribute('data-id') + '"]' : '');
    return el.id && /INPUT|TEXTAREA|SELECT/.test(el.tagName) ? '#' + el.id : null;
  }
  function refreshPreview() {
    if (ui.present) { var ps = document.getElementById('presentStage'); if (ps) { var pv = store.publicView(); ps.innerHTML = renderTV(pv, ctlFor(S(), 'present'), true); fitTV(ps); afterStagePaint(ps, pv); } }
    else { var pv = document.getElementById('tvPreview'); if (pv) { pv.innerHTML = renderTV(store.publicView()); fitTV(pv); } }
    paintTimer(document, S().timer);
  }
  // v1.3.4: the sticky timer dock sits exactly under the sticky host header, whatever height the header wraps to
  function setHeadH() { var hh = document.querySelector('.host-head'); document.documentElement.style.setProperty('--head-h', (hh && getComputedStyle(hh).position === 'sticky' ? hh.offsetHeight : 0) + 'px'); }
  window.addEventListener('resize', function () { setHeadH(); });
  function render() {
    // v1.1.1: a render can blur a focused field whose focusout flushes a live edit → re-entrant render; queue it instead
    if (ui.rendering) { ui.pendingRender = true; setTimeout(function () { if (ui.pendingRender) render(); }, 0); return; }
    ui.rendering = true;
    try { renderNow(); } finally { ui.rendering = false; }
  }
  function renderNow() {
    if (ui.pointerDown && Date.now() - (ui.pointerAt || 0) < 3000) { ui.pendingRender = true; setTimeout(function () { if (ui.pendingRender) render(); }, 3050); return; }
    ui.pointerDown = false;
    ui.pendingRender = false;
    if (IS_TV) return tvRenderNow();
    var s = S();
    var keepScroll = window.scrollY;
    var fEl = document.activeElement, fKey = focusKey(fEl), fVal = null, fSel = null;
    if (fKey && /INPUT|TEXTAREA/.test(fEl.tagName) && !/checkbox|radio|file|color/.test(fEl.type)) { fVal = fEl.value; try { fSel = [fEl.selectionStart, fEl.selectionEnd]; } catch (e) { fSel = null; } }
    var h = '';
    h += hostHeader(s) + pieBarHTML(s);
    if (ui.present) h += presentHTML(s);
    else {
      if (!E.isQuest(s)) h += '<nav class="phase-nav" role="tablist">' + navList(s).map(function (p) { return '<button role="tab" class="' + (s.phase === p[0] ? 'on' : '') + '" data-act="setPhase" data-args=\'' + JSON.stringify([p[0]]) + '\'>' + p[1] + '</button>'; }).join('') + '</nav>';
      h += '<div class="host-grid"><div class="host-main">' + hostCoachHTML(s) + (E.timerVisible(s) ? timerDock(s) : '') + '<section class="panel phase-panel">' + (PANELS[s.phase] || PANELS.welcome)(s) + '</section>' + (s.phase === 'welcome' || s.phase === 'lobby' || E.isQuest(s) ? '' : '<details class="panel games-fold" id="gamesFold"' + (ui.gamesOpen ? ' open' : '') + '><summary data-ui="gamesFold">Game setup · choose games</summary>' + gamePickerHTML(s, 'hostGames') + '</details>') + '</div>';
      h += '<aside class="host-side">' + previewHTML(s) + (E.isQuest(s) ? '' : ledgerHTML(s) + logHTML(s)) + '</aside></div>';
    }
    if (ui.rulesOpen) h += rulesModal(s);
    if (ui.wizard) h += wizardHTML(s);
    if (!ui.present && chipPromptOpen(s)) h += chipPromptHTML(store.publicView(), 'host');
    h += '<div id="hostToast" class="host-toast"></div>';
    $app.innerHTML = h;
    setHeadH();
    mountCheatSheet(s);
    document.body.classList.toggle('dock-hidden', !!(ui.present && ui.dockHidden));
    setDockH(null);
    refreshPreview();
    if (fKey) {
      var nEl = null; try { nEl = $app.querySelector(fKey); } catch (e) { nEl = null; }
      if (nEl) {
        if (fVal != null && nEl.value !== fVal) nEl.value = fVal;
        nEl.focus({ preventScroll: true });
        if (fSel && fSel[0] != null) try { nEl.setSelectionRange(fSel[0], fSel[1]); } catch (e) {}
      }
    }
    window.scrollTo(0, keepScroll);
  }
  // v1.1.1 Round lengths (host Lobby + TV Setup drawer): presets, a direct number box, and No limit
  function roundLengthsHTML(s) {
    function rowFor(kind, label, presets, unit) {
      var cur = E.roundLimit(s, kind), act = kind === 'price' ? 'setPriceTotal' : 'setTriviaTotal', id = kind === 'price' ? 'priceTotal' : 'triviaTotal';
      var h = '<div class="rl-row" id="rl-' + kind + '"><span class="rl-k">' + label + '</span><span class="rl-seg" role="group" aria-label="' + label + '">';
      presets.forEach(function (n) { h += btn(n === 300 ? 'All (300)' : String(n), act, [n], 'seg-b' + (cur === n ? ' on' : ''), ' data-rl="' + n + '" aria-pressed="' + (cur === n) + '"'); });
      h += btn('No limit', act, [0], 'seg-b' + (cur === 0 ? ' on' : ''), ' data-rl="0" aria-pressed="' + (cur === 0) + '"') + '</span>';
      h += '<label class="rl-num">or type <input type="number" min="1" max="300" step="1" inputmode="numeric" id="' + id + 'Input" class="num" value="' + (cur || '') + '" placeholder="∞" data-change="' + act + '" aria-label="' + label + ' (1–300)"> ' + unit + '</label></div>';
      return h;
    }
    return '<div class="round-lengths" id="roundLengths"><div class="sub-h">Round lengths <span class="muted">· how many play in each round (1–300) · default 6 + 6 keeps stacks balanced</span></div>' + gamePickerHTML(s, 'drawerGames') +
      (E.gameOn(s, 'trivia') ? rowFor('trivia', 'Trivia questions', [5, 6, 10, 15, 20, 300], 'questions') : '') + (E.gameOn(s, 'price') ? rowFor('price', 'Price Is Right items', [5, 6, 8, 10, 15, 300], 'items') : '') + '</div>';
  }
  function btn(label, actName, a, cls, extra) {
    return '<button class="' + (cls || '') + '" data-act="' + actName + '"' + (a ? ' data-args="' + args(a) + '"' : '') + (extra || '') + '>' + label + '</button>';
  }
  function hostHeader(s) {
    return '<header class="host-head"><div class="hh-brand"><span class="mini-ico">' + ICON.ornament + '</span><div><b>The Peoples Seated Holiday Heist</b><small>Game Master Controls</small></div></div>' +
      (E.isQuest(s) ? '<div class="rehearsal-badge host quest-badge" data-quest-badge role="status"><b>TRIVIA ONLY</b><span>side quest · no chips or winners</span><button type="button" data-ui="questExit" id="hostQuestExitHead">Exit Trivia Only</button></div>' : '') +
      (E.isRehearsal(s) ? '<div class="rehearsal-badge host" data-rehearsal role="status"><b>REHEARSAL</b><span data-rehearsal-left>' + rehearsalLeftText(s) + '</span><button type="button" data-ui="rehearsalExit" id="hostRehExit">Exit Rehearsal</button></div>' : '') +
      '<div class="hh-util" role="group" aria-label="Display and sound">' + spareChipHTML(s) + fsBtn('', 'hostFullscreen') +
      '<button data-act="setMuted" data-args="' + args([!s.settings.muted]) + '" title="Sound effects" aria-pressed="' + !s.settings.muted + '"><span>' + (s.settings.muted ? 'Sound Off' : 'Sound On') + '</span></button>' +
      '<button data-act="setSnow" data-args="' + args([!s.settings.snow]) + '" title="Falling snow on TV"><span>' + (s.settings.snow ? 'Snow On' : 'Snow Off') + '</span></button>' +
      '<button data-act="setScenes" data-args="' + args([s.settings.scenes === false]) + '" id="scenesBtn" title="Festive backdrop scenes on TV"><span>' + (s.settings.scenes !== false ? 'Scenes On' : 'Scenes Off') + '</span></button>' +
      '<button data-ui="openClicker" id="clickerBtn" title="A Next / Back clicker for another tab on THIS computer — it will not work from a different phone"><span>Clicker (this computer)</span></button>' +
      '<div class="menu-wrap"><button data-ui="menu" aria-expanded="' + ui.menu + '"><span>Backup ▾</span></button>' + (ui.menu ? '<div class="menu">' + (E.isQuest(s) || E.isRehearsal(s) ? '' : '<button data-ui="questStart" id="menuQuest">Trivia Only (side quest)…</button>') + '<button data-ui="spareOpen" id="menuSpare">Spare backup…</button><button data-ui="openQuestions" id="menuQuestions">Family questions &amp; items…</button><button data-act="setHighContrast" data-args="' + args([!s.settings.highContrast]) + '" id="menuContrast">High contrast ' + (s.settings.highContrast ? 'On' : 'Off') + '</button><button data-act="setHostBig" data-args="' + args([!s.settings.hostBig]) + '" id="menuHostBig">Larger host text ' + (s.settings.hostBig ? 'On' : 'Off') + '</button><button data-ui="export">Export JSON backup</button><label class="filebtn">Import JSON backup<input type="file" accept="application/json,.json" data-ui-change="import"></label><button data-ui="reset" class="danger">Reset Game…</button></div>' : '') + '</div>' + '</div>' +
      '<div class="hh-tools"><div class="hh-grp hh-launch" role="group" aria-label="Open the game">' +
      '<button class="gold" data-ui="launchTV" title="Open the TV display window">' + ICON.tv + '<span>Launch TV Display</span></button>' +
      '<button data-ui="tvMode" id="tvModeBtn" title="Run everything from one TV screen (controls on the TV)"><span>TV Mode (Single Screen)</span></button>' +
      '<button data-ui="present" class="' + (ui.present ? 'on' : '') + '" title="Single-screen presentation mode (P)"><span>' + (ui.present ? 'Exit Presentation' : 'Presentation Mode') + '</span></button>' +
      '</div>' + (E.isQuest(s) ? '' : '<div class="hh-grp hh-game" role="group" aria-label="Game aids">' +
      '<button data-ui="rules" title="Rules Cards (R)" id="rulesBtn">' + ICON.book + '<span>Rules Cards</span><kbd>R</kbd></button>' +
      hostQuickHTML(s) +
      '<button data-ui="undo" ' + (store.canUndo() ? '' : 'disabled') + ' title="Undo (Ctrl+Z)"><span>Undo</span></button>' +
      '<button data-ui="chipOpen" id="hostChipsBtn" title="Count the real chips at the table and fix the totals — works in every round (C)"><span>Chip Totals…</span></button>' +
      '</div>') + '</div></header>';
  }

  function hostCoachHTML(s) {
    var c = E.hostCoach(s, D);
    return '<section class="panel host-coach" id="hostCoach" data-host-coach><div class="hc-k">Say this <small>· host only</small></div><p class="hc-say">“' + esc(c.say) + '”</p>' +
      '<div class="hc-next">Then press <b>Next</b> (Space on the TV): <span class="hc-lab" id="hcNext">' + esc(c.next) + '</span></div><div class="hc-undo">' + esc(c.undo) + '</div></section>';
  }
  function timerDock(s) {
    var pre = PRESETS[s.phase] || PRESETS.welcome;
    return '<section class="panel timer-dock"><div class="td-read" data-timer><div class="t-num" data-tnum>0:00</div><div class="t-label" data-tlabel></div><svg viewBox="0 0 120 120" class="ring" aria-hidden="true"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg></div>' +
      '<div class="td-ctrl"><div class="td-up" data-timesup hidden role="alert"><b>TIME\'S UP!</b><button class="tu-x" id="tuCloseHost" data-ui="timesUpDismiss" aria-label="Dismiss time\'s up" title="Dismiss (Esc)">✕</button></div><div class="row">' +
      (s.timer.running ? btn('Pause', 'timerPause', null, 'big', ' id="tPause"') : btn('Start', 'timerStart', null, 'big go', ' id="tStart"')) +
      btn('Reset', 'timerReset', null, '', ' id="tReset"') + btn('+15s', 'timerAdd', [15], '', ' id="tPlus"') + btn('−10s', 'timerAdd', [-10], '', ' id="tMinus"') +
      '<span class="custom"><input type="number" min="1" max="3600" id="tCustom" placeholder="sec" aria-label="Custom seconds"><button data-ui="customTimer">Set</button></span></div>' +
      '<div class="row presets">' + pre.map(function (p) { return btn(p[0] + 's · ' + esc(p[1]), 'timerSet', [p[0], p[1]], 'preset'); }).join('') + '</div></div></section>';
  }
  function previewHTML(s) {
    return '<section class="panel preview"><div class="pv-head"><b>TV Preview</b><span>exactly what the room sees</span></div><div class="pv-frame" id="tvPreview"></div>' +
      (s.quest && s.quest.on ? '' : '<div class="row tv-ovl">' + btn('Rules Card on TV', 'showRules', [E.ruleCardFor(s)], s.tv.overlay === 'rules' ? 'on' : '') + btn('Leaderboard on TV', 'setOverlay', [s.tv.overlay === 'leaderboard' ? null : 'leaderboard'], s.tv.overlay === 'leaderboard' ? 'on' : '') + (s.tv.overlay ? btn('Clear TV overlay', 'setOverlay', [null]) : '') + '</div>') + '</section>';
  }
  function ledgerHTML(s) {
    var h = '<section class="panel ledger-panel"><div class="pv-head"><b>Chip Ledger</b><span>Bank: ' + s.bank + ' · match physical stacks</span></div>' +
      '<div class="row ledger-recount"><button data-ui="chipOpen" id="ledgerRecount" title="Count the real chips at the table — the table is the truth">' + (s.phase === 'lcr' ? 'Update Chip Totals…' : 'Re-count Chips…') + '</button></div>';
    if (!s.players.length) return h + '<p class="muted">Add players in the Lobby.</p></section>';
    h += '<div class="ledger-list">';
    s.players.forEach(function (p, i) {
      var g = E.giftOf(s, p.id), t = E.team(s, p.teamId);
      h += '<div class="lr' + (g && s.phase === 'auction' ? ' won' : '') + '"><span class="seatn">' + (i + 1) + '</span><span class="lr-name">' + (t ? '' + tdot(t) + '' : '') + esc(p.name) + (g ? ' <small class="lr-gift">🎁#' + g.num + (g.frozen && E.gameOn(s, 'steal') ? ' ❄' : '') + '</small>' : '') + '</span>' +
        btn('−5', 'adjustChips', [p.id, -5], 'xs') + btn('−1', 'adjustChips', [p.id, -1], 'xs') + '<b class="lr-chips" data-chips="' + p.id + '">' + p.chips + '</b>' + btn('+1', 'adjustChips', [p.id, 1], 'xs') + btn('+5', 'adjustChips', [p.id, 5], 'xs') + '</div>';
    });
    h += '</div><label class="chk"><input type="checkbox" data-change="setLedgerOnTv" ' + (s.settings.showLedgerOnTv ? 'checked' : '') + '> Show chip ledger on TV footer</label>';
    return h + '</section>';
  }
  function rulesModal(s) {
    var key = E.ruleCardOn(s, ui.rulesCard) ? ui.rulesCard : 'overview';
    return '<div class="modal-back" data-ui="closeRules"></div><div class="modal rules-modal" role="dialog" aria-modal="true" aria-label="Rules Cards"><button class="modal-x" data-ui="closeRules" id="rulesX" aria-label="Close rules" title="Close (Esc)">✕</button><div class="rm-tabs">' +
      ruleTabs().map(function (t) { return '<button data-ui="rulesCard" data-card="' + t[0] + '" class="' + (key === t[0] ? 'on' : '') + '">' + esc(t[1]) + '</button>'; }).join('') + '</div>' +
      rulesCardHTML(key, false) +
      '<div class="rm-foot"><span class="muted">' + (s.tv.overlay === 'rules' && s.tv.ruleCard === key ? 'Showing on the TV now.' : 'Not on TV.') + ' Round &amp; timer keep running.</span>' +
      (s.tv.overlay === 'rules' && s.tv.ruleCard === key ? btn('Hide from TV', 'setOverlay', [null]) : btn('Show on TV', 'showRules', [key], 'gold')) +
      '<button data-ui="closeRules" id="closeRules">Close (Esc)</button></div></div>';
  }
  function presentHTML(s) {
    // v1.1.0: Presentation Mode uses the same single-screen control dock as ?view=tv
    return '<div class="present-stage" id="presentStage"></div><div class="tv-dock present-dock gm-bar collapsed" id="presentDock">' + restoreHTML() + '</div>' +
      (tvui.drawer ? '<aside class="tv-drawer" id="tvDrawer">' + drawerHTML(s) + '</aside>' : '');
  }


  /* ---------- phase panels (host) ---------- */
  function playerOptions(s, sel, filter, placeholder) {
    var h = '<option value="">' + esc(placeholder || '— choose —') + '</option>';
    s.players.forEach(function (p) { if (!filter || filter(p)) h += '<option value="' + p.id + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.name) + ' (' + p.chips + ')</option>'; });
    return h;
  }
  function wagerRow(s, t, key) {
    var w = s.l2.wagers[t.id] || 1, r = E.teamResult(s, t.id, key);
    var h = '<div class="wr" style="--tc:' + esc(t.color) + '"><span class="wr-name">' + tdot(t) + '' + esc(t.name) + ' <small>' + E.teamChips(s, t.id) + ' chips</small>' + (E.houseWager(s, t.id) ? ' <em class="house" title="0 chips — a free 1-chip house wager">House 1</em>' : '') + '</span><span class="seg">';
    for (var i = 1; i <= 5; i++) h += btn(String(i), 'setWager', [t.id, i], i === w ? 'on' : '', r ? ' disabled' : '');
    h += '</span>';
    if (r) h += '<span class="wr-res ' + (r.win ? 'win' : 'lose') + '">' + (r.house && !r.win ? 'MISS · free house chip' : (r.win ? 'WIN +' : 'MISS −') + r.wager) + '</span>';
    else h += btn('✓ Correct', 'resolveTeam', [t.id, true, key], 'win') + btn('✗ Wrong', 'resolveTeam', [t.id, false, key], 'lose');
    return h + '</div>';
  }
  function wagerBlock(s, key, title) {
    if (!s.teams.length) return '<p class="warn">No teams yet — set them up in the Lobby (Auto-pair).</p>';
    return '<div class="wagers"><div class="sub-h">' + (title || 'Team wagers (1–5 chips)') + '<span class="muted"> · payout: ' + (s.settings.payoutMode === 'each' ? 'each member ±wager' : 'team total ±wager, split across members') + '</span></div>' + s.teams.map(function (t) { return wagerRow(s, t, key); }).join('') + '</div>';
  }
  // ---- big-deck pickers: grouped <select> + live search box (search text survives re-renders) ----
  function groupsOf(list, keyFn) { var order = [], map = {}; list.forEach(function (x) { var k = keyFn(x); if (!map[k]) { map[k] = []; order.push(k); } map[k].push(x); }); return order.map(function (k) { return { label: k, items: map[k] }; }); }
  function leftCounts(list, used, keyFn) {
    var c = {}, order = []; list.forEach(function (x) { var k = keyFn(x); if (!(k in c)) { c[k] = 0; order.push(k); } if (used.indexOf(x.id) < 0) c[k]++; });
    return '<div class="left-counts">' + order.map(function (k) { return '<span>' + esc(k) + ' <b>' + c[k] + '</b> left</span>'; }).join('') + '</div>';
  }
  function picker(id, change, placeholder, groups, idFn, labelFn, used, current) {
    var q = (ui.search[id] || '').toLowerCase();
    var opts = groups.map(function (g) {
      return '<optgroup label="' + esc(g.label) + '">' + g.items.map(function (x) {
        var label = labelFn(x), hide = q && label.toLowerCase().indexOf(q) < 0 && idFn(x) !== current;
        return '<option value="' + esc(idFn(x)) + '"' + (current === idFn(x) ? ' selected' : '') + (hide ? ' hidden' : '') + '>' + (used.indexOf(idFn(x)) >= 0 ? '✓ ' : '') + esc(label.length > 80 ? label.slice(0, 78) + '…' : label) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    return '<div class="row pick-row"><input type="search" class="pick-search" data-search="' + id + '" value="' + esc(ui.search[id] || '') + '" placeholder="' + esc(placeholder) + '" aria-label="' + esc(placeholder) + '">' +
      '<select id="' + id + '" data-change="' + change + '" aria-label="Pick one"><option value="">…or pick one</option>' + opts + '</select></div>';
  }
  function filterPicker(input) {
    var id = input.getAttribute('data-search'), q = input.value.toLowerCase(), sel = document.getElementById(id); ui.search[id] = input.value;
    if (!sel) return; var shown = 0;
    Array.prototype.forEach.call(sel.querySelectorAll('option[value]:not([value=""])'), function (o) { var match = !q || o.textContent.toLowerCase().indexOf(q) >= 0; o.hidden = !(match || o.selected); if (match) shown++; });
    Array.prototype.forEach.call(sel.querySelectorAll('optgroup'), function (g) { g.hidden = !g.querySelector('option:not([hidden])'); });
    input.classList.toggle('no-hit', !!q && !shown);
  }

  var PANELS = {
    quest: function (s) {
      var Q = s.quest, v = store.publicView(), lab = (v.script && v.script.next) || 'Next →', q = Q.stage === 'ready' ? null : (v.quest && v.quest.q);
      var h = '<h2>Trivia Only <small class="muted">· side quest</small></h2><p class="muted">Just for fun — no teams, chips, wagers or winners. Your real game is saved and comes back exactly as it was when you exit.</p>';
      h += '<div class="quest-now" id="questNow" data-stage="' + esc(Q.stage) + '">';
      if (q) h += '<div class="qn-meta"><span class="era era-' + esc(q.era) + '">' + esc(q.eraLabel) + '</span>' + (q.topic ? '<span class="q-topic">' + esc(q.topic) + '</span>' : '') + (q.difficulty ? '<span class="q-diff d-' + esc(q.difficulty) + '">' + esc(q.difficulty) + '</span>' : '') + '<span>Question ' + v.quest.number + '</span></div><div class="qn-q">' + esc(q.q) + '</div>' +
        (Q.stage === 'answer' ? '<div class="qn-a"><b>Answer:</b> ' + esc(q.a) + (q.fact ? '<small>' + esc(q.fact) + '</small>' : '') + '</div>' : '<div class="qn-a muted">Answer hidden — reveal it when they have guessed.</div>');
      else h += questSummaryHTML(v.quest);
      h += '</div><div class="row quest-ctl"><button data-ui="scriptBack" id="hostQBack">← Back</button>' + btn(lab, 'scriptNext', null, 'gold big', ' id="hostQNext"') + btn('Skip ↷', 'questSkip', null, '', ' id="hostQSkip"' + (Q.stage === 'ready' ? ' disabled' : '')) + btn('🔀 Shuffle', 'questShuffle', null, '', ' id="hostQShuffle"') + uiBtn('Exit Trivia Only', 'questExit', 'danger-o', ' id="hostQExit"') + '</div>';
      h += '<div class="quest-meter muted" id="questMeter">' + v.quest.asked + ' asked · ' + v.quest.left + ' left in this set' + (v.quest.skipped ? ' · ' + v.quest.skipped + ' skipped' : '') + (v.quest.rounds > 1 ? ' · reshuffled ' + (v.quest.rounds - 1) + '×' : '') + '</div>';
      return h + '<h3>Filters</h3><div class="quest-filters">' + questFiltersHTML(s, 'qh-') + '</div>';
    },
    welcome: function (s) {
      return gamePickerHTML(s, 'welcomeGames') + '<h2>Welcome Screen</h2><p>The TV shows the big welcome + level overview while everyone takes their seats. Pop up any <b>Rules Card</b> with the button up top or press <kbd>R</kbd>.</p>' +
        '<div class="row">' + uiBtn('Run of Show setup wizard', 'wizardOpen', 'gold', ' id="welcomeWizard"') + btn('Go to Lobby / Roster →', 'setPhase', ['lobby'], 'gold') + btn('Show Overview Rules on TV', 'showRules', ['overview']) + (s.players.length ? '' : btn('Load sample 12-player family', 'loadSample')) + rehearsalBtnHTML(s, true) + questBtnHTML(s, true, 'hostQuest') + '</div>' + rehearsalNote(s) +
        '<ol class="howto"><li>Click <b>Launch TV Display</b> and drag that window onto the TV (double-click it for fullscreen).</li><li>Or use <b>Presentation Mode</b> if you are mirroring one screen — spoilers hide, a small GM bar floats at the bottom.</li><li>Want a Next/Back clicker? Open <b>Clicker (this computer)</b> in a second tab — it only works on this same computer, not from a different phone.</li><li>Everything saves automatically on this device and works offline.</li></ol>';
    },
    lobby: function (s) {
      var h = '<h2>Lobby · Roster, Teams &amp; Gifts</h2>' + gamePickerHTML(s, 'lobbyGames') + roundLengthsHTML(s);
      h += '<div class="sub-h">Players around the circle (' + s.players.length + ') <span class="muted">· seat order = turn order · Left = next seat</span></div>';
      h += '<div class="row"><textarea id="quickAdd" rows="2" placeholder="Quick add: Grandma Rose (grand), Uncle Mike (adult), Emma (kid)…"></textarea><button data-ui="quickAdd" class="gold">Add players</button></div>';
      h += '<div class="row">' + btn('Load sample 12-player family', 'loadSample') + btn('Reset all chips to 5', 'resetAllChips', [5]) + rehearsalBtnHTML(s) + '</div>' + rehearsalNote(s) + houseRulesHTML(s);
      h += '<div class="roster">';
      s.players.forEach(function (p, i) {
        h += '<div class="rr"><span class="seatn">' + (i + 1) + '</span><input value="' + esc(p.name) + '" data-change="renamePlayer" data-id="' + p.id + '" aria-label="Name">' +
          '<select data-change="setPlayerGen" data-id="' + p.id + '" aria-label="Generation"><option value="">gen?</option>' + ['Grand', 'Adult', 'Kid'].map(function (g) { return '<option' + (p.gen === g ? ' selected' : '') + '>' + g + '</option>'; }).join('') + '</select>' +
          '<select data-change="assignTeam" data-id="' + p.id + '" aria-label="Team"><option value="">no team</option>' + s.teams.map(function (t) { return '<option value="' + t.id + '"' + (p.teamId === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select>' +
          '<input type="number" min="0" class="num" value="' + p.chips + '" data-change="setChips" data-id="' + p.id + '" aria-label="Chips">' +
          '<span class="rr-btns">' + btn('▲', 'movePlayer', [p.id, -1], 'xs', ' aria-label="Move ' + esc(p.name) + ' up" title="Move up"') + btn('▼', 'movePlayer', [p.id, 1], 'xs', ' aria-label="Move ' + esc(p.name) + ' down" title="Move down"') + uiBtn('✕', 'removePlayerUi', 'xs danger', ' data-id="' + esc(p.id) + '" aria-label="Remove ' + esc(p.name) + '" title="Remove"') + '</span></div>';
      });
      h += '</div>';
      h += '<div class="sub-h">Cross-generational teams</div><div class="row"><label>Teams <input type="number" id="teamCount" min="2" max="8" value="' + (s.teams.length || Math.max(2, Math.min(6, Math.round(s.players.length / 3)))) + '" class="num"></label><button data-ui="autoTeams" class="gold">Auto-pair across generations</button>' + btn('+ Team', 'addTeam') +
        '<label>Payout <select data-change="setPayoutMode"><option value="split"' + (s.settings.payoutMode === 'split' ? ' selected' : '') + '>Team wager split across members</option><option value="each"' + (s.settings.payoutMode === 'each' ? ' selected' : '') + '>Each member wins/loses the wager</option></select></label></div>';
      h += '<div class="teams">' + s.teams.map(function (t) {
        return '<div class="tc" style="--tc:' + esc(t.color) + '"><div class="row"><input type="color" value="' + esc(t.color) + '" data-change="setTeamColor" data-id="' + t.id + '" aria-label="Team color"><input value="' + esc(t.name) + '" data-change="renameTeam" data-id="' + t.id + '" aria-label="Team name">' + btn('✕', 'removeTeam', [t.id], 'xs danger') + '</div><div class="tc-mem">' + t.memberIds.map(function (id) { var p = E.player(s, id); return p ? esc(p.name) + (p.gen ? ' <small>' + p.gen + '</small>' : '') : ''; }).join(' · ') + '</div></div>';
      }).join('') + '</div>';
      h += '<div class="sub-h">Wrapped gifts (' + s.gifts.length + ')</div><div class="row"><input id="giftClue" placeholder="3-word clue e.g. Cozy Caffeinated Ceramic"><select id="giftBundle"><option value="single">$40 gift</option><option value="bundle">2 × $20 bundle</option></select><button data-ui="addGift" class="gold">Add gift</button></div>';
      h += '<div class="gifts">' + s.gifts.map(function (g) {
        return '<div class="gr"><b>#' + g.num + '</b><input value="' + esc(g.clue) + '" data-change="editGiftClue" data-id="' + g.id + '" aria-label="Clue"><select data-change="editGiftBundle" data-id="' + g.id + '"><option value="single"' + (g.bundle === 'single' ? ' selected' : '') + '>$40</option><option value="bundle"' + (g.bundle === 'bundle' ? ' selected' : '') + '>2×$20</option></select>' + btn('✕', 'removeGift', [g.id], 'xs danger') + '</div>';
      }).join('') + '</div>';
      h += lobbyMediaHTML(s);
      h += questionToolsHTML(s);
      h += '<div class="row end">' + uiBtn('Run of Show / Print cheat sheet', 'wizardOpen', '', ' id="hostWizard"') + hostNextBtn(s, 'lobby') + '</div>';
      return h;
    },
    lcr: function (s) {
      var L = s.lcr, roller = E.player(s, L.rollerId), sug = E.lcrSuggestWinner(s), nd = roller ? E.lcrDiceFor(s, roller.id) : 0;
      var P = E.lcrProgress(s);
      var h = '<h2>Level 1 · Holiday Dice <small id="hostLcrProg">' + (L.done ? 'everyone has rolled ✓' : 'one trip around the circle · Player ' + P.player + ' of ' + P.players) + '</small></h2>';
      h += '<div class="lcr-host"><div class="pot-ctl"><div class="sub-h">Center Pot</div><div class="pot-big">' + L.pot + '</div><div class="row">' + btn('−1', 'lcrAddPot', [-1]) + btn('+1', 'lcrAddPot', [1]) + btn('+3', 'lcrAddPot', [3]) + '<input type="number" min="0" class="num" value="' + L.pot + '" data-change="lcrSetPot" aria-label="Set pot"></div></div>';
      h += '<div class="roll-ctl"><div class="sub-h">Who\'s rolling</div><select data-change="lcrSetRoller">' + playerOptions(s, L.rollerId) + '</select>';
      if (roller && !L.done) {
        h += '<p>' + esc(roller.name) + ' has <b>' + (L.inPlay[roller.id] || 0) + '</b> in front → rolls <b>' + nd + '</b> ' + (nd === 1 ? 'die' : 'dice') + '. Tap each die result (optional — or just use the ledger):</p><div class="dice-in">';
        for (var d = 0; d < nd; d++) { h += '<div class="die-pick">'; for (var f = 1; f <= 6; f++) h += '<button data-ui="die" data-d="' + d + '" data-f="' + f + '" class="' + (ui.dice[d] === f ? 'on' : '') + '">' + f + '</button>'; h += '</div>'; }
        h += '</div><div class="row"><button data-ui="applyRoll" class="gold" ' + (nd && !L.circleDone ? '' : 'disabled') + '>Apply roll</button></div>';
      }
      if (roller || L.done) h += '<div class="row roll-row">' + (L.done ? '<span class="pill gold" id="hostRoundUp">Holiday Dice complete — update chip totals</span>' : rollBadge(L.rollInTurn || 1, E.LCR_ROLLS, 'host') .replace('class="roll-badge', 'id="hostRoll" class="roll-badge')) +
        btn('← Prev roll', 'lcrRollBack', null, '', ' id="hostRollPrev"') + (L.done ? '' : btn(lcrStepLabel(s), 'lcrRollStep', null, 'gold', ' id="hostNextRoll"') + btn('Skip Player', 'lcrNextRoller', null, '', ' id="hostSkipPlayer"')) + uiBtn('Update Chip Totals…', 'chipOpen', L.done ? 'gold' : '', ' id="hostUpdateChips"') + '</div>';
      h += '</div></div>';
      h += '<div class="sub-h">Round winner</div><div class="row">' + (sug ? '<span class="pill gold">Last holder: ' + esc(E.player(s, sug).name) + '</span>' + btn('Award pot to ' + esc(E.player(s, sug).name), 'lcrAwardPot', [sug], 'gold') : '') +
        '<select id="lcrWinner">' + playerOptions(s, sug, null, 'Pot winner…') + '</select><button data-ui="awardPot" ' + (L.pot > 0 ? '' : 'disabled') + '>Award pot (' + L.pot + ' chips)</button>' + (E.gameOn(s, 'trivia') ? btn('Roll pot into Trivia Bonus', 'lcrPotToBonus', null, '', ' id="hostPotBonus"' + (L.pot > 0 ? '' : ' disabled')) : '') + btn('Restart Holiday Dice (re-set chips in front)', 'lcrStartRound') + '</div>';
      if (L.winners.length) h += '<ul class="winners">' + L.winners.map(function (w) { return '<li>Center Pot: <b>' + esc((E.player(s, w.pid) || {}).name) + '</b> +' + w.pot + '</li>'; }).join('') + '</ul>';
      if (L.done) h += '<div class="row end">' + hostNextBtn(s, 'lcr') + '</div>';
      if (s.trivia.bonusPot > 0) h += '<p class="muted" id="hostBonusNote">Trivia Bonus Pot: <b>' + s.trivia.bonusPot + '</b> chips waiting for Level 2A.</p>';
      return h;
    },
    trivia: function (s) {
      var q = s.trivia.currentId ? E.triviaFind(s, D, s.trivia.currentId) : null, key = E.roundKey(s);
      var all = D.TRIVIA.concat(s.trivia.custom);
      var tri = E.roundInfo(s, 'trivia');
      var h = '<h2>Level 2A · Christmas Trivia <small>' + s.trivia.used.length + ' of ' + all.length + ' used · round: ' + (tri.limit ? tri.limit + ' questions' : 'no limit') + '</small></h2>';
      h += '<div class="rl-grid" id="triviaModes">' + mixHTML(s) + lastYearHTML(s) + '</div>';
      h += '<div class="row"><select data-change="setEraFilter"><option value="all">Balanced mix (all eras)</option>' + Object.keys(D.ERAS).map(function (k) { return '<option value="' + k + '"' + (s.trivia.eraFilter === k ? ' selected' : '') + '>' + D.ERAS[k].label + '</option>'; }).join('') + (s.trivia.custom.length ? '<option value="custom"' + (s.trivia.eraFilter === 'custom' ? ' selected' : '') + '>Family (custom)</option>' : '') + '</select>' +
        btn('← Prev', 'triviaPrev', null, '', ' id="prevTrivia"' + (s.trivia.used.indexOf(s.trivia.currentId) > 0 ? '' : ' disabled')) + btn('Next →', 'triviaForward', null, '', ' id="fwdTrivia"') +
        btn('Deal next question', 'triviaNext', null, 'gold', ' id="dealTrivia"') + btn('🔀 Shuffle Questions', 'shuffleTrivia', null, '', ' id="shuffleTrivia" title="New random order · back to Question 1"') +
        '</div>' + picker('trivPick', 'triviaSelect', 'Search ' + all.length + ' questions…', groupsOf(all, function (x) { return D.ERAS[x.era] ? D.ERAS[x.era].label : 'Family (custom)'; }), function (x) { return x.id; }, function (x) { return x.q; }, s.trivia.used, q && q.id) + leftCounts(all, s.trivia.used, function (x) { return D.ERAS[x.era] ? D.ERAS[x.era].short : 'Family'; });
      if (q) {
        h += '<div class="host-card"><div class="hc-meta"><span class="era era-' + q.era + '">' + esc(D.ERAS[q.era] ? D.ERAS[q.era].label : 'Family Trivia') + '</span>' + diffPill(q) + (q.topic ? '<span class="pill topic-pill">' + esc(q.topic) + '</span>' : '') + (s.prior.trivia.indexOf(q.id) >= 0 ? '<span class="pill seen-pill" title="Used at last year\'s party">seen last year</span>' : '') + '<span class="spoiler-tag">HOST ONLY</span></div><div class="hc-q">' + esc(q.q) + '</div>' +
          (q.choices ? '<div class="hc-choices">' + q.choices.map(function (c, i) { return '<span>' + 'ABCD'[i] + '. ' + esc(c) + '</span>'; }).join('') + '</div>' : '') +
          '<div class="hc-a"><small>Answer</small><b>' + esc(q.a) + '</b></div>' + (q.fact ? '<div class="hc-fact">' + esc(q.fact) + '</div>' : '') +
          '<div class="hc-src">Source: ' + esc(q.source) + (q.url ? ' · <a href="' + esc(q.url) + '" target="_blank" rel="noopener">link</a>' : '') + '</div>' +
          '<div class="row stage-row"><span class="pill stage-pill">TV: ' + ({ wager: 'Stage 1 · Era &amp; category (wagers)', question: 'Stage 2 · Question shown', answer: 'Stage 3 · Answer revealed' })[E.triviaStage(s)] + '</span>' +
          (E.triviaStage(s) === 'wager' ? '<button data-ui="showQuestion" class="gold" id="showQuestion">Show Question →</button>' :
            E.triviaStage(s) === 'question' ? btn('Reveal Answer on TV', 'triviaReveal', null, 'gold', ' id="revealTrivia"') + btn('Hide Question', 'triviaHideQuestion', null, '', ' id="hideQuestion"') :
            (tri.complete ? btn('Round Complete → Next Round', 'setPhase', [E.nextPhase(s, 'trivia')], 'gold', ' id="roundDoneTrivia"') + btn('Play 1 More', 'triviaPlayMore', null, '', ' id="playMoreTrivia"') : btn('Next Question →', 'triviaForward', null, 'gold', ' id="nextTrivia"')) + btn('Hide answer on TV', 'triviaHide')) + '</div>' +
          '<div class="row round-row"><span class="pill" id="hostQnum">' + esc(roundLabel({ number: tri.number, limit: tri.limit, bonus: tri.bonus }, 'Question')) + '</span>' + roundBadge(tri, 'Question') + '</div></div>';
      } else h += '<p class="muted">Deal a question — the TV first shows only the era &amp; category (wager time), then the question, and the answer only when you Reveal.</p>';
      if (s.trivia.bonusPot > 0) h += '<div class="row bonus-row" id="hostBonus"><span class="pill gold">Trivia Bonus Pot: ' + s.trivia.bonusPot + ' chips</span>' + s.teams.map(function (t) { return btn('→ ' + esc(t.name), 'triviaAwardBonus', [[t.id]], 'xs'); }).join('') + btn('Split between all teams', 'triviaAwardBonus', [s.teams.map(function (t) { return t.id; })], 'xs', ' id="hostBonusSplit"') + '</div>';
      h += wagerBlock(s, key);
      h += customQHTML(s);
      h += '<div class="row end">' + hostNextBtn(s, 'trivia') + '</div>';
      return h;
    },
    price: function (s) {
      var it = s.price.currentId ? E.priceFind(D, s.price.currentId, s) : null, key = E.roundKey(s);
      var pri = E.roundInfo(s, 'price');
      var PD = E.priceDeck(s, D);
      var h = '<h2>Level 2B · Vintage Price Is Right <small>' + s.price.used.length + ' of ' + PD.length + ' used · round: ' + (pri.limit ? pri.limit + ' items' : 'no limit') + '</small></h2>';
      var decs = ['1950s', '1960s', '1970s', '1980s'];
      h += '<div class="rl-grid" id="priceModes">' + laneHTML(s) + lastYearHTML(s) + '</div>';
      h += '<div class="row"><select data-ui-change="priceDecade" aria-label="Decade for Next item"><option value="all">Balanced mix (all decades)</option>' + decs.map(function (d) { return '<option value="' + d + '"' + (ui.priceDecade === d ? ' selected' : '') + '>' + d + ' only</option>'; }).join('') + '</select>' +
        btn('← Prev', 'pricePrev', null, '', ' id="prevPrice"' + (s.price.used.indexOf(s.price.currentId) > 0 ? '' : ' disabled')) + btn('Next →', 'priceForward', ui.priceDecade && ui.priceDecade !== 'all' ? [ui.priceDecade] : null, '', ' id="fwdPrice"') +
        btn('Next item', 'priceNext', ui.priceDecade && ui.priceDecade !== 'all' ? [ui.priceDecade] : null, 'gold', ' id="nextPrice"') + btn('🔀 Shuffle Items', 'shufflePrice', null, '', ' id="shufflePrice" title="New random order · back to Item 1"') + '</div>' +
        picker('pricePick', 'priceSelect', 'Search ' + PD.length + ' items…', groupsOf(PD, function (x) { return x.decade; }), function (x) { return x.id; }, function (x) { return x.year + ' · ' + x.name; }, s.price.used, it && it.id) + leftCounts(PD, s.price.used, function (x) { return x.decade; });
      if (it) {
        var live = E.scorePrice(s.price.guesses, it.price);
        h += '<div class="host-card"><div class="hc-meta"><span class="era">' + it.year + ' · ' + it.decade + '</span><span class="pill lane-pill lane-' + E.priceLaneOf(it) + '">' + (E.priceLaneOf(it) === 'showcase' ? 'Showcase' : 'Stocking') + '</span>' + (s.prior.price.indexOf(it.id) >= 0 ? '<span class="pill seen-pill" title="Used at last year\'s party">seen last year</span>' : '') + '<span class="spoiler-tag">HOST ONLY</span></div><div class="hc-q">' + esc(it.name) + '</div><div class="hc-fact">' + esc(it.desc) + '</div>' +
          '<div class="hc-a"><small>Original price</small><b>' + money(it.price) + '</b></div><div class="hc-fact">' + esc(it.note) + '</div><div class="hc-src">Source: ' + esc(it.source) + (it.url ? ' · <a href="' + esc(it.url) + '" target="_blank" rel="noopener">link</a>' : '') + '</div></div>';
        h += '<div class="sub-h">Whiteboard guesses</div><div class="guesses">';
        s.teams.forEach(function (t) {
          var g = s.price.guesses[t.id], tag = '';
          if (g != null) tag = live.bust.indexOf(t.id) >= 0 ? '<span class="pill bad">BUST</span>' : live.winners.indexOf(t.id) >= 0 ? '<span class="pill gold">' + (live.exact.indexOf(t.id) >= 0 ? 'EXACT!' : 'Closest') + '</span>' : '';
          h += '<div class="gu" style="--tc:' + esc(t.color) + '"><span class="wr-name">' + tdot(t) + '' + esc(t.name) + '</span><span class="dollar">$<input type="number" step="0.01" min="0" value="' + (g != null ? g : '') + '" data-change="priceSetGuess" data-id="' + t.id + '" aria-label="' + esc(t.name) + ' guess"></span>' + tag + '</div>';
        });
        h += '</div><div class="row">' + (s.price.revealed ? '<span class="pill gold">Price revealed</span>' : btn('Reveal Price on TV', 'priceReveal', null, 'gold', ' id="revealPrice"')) + btn('Auto-score: winner(s) +wager, others −wager', 'priceAutoScore', null, '', ' id="autoScore"') + '</div>';
      } else h += '<p class="muted">Pick an item. The TV shows name, year and description — the price stays hidden until Reveal.</p>';
      h += wagerBlock(s, key);
      if (it) h += '<div class="row round-row"><span class="pill" id="hostInum">' + esc(roundLabel({ number: pri.number, limit: pri.limit, bonus: pri.bonus }, 'Item')) + '</span>' + roundBadge(pri, 'Item') + (pri.complete ? btn('Play 1 More', 'pricePlayMore', ui.priceDecade && ui.priceDecade !== 'all' ? [ui.priceDecade] : null, '', ' id="playMorePrice"') : '') + '</div>';
      h += customPriceHTML(s);
      h += '<div class="row end">' + hostNextBtn(s, 'price', 'gold' + (pri.complete ? ' pulse-gold' : ''), pri.complete ? ' id="roundDonePrice"' : '') + '</div>';
      return h;
    },
    truths: function (s) {
      var T = s.truths, t = E.team(s, T.teamId);
      var h = '<h2>Level 2C · Two Truths &amp; a Holiday Lie <small>' + T.done.length + ' of ' + s.teams.length + ' teams done</small></h2>';
      h += '<div class="row"><select data-ui-change="truthsTeam" aria-label="Presenting team"><option value="">Presenting team…</option>' + s.teams.map(function (x) { return '<option value="' + x.id + '"' + (x.id === T.teamId ? ' selected' : '') + '>' + (T.done.indexOf(x.id) >= 0 ? '✓ ' : '') + esc(x.name) + '</option>'; }).join('') + '</select>';
      if (t) h += '<select data-ui-change="truthsPlayer" aria-label="Presenter"><option value="">Speaker…</option>' + t.memberIds.map(function (id) { var p = E.player(s, id); return '<option value="' + id + '"' + (id === T.playerId ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select>';
      h += '</div>';
      if (t) {
        h += '<div class="sub-h">Memory slot labels (optional, shown on TV)</div><div class="grid3">' + [0, 1, 2].map(function (i) { return '<input placeholder="#' + (i + 1) + ' e.g. The 1978 blizzard" value="' + esc(T.labels[i]) + '" maxlength="40" data-live="truthsSetLabel" data-id="' + i + '" aria-label="Memory ' + (i + 1) + ' label">'; }).join('') + '</div>';
        h += '<div class="sub-h">Stuck? Prompt card</div><div class="row"><button data-ui="randPrompt">Random prompt</button>' + (T.prompt ? '<span class="pill">' + esc(T.prompt) + '</span>' + btn(T.showPrompt ? 'Hide from TV' : 'Show on TV', 'truthsPrompt', [T.prompt, !T.showPrompt]) : '') + '</div>';
        h += '<div class="sub-h">Which one was the lie? <span class="spoiler-tag">HOST ONLY</span></div><div class="row seg">' + [0, 1, 2].map(function (i) { return btn('#' + (i + 1), 'truthsSetLie', [i], T.lieIdx === i ? 'on' : ''); }).join('') + (T.revealed ? '<span class="pill gold">Revealed</span>' : btn('Reveal Lie on TV', 'truthsReveal', null, 'gold', ' id="revealLie"')) + '</div>';
        var r = E.teamResult(s, t.id, 'truths:' + t.id);
        h += '<div class="sub-h">Result for ' + esc(t.name) + ' (wager ' + (s.l2.wagers[t.id] || 1) + ')</div><div class="row seg">' + [1, 2, 3, 4, 5].map(function (i) { return btn(String(i), 'setWager', [t.id, i], (s.l2.wagers[t.id] || 1) === i ? 'on' : '', r ? ' disabled' : ''); }).join('') +
          (r ? '<span class="wr-res ' + (r.win ? 'win' : 'lose') + '">' + (r.win ? 'Fooled the room +' : 'Caught −') + r.wager + '</span>' : btn('Fooled the room (+wager)', 'truthsResult', [true], 'win', ' id="fooled"') + btn('Caught (−wager)', 'truthsResult', [false], 'lose', ' id="caught"')) +
          (T.revealed ? '</div><div class="sub-h">Spotted the lie? <span class="muted">+1 bonus chip per guessing team</span></div><div class="row spot-row">' + s.teams.filter(function (x) { return x.id !== t.id; }).map(function (x) { return (T.spotted || {})[x.id] ? '<span class="pill gold">✓ ' + esc(x.name) + ' +1</span>' : btn('+1 Spotted Lie · ' + esc(x.name), 'truthsSpotted', [x.id], '', ' id="hostSpot-' + x.id + '"'); }).join('') : '') + '</div>';
      }
      h += '<div class="row end">' + hostNextBtn(s, 'truths') + '</div>';
      return h;
    },
    auction: function (s) {
      var A = s.auction, g = E.gift(s, A.giftId), wrapped = s.gifts.filter(function (x) { return x.status === 'wrapped'; });
      var sold = s.gifts.length - wrapped.length;
      var h = '<h2>Level 3A · The Blind Auction <small>' + sold + ' of ' + s.gifts.length + ' claimed</small></h2>';
      h += bidderStripHTML(store.publicView());
      h += '<div class="row">' + btn('Show next wrapped gift', 'auctionNext', null, 'gold', ' id="nextGift"') + '<select data-change="auctionSelect"><option value="">…or pick a gift</option>' + wrapped.map(function (x) { return '<option value="' + x.id + '"' + (g && g.id === x.id ? ' selected' : '') + '>#' + x.num + ' · ' + esc(x.clue) + '</option>'; }).join('') + '</select></div>';
      if (g) {
        h += '<div class="host-card"><div class="hc-meta"><span class="era">Gift #' + g.num + ' · ' + (g.bundle === 'bundle' ? '2×$20 bundle' : '$40') + '</span></div><div class="hc-q">' + esc(g.clue) + '</div>';
        h += '<div class="bid-ctl"><div class="bid-big">' + A.bid + '</div><div class="row">' + btn('+1', 'auctionBid', [1, 'add'], '', ' id="bid1"') + btn('+2', 'auctionBid', [2, 'add']) + btn('+5', 'auctionBid', [5, 'add']) + btn('−1', 'auctionBid', [-1, 'add']) + '<input type="number" min="0" class="num" value="' + A.bid + '" data-change="auctionBidSet" aria-label="Set bid"></div>';
        h += '<div class="row"><label>Leading bidder <select data-change="auctionSetLeader" id="leader">' + bidderOptions(s, A.leaderId) + '</select></label></div>';
        h += '<div class="row"><input id="contents" placeholder="What\'s inside? e.g. Yeti Tumbler + Coffee"><button data-ui="sell" class="gold big" id="soldBtn">SOLD!</button><label class="chk"><input type="checkbox" data-ui-change="override" ' + (ui.override ? 'checked' : '') + '> host override (chips differ)</label></div></div></div>';
      }
      var ls = A.lastSold, lg = ls && E.gift(s, ls.giftId), lp = ls && E.player(s, ls.pid);
      if (E.gameOn(s, 'steal') && lg && lp && lg.ownerId === lp.id) h += '<div class="row lock-row">' + (lg.frozen ? '<span class="pill ice">❄ Gift #' + lg.num + (lg.lockedAtAuction ? ' locked at auction' : ' is Frozen') + '</span>' :
        '<span class="pill">' + esc(lp.name) + ' just opened Gift #' + lg.num + '</span>' + btn('🔒 Lock at Auction — 3 chips to bank', 'auctionLock', [{ override: ui.override }], 'ice', ' id="hostAuctionLock"' + (lp.chips < 3 && !ui.override ? ' disabled title="Needs 3 chips"' : ''))) + '</div>';
      var broke = s.players.filter(function (p) { return p.chips === 0 && !E.giftOf(s, p.id); });
      h += '<div class="sub-h">Leftover gifts (free for 0-chip players)</div>';
      if (broke.length && wrapped.length) h += '<div class="row">' + broke.map(function (p) { return btn('Give ' + esc(p.name) + ' a leftover', 'claimLeftover', [p.id]); }).join('') + btn('Auto-assign all', 'autoAssignLeftovers', null, 'gold') + '</div>';
      else h += '<p class="muted">' + (wrapped.length ? 'Nobody is at 0 chips without a gift.' : 'Every gift is claimed!') + '</p>';
      var giftless = E.giftlessPlayers(s);
      if (!wrapped.length && giftless.length) h += '<p class="warn">' + giftless.map(function (p) { return esc(p.name); }).join(', ') + ' still need a gift — add one in the Lobby.</p>';
      if (wrapped.length && giftless.length && wrapped.length >= giftless.length && giftless.every(function (p) { return p.chips > 0; }) && giftless.length <= 3) h += '<div class="row">' + giftless.map(function (p) { return btn('Leftover → ' + esc(p.name) + ' (override)', 'claimLeftover', [p.id, null, { override: true }]); }).join('') + '</div>';
      h += '<div class="sub-h">Opened so far</div><div class="mini-board">' + s.gifts.filter(function (x) { return x.status === 'owned'; }).map(function (x) { var o = E.player(s, x.ownerId); return '<div><b>#' + x.num + '</b> ' + esc(o ? o.name : '') + ' · ' + esc(x.contents || '—') + ' <small>' + (x.leftover ? 'free' : x.soldFor + ' chips') + '</small> <input value="' + esc(x.contents) + '" placeholder="contents" data-change="editGiftContents" data-id="' + x.id + '"></div>'; }).join('') + '</div>';
      h += '<div class="row end">' + hostNextBtn(s, 'auction') + '</div>';
      return h;
    },
    swap: function (s) { return swapPanel(s, false); },
    lastcall: function (s) { return swapPanel(s, true); },
    recap: function (s) {
      var sup = E.superlatives(s);
      var h = '<h2>Final Summary · Heist Recap</h2><div class="sup-host">' + sup.map(function (x) { return '<div><small>' + esc(x.title) + '</small><b>' + esc(x.name) + '</b><span>' + esc(x.detail) + '</span></div>'; }).join('') + '</div>';
      h += '<table class="recap-t"><thead><tr><th>Player</th><th>Final gift</th>' + (E.gameOn(s, 'steal') ? '<th>Frozen</th>' : '') + '<th>Chips</th></tr></thead><tbody>' + s.players.map(function (p) { var g = E.giftOf(s, p.id); return '<tr><td>' + esc(p.name) + '</td><td>' + (g ? '#' + g.num + ' ' + esc(g.contents) : '—') + '</td>' + (E.gameOn(s, 'steal') ? '<td>' + (g && g.frozen ? '❄ Frozen' : '') + '</td>' : '') + '<td>' + p.chips + '</td></tr>'; }).join('') + '</tbody></table>';
      return h + '<div class="row"><button data-ui="posterOpen" class="gold" id="recapPoster">Make recap poster (PNG)</button><button data-ui="export">Export JSON keepsake</button></div>';
    }
  };
  function swapPanel(s, last) {
    var active = last ? E.lastCallActive(s) : E.swapActive(s), ap = E.player(s, active), myGift = active ? E.giftOf(s, active) : null;
    var h = '<h2>' + (last ? (E.lastLookTurn(s) ? 'Last Look <small>house rule · 4–5 chips · one optional ' + E.STEAL_COST + '-chip steal, or pass</small>' : 'Last Call <small>6+ chips · highest first · All-In Steal or Counter-Shield' + (s.settings.lastLook ? ' · then Last Look for 4–5 chips' : '') + '</small>') : 'Level 3B · Steal &amp; Shield <small>turn ' + Math.min(s.swap.idx + 1, s.swap.order.length) + ' of ' + s.swap.order.length + '</small>') + '</h2>';
    if (!last && !s.swap.order.length) h += '<p class="warn">Nobody owns a gift yet — finish the auction first.</p>' + btn('Build turn order', 'swapStart');
    if (ap) {
      h += '<div class="active-card"><small>' + (last ? (E.lastLookTurn(s) ? 'Last Look' : 'Last Call') : 'Now') + '</small><b>' + esc(ap.name) + '</b><span>' + plural(ap.chips, 'chip') + ' · holds #' + (myGift ? myGift.num + ' ' + esc(myGift.contents || '') + (myGift.frozen ? ' (Frozen)' : '') : '—') + '</span></div>';
      var pend = last && s.lastcall.pending;
      if (pend) { var pv = E.player(s, pend.victim); h += '<div class="allin-row" data-allin><b>' + esc(ap.name) + '</b> goes <b>ALL-IN (' + pend.cost + ' chips)</b> for ' + esc(pv.name) + '\'s gift. ' + esc(pv.name) + ' chooses:</div><div class="row">' + btn('Counter-Shield — ' + esc(pv.name) + ' pays 5, gift locked, steal cancelled', 'lastCallAction', ['counter', null, { override: ui.override }], 'ice big', ' id="counterBtn"') + btn('Let it happen — All-In Steal', 'lastCallAction', ['allow'], 'gold big', ' id="allowBtn"') + '</div>'; }
      h += pend ? '<div class="targets" hidden>' : '<div class="sub-h">' + (last ? (E.lastLookTurn(s) ? 'LAST LOOK STEAL (' + E.STEAL_COST + ' chips → victim; no Counter-Shield)' : 'ALL-IN STEAL (all ' + E.stealCost(s, active) + ' chips → victim; victim may Counter-Shield for 5)') : 'STEAL (' + E.STEAL_COST + ' chips → victim)') + ' — pick a target</div><div class="targets">';
      s.players.forEach(function (p) {
        if (p.id === active) return;
        var g = E.giftOf(s, p.id); if (!g) return;
        var c = E.canSteal(s, active, p.id), dis = !c.ok && !((c.chips || c.backsteal) && ui.override);
        h += '<button class="tgt' + (g.frozen ? ' frozen' : '') + (c.backsteal ? ' nsb' : '') + '"' + (c.backsteal ? ' data-nsb="1"' : '') + ' data-act="' + (last ? 'lastCallAction' : 'swapAction') + '" data-args="' + args(['steal', p.id, { override: ui.override }]) + '"' + (dis ? ' disabled title="' + esc(c.why) + '"' : '') + '><b>#' + g.num + ' ' + esc(g.contents || 'Gift') + '</b><span>' + esc(p.name) + '</span>' + (g.frozen ? '<i class="badge ice">FROZEN</i>' : '') + '</button>';
      });
      h += '</div><div class="row">';
      if (!last) h += btn('SHIELD — 5 chips to bank', 'swapAction', ['shield', null, { override: ui.override }], 'ice big', (ap.chips < 5 && !ui.override) || (myGift && myGift.frozen) ? ' disabled id="shieldBtn"' : ' id="shieldBtn"');
      h += btn('PASS', last ? 'lastCallAction' : 'swapAction', ['pass'], 'big', ' id="passBtn"') + '<label class="chk"><input type="checkbox" data-ui-change="override" ' + (ui.override ? 'checked' : '') + '> host override (physical chips differ)</label></div>';
      if (!last && ap.chips < E.STEAL_COST) h += '<p class="warn">' + esc(ap.name) + ' has fewer than ' + E.STEAL_COST + ' chips — Steal is disabled unless you use the override.</p>';
      if (s.swap.noStealBack && s.swap.noStealBack[active]) h += '<p class="muted" id="nsbNote">No immediate steal-back: ' + esc(ap.name) + ' can\'t take Gift #' + (E.gift(s, s.swap.noStealBack[active]) || {}).num + ' straight back this turn (host override allows it).</p>';
      if (!last && s.swap.idx === 0 && !s.swap.lastAction) h += '<div class="row order-row"><span class="pill">Turn order</span>' + btn('Lowest chips first', 'swapSetOrder', ['low'], (s.swap.orderMode || 'low') === 'low' ? 'on' : '', ' id="hostOrderLow"') + btn('Seat order', 'swapSetOrder', ['seat'], s.swap.orderMode === 'seat' ? 'on' : '', ' id="hostOrderSeat"') + '</div>';
    }
    var order = last ? s.lastcall.queue : s.swap.order, idx = last ? s.lastcall.idx : s.swap.idx;
    h += '<div class="sub-h">' + (last ? 'Last Call queue (6+ chips, highest first)' + (s.lastcall.lookFrom >= 0 ? ' · then Last Look (4–5 chips)' : '') : 'Circle order (' + ((s.swap.orderMode || 'low') === 'seat' ? 'seat order' : 'lowest chips first') + ')') + '</div><div class="order">' + (order.length ? order.map(function (id, i) { var p = E.player(s, id); return '<span class="' + (i < idx ? 'done' : i === idx ? 'cur' : '') + (last && s.lastcall.lookFrom >= 0 && i >= s.lastcall.lookFrom ? ' look' : '') + '">' + esc(p ? p.name : '?') + '</span>'; }).join('') : '<span class="muted">Nobody qualifies.</span>') + '</div>';
    if (last || s.swap.done) h += '<div class="row end">' + (last ? '' : btn('Go to Last Call →', 'setPhase', ['lastcall'], 'gold')) + btn('Heist Recap →', 'setPhase', ['recap'], 'gold', ' id="toRecap"') + '</div>';
    if (!last) h += '<div class="row">' + btn('Restart the circle', 'swapStart') + '</div>';
    return h;
  }

  /* ---------- events ---------- */
  var CHANGE_MAP = {
    questTopic: function (id, v) { act('questSetFilter', { topic: v }); },
    renamePlayer: function (id, v) { act('renamePlayer', id, v); },
    setPlayerGen: function (id, v) { act('setPlayerGen', id, v); },
    assignTeam: function (id, v) { act('assignTeam', id, v); },
    setChips: function (id, v) { act('setChips', id, v); },
    renameTeam: function (id, v) { act('renameTeam', id, v); },
    setTeamColor: function (id, v) { act('setTeamColor', id, v); },
    setPayoutMode: function (id, v) { act('setPayoutMode', v); },
    setTriviaTotal: function (id, v) { act('setTriviaTotal', v === '' ? 0 : v); },
    setPriceTotal: function (id, v) { act('setPriceTotal', v === '' ? 0 : v); },
    editGiftClue: function (id, v) { act('editGift', id, { clue: v }); },
    editGiftBundle: function (id, v) { act('editGift', id, { bundle: v }); },
    editGiftContents: function (id, v) { act('editGift', id, { contents: v }); },
    lcrSetPot: function (id, v) { act('lcrSetPot', v); },
    lcrSetRoller: function (id, v) { if (v) { ui.dice = []; act('lcrSetRoller', v); } },
    setEraFilter: function (id, v) { act('setEraFilter', v); },
    pieSetBack: function (id, v) { act('pieSetBack', v); },
    triviaSelect: function (id, v) { if (v) act('triviaSelect', v); },
    priceSelect: function (id, v) { if (v) act('priceSelect', v); },
    priceSetGuess: function (id, v) { act('priceSetGuess', id, v); },
    truthsSetLabel: function (id, v) { act('truthsSetLabel', Number(id), v); },
    auctionSelect: function (id, v) { if (v) act('auctionSelect', v); },
    auctionBidSet: function (id, v) { act('auctionBid', v); },
    auctionSetLeader: function (id, v) { act('auctionSetLeader', v || null); },
    setPhotoUrlList: function (id, v) { act('setPhotoUrlList', v); },
    setPhotoInterval: function (id, v) { act('setPhotoSettings', { interval: v }); },
    setTimerDefault: function (id, v) { act('setTimerDefault', id, v); },
    setMusicVolume: function (id, v) { act('setMusicSettings', { volume: Number(v) / 100 }); Music.applyVolume(); },

    setGame: function (id, v, el) { if (act('setGame', id, el.checked) === undefined) el.checked = !el.checked; }, // a refused tick is put back; the toast says why
    setLedgerOnTv: function (id, v, el) { act('setLedgerOnTv', el.checked); }
  };
  // v1.4.0: keep the REHEARSAL countdown fresh without re-rendering the whole screen
  setInterval(function () {
    try {
      if (typeof store === 'undefined' || !store) return;
      var s = S(); if (!E.isRehearsal(s)) return;
      var txt = rehearsalLeftText(s);
      document.querySelectorAll('[data-rehearsal-left]').forEach(function (n) { if (n.textContent !== txt) n.textContent = txt; });
    } catch (e) {}
  }, 1000);
  function openTV() {
    var w = window.open(location.pathname + '?view=tv', 'heist-tv', 'popup=yes,width=1280,height=720');
    if (!w) showToast('Pop-up blocked — allow pop-ups, or open ' + location.pathname + '?view=tv in a new window.', true);
    setTimeout(broadcast, 400);
  }
  function openRules(card) {
    var s = S();
    ui.rulesOpen = true; ui.rulesCard = card || E.ruleCardFor(s);
    act('showRules', ui.rulesCard);
  }
  function closeRules() { ui.rulesOpen = false; if (S().tv.overlay === 'rules') act('setOverlay', null); else render(); }
  function rehearsalStart() {
    try { store.startRehearsal(); ui.menu = false; tvui.pop = null; tvui.drawer = false; ui.rulesOpen = false; ui.wizard = false; showToast('Rehearsal started — your real game is saved safely'); }
    catch (e) { showToast(e.heist ? e.message : 'Oops: ' + e.message, true); }
    render();
  }
  function rehearsalExit() {
    try { var r = store.exitRehearsal(); tvui.pop = null; tvui.drawer = false; ui.rulesOpen = false; showToast(r.restored ? 'Rehearsal over — your real game is back (' + r.players + ' players, ' + r.gifts + ' gifts)' : 'Rehearsal over — no saved game was found, starting fresh', !r.restored); }
    catch (e) { showToast(e.heist ? e.message : 'Oops: ' + e.message, true); }
    render();
  }
  var SETUP_FLASH = 'holiday_heist_setup_flash';
  function setupURL() { return location.pathname + (params.has('nosw') ? '?nosw=1' : ''); }
  function goSetup() {
    // a TV window opened by "Launch TV Display" just closes (the setup page is the window that opened it)
    var popup = false; try { popup = !!(window.opener && !window.opener.closed && window.name === 'heist-tv'); } catch (e) {}
    if (popup) { try { window.opener.focus(); } catch (e) {} window.close(); setTimeout(function () { location.assign(setupURL()); }, 350); return; }
    location.assign(setupURL());
  }
  function setupAfterReset(msg) { // v1.4.3: a reset in single-screen TV mode lands back on the setup page
    var popup = false; try { popup = !!(window.opener && !window.opener.closed && window.name === 'heist-tv'); } catch (e) {}
    if (!IS_TV || popup) { showToast(msg); return false; }
    try { sessionStorage.setItem(SETUP_FLASH, msg); } catch (e) {}
    location.assign(setupURL()); return true;
  }
  var UI = {
    gamesFold: function () { ui.gamesOpen = !ui.gamesOpen; render(); },
    backToSetup: goSetup,
    rehearsalStart: rehearsalStart, rehearsalExit: rehearsalExit, questStart: questStart, questExit: questExit,
    launchTV: openTV,
    rules: function () { if (ui.rulesOpen) closeRules(); else openRules(); },
    closeRules: closeRules,
    rulesCard: function (el) { ui.rulesCard = el.getAttribute('data-card'); act('showRules', ui.rulesCard); },
    present: function () { ui.present = !ui.present; document.body.classList.toggle('presenting', ui.present); render(); },
    gmToggle: function () { TV_UI.dockToggle(); },
    undo: function () { if (store.undo()) showToast('Undone'); },
    menu: function () { ui.menu = !ui.menu; render(); },
    export: function () {
      var blob = new Blob([store.exportJSON()], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'holiday-heist-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      ui.menu = false; render(); showToast('Backup downloaded');
    },
    reset: function () { ui.menu = false; if (window.confirm('Reset the whole game? (You can still Undo once.)')) { store.reset(); showToast('Game reset'); } else render(); },
    customTimer: function () { var v = Number((document.getElementById('tCustom') || {}).value); if (v > 0) act('timerSet', v, 'Custom ' + v + 's'); },
    useLastRoster: function () { var r = lastRoster(); if (r) { act('addPlayers', r.text); showToast('Added last year\'s roster (' + r.n + ' people)'); } },
    openClicker: function () { var w = window.open(location.pathname + '?view=remote', 'heist-remote', 'popup=yes,width=420,height=760'); if (!w) showToast('Pop-up blocked — open ' + location.pathname + '?view=remote in a new tab on this computer.', true); },
    quickAdd: function () { var t = document.getElementById('quickAdd'); if (t && t.value.trim()) act('addPlayers', t.value); },
    autoTeams: function () { act('autoTeams', Number(document.getElementById('teamCount').value)); },
    addGift: function () { act('addGift', document.getElementById('giftClue').value, document.getElementById('giftBundle').value); },
    die: function (el) { ui.dice[Number(el.getAttribute('data-d'))] = Number(el.getAttribute('data-f')); render(); },
    applyRoll: function () {
      var s = S(), n = E.lcrDiceFor(s, s.lcr.rollerId), faces = ui.dice.slice(0, n).filter(Boolean);
      if (faces.length < n) { showToast('Tap a result for all ' + n + ' dice', true); return; }
      ui.dice = []; act('lcrApplyRoll', faces);
    },
    awardPot: function () { var v = document.getElementById('lcrWinner').value; if (!v) return showToast('Pick the pot winner', true); act('lcrAwardPot', v); },
    addCustom: function (el) {
      var box = el && el.closest ? el.closest('[data-cq-box]') : null; if (!box) return;
      var g = function (f) { var i = box.querySelector('[data-f="' + f + '"]'); return i ? i.value : ''; };
      if (act('addCustomTrivia', { q: g('q'), a: g('a'), fact: g('f'), source: g('s') })) showToast('Family question added');
    },
    addCustomPrice: function (el) {
      var box = el && el.closest ? el.closest('[data-cp-box]') : null; if (!box) return;
      var g = function (f) { var i = box.querySelector('[data-f="' + f + '"]'); return i ? i.value : ''; };
      if (act('addCustomPrice', { name: g('n'), year: g('y'), price: g('p'), fun: g('u') })) showToast('Family price item added');
    },
    forgetPriorUi: function () { if (act('forgetPrior')) { try { localStorage.removeItem(USED_KEY); } catch (e) {} showToast('Forgot last year\'s list — every question can come up again'); } },
    openQuestions: function () { if (document.body.getAttribute('data-view') === 'tv' || document.getElementById('tvDock')) { tvui.pop = null; tvui.drawer = true; render(); } else { ui.wizard = 6; render(); } },
    randPrompt: function () { var p = D.TRUTH_PROMPTS[Math.floor(Math.random() * D.TRUTH_PROMPTS.length)]; act('truthsPrompt', p, false); },
    sell: function () { var c = document.getElementById('contents'); act('auctionSell', { contents: c ? c.value : '', override: ui.override }); }
  };
  Object.keys(TV_UI).forEach(function (k) { UI[k] = TV_UI[k]; });
  var UI_CHANGE = {
    tvPhase: function (el) { if (el.value) act('setPhase', el.value); },
    photoFolder: function (el) {
      var mode = el.getAttribute('data-mode') || 'replace';
      if (!el.files || !el.files.length) return;
      showToast('Adding photos…');
      Media.addPhotos(el.files, mode).then(function (r) {
        ui.photoSkip = r.skipped; render();
        showToast(r.photos.length + ' photos saved on this device' + (r.skipped ? ' · skipped ' + r.skipped + ' non-images' : ''));
      }).catch(function (e) { showToast('Could not save photos: ' + (e && e.message || e), true); });
      el.value = '';
    },
    musicFolder: function (el) {
      if (!el.files || !el.files.length) return;
      Media.addTracks(el.files).then(function (r) {
        ui.musicSkip = r.skipped; act('setMusicSettings', { source: 'files' });
        showToast(r.tracks.length + ' songs saved' + (r.skipped ? ' · skipped ' + r.skipped : ''));
      }).catch(function (e) { showToast('Could not save music: ' + (e && e.message || e), true); });
      el.value = '';
    },
    import: function (el) {
      var f = el.files && el.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () { try { store.importJSON(String(r.result)); ui.menu = false; showToast('Backup restored'); } catch (e) { showToast(e.message, true); } };
      r.readAsText(f);
    },
    override: function (el) { ui.override = el.checked; render(); },
    priceDecade: function (el) { ui.priceDecade = el.value; render(); },
    truthsTeam: function (el) { act('truthsSetPresenter', el.value || null, null); },
    truthsPlayer: function (el) { act('truthsSetPresenter', S().truths.teamId, el.value || null); }
  };
  // Live fields (data-live="<action>"): saved while typing (debounced) and on blur, with a "quiet"
  // dispatch that updates the TV + preview but does not rebuild the host DOM under the cursor.
  var liveTimers = {};
  function liveFlush(el) {
    var name = el.getAttribute('data-live'), id = el.getAttribute('data-id'), k = name + ':' + id;
    clearTimeout(liveTimers[k]); delete liveTimers[k];
    var cur = name === 'truthsSetLabel' ? (S().truths.labels[Number(id)] || '') : null;
    if (cur === el.value) return;
    ui.quiet = true; try { act(name, Number(id), el.value); } finally { ui.quiet = false; }
  }
  function liveInput(el) {
    var k = el.getAttribute('data-live') + ':' + el.getAttribute('data-id');
    clearTimeout(liveTimers[k]); liveTimers[k] = setTimeout(function () { liveFlush(el); }, 250);
  }
  function bindEvents() {
    startFsWatch();
    document.addEventListener('pointerdown', function () { SFX.unlock(); Music.unlock(); AudioGuard.gesture(); ui.pointerDown = true; ui.pointerAt = Date.now(); }, { capture: true });
    document.addEventListener('dragover', function (ev) { if (ev.dataTransfer && ev.dataTransfer.types && Array.prototype.indexOf.call(ev.dataTransfer.types, 'Files') >= 0) { ev.preventDefault(); } });
    document.addEventListener('drop', function (ev) {
      var dt = ev.dataTransfer; if (!dt || !dt.files || !dt.files.length) return;
      var zone = ev.target.closest && ev.target.closest('#photoDrop, .drop-zone, #gearPhotos, .gear-photos');
      if (!zone) return;
      ev.preventDefault();
      showToast('Adding photos…');
      Media.addPhotos(dt.files, 'add').then(function (r) {
        ui.photoSkip = (ui.photoSkip || 0) + r.skipped; render();
        showToast(r.photos.length + ' photos saved' + (r.skipped ? ' · skipped ' + r.skipped + ' non-images' : ''));
      }).catch(function (e) { showToast('Could not save photos', true); });
    });

    var release = function () { ui.pointerDown = false; if (ui.pendingRender) setTimeout(function () { if (ui.pendingRender) render(); }, 0); };
    document.addEventListener('pointerup', release, { capture: true });
    document.addEventListener('pointercancel', release, { capture: true });
    window.addEventListener('blur', release);
    document.addEventListener('input', function (ev) { var el = ev.target; if (el && el.hasAttribute && el.hasAttribute('data-live')) liveInput(el); });
    document.addEventListener('focusout', function (ev) { var el = ev.target; if (el && el.hasAttribute && el.hasAttribute('data-live')) liveFlush(el); }, true);
    document.addEventListener('keydown', function (ev) {
      SFX.unlock(); if (IS_TV) { Music.unlock(); AudioGuard.gesture(); }
      if (ev.key === 'Escape' && document.getElementById('sheetBack')) closeSheet();
      if ((ev.key === 'f' || ev.key === 'F') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/INPUT|TEXTAREA|SELECT/.test((ev.target || {}).tagName || '') && !(ev.target && ev.target.isContentEditable)) { ev.preventDefault(); toggleFullscreen(); }
    }, { capture: true });
    document.addEventListener('click', function (ev) {
      var el = ev.target.closest('[data-act],[data-ui]');
      // v1.1.2: a click anywhere outside an open popover / Setup drawer dismisses it (the click still does its job)
      var dismissed = false;
      if ((IS_TV || ui.present) && ev.target.closest) {
        if (tvui.pop && !ev.target.closest('.tv-pop,[data-ui="tvPop"]' + (tvui.pop === 'timer' ? ',#dkStart,#dkPause,#dkPlus,#dkReset,#dkRing' : ''))) { tvui.pop = null; dismissed = true; }
        if (tvui.drawer && !ev.target.closest('#tvDrawer,[data-ui="tvDrawer"]')) { tvui.drawer = false; dismissed = true; }
      }
      if ((IS_TV || ui.present) && timesUpNow() && !(el && el.getAttribute('data-ui') === 'timesUpDismiss')) act('timerDismiss'); // v1.1.3: a click anywhere clears TIME'S UP!
      if (dismissed && (!el || el.disabled)) { render(); return; }
      if (dismissed) setTimeout(function () { if (!ui.pendingRender) render(); }, 0);
      if (!el || el.disabled) return;
      if (el.hasAttribute('data-ui')) { var fn = UI[el.getAttribute('data-ui')]; if (fn) { var nm = el.getAttribute('data-ui'); if (!((nm === 'noop' && ev.target.closest('input,select,label,textarea,a')) || (el.tagName === 'INPUT' && /checkbox|radio/.test(el.type)))) ev.preventDefault(); fn(el); } return; }
      var a = el.getAttribute('data-args'); var list = a ? JSON.parse(a) : [];
      if (el.getAttribute('data-act') === 'swapAction' || el.getAttribute('data-act') === 'lastCallAction') { if (list[2]) list[2].override = ui.override; }
      act.apply(null, [el.getAttribute('data-act')].concat(list));
    });
    document.addEventListener('input', function (ev) { var el = ev.target; if (el && el.hasAttribute && el.hasAttribute('data-search')) filterPicker(el); });
    document.addEventListener('input', function (ev) { // v1.1.4 chip totals: keep typing smooth — update the draft + total without a re-render
      var el = ev.target; if (!el || !el.hasAttribute || !el.hasAttribute('data-chip')) return;
      ui.chipDraft = ui.chipDraft || {}; ui.chipDraft[el.getAttribute('data-chip')] = el.value.replace(/[^0-9]/g, '');
      var sums = document.querySelectorAll('#chipSum'); for (var i = 0; i < sums.length; i++) sums[i].innerHTML = chipSumHTML(store.publicView());
      var row = el.closest('.cp-row'), p = E.player(S(), el.getAttribute('data-chip')); if (row && p) row.classList.toggle('edited', String(el.value) !== String(p.chips));
    });
    document.addEventListener('change', function (ev) {
      var el = ev.target;
      if (el.hasAttribute('data-ui-change')) { var u = UI_CHANGE[el.getAttribute('data-ui-change')]; if (u) u(el); return; }
      var k = el.getAttribute('data-change'); if (!k || !CHANGE_MAP[k]) return;
      CHANGE_MAP[k](el.getAttribute('data-id'), el.value, el);
    });
    document.addEventListener('keydown', function (ev) {
      if ((IS_TV || ui.present) && tvKey(ev)) return;
      if (!IS_TV && !ui.present && chipPromptOpen(S()) && ev.key === 'Escape') { ev.preventDefault(); act('chipPrompt', false); return; }
      if (!IS_TV && !ui.present && chipPromptOpen(S()) && ev.key === 'Enter' && ev.target.hasAttribute && ev.target.hasAttribute('data-chip')) { ev.preventDefault(); var ins = Array.prototype.slice.call(document.querySelectorAll('[data-chip]')), nx = ins[ins.indexOf(ev.target) + 1]; if (nx) { nx.focus(); nx.select(); } return; }
      var typing = /INPUT|TEXTAREA|SELECT/.test((ev.target || {}).tagName || '');
      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === 'z' && !typing) { ev.preventDefault(); UI.undo(); return; }
      if (typing || ev.ctrlKey || ev.metaKey || ev.altKey || IS_TV) return;
      if (ev.key === 'r' || ev.key === 'R') { ev.preventDefault(); UI.rules(); }
      else if (ev.key === 'Escape') { if (timesUpNow()) act('timerDismiss'); else if (ui.rulesOpen) closeRules(); else if (S().tv.overlay) act('setOverlay', null); else if (ui.present) UI.present(); }
      else if (ev.key === ' ') { ev.preventDefault(); if (E.timerVisible(S())) act(S().timer.running ? 'timerPause' : 'timerStart'); }
      else if (ev.key === 'p' || ev.key === 'P') UI.present();
      else if (ev.key === 'c' || ev.key === 'C') { ev.preventDefault(); UI.chipOpen(); }
    });
  }

  if (IS_REMOTE) bootRemote(); else if (IS_TV) bootTV(); else bootHost();
})();
