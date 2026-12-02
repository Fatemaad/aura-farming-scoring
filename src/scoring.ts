/**
 * Scoring for the great aura farm.
 * Same weights, parts, average-rank percentile and banker's rounding as the original
 * most-aura-london chart scorer, plus the race formulas in README §§4–6.
 *
 * Two views:
 *  - scoreGroup(): the live "where you stand" percentile within the current group
 *  - race scoring: frozen start-group scale, A = 100·Φ(T/σT), H = 0.6V + 0.4Q,
 *    P = round1((round1(A)+round1(H))/2), growth = 100·(P−P0)/max(P0,20)
 */

export const SHRINK = 3;
export const W_MED_ENG = 0.4375;
export const W_ENG_RATE = 0.3125;
export const W_LISTED = 0.125;
export const W_FF = 0.125;

export type Quadrant = "lords of london tech" | "all yap" | "silent killer" | "loading…";

export interface PersonInput {
  handle: string;
  followers: number;
  following: number;
  listed: number;
  accountCreated: string; // YYYY-MM-DD
  medianEngagement: number; // median over last <=10 original posts
  postsConsidered: number; // posts used for shipping share
  shippingPosts: number;
  /** end of this person's data window (overrides the group asOf) */
  asOf?: string;
}

export interface Parts {
  med: number; // log10(median_engagement + 1)
  rate: number; // log10((med+1)/(followers+1)*1000)
  listed: number; // log10(listed/age_years + 1)
  ff: number; // log10((followers+1)/(following+1))
}

export interface Scored extends PersonInput {
  ageYears: number;
  parts: Parts;
  auraRaw: number;
  shippingRaw: number;
  aura: number;
  shipping: number;
  quadrant: Quadrant;
}

/** python's round(): round half to even */
export function pyRound(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff > 0.5) return f + 1;
  if (diff < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

export function ageYears(accountCreated: string, asOf: string): number {
  const days = (Date.parse(asOf.slice(0, 10) + "T00:00:00Z") - Date.parse(accountCreated.slice(0, 10) + "T00:00:00Z")) / 86400000;
  return Math.max(days / 365.25, 0.25);
}

export function parts(p: PersonInput, asOf: string): Parts {
  const age = ageYears(p.accountCreated, p.asOf ?? asOf);
  return {
    med: Math.log10(p.medianEngagement + 1),
    rate: Math.log10(((p.medianEngagement + 1) / (p.followers + 1)) * 1000),
    listed: Math.log10(p.listed / age + 1),
    ff: Math.log10((p.followers + 1) / (p.following + 1)),
  };
}

export function mean(v: number[]): number {
  return v.reduce((a, b) => a + b, 0) / v.length;
}
export function pstdev(v: number[]): number {
  const m = mean(v);
  return Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length);
}

/** average-rank percentile in [0, 1] (score.py percentiles) */
export function percentiles(vals: number[]): number[] {
  const n = vals.length;
  return vals.map((v) => {
    let lo = 0, eq = 0;
    for (const x of vals) { if (x < v) lo++; else if (x === v) eq++; }
    return n > 1 ? (lo + (eq - 1) / 2) / (n - 1) : 0.5;
  });
}

export function quadrant(aura: number, shipping: number, cuts: { aura: number; shipping: number } = { aura: 50, shipping: 50 }): Quadrant {
  const top = aura >= cuts.aura, right = shipping >= cuts.shipping;
  if (top && right) return "lords of london tech";
  if (top) return "all yap";
  if (right) return "silent killer";
  return "loading…";
}

/** held / moved from a farmer's map quadrant at their start vs today. no start captured → "–" */
export function quadrantMove(start: string | null, current: string): { moved: boolean | null; word: "held" | "moved" | "–" } {
  if (!start) return { moved: null, word: "–" };
  const moved = start !== current;
  return { moved, word: moved ? "moved" : "held" };
}

const KEYS: (keyof Parts)[] = ["med", "rate", "listed", "ff"];
const WEIGHTS: Record<keyof Parts, number> = { med: W_MED_ENG, rate: W_ENG_RATE, listed: W_LISTED, ff: W_FF };

export function combine(z: Parts): number {
  return W_MED_ENG * z.med + W_ENG_RATE * z.rate + W_LISTED * z.listed + W_FF * z.ff;
}

/** live scoring within the given group. identical to score.py score(). */
export function scoreGroup(people: PersonInput[], asOf: string): Scored[] {
  const ps = people.map((p) => parts(p, asOf));
  const z: Record<keyof Parts, number[]> = { med: [], rate: [], listed: [], ff: [] };
  for (const k of KEYS) {
    const col = ps.map((p) => p[k]);
    const m = mean(col);
    const sd = pstdev(col) || 1.0;
    z[k] = col.map((v) => (v - m) / sd);
  }
  const auraRaw = ps.map((_, i) => KEYS.reduce((acc, k) => acc + WEIGHTS[k] * z[k][i], 0));
  const gm = people.reduce((a, p) => a + p.shippingPosts, 0) / people.reduce((a, p) => a + p.postsConsidered, 0);
  const shipRaw = people.map((p) => (p.shippingPosts + SHRINK * gm) / (p.postsConsidered + SHRINK));
  const pa = percentiles(auraRaw);
  const psh = percentiles(shipRaw);
  const out: Scored[] = people.map((p, i) => {
    const aura = pyRound(pa[i] * 100);
    const shipping = pyRound(psh[i] * 100);
    return { ...p, ageYears: ageYears(p.accountCreated, p.asOf ?? asOf), parts: ps[i], auraRaw: auraRaw[i], shippingRaw: shipRaw[i], aura, shipping, quadrant: quadrant(aura, shipping) };
  });
  return out.sort((a, b) => b.auraRaw - a.auraRaw);
}

// ---------------------------------------------------------------- race scoring (scope §3 + explanations/repo-readme.md §4–6)

/** every race constant in one place (readme §10: "0.4375, 0.3125, 0.6, 3, 7, 20, 60, 48h") */
/** stamped on every score row; bump when a formula changes, then rescore from stored data */
export const SCORING_VERSION = "v2.2-2026-12-02";

export const RACE_RULES = {
  shipVelocityWeight: 0.6,
  shipFocusWeight: 0.4,
  focusPrior: SHRINK, // 3 posts at the group shipping share g
  velocityMinDays: 7, // max(d, 7)
  velocityCap: 60, // shipping posts per 30 days for full marks (~2 a day)
  startVelocityDays: 30, // fallback d at start when there are no posts in the last 10
  startWindowPosts: 10, // last 10 counted originals (first tweet of each thread) ending at t0 − 48h. E0, Q0 and V0 all come from them
  /** baseline tweet page size (not 100). paginate until 10 counted originals, skipping thread self-replies */
  startFetchMaxResults: 20,
  startLookbackDays: 60, // map activity check still counts stored originals in the last 60 days
  matureHours: 48, // start window ends at t0 − 48h; counted race posts are at least 48h old
  pullMinAgeHours: 48, // weekly pull: originals aged 2-9 days are read once; newer posts wait for the next pull
  pullMaxAgeDays: 9,
  freezeDays: 7, // a weekly pull reads a post once
  fillTo: 3, // fewer than 3 counted race posts: E0 fills the gaps
  growthFloor: 20, // growth denominator max(P0, 20)
} as const;

/** round to 1 decimal ("1 decimal for maths", scope §3 step 5). half away from zero, float-safe */
export function round1(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x) * 10 + 1e-9) / 10;
}

/** standard normal cdf Φ (erf via Abramowitz & Stegun 7.1.26, |error| < 1.5e-7) */
export function normCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** shipping velocity rate r = 30n ÷ max(d, 7) (shipping posts per 30 days) */
export function velocityRate(n: number, d: number): number {
  return (30 * n) / Math.max(d, RACE_RULES.velocityMinDays);
}
/** shipping velocity V = 100 · min(1, ln(1 + r) ÷ ln 61): 0 → 0, 60 per 30 days (2 a day) → 100, flat after */
export function velocity(n: number, d: number): number {
  const r = velocityRate(n, d);
  return 100 * Math.min(1, Math.log(1 + r) / Math.log(1 + RACE_RULES.velocityCap));
}
/** shipping focus Q = 100 · (n + 3g) ÷ (t + 3) */
export function focus(n: number, t: number, g: number): number {
  return (100 * (n + RACE_RULES.focusPrior * g)) / (t + RACE_RULES.focusPrior);
}
/** shipping H = 0.6 V + 0.4 Q */
export function shippingScore(v: number, qf: number): number {
  return RACE_RULES.shipVelocityWeight * v + RACE_RULES.shipFocusWeight * qf;
}
/** aura A = 100 · Φ(T ÷ σT) */
export function auraScore(auraRaw: number, sigmaT: number): number {
  return 100 * normCdf(auraRaw / (sigmaT || 1));
}
/** farm score P = (A + H) ÷ 2 */
export function farmScore(a: number, h: number): number {
  return (a + h) / 2;
}
/** farm growth Γ = 100 · (P − P0) ÷ max(P0, 20), in % */
export function growth(p: number, p0: number): number {
  return (100 * (p - p0)) / Math.max(p0, RACE_RULES.growthFloor);
}
/**
 * engagement during the race (readme §4.4 fill-to-3): with k < 3 counted race posts, the median of the k values
 * plus (3 − k) copies of the start value E0. k = 0 gives E0. from 3 counted posts on, only race posts count.
 */
export function raceMedian(counted: number[], e0: number): number {
  const k = counted.length;
  if (k >= RACE_RULES.fillTo) return median(counted);
  return median([...counted, ...Array(RACE_RULES.fillTo - k).fill(e0)]);
}

export interface RankRow { handle: string; farm: number; farmBase: number; t0: string | number | Date }
/** ranking order (scope §3 step 4, readme §6): growth % to 1 dp desc, then more farm points gained, then earlier start t0 */
export function compareRank(a: RankRow, b: RankRow): number {
  const ga = round1(growth(a.farm, a.farmBase)), gb = round1(growth(b.farm, b.farmBase));
  if (gb !== ga) return gb - ga;
  const pa = round1(a.farm - a.farmBase), pb = round1(b.farm - b.farmBase);
  if (pb !== pa) return pb - pa;
  const ta = new Date(a.t0).getTime(), tb = new Date(b.t0).getTime();
  if (ta !== tb) return ta - tb;
  return a.handle.toLowerCase().localeCompare(b.handle.toLowerCase()); // not in the spec: a stable last resort
}

/** frozen at the race-start snapshot over the start group (readme §4.3, §4.6, §5; scope "freeze the scale at the start") */
export interface FrozenScale {
  version: 2;
  baselineDate: string;
  means: Parts;
  sds: Parts;
  /** population sd of raw aura T over the start group (≈ 0.647 on v21) */
  sigmaT: number;
  /** pooled start-group shipping share Σn0 ÷ Σt0 over everyone's last-10 start windows (≈ 0.34 on v21) */
  g: number;
  /** median starting shipping H0, used only while someone's labels are pending (not in the spec; see report) */
  shippingMedian: number;
}

/** shipping inputs: focus over (n, t); velocity over (velocityN, velocityDays). at the start, d is the span from the oldest start-window post to t0, floored at 7 (or 30 if there are none) */
export interface ShippingInput { shippingPosts: number; postsConsidered: number; velocityPosts?: number; velocityDays?: number }

export function shippingParts(p: ShippingInput, g: number) {
  const vn = p.velocityPosts ?? p.shippingPosts;
  const vd = p.velocityDays ?? RACE_RULES.startVelocityDays;
  const v = velocity(vn, vd);
  const qf = focus(p.shippingPosts, p.postsConsidered, g);
  return { velocity: v, focus: qf, shipping: shippingScore(v, qf) };
}

/** g over a group: pooled shipping share of their start windows */
export function groupShippingShare(people: ShippingInput[]): number {
  const t = people.reduce((a, p) => a + p.postsConsidered, 0);
  return t ? people.reduce((a, p) => a + p.shippingPosts, 0) / t : 0;
}

export function buildFrozenScale(people: (PersonInput & ShippingInput)[], asOf: string, baselineDate: string, opts: { gPeople?: ShippingInput[] } = {}): FrozenScale {
  const ps = people.map((p) => parts(p, asOf));
  const means = {} as Parts, sds = {} as Parts;
  for (const k of KEYS) {
    const col = ps.map((p) => p[k]);
    means[k] = mean(col);
    sds[k] = pstdev(col) || 1.0;
  }
  const t = ps.map((pr) => combine(Object.fromEntries(KEYS.map((k) => [k, (pr[k] - means[k]) / sds[k]])) as unknown as Parts));
  const sigmaT = pstdev(t) || 1.0;
  const g = groupShippingShare(opts.gPeople ?? people);
  return { version: 2, baselineDate, means, sds, sigmaT, g, shippingMedian: median(people.map((p) => shippingParts(p, g).shipping)) };
}

export interface FrozenScore {
  parts: Parts;
  auraRaw: number;
  /** A, 0..100, 1 dp */
  auraFrozen: number;
  /** H, 0..100, 1 dp */
  shippingFrozen: number;
  velocity: number;
  focus: number;
  /** P = (A + H) ÷ 2 on the 1 dp values */
  farm: number;
  shippingPending: boolean;
}

export function frozenScore(p: PersonInput & ShippingInput, asOf: string, scale: FrozenScale, opts: { shippingPending?: boolean } = {}): FrozenScore {
  const pr = parts(p, asOf);
  const z = {} as Parts;
  for (const k of KEYS) z[k] = (pr[k] - scale.means[k]) / scale.sds[k];
  const auraRaw = combine(z);
  const pending = !!opts.shippingPending;
  const sp = shippingParts(p, scale.g);
  const a = round1(auraScore(auraRaw, scale.sigmaT));
  const h = round1(pending ? scale.shippingMedian : sp.shipping);
  return { parts: pr, auraRaw, auraFrozen: a, shippingFrozen: h, velocity: round1(sp.velocity), focus: round1(sp.focus), farm: round1(farmScore(a, h)), shippingPending: pending };
}

/**
 * percentile of v against a sorted baseline distribution.
 * kept for the v21 chart helpers and tests only; race scores use auraScore/shippingScore above.
 */
export function frozenPercentile(v: number, dist: number[]): number {
  const n = dist.length;
  if (n <= 1) return 0.5;
  const uniq: number[] = [];
  const pct: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0 && dist[i] === dist[i - 1]) continue;
    let j = i; while (j + 1 < n && dist[j + 1] === dist[i]) j++;
    uniq.push(dist[i]);
    pct.push((i + (j - i) / 2) / (n - 1));
  }
  if (v <= uniq[0]) return v === uniq[0] ? pct[0] : 0;
  if (v >= uniq[uniq.length - 1]) return v === uniq[uniq.length - 1] ? pct[pct.length - 1] : 1;
  let k = 0; while (uniq[k + 1] < v) k++;
  if (uniq[k + 1] === v) return pct[k + 1];
  const t = (v - uniq[k]) / (uniq[k + 1] - uniq[k]);
  return pct[k] + t * (pct[k + 1] - pct[k]);
}

export function formatDelta(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/** median of a list of numbers, python statistics.median semantics */
export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const n = s.length;
  if (!n) return 0;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

const HOUR_MS = 3600_000, DAY_MS = 86400_000;

/** a post as fetched for the start window, weekly pull, shipping, or map eligibility. */
export interface CountedPost {
  id?: string;
  createdAt: string;
  authorId?: string;
  inReplyToUserId?: string | null;
  conversationId?: string | null;
  referencedTweets?: { type: string; id?: string }[];
  engagement?: number;
}

/** a self-reply inside your own thread: in_reply_to_user_id equals the author and it shares the same conversation_id. the thread root (conversation_id === id) still counts. */
export function isThreadSelfReply(p: CountedPost, authorId?: string): boolean {
  const author = authorId ?? p.authorId;
  if (p.inReplyToUserId == null || p.inReplyToUserId === "" || author == null) return false;
  if (String(p.inReplyToUserId) !== String(author)) return false;
  if (p.conversationId == null || p.conversationId === "") return false;
  if (p.id != null && String(p.conversationId) === String(p.id)) return false;
  return true;
}

/** counted original: not a repost, not a reply to someone else, and not a self-reply inside your own thread. only the first tweet of each thread counts. */
export function isCountedOriginal(p: CountedPost, authorId?: string): boolean {
  if ((p.referencedTweets ?? []).some((r) => r.type === "retweeted")) return false;
  const author = authorId ?? p.authorId;
  if (p.inReplyToUserId != null && p.inReplyToUserId !== "" && (author == null || String(p.inReplyToUserId) !== String(author))) return false;
  if (isThreadSelfReply(p, authorId)) return false;
  return true;
}

/** newest-first counted originals. thread self-replies are dropped, so a caller can keep paging back until this list has 10. */
export function countedOriginals<T extends CountedPost>(posts: T[], authorId?: string): T[] {
  return [...posts]
    .filter((p) => isCountedOriginal(p, authorId))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

/** the start window ends here: last 10 originals with created_at < t0 − 48h (X end_time is exclusive). */
export function startWindowCutoff(t0: Date): Date {
  return new Date(t0.getTime() - RACE_RULES.matureHours * HOUR_MS);
}

/** newest-first start window of `limit` counted originals ending at t0 − 48h. thread self-replies are skipped; keep paging the fetch until this returns `limit` posts. */
export function pickStartWindow<T extends CountedPost>(posts: T[], t0: Date, limit = RACE_RULES.startWindowPosts, authorId?: string): T[] {
  const cut = startWindowCutoff(t0).getTime();
  return countedOriginals(posts, authorId)
    .filter((p) => Date.parse(p.createdAt) < cut)
    .slice(0, limit);
}

/** weekly pull: counted originals aged 2-9 days, with the same thread-root rule as the start window. */
export function pickPullPosts<T extends CountedPost>(posts: T[], at: Date, authorId?: string): T[] {
  const now = at.getTime();
  const minAge = RACE_RULES.pullMinAgeHours * HOUR_MS;
  const maxAge = RACE_RULES.pullMaxAgeDays * DAY_MS;
  return countedOriginals(posts, authorId).filter((p) => {
    const age = now - Date.parse(p.createdAt);
    return age >= minAge && age <= maxAge;
  });
}

/** d for V0: time from the oldest of the start-window posts to t0, floored at 7 days (or 30 if there are none). */
export function startVelocityDays(posts: { createdAt: string }[], t0: Date): number {
  if (!posts.length) return RACE_RULES.startVelocityDays;
  const oldest = Math.min(...posts.map((p) => Date.parse(p.createdAt)));
  return Math.max(RACE_RULES.velocityMinDays, (t0.getTime() - oldest) / DAY_MS);
}

/** live map centre: median of frozen aura A and shipping H over the start group (including people who may be off the launch map). the map plots raw A and H, not percentiles of them. */
export function mapCentreFromScores(group: { auraFrozen: number; shippingFrozen: number }[]): { aura: number; shipping: number } {
  return {
    aura: median(group.map((g) => g.auraFrozen)),
    shipping: median(group.map((g) => g.shippingFrozen)),
  };
}

/** E0 / Q0 / V0 inputs from an already-fetched start window. */
export function startWindowStats(posts: CountedPost[], labels: Map<string, string> | null, t0: Date, authorId?: string): {
  postsConsidered: number; shippingPosts: number; velocityPosts: number; velocityDays: number; medianEngagement: number;
} {
  const originals = countedOriginals(posts, authorId);
  const nShip = labels ? originals.filter((t) => t.id != null && labels.get(t.id) === "shipping").length : 0;
  return {
    postsConsidered: originals.length,
    shippingPosts: nShip,
    velocityPosts: nShip,
    velocityDays: startVelocityDays(originals, t0),
    medianEngagement: median(originals.map((t) => t.engagement ?? 0)),
  };
}
