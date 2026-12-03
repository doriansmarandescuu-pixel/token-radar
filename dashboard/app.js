/* The radar's page. It reads window.RADAR (written by main.ts) and renders: the three picks, the four
   headline figures, the board with its filters, the comparables the multiples were measured from, the method
   with its category chart, and a detail view per protocol with the arithmetic of its own row. No network, no
   framework, no build step: everything below runs from data.js. */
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

  const rows = R.rows.map((r) => ({ ...r, hay: `${r.name} ${r.slug} ${r.category || ''} ${r.chains.join(' ')}`.toLowerCase() }));
  const state = { q: '', cat: '', chain: '', view: 'all', sort: 'value', open: null, tab: 'radar' };

  /* header */
  $('meta').append(
    el('div', null, `Snapshot ${R.as_of}`),
    el('div', null, `${R.watchlist_size} on the watchlist · ${R.board_size} ranked · ${R.comparable_size} comparables`),
    el('span', 'badge', R.model_version),
  );
  $('n-radar').textContent = String(R.board_size);
  $('n-book').textContent = String(R.live.length);

  /* picks: the three answers a reader wants first */
  const bestFarm = [...rows].sort((a, b) => b.expected_farm_usd - a.expected_farm_usd)[0];
  const bestValue = [...rows].sort((a, b) => b.implied_value_usd - a.implied_value_usd)[0];
  const mostOverdue = [...rows].filter((r) => r.age_days !== null).sort((a, b) => b.age_days - a.age_days)[0];
  const picks = [
    { k: 'Best farm return', v: bestFarm ? money(bestFarm.expected_farm_usd) : '—', n: bestFarm ? bestFarm.name : '', why: bestFarm ? `on a ${money(bestFarm.capital_usd)} ticket · ${share(bestFarm.launch_probability)} launch odds` : '', r: bestFarm },
    { k: 'Largest implied launch', v: bestValue ? money(bestValue.implied_value_usd) : '—', n: bestValue ? bestValue.name : '', why: bestValue ? `${bestValue.multiple.toFixed(2)}× its TVL · ${bestValue.category || 'other'}` : '', r: bestValue },
    { k: 'Longest without a token', v: mostOverdue ? age(mostOverdue.age_days) : '—', n: mostOverdue ? mostOverdue.name : '', why: mostOverdue ? `${money(mostOverdue.tvl_usd)} TVL · ${share(mostOverdue.launch_probability)} launch odds` : '', r: mostOverdue },
  ];
  for (const p of picks) {
    const b = el('button', 'pick-card');
    b.type = 'button';
    b.append(el('span', 'k', p.k), el('span', 'v', p.v), el('span', 'n', p.n), el('span', 'why', p.why), el('span', 'rk', p.r ? `#${p.r.rank}` : ''));
    b.addEventListener('click', () => p.r && open(p.r));
    $('picks').append(b);
  }

  /* kpis */
  const preTvl = rows.reduce((a, r) => a + r.tvl_usd, 0);
  const kpis = [
    { k: 'Pre-token TVL on the board', v: money(preTvl), s: `${rows.length} protocols · ${R.watchlist_size} above the house floor` },
    { k: 'Price of TVL, global', v: `${R.global_multiple.toFixed(2)}×`, s: `median market cap ÷ TVL, ${R.comparable_size} live protocols` },
    { k: 'Median implied multiple', v: `${[...rows].sort((a, b) => a.multiple - b.multiple)[Math.floor(rows.length / 2)].multiple.toFixed(2)}×`, s: 'what the board pays for TVL on average' },
    { k: 'Median launch odds', v: share([...rows].sort((a, b) => a.launch_probability - b.launch_probability)[Math.floor(rows.length / 2)].launch_probability), s: 'from category habits, age, flow and size' },
  ];
  for (const k of kpis) {
    const c = el('div', 'kpi');
    c.append(el('div', 'k', k.k), el('div', 'v', k.v), el('div', 's', k.s));
    $('kpis').append(c);
  }

  /* tabs */
  const panes = { radar: $('radar'), book: $('book'), method: $('method') };
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    state.tab = b.dataset.tab;
    [...$('tabs').children].forEach((x) => x.classList.toggle('on', x === b));
    for (const [k, v] of Object.entries(panes)) v.hidden = k !== state.tab;
    $('controls').style.display = state.tab === 'radar' ? '' : 'none';
  });

  /* filters */
  const cats = [...new Set(rows.map((r) => r.category || 'Other'))].sort();
  const chains = [...new Set(rows.flatMap((r) => r.chains))].sort();
  const opt = (v, t) => {
    const o = el('option', null, t);
    o.value = v;
    return o;
  };
  $('cat').append(opt('', 'All categories'), ...cats.map((c) => opt(c, c)));
  $('chain').append(opt('', 'All chains'), ...chains.map((c) => opt(c, c)));
  $('q').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); render(); });
  $('cat').addEventListener('change', (e) => { state.cat = e.target.value; render(); });
  $('chain').addEventListener('change', (e) => { state.chain = e.target.value; render(); });
  $('sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
  $('view').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]');
    if (!b) return;
    state.view = b.dataset.view;
    [...$('view').children].forEach((x) => x.classList.toggle('on', x === b));
    render();
  });

  const sorters = {
    value: (a, b) => b.implied_value_usd - a.implied_value_usd,
    farm: (a, b) => b.expected_farm_usd - a.expected_farm_usd,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    growth: (a, b) => (b.change_7d ?? -999) - (a.change_7d ?? -999),
    age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
    prob: (a, b) => b.launch_probability - a.launch_probability,
  };

  function render() {
    const list = rows
      .filter((r) => (state.view === 'all' ? true : state.view === 'watchlist' ? r.watchlist : !r.watchlist))
      .filter((r) => (state.cat ? (r.category || 'Other') === state.cat : true))
      .filter((r) => (state.chain ? r.chains.includes(state.chain) : true))
      .filter((r) => (state.q ? r.hay.includes(state.q) : true))
      .sort(sorters[state.sort] || sorters.value);
    const body = $('rows');
    body.textContent = '';
    const cap = Math.min(list.length, 300);
    const top = list.length ? Math.max(...list.map((r) => r.implied_value_usd)) : 1;
    for (let i = 0; i < cap; i++) body.append(rowNode(list[i], top));
    $('empty').hidden = list.length !== 0;
    $('count').textContent = `${list.length} of ${rows.length} rows${list.length > cap ? ` · showing ${cap}` : ''}`;
  }

  function rowNode(r, topValue) {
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
      i.style.width = `${Math.max(2, Math.min(46, (Math.abs(gv) / 25) * 46))}px`;
      i.style.background = gv >= 0 ? 'var(--mint)' : 'var(--rose)';
      bar.append(i);
      g.append(bar);
    }
    tr.append(g);

    tr.append(el('td', 'r num', age(r.age_days)));

    const v = el('td', 'r');
    v.append(el('span', 'num big', money(r.implied_value_usd)));
    const vbar = el('span', 'bar');
    const vi = el('i');
    vi.style.width = `${Math.max(3, Math.round((r.implied_value_usd / topValue) * 46))}px`;
    vi.style.background = 'rgba(94, 234, 212, 0.55)';
    vbar.append(vi);
    v.append(vbar);
    tr.append(v);

    const p = el('td', 'r num');
    p.append(el('span', null, share(r.launch_probability)));
    tr.append(p);

    const f = el('td', 'r');
    const fw = el('span', 'farm num', money(r.expected_farm_usd));
    fw.append(el('span', 'per', `/ ${money(r.capital_usd)}`));
    f.append(fw);
    tr.append(f);
    return tr;
  }

  /* detail */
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
    d.append(el('p', 'warn', `${r.category || 'Its category'} already trades at ${r.category_multiple.toFixed(2)}× TVL across ${r.category_comparables} live comparables, ${vs} the snapshot-wide ${R.global_multiple.toFixed(2)}×. That measured price, not a guess, is where the row's multiple starts.`));

    const peers = R.live.filter((x) => (x.category || 'Other') === (r.category || 'Other') && x.multiple !== null).sort((a, b) => b.multiple - a.multiple).slice(0, 3);
    if (peers.length) {
      d.append(el('h4', null, 'The comparables this row was priced from'));
      const plist = el('div', 'formula');
      for (const p of peers) {
        const row = el('div');
        row.append(el('span', 'lbl', `${p.name} · ${money(p.tvl_usd)} TVL `), el('span', 'val', `${p.multiple.toFixed(2)}× its TVL, live`));
        plist.append(row);
      }
      d.append(plist);
    }

    d.append(el('h4', null, 'The arithmetic, on this protocol'));
    const f = el('div', 'formula');
    const line = (lbl, val, res) => {
      const row = el('div');
      row.append(el('span', 'lbl', lbl + ' '), el('span', res ? 'val res' : 'val', val));
      return row;
    };
    f.append(
      line('TVL', money(r.tvl_usd)),
      line('× category multiple', `${r.category_multiple.toFixed(3)}× (${r.category_comparables} live comparables in ${r.category || 'Other'})`),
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
    d.append(el('p', 'warn', 'Expected return assumes 12% of the implied value reaches users, a pro-rata share of TVL for a $1,000 ticket, four times for being early, and the launch odds above. It is a model, not a promise: size the ticket so a total loss changes nothing.'));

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
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.open) shut(); });

  /* the comparables the multiples were measured from */
  const bookBody = $('bookrows');
  const book = [...R.live].sort((a, b) => (b.multiple ?? 0) - (a.multiple ?? 0));
  for (const r of book) {
    const tr = el('tr');
    const n = el('td');
    n.append(el('div', 'pname', r.name), el('span', 'chip', r.category || 'Other'));
    tr.append(n);
    tr.append(el('td', null, r.chains[0] || '—'));
    tr.append(el('td', 'r num', money(r.tvl_usd)));
    tr.append(el('td', 'r num', money(r.mcap_usd)));
    const m = el('td', 'r num');
    m.textContent = r.multiple === null ? '—' : `${r.multiple.toFixed(2)}×`;
    tr.append(m);
    bookBody.append(tr);
  }

  /* the method's own numbers */
  $('m-comp').textContent = String(R.comparable_size);
  $('m-global').textContent = R.global_multiple.toFixed(2);
  $('m-k').textContent = String(R.model.shrink_k);
  $('source').textContent = `Source: ${R.source}. The watchlist floor is ${full(R.floor_usd)} of TVL; the board carries every watchlist protocol plus the ${R.early_size} largest pre-token protocols below it. ${R.live.length} live protocols are read as comparables only.`;
  const tbody = $('cats').querySelector('tbody');
  const chart = $('chart');
  const charted = R.categories.filter((c) => c.comparables > 0 && c.category !== 'CEX' && c.pre_token > 0).slice(0, 10);
  const maxMult = Math.max(...charted.map((c) => c.shrunk_multiple), 0.01);
  for (const c of charted) {
    const row = el('div', 'chart-row');
    const label = el('span', 'cl', c.category);
    const track = el('span', 'ct');
    const fill = el('i');
    fill.style.width = `${Math.max(2, Math.round((c.shrunk_multiple / maxMult) * 100))}%`;
    track.append(fill);
    const value = el('span', 'cv', `${c.shrunk_multiple.toFixed(2)}×`);
    const n = el('span', 'cn', `${c.comparables} comp.`);
    row.append(label, track, value, n);
    chart.append(row);
  }
  for (const c of R.categories.slice(0, 16)) {
    const tr = el('tr');
    tr.append(el('td', null, c.category));
    tr.append(el('td', 'r num', String(c.comparables)));
    tr.append(el('td', 'r num', c.comparables ? `${c.median_multiple.toFixed(2)}×` : '—'));
    tr.append(el('td', 'r num', `${c.shrunk_multiple.toFixed(2)}×`));
    tr.append(el('td', 'r num', String(c.pre_token)));
    tr.append(el('td', 'r num', money(c.pre_token_tvl)));
    tbody.append(tr);
  }

  render();
})();
