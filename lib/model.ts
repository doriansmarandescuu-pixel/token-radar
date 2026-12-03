// The token radar's model, version 2: the snapshot's own tokenised protocols are the comparables.
//
// Every implied value comes from two things the snapshot carries: the protocol's TVL and the price the
// market already pays for TVL in that protocol's category and on that protocol's chain. The multiples are
// measured here, from the 400-odd protocols in the same snapshot that already trade:
//
//   global     = median(mcap_usd / tvl_usd) over every tokenised protocol above $1,000,000 of TVL
//   category   = median of the same ratio over that category's tokenised protocols, shrunk toward global
//   chain      = median of the same ratio over tokenised protocols on that chain, shrunk toward global
//   growth     = 1 + clamp(change_7d, -50, 100) / 100 * 0.5      (a week of flow, damped)
//   maturity   = 0.8 + 0.35 * min(age_days, 1460) / 1460          (how long it has run with no token)
//   implied    = tvl_usd * category * chain * growth * maturity
//
// The shrunk median is the whole point: a category with four comparables does not get to shout, and a
// category with forty does. No protocol name is special-cased anywhere in this file.
//
// On top of the value the model states a launch likelihood and the money a farmer can expect, both derived
// from the same figures: the share of the category's protocols that already have a token, the protocol's
// age, its flow and its size.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  version: string;
  airdrop_share: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  shrink_k: number;
  chain_shrink_k: number;
  probe_usd: number;
}

export const MODEL: ModelConstants = {
  version: 'radar-2',
  airdrop_share: 0.12,
  growth_weight: 0.5,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.8,
  maturity_range: 0.35,
  maturity_days: 1460,
  shrink_k: 8,
  chain_shrink_k: 12,
  probe_usd: 1000,
};

export const MODEL_VERSION = 'radar-2 comparables';

export const EARLY_ROWS = 400;
export const LIVE_ROWS = 60;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  chain_multiple: number;
  category_comparables: number;
  chain_comparables: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  launch_probability: number;
  expected_farm_usd: number;
  watchlist: boolean;
  multiple: number;
  capital_usd: number;
  hold_days: number;
  plan: FarmStep[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

export interface CategoryStat {
  category: string;
  comparables: number;
  median_multiple: number;
  shrunk_multiple: number;
  pre_token: number;
  pre_token_tvl: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  comparable_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  categories: CategoryStat[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const MIN_COMPARABLE_TVL = 1_000_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** A shrunk median in log space: `n` observations of the group, `k` virtual observations of the prior. */
function shrink(group: number, n: number, prior: number, k: number): number {
  if (n === 0) return prior;
  const w = n / (n + k);
  return Math.exp(w * Math.log(group) + (1 - w) * Math.log(prior));
}

/** Every protocol in the snapshot that already trades and has a TVL worth comparing: the calibration set. */
export function comparables(snapshot: Snapshot): { p: SnapshotProtocol; multiple: number }[] {
  const out: { p: SnapshotProtocol; multiple: number }[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd < MIN_COMPARABLE_TVL) continue;
    const m = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(m) || m <= 0) continue;
    out.push({ p, multiple: Math.min(m, 40) });
  }
  return out;
}

export interface Calibration {
  global: number;
  comparable_size: number;
  category: Map<string, { n: number; median: number; shrunk: number }>;
  chain: Map<string, { n: number; median: number; shrunk: number }>;
}

export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const pool = comparables(snapshot);
  const global = median(pool.map((c) => c.multiple)) || 0.25;
  const cat = new Map<string, number[]>();
  const chain = new Map<string, number[]>();
  for (const c of pool) {
    const k = c.p.category ?? 'Other';
    if (!cat.has(k)) cat.set(k, []);
    cat.get(k)!.push(c.multiple);
    for (const ch of c.p.chains) {
      if (!chain.has(ch)) chain.set(ch, []);
      chain.get(ch)!.push(c.multiple);
    }
  }
  const category = new Map<string, { n: number; median: number; shrunk: number }>();
  for (const [k, v] of cat) {
    const m = median(v);
    category.set(k, { n: v.length, median: m, shrunk: shrink(m, v.length, global, model.shrink_k) });
  }
  const chains = new Map<string, { n: number; median: number; shrunk: number }>();
  for (const [k, v] of chain) {
    if (v.length < 4) continue;
    const m = median(v);
    chains.set(k, { n: v.length, median: m, shrunk: shrink(m, v.length, global, model.chain_shrink_k) });
  }
  return { global, comparable_size: pool.length, category, chain: chains };
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export interface Score {
  implied: number;
  multiple: number;
  categoryMultiple: number;
  categoryComparables: number;
  chainMultiple: number;
  chainComparables: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  launchProbability: number;
  expectedFarmUsd: number;
  age: number | null;
}

/** How long the protocol has run with no token, against the four-year leash most protocols get. */
function maturityOf(age: number | null, model: ModelConstants): number {
  const a = age ?? 365;
  return model.maturity_floor + (Math.min(a, model.maturity_days) / model.maturity_days) * model.maturity_range;
}

/** The chance the protocol issues a token at all, from its category's habits, its age, its flow and its size. */
function launchProbability(p: SnapshotProtocol, snapshot: Snapshot, age: number | null, growth: number): number {
  const k = p.category ?? 'Other';
  const inCat = snapshot.protocols.filter((q) => (q.category ?? 'Other') === k);
  const withToken = inCat.filter((q) => !isPreToken(q)).length;
  const habit = inCat.length > 0 ? withToken / inCat.length : 0.5;
  let p0 = 0.22 + 0.45 * habit;
  if (age !== null && age > 730) p0 += 0.12;
  else if (age !== null && age > 365) p0 += 0.06;
  if (growth > 15) p0 += 0.08;
  if (growth < -25) p0 -= 0.08;
  if (p.tvl_usd > 500_000_000) p0 += 0.05;
  if (p.tvl_usd < 20_000_000) p0 -= 0.07;
  if (p.chains.length > 4) p0 -= 0.03;
  return Math.min(0.93, Math.max(0.07, p0));
}

export function score(p: SnapshotProtocol, snapshot: Snapshot, cal: Calibration, model: ModelConstants = MODEL): Score {
  const age = ageDays(snapshot.as_of, p.listed_at);
  const k = p.category ?? 'Other';
  const catStat = cal.category.get(k);
  // A category's measured multiple is capped: three comparables can price a category absurdly, and the
  // radar's job is to rank protocols, not to crown a rounding artefact.
  const categoryMultiple = Math.min(10, Math.max(0.01, catStat ? catStat.shrunk : cal.global));
  const chr = p.chains.length > 0 ? cal.chain.get(p.chains[0]!) : undefined;
  let chainMultiple = chr ? chr.shrunk / cal.global : 1;
  chainMultiple = Math.min(1.4, Math.max(0.75, chainMultiple));
  const rawGrowth = finite(p.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = Math.min(1.6, Math.max(0.65, 1 + (growthPct / 100) * model.growth_weight));
  const maturityMult = maturityOf(age, model);
  const implied = Math.max(1, Math.round(p.tvl_usd * categoryMultiple * chainMultiple * growthMult * maturityMult));
  const launchProb = launchProbability(p, snapshot, age, growthPct);
  const pool = implied * model.airdrop_share;
  // A $1,000 ticket's pro-rata slice of the pool, times four for being early and active, and never more
  // than a twentieth of the whole pool: one farmer does not take a protocol's airdrop alone.
  const share = model.probe_usd / Math.max(p.tvl_usd, 1);
  const expectedFarmUsd = Math.max(1, Math.round(Math.min(pool * share * 4, pool * 0.05) * launchProb));
  return {
    implied,
    multiple: implied / Math.max(p.tvl_usd, 1),
    categoryMultiple,
    categoryComparables: catStat?.n ?? 0,
    chainMultiple,
    chainComparables: chr?.n ?? 0,
    growthPct,
    growthMult,
    maturityMult,
    launchProbability: launchProb,
    expectedFarmUsd,
    age,
  };
}

/** How much one farm position needs, from the protocol's own size: big protocols take bigger tickets. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 300;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 250_000_000) return 120;
  if (p.tvl_usd >= 50_000_000) return 80;
  return 40;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 540) return 45;
  return 30;
}

function firstChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${n} on ${chain}, borrow 25% of it back in the protocol's own market and keep both legs open.`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('yield aggregator')) return `Provide $${capital} of USDC paired with the chain's gas asset to ${n}'s deepest pool on ${chain} and leave the LP position in range.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${n} and open, close and reopen one small hedge so the volume is recorded.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC from Ethereum to ${chain} through ${n} and use the bridged funds inside its own app once.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} worth of ${chain}'s staking asset through ${n} and keep the receipt token in the wallet.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${n}, place one market on a liquid question and leave a second order resting.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Deposit $${capital} of USDC into a ${n} vault on ${chain} and keep the vault shares rather than the receipt.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the protocol's stable asset through ${n} on ${chain} and hold the position.`;
  if (c.includes('rwa') || c.includes('treasur')) return `Mint $${capital} of ${n}'s yield-bearing asset on ${chain} after the identity check its issuer asks for, and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${n} on ${chain} and keep the policy open past its first renewal.`;
  if (c.includes('oracle') || c.includes('service') || c.includes('infra')) return `Use ${n}'s service from a wallet that holds $${capital} of the chain's asset: one real call or integration a week while the programme runs.`;
  return `Deposit $${capital} of USDC into ${n} on ${chain} and keep the position open through two of its own snapshots.`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null, expected: number): FarmStep[] {
  const chain = firstChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const ret = Math.round((expected / capital) * 100);
  return [
    {
      text: `Use a wallet that holds only farm funds, on ${chain}, and keep its seed phrase offline; a fresh wallet is what makes a snapshot of your own activity readable.`,
      cost: 'under $3 of gas for the first transaction',
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital plus about $${capital >= 200 ? 10 : 5} of gas and fees`,
      time: '20 minutes to open',
    },
    {
      text: `Do one qualifying action a week for the whole window: a deposit, a borrow, a swap, a vote or a claim, so the wallet shows up in more than one snapshot.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, and withdraw in two steps rather than one so the exit is visible too.`,
      cost: `the $${capital} stays locked in the position`,
      time: `${hold} days`,
    },
    {
      text: `Watch ${p.name}'s own announcements page and its X account for a points programme or a snapshot date; join the first wave, not the last.`,
      cost: 'free to watch',
      time: '5 minutes a week',
    },
    {
      text: `Claim only from the URL ${p.name} publishes itself, never from a reply or a direct message, and revoke the approvals you no longer need after the claim.`,
      cost: 'claim fees only, usually under $5',
      time: '20 minutes',
    },
    {
      text: `Log the wallet, the dates and every transaction; at a ${ret}% expected return on the ticket this is the position to size up if it pays.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const cal = calibrate(snapshot, model);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, s: score(p, snapshot, cal, model) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, s }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: round4(s.categoryMultiple * s.chainMultiple),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(p, s.age, s.expectedFarmUsd).map(stepText),
  }));
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

export function radarRow(row: BoardRow, snapshot: Snapshot, cal: Calibration, model: ModelConstants = MODEL): RadarRow {
  const p = snapshot.protocols.find((x) => x.slug === row.slug)!;
  const s = score(p, snapshot, cal, model);
  const capital = capitalFor(p);
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: round4(s.categoryMultiple),
    chain_multiple: round4(s.chainMultiple),
    category_comparables: s.categoryComparables,
    chain_comparables: s.chainComparables,
    growth_multiplier: round4(s.growthMult),
    maturity_multiplier: round4(s.maturityMult),
    launch_probability: round4(s.launchProbability),
    expected_farm_usd: s.expectedFarmUsd,
    watchlist: snapshot.watchlist.includes(row.slug),
    multiple: round4(s.multiple),
    capital_usd: capital,
    hold_days: holdDaysFor(s.age),
    plan: farmSteps(p, s.age, s.expectedFarmUsd),
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const cal = calibrate(snapshot, model);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const rows = board.map((r) => radarRow(r, snapshot, cal, model));
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const pre = snapshot.protocols.filter((p) => isPreToken(p));
  const categories: CategoryStat[] = [...cal.category.entries()]
    .map(([category, v]) => ({
      category,
      comparables: v.n,
      median_multiple: round4(v.median),
      shrunk_multiple: round4(v.shrunk),
      pre_token: pre.filter((p) => (p.category ?? 'Other') === category).length,
      pre_token_tvl: pre.filter((p) => (p.category ?? 'Other') === category).reduce((a, p) => a + p.tvl_usd, 0),
    }))
    .sort((a, b) => b.pre_token_tvl - a.pre_token_tvl);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: round4(cal.global),
    comparable_size: cal.comparable_size,
    rows,
    live,
    categories,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
