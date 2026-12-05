// Token Radar, model "radar-2": a pre-token launch radar built from the snapshot's own figures.
//
// What it ranks. A protocol is PRE-TOKEN when the snapshot records no token for it: mcap_usd,
// gecko_id and symbol are all null. A protocol is LIVE when any of the three is recorded. The
// snapshot's own language rule applies throughout: a protocol "records no token", never "has none".
//
// What it refuses to rank. The watchlist's own exclusion rule is applied to the whole board, not
// just the watchlist: a protocol is set aside when it is a wrapped or staked product of a token that
// already trades, or a bridge, or a versioned or exchange-branded name. The snapshot decides this
// from its own fields -- category, name -- never from a hardcoded list of names. That is what keeps
// the top of the board honest: the starter's board would rank WBTC and Binance staked ETH at the
// top, and those are products of tokens that already trade. The set-aside protocols are still
// counted and shown in the dashboard (a "Set aside" panel), so the exclusion is auditable.
//
// The value model. implied_value_usd = TVL x 0.25 x growth x maturity x breadth, rounded, at least 1:
//   - 0.25 is the base multiple: a quarter of locked value as the market value a launch might price.
//   - growth = 1 + clamp(change_7d, -80, 200) / 100 x 0.6. A rising 7-day TVL lifts the value; a
//     falling one cuts it. The clamp tames the snapshot's one 4,448% outlier; a missing change_7d
//     counts as 0. The 0.6 weight is asymmetric in effect only: growth moves the value less than
//     the raw change, so one hot week cannot crown a protocol by itself.
//   - maturity = 0.55 + min(age_days, 1460) / 1460 x 0.55. Age is days from listed_at to the
//     snapshot's as_of; an unknown listed_at counts as 365 days. Four years of running with no
//     token is the strongest signal a launch is overdue, so maturity runs from 0.55 to 1.10.
//   - breadth = 1 + 0.03 x min(max(chains - 1, 0), 5). A protocol live on more chains has more
//     users to farm and more room for an airdrop to reach; at most +15%.
// The board ranks every rankable pre-token protocol -- all 198 of them, the 40 watchlist entries
// plus the 158 more below the $50M floor -- by implied value, ties broken by slug. Ranks are 1..N,
// each exactly once. Nothing is hardcoded by name: the same figures on a fresh snapshot re-rank
// the board by themselves.
//
// Farm plans. Six steps per protocol, derived from its category, its chains, its TVL tier and its
// age. Capital tiers: TVL under $100M -> $50, under $500M -> $100, under $1.5B -> $150, else
// $250. Hold: under 180 days -> 30 days, under 365 -> 45 days, else 60 days. Every step names a
// concrete action, a cost and a time; steps are clamped to the 20-600 character window.

export const MODEL = 'radar-2';

/** The snapshot's as_of date: ages are measured against it, never against today. */
export const AS_OF = '2026-11-14';

/** The watchlist floor, in USD. */
export const FLOOR_USD = 50_000_000;

/** The base multiple: a quarter of locked value. */
export const BASE_MULTIPLE = 0.25;
/** How much a 7-day TVL change moves the value. */
export const GROWTH_WEIGHT = 0.6;
export const GROWTH_MIN = -80;
export const GROWTH_MAX = 200;
/** Maturity: 0.55 at launch, 1.10 after MATURITY_CAP_DAYS days with no token. */
export const MATURITY_BASE = 0.55;
export const MATURITY_SPAN = 0.55;
export const MATURITY_CAP_DAYS = 1460;
/** The age counted when the snapshot records no listed_at. */
export const AGE_UNKNOWN_DAYS = 365;
/** Breadth: +3% per extra chain, at most five extra chains. */
export const BREADTH_PER_CHAIN = 0.03;
export const BREADTH_MAX_CHAINS = 5;

/** The categories a launch radar sets aside: products of tokens that already trade, and bridges. */
export const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
/** Names that start with an exchange name are exchange products, not standalone launches. */
export const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
/** A name ending in a version marker (V2, v3, 2.0) is a versioned product, not a launch. */
export const VERSION_MARKER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word "wrapped", "staked" or "staking" marks a product of a token that already trades. */
export const TOKEN_PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;

export interface Protocol {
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
  watchlist: string[];
  protocols: Protocol[];
}

/** The four multipliers and the age a protocol's implied value was built from. */
export interface ValueBreakdown {
  implied_value_usd: number;
  growth: number;
  maturity: number;
  breadth: number;
  age_days: number;
}

/** A protocol is pre-token when the snapshot records no token for it. */
export function isPreToken(p: Protocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Why a pre-token protocol is set aside from the ranking, or null when it ranks. */
export function exclusionReason(p: Protocol): string | null {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `category ${p.category} is a product of a token that already trades`;
  if (VERSION_MARKER.test(p.name)) return 'name ends in a version marker';
  if (TOKEN_PRODUCT_WORD.test(p.name)) return 'name marks a wrapped or staked product';
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return 'name starts with an exchange name';
  return null;
}

/** A protocol ranks when it is pre-token and nothing sets it aside. */
export function isRankable(p: Protocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

export function ageDays(p: Protocol): number {
  if (p.listed_at === null) return AGE_UNKNOWN_DAYS;
  const listed = Date.parse(p.listed_at);
  const asOf = Date.parse(AS_OF);
  if (Number.isNaN(listed) || Number.isNaN(asOf)) return AGE_UNKNOWN_DAYS;
  return Math.max(0, Math.floor((asOf - listed) / 86_400_000));
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function impliedValue(p: Protocol): ValueBreakdown {
  const change = p.change_7d === null ? 0 : p.change_7d;
  const growth = 1 + (clamp(change, GROWTH_MIN, GROWTH_MAX) / 100) * GROWTH_WEIGHT;
  const age = ageDays(p);
  const maturity = MATURITY_BASE + (Math.min(age, MATURITY_CAP_DAYS) / MATURITY_CAP_DAYS) * MATURITY_SPAN;
  const breadth = 1 + BREADTH_PER_CHAIN * Math.min(Math.max(p.chains.length - 1, 0), BREADTH_MAX_CHAINS);
  const implied_value_usd = Math.max(1, Math.round(p.tvl_usd * BASE_MULTIPLE * growth * maturity * breadth));
  return { implied_value_usd, growth, maturity, breadth, age_days: age };
}

export interface BoardRow {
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
  rank: number;
  implied_value_usd: number;
  growth: number;
  maturity: number;
  breadth: number;
  age_days: number;
  farm_steps: string[];
  watchlist: boolean;
}

/** The whole board: every rankable pre-token protocol, ranked by implied value. */
export function buildRadar(snapshot: Snapshot): { rows: BoardRow[]; setAside: { slug: string; name: string; reason: string }[]; live: Protocol[] } {
  const watchlist = new Set(snapshot.watchlist);
  const setAside: { slug: string; name: string; reason: string }[] = [];
  const rankable: Protocol[] = [];
  const live: Protocol[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) {
      const reason = exclusionReason(p);
      if (reason !== null) setAside.push({ slug: p.slug, name: p.name, reason });
      else rankable.push(p);
    } else if (p.category !== 'CEX') {
      live.push(p);
    }
  }
  const scored = rankable.map((p) => ({ p, v: impliedValue(p) }));
  scored.sort((a, b) => b.v.implied_value_usd - a.v.implied_value_usd || (a.p.slug < b.p.slug ? -1 : 1));
  const rows: BoardRow[] = scored.map(({ p, v }, i) => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: [...p.chains],
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    rank: i + 1,
    implied_value_usd: v.implied_value_usd,
    growth: v.growth,
    maturity: v.maturity,
    breadth: v.breadth,
    age_days: v.age_days,
    farm_steps: farmSteps(p, v.age_days),
    watchlist: watchlist.has(p.slug),
  }));
  setAside.sort((a, b) => (a.slug < b.slug ? -1 : 1));
  live.sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd);
  return { rows, setAside, live: live.slice(0, 24) };
}

// ---------------------------------------------------------------- farm plans

function capitalTier(tvl: number): number {
  if (tvl < 100_000_000) return 50;
  if (tvl < 500_000_000) return 100;
  if (tvl < 1_500_000_000) return 150;
  return 250;
}

function holdDays(age: number): number {
  if (age < 180) return 30;
  if (age < 365) return 45;
  return 60;
}

function money(n: number): string {
  return `$${n.toLocaleString('en-US')}`;
}

/** The core action for a category: what a farmer actually does on the protocol. */
const CATEGORY_ACTION: Record<string, string> = {
  Dexs: 'Swap into the pool and add liquidity in the main pair',
  Lending: 'Supply collateral and borrow a small amount against it',
  Yield: 'Deposit into the yield vault and keep the position earning',
  'Yield Aggregator': 'Deposit into the auto-compounding vault and let it harvest',
  Derivatives: 'Open a small long position and close it after the funding cycle',
  CDP: 'Mint the stablecoin against collateral and hold the debt position',
  RWA: 'Buy a tokenised real-world-asset share and hold it in the vault',
  'Risk Curators': 'Deposit into a curated vault and delegate to the risk curator',
  'Onchain Capital Allocator': 'Deposit into the allocator vault and follow its strategy',
  'Basis Trading': 'Enter the basis trade the vault runs and hold through one cycle',
  'Staking Pool': 'Stake into the pool and keep the stake through one epoch',
  Chain: 'Bridge funds to the chain and use its native apps for a week',
  Bridge: 'Bridge funds across the protocol once a week',
  'Liquid Staking': 'Stake into the liquid staking pool and hold the receipt token',
  'Prediction Market': 'Place a small prediction and settle it when the market closes',
  Insurance: 'Buy cover on a vault and hold it through one cover period',
  Options: 'Buy a short-dated call and let it expire or close it in profit',
  'NFT Lending': 'Lend against a blue-chip NFT and collect the interest',
  'Perpetuals': 'Open a small perpetual position and close it after one funding cycle',
};

function categoryAction(category: string | null): string {
  if (category !== null && CATEGORY_ACTION[category] !== undefined) return CATEGORY_ACTION[category]!;
  return 'Use the protocol\u2019s main product with a real deposit';
}

/** Six concrete steps with costs and durations, derived from the protocol's own figures. */
export function farmSteps(p: Protocol, age: number): string[] {
  const capital = capitalTier(p.tvl_usd);
  const hold = holdDays(age);
  const chain = p.chains[0] ?? 'Ethereum';
  const chainList = p.chains.length > 1 ? p.chains.slice(0, 3).join(', ') : chain;
  const extra = p.chains.length > 1 ? ` Repeat the deposit on ${p.chains[1]} so the activity shows on more than one chain.` : '';
  const gas = Math.max(5, Math.round(capital / 10));
  const steps = [
    `Set up a fresh wallet on ${chain} and fund it with ${money(capital)} plus ${money(gas)} for gas, so the farming address is clean and funded. Cost: ${money(capital + gas)}. Time: 1 day.`,
    `${categoryAction(p.category)} with ${money(capital)} on ${chainList}. Keep the position open; do not close it the same day. Cost: ${money(capital)}. Time: 1 day.`,
    `Run a second real interaction the next week -- a swap, a top-up or a rebalance of ${money(Math.round(capital / 2))} -- so the address shows repeated use, not one deposit.${extra} Cost: ${money(gas)}. Time: 1 week.`,
    `Use the protocol at least once a week for ${hold} days: small swaps, claims or re-stakes of ${money(10)}-${money(25)} each, and never let the balance sit untouched for a whole month. Cost: ${money(gas * 2)} total gas. Time: ${hold} days.`,
    `Join the project's Discord and complete its public quest or points tasks, then link the same wallet there so the on-chain activity and the social profile match. Cost: $0. Time: 2 hours.`,
    `Hold the position for ${hold} days, then unwind half and keep the rest staked until the token launches, so the address is still active on snapshot day. Cost: ${money(gas)} exit gas. Time: ${hold} days.`,
  ];
  return steps.map((s) => {
    if (s.length > 600) return `${s.slice(0, 597)}...`;
    return s;
  });
}

/** The live rows the dashboard shows beside the board: tokens that already trade. */
export function liveSummary(p: Protocol): { slug: string; name: string; mcap_usd: number | null; tvl_usd: number; change_7d: number | null } {
  return { slug: p.slug, name: p.name, mcap_usd: p.mcap_usd, tvl_usd: p.tvl_usd, change_7d: p.change_7d };
}
