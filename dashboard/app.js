/* The radar's page: it reads window.RADAR (written by main.ts) and renders the board, a detail view
   for every protocol, the filters above it and the model's own measurement below. No network, no build. */
(() => {
  'use strict';
  const R = window.RADAR;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  };

  const money = (v) => {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1e9) return `$${(v / 1e9).toFixed(a >= 1e10 ? 1 : 2)}B`;
    if (a >= 1e6) return `$${(v / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
    if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}k`;
    return `$${Math.round(v)}`;
  };
  const full = (v) => '$' + Math.round(v).toLocaleString('en-US');
  const pct = (v) => (v === null || v === undefined || !isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);
  const age = (d) => {
    if (d === null || d === undefined) return 'unlisted';
    if (d >= 730) return `${(d / 365).toFixed(1)} yrs`;
    if (d >= 60) return `${Math.round(d / 30.4)} mo`;
    return `${Math.round(d)} d`;
  };
  const share = (p) => `${Math.round(p * 100)}%`;

  /* ---------- state ---------- */
  const state = { q: '', cat: '', chain: '', view: 'all', sort: 'value', open: null };

  const rows = R.rows.map((r) => ({ ...r, hay: `${r.name} ${r.slug} ${r.category || ''} ${r.chains.join(' ')}`.toLowerCase() }));

  /* ---------- header ---------- */
  $('meta').append(
    el('div', null, `Snapshot ${R.as_of}`),
    el('div', null, `${R.watchlist_size} on the watchlist · ${R.board_size} ranked`),
  );
  const badge = el('span', 'badge', `${R.model_version} · ${R.comparable_size} comparables`);
  $('meta').append(badge);

  /* ---------- kpis ---------- */
  const byFarm = [...rows].sort((a, b) => b.expected_farm_usd - a.expected_farm_usd);
  const byValue = [...rows].sort((a, b) => b.implied_value_usd - a.implied_value_usd);
  const preTvl = rows.reduce((a, r) => a + r.tvl_usd, 0);
  const top = byFarm[0];
  const kpis = [
    { k: 'Best farm pick', v: top ? money(top.expected_farm_usd) : '—', s: top ? `${top.name} · expected on a ${full(top.capital_usd)} ticket` : '', hot: true },
    { k: 'Largest implied launch', v: byValue[0] ? money(byValue[0].implied_value_usd) : '—', s: byValue[0] ? `${byValue[0].name} · ${byValue[0].category || 'other'}` : '' },
    { k: 'Pre-token TVL on the board', v: money(preTvl), s: `${rows.length} protocols · ${R.watchlist_size} above the house floor` },
    { k: 'Price of TVL, global', v: `${R.global_multiple.toFixed(2)}×`, s: `median mcap ÷ TVL over ${R.comparable_size} live protocols` },
  ];
  for (const k of kpis) {
    const c = el('div', 'kpi' + (k.hot ? ' hot' : ''));
    c.append(el('div', 'k', k.k), el('div', 'v', k.v), el('div', 's', k.s));
    $('kpis').append(c);
  }

  /* ---------- filters ---------- */
  const cats = [...new Set(rows.map((r) => r.category || 'Other'))].sort();
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  const all = el('option', null, 'All categories');
  all.value = '';
  $('cat').append(all);
  for (const c of cats) {
    const o = el('option', null, c);
    o.value = c;
    $('cat').append(o);
  }
  const allc = el('option', null, 'All chains');
  allc.value = '';
  $('chain').append(allc);
  for (const c of chains) {
    const o = el('option', null, c);
    o.value = c;
    $('chain').append(o);
  }

  $('q').addEventListener('input', (e) => {
    state.q = e.target.value.trim().toLowerCase();
    render();
  });
  $('cat').addEventListener('change', (e) => {
    state.cat = e.target.value;
    render();
  });
  $('chain').addEventListener('change', (e) => {
    state.chain = e.target.value;
    render();
  });
  $('sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    render();
  });
  $('view').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]');
    if (!b) return;
    state.view = b.dataset.view;
    [...$('view').children].forEach((x) => x.classList.toggle('on', x === b));
    render();
  });

  /* ---------- table ---------- */
  const sorters = {
    value: (a, b) => b.implied_value_usd - a.implied_value_usd,
    farm: (a, b) => b.expected_farm_usd - a.expected_farm_usd,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    growth: (a, b) => (b.change_7d ?? -999) - (a.change_7d ?? -999),
    age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
    prob: (a, b) => b.launch_probability - a.launch_probability,
  };

  let shown = [];
  function render() {
    const list = rows
      .filter((r) => (state.view === 'all' ? true : state.view === 'watchlist' ? r.watchlist : !r.watchlist))
      .filter((r) => (state.cat ? (r.category || 'Other') === state.cat : true))
      .filter((r) => (state.chain ? r.chains.includes(state.chain) : true))
      .filter((r) => (state.q ? r.hay.includes(state.q) : true))
      .sort(sorters[state.sort] || sorters.value);
    shown = list;
    const body = $('rows');
    body.textContent = '';
    const cap = Math.min(list.length, 300);
    for (let i = 0; i < cap; i++) body.append(rowNode(list[i]));
    $('empty').hidden = list.length !== 0;
    $('count').textContent = `${list.length} of ${rows.length} rows${list.length > cap ? ` · showing ${cap}` : ''}`;
  }

  function rowNode(r) {
    const tr = el('tr');
    if (state.open === r.slug) tr.classList.add('sel');
    tr.addEventListener('click', () => open(r));
    tr.append(el('td', 'rank', String(r.rank)));

    const name = el('td');
    const wrap = el('div', 'pname', r.name);
    wrap.append(el('span', 'sub', `${r.chains.slice(0, 2).join(' · ')}${r.chains.length > 2 ? ` +${r.chains.length - 2}` : ''}${r.watchlist ? ' · watchlist' : ''}`));
    name.append(wrap);
    tr.append(name);

    const cat = el('td');
    cat.append(el('span', 'chip', r.category || 'Other'));
    tr.append(cat);

    tr.append(el('td', 'r num', money(r.tvl_usd)));

    const g = el('td', 'r num');
    const gv = r.change_7d;
    g.append(el('span', gv === null ? 'flat' : gv > 0 ? 'up' : gv < 0 ? 'down' : 'flat', pct(gv)));
    if (gv !== null) {
      const bar = el('span', 'bar');
      const i = el('i');
      const w = Math.min(46, (Math.abs(gv) / 25) * 46);
      i.style.width = `${Math.max(2, w)}px`;
      i.style.background = gv >= 0 ? 'var(--mint)' : 'var(--rose)';
      bar.append(i);
      g.append(bar);
    }
    tr.append(g);

    tr.append(el('td', 'r num', age(r.age_days)));

    const v = el('td', 'r');
    v.append(el('span', 'num big', money(r.implied_value_usd)));
    tr.append(v);

    const p = el('td', 'r num');
    p.append(el('span', null, share(r.launch_probability)));
    const meter = el('span', 'meter');
    const pi = el('i');
    pi.style.width = `${Math.round(r.launch_probability * 44)}px`;
    meter.append(pi);
    p.append(meter);
    tr.append(p);

    const f = el('td', 'r');
    const fw = el('span', 'farm num', money(r.expected_farm_usd));
    fw.append(el('span', 'per', `/ ${money(r.capital_usd)}`));
    f.append(fw);
    tr.append(f);
    return tr;
  }

  /* ---------- detail ---------- */
  function open(r) {
    state.open = r.slug;
    const d = $('detail');
    d.textContent = '';
    const close = el('button', 'close', '×');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', shut);
    d.append(close);

    d.append(el('h2', null, r.name), el('div', 'slug', r.slug));
    const chips = el('div', 'rowchips');
    chips.append(el('span', 'chip', r.category || 'Other'));
    for (const c of r.chains.slice(0, 5)) chips.append(el('span', 'chip', c));
    if (r.chains.length > 5) chips.append(el('span', 'chip', `+${r.chains.length - 5}`));
    if (r.watchlist) chips.append(el('span', 'chip', 'house watchlist'));
    d.append(chips);

    d.append(el('div', 'bigval', full(r.implied_value_usd)));
    d.append(el('div', 'bigsub', `implied launch value · ${r.multiple.toFixed(2)}× its TVL · ${share(r.launch_probability)} odds it launches at all`));
    const vs = r.category_multiple >= R.global_multiple ? 'above' : 'below';
    d.append(el('p', 'warn', `${r.category || 'Its category'} already trades at ${r.category_multiple.toFixed(2)}× TVL across ${r.category_comparables} live comparables, ${vs} the snapshot-wide ${R.global_multiple.toFixed(2)}×. That measured price, not a guess, is what the row's multiple starts from.`));

    d.append(el('h4', null, 'The arithmetic, on this protocol'));
    const f = el('div', 'formula');
    const line = (lbl, val, res) => {
      const row = el('div');
      row.append(el('span', 'lbl', lbl + ' '), el('span', res ? 'res' : 'val', val));
      return row;
    };
    f.append(
      line('TVL', money(r.tvl_usd)),
      line('× category multiple', `${r.category_multiple.toFixed(3)}× (${r.category_comparables} comparables in ${r.category || 'Other'})`),
      line('× chain multiple', r.chain_comparables ? `${r.chain_multiple.toFixed(3)}× (${r.chain_comparables} comparables on ${r.chains[0]})` : `1.000× (no comparables on ${r.chains[0] || 'its chain'}, left neutral)`),
      line('× flow (7d)', `${r.growth_multiplier.toFixed(3)}× on ${pct(r.change_7d)}`),
      line('× maturity', `${r.maturity_multiplier.toFixed(3)}× after ${age(r.age_days)} without a token`),
      line('= implied value', full(r.implied_value_usd), true),
    );
    d.append(f);

    d.append(el('h4', null, 'If you farm it'));
    const stats = el('div', 'stats');
    const stat = (k, v) => {
      const s = el('div', 'stat');
      s.append(el('div', 'k', k), el('div', 'v', v));
      return s;
    };
    stats.append(
      stat('Ticket', money(r.capital_usd)),
      stat('Expected return', money(r.expected_farm_usd)),
      stat('Hold', `${r.hold_days} days`),
      stat('Launch odds', share(r.launch_probability)),
    );
    d.append(stats);

    const risk = r.tvl_usd > 1e9
      ? 'Size cuts the smart-contract risk and raises the competition: a larger ticket is needed for the same share of a snapshot.'
      : r.age_days !== null && r.age_days < 180
        ? 'A young protocol: the code has had little time under attack and the team is still shipping, so treat the deposit as venture capital.'
        : 'A mid-sized protocol with a settled record: the main risks are an unannounced snapshot and a token that launches on another chain.';
    d.append(el('p', 'warn', risk));

    const list = el('ol', 'steps');
    for (const s of r.plan) {
      const li = el('li', null, s.text);
      const tags = el('span', 'tags');
      tags.append(el('em', null, s.cost), el('em', null, s.time));
      li.append(tags);
      list.append(li);
    }
    d.append(list);
    d.append(el('p', 'warn', 'Expected return assumes 12% of the implied value reaches users, a square-root share of TVL for a $1,000 ticket, and the launch odds above. It is a model, not a promise: size the ticket so a total loss changes nothing.'));

    $('veil').classList.add('on');
    d.classList.add('on');
    d.setAttribute('aria-hidden', 'false');
    d.scrollTop = 0;
    render();
  }

  function shut() {
    state.open = null;
    $('detail').classList.remove('on');
    $('detail').setAttribute('aria-hidden', 'true');
    $('veil').classList.remove('on');
    render();
  }
  $('veil').addEventListener('click', shut);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.open) shut();
  });

  /* ---------- the model's own measurement ---------- */
  $('m-comp').textContent = String(R.comparable_size);
  $('m-global').textContent = R.global_multiple.toFixed(2);
  $('source').textContent = `Source: ${R.source}. The watchlist floor is ${full(R.floor_usd)} of TVL; the board carries every watchlist protocol plus the ${R.early_size} largest pre-token protocols below it. ${R.live.length} live protocols are read only as comparables.`;
  const tbody = $('cats').querySelector('tbody');
  for (const c of R.categories.slice(0, 14)) {
    const tr = el('tr');
    tr.append(el('td', null, c.category));
    tr.append(el('td', 'r num', String(c.comparables)));
    tr.append(el('td', 'r num', c.comparables ? `${c.median_multiple.toFixed(2)}×` : '—'));
    tr.append(el('td', 'r num', `${c.shrunk_multiple.toFixed(2)}×`));
    tr.append(el('td', 'r num', money(c.pre_token_tvl)));
    tbody.append(tr);
  }

  render();
})();
