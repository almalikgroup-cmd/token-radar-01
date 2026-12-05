// Token Radar dashboard: renders window.RADAR (written by main.ts) as a sortable,
// filterable board with a per-protocol detail view and a live model sandbox.
// No network, no framework: the page reads only data.js, which sits next to it.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) { document.getElementById('meta').textContent = 'data.js is missing.'; return; }

  var BASE = 0.25, GROWTH_W = 0.6, CAP_DAYS = 1460;
  var state = { q: '', cat: '', chain: '', watch: false, sort: 'value', tab: 'pre', sandbox: false };
  var rows = R.rows.slice();
  var maxValue = rows.length ? rows[0].implied_value_usd : 1;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  }
  function ageFmt(d) {
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return d + 'd';
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function implied(r, base, gw, cap) {
    var g = r.change_7d === null ? 0 : r.change_7d;
    var growth = 1 + (clamp(g, -80, 200) / 100) * gw;
    var maturity = 0.55 + (Math.min(r.age_days, cap) / cap) * 0.55;
    return Math.max(1, Math.round(r.tvl_usd * base * growth * maturity * r.breadth));
  }

  // ---- header + stats ------------------------------------------------------
  var watchCount = rows.filter(function (r) { return r.watchlist; }).length;
  $('meta').innerHTML = 'Snapshot <b>' + esc(R.as_of) + '</b> · floor ' + esc(money(R.floor_usd)) +
    ' · ' + esc(R.rows.length + R.set_aside.length) + ' pre-token protocols scanned';
  var ages = rows.map(function (r) { return r.age_days; }).sort(function (a, b) { return a - b; });
  var medianAge = ages.length ? ages[Math.floor(ages.length / 2)] : 0;
  var byCat = {};
  rows.forEach(function (r) { byCat[r.category || 'Unknown'] = (byCat[r.category || 'Unknown'] || 0) + r.implied_value_usd; });
  var topCat = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; })[0] || '—';
  $('stats').innerHTML = [
    ['Ranked', rows.length + ''],
    ['Total implied value', money(R.total_implied_usd)],
    ['Watchlist covered', watchCount + ' / ' + R.watchlist_count],
    ['Median age, no token', ageFmt(medianAge)],
    ['Top category', esc(topCat)],
  ].map(function (s) { return '<div class="stat"><div class="n">' + s[1] + '</div><div class="l">' + s[0] + '</div></div>'; }).join('');

  // ---- filter selects ------------------------------------------------------
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  Object.keys(cats).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('cat').appendChild(o);
  });
  Object.keys(chains).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('chain').appendChild(o);
  });

  // ---- table ---------------------------------------------------------------
  var current = [];
  function filtered() {
    var list = rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) === -1 && r.slug.toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });
    var key = state.sort;
    var val = function (r) {
      return state.sandbox ? implied(r, BASE, GROWTH_W, CAP_DAYS) : r.implied_value_usd;
    };
    if (key === 'value') list.sort(function (a, b) { return val(b) - val(a) || (a.slug < b.slug ? -1 : 1); });
    else if (key === 'tvl') list.sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    else if (key === 'growth') list.sort(function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); });
    else if (key === 'age') list.sort(function (a, b) { return b.age_days - a.age_days; });
    return list;
  }
  function render() {
    var tbody = $('rows');
    if (state.tab !== 'pre') { tbody.innerHTML = ''; renderAlt(); return; }
    $('altview').hidden = true;
    var list = filtered();
    current = list;
    var val = function (r) { return state.sandbox ? implied(r, BASE, GROWTH_W, CAP_DAYS) : r.implied_value_usd; };
    tbody.innerHTML = list.map(function (r, i) {
      var v = val(r);
      var g = r.change_7d === null ? '—' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%';
      var gc = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'up' : 'down');
      var ch = r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '');
      var rank = state.sort === 'value' ? i + 1 : r.rank;
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="rank r' + rank + '">' + rank + '</td>' +
        '<td class="name">' + esc(r.name) + (r.watchlist ? '<span class="badge">WATCH</span>' : '') + '</td>' +
        '<td class="cat">' + esc(r.category || '—') + '</td>' +
        '<td class="chains">' + esc(ch) + '</td>' +
        '<td class="num">' + esc(money(r.tvl_usd)) + '</td>' +
        '<td class="num ' + gc + '">' + g + '</td>' +
        '<td class="num">' + ageFmt(r.age_days) + '</td>' +
        '<td class="num"><b>' + esc(money(v)) + '</b></td>' +
        '<td class="bar"><i style="width:' + Math.max(2, Math.round((v / maxValue) * 100)) + '%"></i></td></tr>';
    }).join('');
    $('count').textContent = 'Showing ' + list.length + ' of ' + rows.length + ' ranked protocols · ' +
      watchCount + ' of ' + R.watchlist_count + ' watchlist entries covered' +
      (state.sandbox ? ' · sandbox ranking (not radar-2)' : '');
    tbody.querySelectorAll('tr').forEach(function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  // ---- alternate views -----------------------------------------------------
  function renderAlt() {
    var view = $('altview');
    view.hidden = false;
    $('count').textContent = '';
    if (state.tab === 'live') {
      view.innerHTML = '<h2 style="margin:6px 0">Already trading — for contrast</h2>' +
        '<p style="color:var(--muted)">These protocols already have a token, so the radar does not rank them. ' +
        'They are here so a reader can check the board against what the market already priced.</p>' +
        R.live.map(function (p) {
          return '<div class="card"><h3>' + esc(p.name) + '</h3><p>Market cap <span class="val">' +
            esc(p.mcap_usd === null ? 'not recorded' : money(p.mcap_usd)) + '</span> · TVL <span class="val">' +
            esc(money(p.tvl_usd)) + '</span> · 7d <span class="val">' +
            esc(p.change_7d === null ? '—' : p.change_7d.toFixed(1) + '%') + '</span></p></div>';
        }).join('');
    } else {
      view.innerHTML = '<h2 style="margin:6px 0">Set aside — products of tokens that already trade</h2>' +
        '<p style="color:var(--muted)">The watchlist rule, applied to the whole board: bridges, liquid ' +
        'staking, wrapped or staked products, versioned names and exchange products are not launches. ' +
        esc(R.set_aside.length) + ' pre-token protocols were set aside; the count is shown so the ' +
        'exclusion can be checked, not hidden.</p>' +
        R.set_aside.map(function (p) {
          return '<div class="card"><h3>' + esc(p.name) + '</h3><p class="reason">' + esc(p.reason) + '</p></div>';
        }).join('');
    }
  }

  // ---- detail dialog -------------------------------------------------------
  function openDetail(slug) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    var v = state.sandbox ? implied(r, BASE, GROWTH_W, CAP_DAYS) : r.implied_value_usd;
    var steps = r.farm_steps.map(function (s) {
      var t = esc(s);
      t = t.replace(/Cost: ([^.]+\.)/g, '<b>Cost: $1</b>').replace(/Time: ([^.]+\.)/g, '<b>Time: $1</b>');
      return '<li>' + t + '</li>';
    }).join('');
    var g = r.change_7d === null ? 'no 7-day change recorded' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '% over 7 days';
    $('detail-body').innerHTML =
      '<h2>' + esc(r.name) + (r.watchlist ? ' <span class="badge">WATCHLIST</span>' : '') + '</h2>' +
      '<p class="rankline">Rank <b>#' + r.rank + '</b> · implied value <b>' + esc(money(v)) + '</b></p>' +
      '<div class="facts"><span>TVL <b>' + esc(money(r.tvl_usd)) + '</b></span>' +
      '<span>7d <b>' + esc(g) + '</b></span>' +
      '<span>Age <b>' + ageFmt(r.age_days) + ' with no token</b></span>' +
      '<span>Chains <b>' + esc(r.chains.join(', ')) + '</b></span>' +
      '<span>Category <b>' + esc(r.category || '—') + '</b></span></div>' +
      '<div class="breakdown">implied = ' + esc(money(r.tvl_usd)) + ' x 0.25 x ' + r.growth.toFixed(3) +
      ' (growth) x ' + r.maturity.toFixed(3) + ' (maturity) x ' + r.breadth.toFixed(2) +
      ' (breadth)\n        = ' + esc(money(r.implied_value_usd)) + '</div>' +
      '<p class="why">' + esc(r.name) + ' ranks #' + r.rank + ' because ' + esc(money(r.tvl_usd)) +
      ' of TVL has run ' + ageFmt(r.age_days) + ' with no token recorded, across ' + r.chains.length +
      ' chain' + (r.chains.length === 1 ? '' : 's') + '.</p>' +
      '<h3>Farm plan — six steps</h3><ol>' + steps + '</ol>';
    var d = $('detail');
    if (!d.open) d.showModal();
  }

  // ---- sandbox -------------------------------------------------------------
  function syncSandbox() {
    var base = parseFloat($('base').value), gw = parseFloat($('growth').value), cap = parseInt($('cap').value, 10);
    BASE = base; GROWTH_W = gw; CAP_DAYS = cap;
    $('base-val').textContent = base.toFixed(2);
    $('growth-val').textContent = gw.toFixed(1);
    $('cap-val').textContent = (cap / 365).toFixed(cap % 365 === 0 ? 0 : 1) + ' years';
    state.sandbox = !(base === 0.25 && gw === 0.6 && cap === 1460);
    $('sandbox-note').textContent = state.sandbox
      ? 'Sandbox ranking: base ' + base.toFixed(2) + ', growth weight ' + gw.toFixed(1) + ', maturity cap ' + Math.round(cap / 365) + 'y — the published radar-2 values are unchanged in board.json.'
      : 'Showing the published radar-2 ranking.';
    render();
  }
  ['base', 'growth', 'cap'].forEach(function (id) { $(id).addEventListener('input', syncSandbox); });
  $('reset').addEventListener('click', function () {
    $('base').value = '0.25'; $('growth').value = '0.6'; $('cap').value = '1460'; syncSandbox();
  });

  // ---- controls ------------------------------------------------------------
  function setTab(tab) {
    state.tab = tab;
    ['pre', 'live', 'set'].forEach(function (t) {
      $('tab-' + t).setAttribute('aria-selected', t === tab ? 'true' : 'false');
    });
    $('board').style.display = tab === 'pre' ? '' : 'none';
    render();
  }
  $('tab-pre').addEventListener('click', function () { setTab('pre'); });
  $('tab-live').addEventListener('click', function () { setTab('live'); });
  $('tab-set').addEventListener('click', function () { setTab('set'); });
  $('q').addEventListener('input', function () { state.q = $('q').value; render(); });
  $('cat').addEventListener('change', function () { state.cat = $('cat').value; render(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; render(); });
  $('watch').addEventListener('change', function () { state.watch = $('watch').checked; render(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; render(); });
  document.querySelectorAll('thead th[data-k]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-k');
      var map = { rank: 'value', value: 'value', tvl: 'tvl', g7: 'growth', age: 'age' };
      if (map[k]) { state.sort = map[k]; $('sort').value = state.sort; render(); }
    });
  });

  // ---- deep links + screenshot hooks ---------------------------------------
  var params = new URLSearchParams(location.search);
  var shot = params.get('shot');
  var hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('q')) { state.q = hash.get('q'); $('q').value = state.q; }
  if (hash.get('cat')) { state.cat = hash.get('cat'); $('cat').value = state.cat; }
  if (hash.get('chain')) { state.chain = hash.get('chain'); $('chain').value = state.chain; }
  if (hash.get('watch') === '1') { state.watch = true; $('watch').checked = true; }
  if (hash.get('sort')) { state.sort = hash.get('sort'); $('sort').value = state.sort; }
  if (shot === 'filters') { state.cat = 'Risk Curators'; $('cat').value = state.cat; }
  render();
  if (shot === 'detail') {
    var slug = params.get('slug') || (rows[0] && rows[0].slug);
    if (slug) openDetail(slug);
  } else if (shot === 'live') {
    setTab('live');
  } else if (hash.get('p')) {
    openDetail(hash.get('p'));
  } else if (hash.get('tab')) {
    setTab(hash.get('tab'));
  }
})();
