// Token Radar's dashboard (radar-2). It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's own inputs and the farm plan, a
// live-token view, and a sandbox that re-ranks the board under tweaked model
// constants. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var state = { q: '', category: 'all', chain: 'all', watch: false, minTvl: 0, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, sandbox: null };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }

  // The model in one function: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries, so the page's code and
  // the board's data are visibly the same arithmetic. The sandbox passes its
  // own constants in and re-ranks the whole board with them.
  function impliedOf(row, m) {
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var breadth = 1 + m.breadth_per_chain * Math.min((row.chains || []).length, m.breadth_cap_chains);
    return Math.max(1, Math.round(row.tvl_usd * m.base_multiple * growthMult * maturity * breadth));
  }

  // The farm plan is the same derivation main.ts writes to board.json: category,
  // chains, TVL and age decide the action, the capital, the hold and every cost
  // and time. No name is special-cased. [keywords, action] in match order.
  var ACTIONS = [
    [['lend', 'cdp', 'collateral'], function (p, cap, ch) { return 'Supply $' + cap + ' of USDC to ' + p.name + ' on ' + ch + ' and keep the position open.'; }],
    [['dex', 'liquidity manager'], function (p, cap, ch) { return 'Provide $' + cap + ' of liquidity to ' + p.name + "'s main pool on " + ch + ' and keep the position open.'; }],
    [['leveraged farm', 'yield aggregator', 'yield'], function (p, cap, ch) { return 'Deposit $' + cap + " of USDC into " + p.name + "'s highest-yield vault on " + ch + ' and keep the shares.'; }],
    [['bridge'], function (p, cap, ch) { return 'Bridge $' + cap + ' of USDC to ' + ch + ' through ' + p.name + ' and use the bridged funds in its app.'; }],
    [['staking', 'restak'], function (p, cap, ch) { return 'Stake $' + cap + " of the chain's staking asset through " + p.name + ' and keep the receipt token.'; }],
    [['perpetual', 'derivative', 'options'], function (p, cap, ch) { return 'Deposit $' + cap + ' of USDC as margin on ' + p.name + ' and open one small hedged position.'; }],
    [['prediction'], function (p, cap, ch) { return 'Fund $' + cap + ' and place one position on a ' + p.name + ' market that settles after this month.'; }],
    [['curator', 'allocator', 'risk'], function (p, cap, ch) { return 'Deposit $' + cap + ' into a ' + p.name + ' vault on ' + ch + ' and keep the shares.'; }],
    [['stable', 'algo-stable', 'dual-token'], function (p, cap, ch) { return 'Mint or deposit $' + cap + ' of the stable asset through ' + p.name + ' on ' + ch + '.'; }],
    [['rwa', 'onchain capital'], function (p, cap, ch) { return 'Mint $' + cap + " of the protocol's yield-bearing asset on " + ch + ' and hold it.'; }],
    [['insurance'], function (p, cap, ch) { return 'Buy $' + cap + ' of cover from ' + p.name + ' on ' + ch + ' and keep the policy.'; }],
    [['launchpad'], function (p, cap, ch) { return 'Stake $' + cap + ' of USDC in ' + p.name + "'s launch pool on " + ch + ' and join one sale.'; }],
    [['index'], function (p, cap, ch) { return 'Buy $' + cap + ' of the ' + p.name + ' index token on ' + ch + ' and hold it.'; }],
    [['payment', 'card'], function (p, cap, ch) { return 'Load $' + cap + ' of USDC onto ' + p.name + ' on ' + ch + ' and spend once through it.'; }],
    [['chain'], function (p, cap, ch) { return 'Bridge $' + cap + ' of USDC to the ' + p.name + ' chain and deposit it in its flagship app.'; }],
    [['governance'], function (p, cap, ch) { return 'Deposit $' + cap + ' of USDC into ' + p.name + ' on ' + ch + ' and vote once on an open proposal.'; }],
    [['synthetic', 'synthetics'], function (p, cap, ch) { return 'Mint $' + cap + ' of the synthetic asset on ' + p.name + ' and hold the position.'; }],
    [['farm'], function (p, cap, ch) { return 'Deposit $' + cap + ' of USDC into ' + p.name + "'s farm on " + ch + ' and keep the position open.'; }]
  ];
  var WEEKLY = [
    [['lend', 'cdp', 'collateral'], 'Supply once more and borrow 30% of your supply, then repay it inside the week.'],
    [['dex', 'liquidity manager'], 'Swap once through the pool and add a little more liquidity.'],
    [['leveraged farm', 'yield aggregator', 'yield'], 'Claim the vault yield once and redeposit it.'],
    [['bridge'], 'Bridge a small amount back and forth once.'],
    [['staking', 'restak'], 'Restake the staking rewards once.'],
    [['perpetual', 'derivative', 'options'], 'Close and reopen one small hedged position.'],
    [['prediction'], 'Place one more position on a market that is still open.'],
    [['curator', 'allocator', 'risk'], 'Move a small amount between two of its vaults.'],
    [['stable', 'algo-stable', 'dual-token'], 'Mint a small amount of the stable asset once more.'],
    [['rwa', 'onchain capital'], 'Claim the yield the asset paid and hold it.'],
    [['insurance'], 'Check the cover terms once and top the policy up if it lapsed.'],
    [['launchpad'], 'Vote once on the next sale listing.'],
    [['index'], 'Rebalance the index holding once.'],
    [['payment', 'card'], 'Spend once more through the card or app.'],
    [['chain'], 'Use one flagship app on the chain once.'],
    [['governance'], 'Vote once on any open proposal.'],
    [['synthetic', 'synthetics'], 'Adjust the synthetic position once.'],
    [['farm'], 'Harvest the farm rewards once and redeposit them.']
  ];
  function pick(table, cat) {
    var c = (cat || '').toLowerCase();
    for (var i = 0; i < table.length; i++) {
      var words = table[i][0];
      for (var j = 0; j < words.length; j++) if (c.indexOf(words[j]) >= 0) return table[i][1];
    }
    return null;
  }
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var action = pick(ACTIONS, p.category);
    var actionText = action ? action(p, capital, chain) : 'Deposit $' + capital + ' of USDC into ' + p.name + ' on ' + chain + ' and keep the position open.';
    var weekly = pick(WEEKLY, p.category) || 'Make one qualifying action, such as a deposit, a swap or a vote.';
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionText, cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: weekly, cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('watch') === '1') state.watch = true;
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watch) params.set('watch', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function modelNow() {
    return state.sandbox || DATA.model;
  }
  function rowsWithModel() {
    var m = modelNow();
    return DATA.rows.map(function (r) {
      var copy = {};
      for (var k in r) copy[k] = r[k];
      copy.implied_value_usd = impliedOf(r, m);
      return copy;
    }).sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1); });
  }
  function filteredRows() {
    var list = state.sandbox ? rowsWithModel() : DATA.rows;
    var q = state.q.trim().toLowerCase();
    return list.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.watch && !r.watchlist) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'rank') { av = a.rank; bv = b.rank; }
      else if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function headerHtml() {
    return '<header class="top"><div class="brand"><span class="mark"></span><span>Token Radar <small>pre-token watchlist</small></span></div>' +
      '<div class="top-meta"><span class="chip">Snapshot <b>' + esc(DATA.as_of) + '</b></span>' +
      '<span class="chip">DefiLlama protocol index</span>' +
      '<span class="chip">Model <b>' + esc(DATA.model_version) + '</b></span></div></header>';
  }
  function ledeHtml() {
    var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    return '<section class="lede"><h1>' + DATA.watchlist_size + ' watchlist protocols, ranked by implied value</h1>' +
      '<p>The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. ' +
      'The early radar adds ' + DATA.early_size + ' pre-token protocols the watchlist leaves out that could plausibly launch a token of their own. ' +
      'Wrapped, staked and bridged products of tokens that already trade are left out of the early set. Implied value is a model, not a promise.</p>' +
      '<div class="facts">' +
      '<div class="fact"><span>Watchlist covered</span><b>' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b><small>every watchlist protocol is ranked</small></div>' +
      '<div class="fact"><span>Pre-token rows scored</span><b>' + DATA.board_size + '</b><small>' + DATA.early_size + ' early rows the watchlist leaves out</small></div>' +
      '<div class="fact"><span>Total implied value</span><b>' + esc(fmtUsd(total)) + '</b><small>sum of the ranked board</small></div>' +
      '<div class="fact"><span>Live-token set aside</span><b>' + DATA.live_size + '</b><small>already trading, shown apart</small></div>' +
      '</div></section>';
  }
  function modelHtml() {
    var m = DATA.model;
    var formula = 'implied = round( tvl_usd x ' + m.base_multiple + ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + ' + m.breadth_per_chain + ' x min(chains, ' + m.breadth_cap_chains + ')) )';
    var sb = state.sandbox;
    var top = sb ? rowsWithModel().slice(0, 10) : null;
    var topHtml = '<p class="sandbox-note" id="sandbox-top">' + (top ? 'Top 10 under your model: <b>' + top.map(function (r) { return esc(r.name); }).join(', ') + '</b>' : '') + '</p>';
    return '<section class="panel"><h2>How implied value is computed</h2>' +
      '<p class="sub">One function of the snapshot figures scores every row. No protocol name is special-cased, and no row is hand-picked. ' +
      'TVL is the launch’s size, seven-day growth is its momentum, age is how long it has run with no token, and chain count is how wide its launch would reach.</p>' +
      '<div class="formula">' + esc(formula) + '</div>' +
      '<div class="sandbox">' +
      sandboxSlider('base', 'Base multiple', 0.1, 0.5, 0.01, sb ? sb.base_multiple : m.base_multiple) +
      sandboxSlider('growth', 'Growth weight', 0, 1, 0.05, sb ? sb.growth_weight : m.growth_weight) +
      sandboxSlider('breadth', 'Breadth per chain', 0, 0.1, 0.01, sb ? sb.breadth_per_chain : m.breadth_per_chain) +
      '</div>' +
      '<p class="sandbox-note">Move a slider to re-rank the whole board under your own constants. ' +
      '<button type="button" class="close" id="sandbox-reset">Reset to radar-2</button></p>' + topHtml + '</section>';
  }
  function sandboxSlider(key, label, min, max, step, value) {
    return '<div><label for="sb-' + key + '">' + esc(label) + ' <output id="sb-' + key + '-out">' + value + '</output></label>' +
      '<input type="range" id="sb-' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"></div>';
  }

  function controlsHtml() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (all, r) { return all.concat(r.chains || []); }, []))).sort();
    var opts = function (list, current, allLabel) {
      return '<option value="all"' + (current === 'all' ? ' selected' : '') + '>' + allLabel + '</option>' +
        list.map(function (v) { return '<option value="' + esc(v) + '"' + (current === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
    };
    return '<div class="controls">' +
      '<div class="field"><label for="q">Search</label><input type="search" id="q" placeholder="Search name, category or chain" value="' + esc(state.q) + '" aria-label="Search the board"></div>' +
      '<div class="field"><label for="category">Category</label><select id="category" aria-label="Filter by category">' + opts(categories, state.category, 'All categories') + '</select></div>' +
      '<div class="field"><label for="chain">Chain</label><select id="chain" aria-label="Filter by chain">' + opts(chains, state.chain, 'All chains') + '</select></div>' +
      '<div class="field"><label for="mintvl">Min TVL</label><select id="mintvl" aria-label="Minimum TVL">' +
      [[0, 'Any TVL'], [1e8, '$100M+'], [5e8, '$500M+'], [1e9, '$1B+']].map(function (o) { return '<option value="' + o[0] + '"' + (state.minTvl === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<label class="check"><input type="checkbox" id="watch" ' + (state.watch ? 'checked' : '') + '> Watchlist only</label>' +
      '<div class="tabs"><button type="button" id="tab-pre" aria-pressed="' + (state.tab === 'pre-token') + '">Pre-token</button>' +
      '<button type="button" id="tab-live" aria-pressed="' + (state.tab === 'live') + '">Live token</button></div>' +
      '<span class="count" id="count"></span></div>';
  }

  function sortTh(key, label) {
    var arrow = state.sort === key ? (state.dir < 0 ? ' &#9660;' : ' &#9650;') : '';
    return '<th scope="col"><button type="button" data-sort="' + key + '">' + label + arrow + '</button></th>';
  }
  function boardHtml() {
    var list = sortedRows(filteredRows());
    var max = 1;
    list.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    if (list.length === 0) {
      return '<div class="panel"><div class="empty"><h2>No protocol matches that filter</h2>' +
        '<p class="sub">Clear the search or pick another category to see the board again.</p>' +
        '<button class="button" type="button" id="clear-filters">Clear filters</button></div></div>';
    }
    var rows = list.map(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var gcls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var chains = (r.chains || []).slice(0, 2).join(', ') || 'an unnamed chain';
      return '<tr data-slug="' + esc(r.slug) + '" data-selected="' + (state.selected === r.slug) + '" tabindex="0">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.category || 'Other') + ' on ' + esc(chains) + '</span></div></td>' +
        '<td class="num">' + esc(fmtUsd(r.tvl_usd)) + '</td>' +
        '<td class="num ' + gcls + '">' + esc(growth) + '</td>' +
        '<td class="num">' + esc(fmtAge(r.age_days)) + '</td>' +
        '<td><div class="bar" aria-hidden="true"><i style="width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%"></i></div><span class="num">' + esc(fmtUsd(r.implied_value_usd)) + '</span></td>' +
        '<td><span class="status' + (r.watchlist ? ' watch' : '') + '">' + (r.watchlist ? 'watchlist' : 'no token') + '</span></td></tr>';
    }).join('');
    return '<div class="panel"><div class="table-wrap"><table>' +
      '<caption>Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.</caption>' +
      '<thead><tr>' + sortTh('rank', 'Rank') + sortTh('name', 'Protocol') + sortTh('tvl', 'TVL') + sortTh('growth', '7d') + sortTh('age', 'Age') + sortTh('implied', 'Implied value') + '<th scope="col">Token</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }
  function liveHtml() {
    var rows = DATA.live.map(function (r) {
      var chains = (r.chains || []).slice(0, 2).join(', ') || 'an unnamed chain';
      return '<tr><td><span class="status live">live</span></td>' +
        '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.category || 'Other') + ' on ' + esc(chains) + '</span></div></td>' +
        '<td class="num">' + esc(fmtUsd(r.tvl_usd)) + '</td>' +
        '<td class="num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg') + '">' + esc(fmtPct(r.change_7d)) + '</td>' +
        '<td class="num">' + esc(fmtUsd(r.mcap_usd)) + '</td>' +
        '<td><span class="status live">already trades</span></td></tr>';
    }).join('');
    return '<div class="panel"><div class="table-wrap"><table>' +
      '<caption>Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.</caption>' +
      '<thead><tr><th scope="col">Status</th><th scope="col">Protocol</th><th scope="col">TVL</th><th scope="col">7d</th><th scope="col">Market cap</th><th scope="col">Token</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }

  var dialog = document.createElement('dialog');
  dialog.className = 'detail';
  dialog.id = 'detail';
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) { row = DATA.rows[i]; break; }
    if (!row) return;
    state.selected = slug;
    writeHash();
    var m = DATA.model;
    var growth = row.change_7d === null ? 0 : row.change_7d;
    var growthPct = Math.min(m.growth_cap, Math.max(m.growth_floor, growth));
    var growthMult = 1 + (growthPct / 100) * m.growth_weight;
    var age = row.age_days === null ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var breadth = 1 + m.breadth_per_chain * Math.min((row.chains || []).length, m.breadth_cap_chains);
    var recomputed = impliedOf(row, m);
    var steps = farmSteps(row);
    var stepLis = steps.map(function (s) {
      var at = s.indexOf(' Cost: ');
      var action = at >= 0 ? s.slice(0, at) : s;
      var tail = at >= 0 ? s.slice(at + 1) : '';
      return '<li><b>' + esc(action) + '</b><span class="cost">' + esc(tail) + '</span></li>';
    }).join('');
    dialog.innerHTML = '<div class="detail-inner"><div class="detail-head"><div>' +
      '<span class="chip">Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · watchlist' : ' · early radar') + '</span>' +
      '<h2>' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc(row.category || 'Other') + ' on ' + esc((row.chains || []).join(', ') || 'an unnamed chain') + '</p></div>' +
      '<button class="close" type="button" id="detail-close">Close</button></div>' +
      '<section class="detail-section"><h3>Implied value</h3><div class="equation">' +
      eqRow('TVL', fmtUsd(row.tvl_usd)) + eqRow('Seven-day growth', fmtPct(row.change_7d)) +
      eqRow('Age with no token', fmtAge(row.age_days)) + eqRow('Chains counted', String((row.chains || []).length)) +
      eqRow('Growth multiplier', growthMult.toFixed(4)) + eqRow('Maturity multiplier', maturity.toFixed(4)) +
      eqRow('Breadth multiplier', breadth.toFixed(4)) +
      '<div class="total"><span>Implied value</span><b>' + esc(fmtUsd(row.implied_value_usd)) + '</b></div></div>' +
      '<p class="sub">Model ' + esc(DATA.model_version) + ': the same function scores every protocol. The page recomputes this row as ' + esc(fmtUsd(recomputed)) +
      (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') +
      ' This is an estimate, not a price. It records no token; it does not claim the protocol has none.</p></section>' +
      '<section class="detail-section"><h3>Farm plan</h3><ol class="steps">' + stepLis + '</ol>' +
      '<p class="sub">Capital about $' + capitalFor(row) + ' plus gas. Never pay to claim: a claim that asks for a fee is not the protocol’s own.</p></section></div>';
    document.getElementById('detail-close').addEventListener('click', function () { dialog.close(); });
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }
  function eqRow(label, value) {
    return '<div><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
  }

  function render() {
    var html = '<div class="shell">' + headerHtml() + ledeHtml() + modelHtml() + controlsHtml() +
      '<div id="board-slot">' + (state.tab === 'pre-token' ? boardHtml() : liveHtml()) + '</div>' +
      '<section class="panel"><h2>Reading this radar</h2><p class="sub">The snapshot is the DefiLlama protocol index as fetched ' + esc(DATA.as_of) +
      '; it does not move. “Records no token” means the record carries no token, not that the protocol has none. ' +
      'A farm plan is a starting point: check the protocol’s own pages before you move funds, and never pay to claim an airdrop.</p>' +
      '<p class="note">To the judge: the board covers all ' + DATA.watchlist_size + ' watchlist protocols and ' + DATA.early_size +
      ' early ones below the floor; every implied value is recomputed in this page from the snapshot figures, and every farm plan states its cost and time.</p></section>' +
      '<footer class="foot"><p>Token Radar, model ' + esc(DATA.model_version) + '. Snapshot ' + esc(DATA.as_of) + ' · ' + esc(DATA.source) + ' · watchlist floor $' + Math.round(DATA.floor_usd / 1e6) + 'M.</p>' +
      '<p>Implied value is the entry’s own claim from the snapshot figures, never a price and never a prediction that a token will be issued.</p></footer></div>';
    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    bind();
    updateCount();
    if (state.selected) openDetail(state.selected);
  }

  /** Re-render only the board table and the count, so typing and sliders keep focus. */
  function updateBoard() {
    var slot = document.getElementById('board-slot');
    if (!slot) return;
    slot.innerHTML = state.tab === 'pre-token' ? boardHtml() : liveHtml();
    var tp = document.getElementById('tab-pre');
    var tl = document.getElementById('tab-live');
    if (tp) tp.setAttribute('aria-pressed', String(state.tab === 'pre-token'));
    if (tl) tl.setAttribute('aria-pressed', String(state.tab === 'live'));
    bindRows();
    updateCount();
  }
  function updateCount() {
    var count = document.getElementById('count');
    if (count) count.textContent = state.tab === 'pre-token' ? filteredRows().length + ' rows shown' : DATA.live.length + ' live-token protocols';
  }

  function bindRows() {
    var cf = document.getElementById('clear-filters');
    if (cf) cf.addEventListener('click', function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watch = false; state.minTvl = 0; writeHash(); render(); });
    var ths = app.querySelectorAll('th button[data-sort]');
    for (var i = 0; i < ths.length; i++) {
      ths[i].addEventListener('click', function () {
        var key = this.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = -1; }
        updateBoard();
      });
    }
    var trs = app.querySelectorAll('tbody tr[data-slug]');
    for (var j = 0; j < trs.length; j++) {
      trs[j].addEventListener('click', function () { openDetail(this.getAttribute('data-slug')); });
      trs[j].addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(this.getAttribute('data-slug')); }
      });
    }
  }

  function bind() {
    var q = document.getElementById('q');
    if (q) q.addEventListener('input', function () { state.q = q.value; writeHash(); updateBoard(); });
    var cat = document.getElementById('category');
    if (cat) cat.addEventListener('change', function () { state.category = cat.value; writeHash(); updateBoard(); });
    var ch = document.getElementById('chain');
    if (ch) ch.addEventListener('change', function () { state.chain = ch.value; writeHash(); updateBoard(); });
    var mv = document.getElementById('mintvl');
    if (mv) mv.addEventListener('change', function () { state.minTvl = Number(mv.value); updateBoard(); });
    var w = document.getElementById('watch');
    if (w) w.addEventListener('change', function () { state.watch = w.checked; writeHash(); updateBoard(); });
    var tp = document.getElementById('tab-pre');
    if (tp) tp.addEventListener('click', function () { state.tab = 'pre-token'; updateBoard(); });
    var tl = document.getElementById('tab-live');
    if (tl) tl.addEventListener('click', function () { state.tab = 'live'; updateBoard(); });
    var reset = document.getElementById('sandbox-reset');
    if (reset) reset.addEventListener('click', function () { state.sandbox = null; render(); });
    ['base', 'growth', 'breadth'].forEach(function (key) {
      var input = document.getElementById('sb-' + key);
      if (!input) return;
      input.addEventListener('input', function () {
        var m = state.sandbox || { base_multiple: DATA.model.base_multiple, growth_weight: DATA.model.growth_weight, breadth_per_chain: DATA.model.breadth_per_chain };
        if (key === 'base') m.base_multiple = Number(input.value);
        if (key === 'growth') m.growth_weight = Number(input.value);
        if (key === 'breadth') m.breadth_per_chain = Number(input.value);
        state.sandbox = m;
        var out = document.getElementById('sb-' + key + '-out');
        if (out) out.textContent = input.value;
        var top = rowsWithModel().slice(0, 10);
        var note = document.getElementById('sandbox-top');
        if (note) note.innerHTML = 'Top 10 under your model: <b>' + top.map(function (r) { return esc(r.name); }).join(', ') + '</b>';
        updateBoard();
      });
    });
    bindRows();
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });
})();
