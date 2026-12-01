import { describe, it, expect } from "vitest";
import {
  type PersonInput,
  scoreGroup,
  buildFrozenScale,
  frozenScore,
  formatDelta,
  pyRound,
  frozenPercentile,
  percentiles,
  parts,
  ageYears,
  median,
  mean,
  pstdev,
  quadrant,
  quadrantMove,
  farmScore,
  growth,
  round1,
} from "../src/scoring";

const AS_OF = "2026-12-01";

/** synthetic farmers only. no real handles or participant data. */
function farmer(handle: string, n: Partial<PersonInput> = {}): PersonInput {
  return {
    handle,
    followers: 1000,
    following: 400,
    listed: 10,
    accountCreated: "2020-01-01",
    medianEngagement: 20,
    postsConsidered: 10,
    shippingPosts: 3,
    ...n,
  };
}

const group: PersonInput[] = [
  farmer("alpha", { followers: 800, following: 500, listed: 8, medianEngagement: 12, shippingPosts: 2 }),
  farmer("bravo", { followers: 2500, following: 300, listed: 40, medianEngagement: 80, shippingPosts: 6 }),
  farmer("charlie", { followers: 400, following: 800, listed: 2, medianEngagement: 4, shippingPosts: 1, accountCreated: "2024-06-01" }),
  farmer("delta", { followers: 1500, following: 200, listed: 20, medianEngagement: 35, shippingPosts: 5 }),
  farmer("echo", { followers: 600, following: 600, listed: 5, medianEngagement: 15, shippingPosts: 3 }),
];

describe("python round() semantics", () => {
  it("rounds half to even", () => {
    expect(pyRound(2.5)).toBe(2);
    expect(pyRound(3.5)).toBe(4);
    expect(pyRound(2.4)).toBe(2);
    expect(pyRound(2.6)).toBe(3);
  });
});

describe("helpers", () => {
  it("age is in years, floored at 0.25", () => {
    expect(ageYears("2020-01-01", "2026-01-01")).toBeCloseTo(6, 1);
    expect(ageYears("2026-11-01", "2026-12-01")).toBe(0.25);
  });
  it("parts are log-scaled", () => {
    const p = parts(farmer("alpha", { medianEngagement: 9, followers: 99, following: 9, listed: 0 }), AS_OF);
    expect(p.med).toBeCloseTo(Math.log10(10), 10);
    expect(p.rate).toBeCloseTo(Math.log10((10 / 100) * 1000), 10);
  });
  it("mean, population sd, median", () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(pstdev([1, 2, 3])).toBeCloseTo(Math.sqrt(2 / 3), 10);
    expect(median([1, 3, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });
  it("formats +n / -n / +0", () => {
    expect(formatDelta(70 - 52)).toBe("+18");
    expect(formatDelta(40 - 52)).toBe("-12");
    expect(formatDelta(0)).toBe("+0");
  });
});

describe("live scoreGroup on a synthetic group", () => {
  const live = scoreGroup(group, AS_OF);
  it("scores everyone and returns aura and shipping in 0..100", () => {
    expect(live).toHaveLength(group.length);
    for (const r of live) {
      expect(r.aura).toBeGreaterThanOrEqual(0);
      expect(r.aura).toBeLessThanOrEqual(100);
      expect(r.shipping).toBeGreaterThanOrEqual(0);
      expect(r.shipping).toBeLessThanOrEqual(100);
      expect(r.quadrant).toBe(quadrant(r.aura, r.shipping));
    }
  });
  it("sorts by auraRaw descending", () => {
    const raw = live.map((r) => r.auraRaw);
    expect(raw).toEqual([...raw].sort((a, b) => b - a));
  });
  it("gives the high-engagement, high-shipping farmer a higher farm-ish standing than the low one", () => {
    const bravo = live.find((r) => r.handle === "bravo")!;
    const charlie = live.find((r) => r.handle === "charlie")!;
    expect(bravo.aura).toBeGreaterThan(charlie.aura);
    expect(bravo.shipping).toBeGreaterThan(charlie.shipping);
  });
});

describe("frozen scale on synthetic data", () => {
  const scale = buildFrozenScale(group, AS_OF, "2026-12-05");
  it("is version 2 and has a positive sigmaT and g in (0, 1)", () => {
    expect(scale.version).toBe(2);
    expect(scale.sigmaT).toBeGreaterThan(0);
    expect(scale.g).toBeGreaterThan(0);
    expect(scale.g).toBeLessThan(1);
  });
  it("adding a fake participant doesn't change anyone's frozen aura", () => {
    const extra = farmer("newcomer", { followers: 100000, following: 10, listed: 900, medianEngagement: 5000, shippingPosts: 10 });
    const before = group.map((p) => frozenScore(p, AS_OF, scale).auraFrozen);
    const afterScale = buildFrozenScale([...group, extra], AS_OF, "2026-12-05");
    // a new scale would move, but the frozen start-group scale must not
    const after = group.map((p) => frozenScore(p, AS_OF, scale).auraFrozen);
    expect(after).toEqual(before);
    expect(group.map((p) => frozenScore(p, AS_OF, afterScale).auraFrozen)).not.toEqual(before);
    const liveBefore = scoreGroup(group, AS_OF).map((r) => [r.handle, r.aura]);
    const liveAfter = scoreGroup([...group, extra], AS_OF).filter((r) => r.handle !== "newcomer").map((r) => [r.handle, r.aura]);
    expect(liveAfter).not.toEqual(liveBefore);
  });
  it("raising one farmer's engagement raises only their frozen score", () => {
    const base = group.map((p) => frozenScore(p, AS_OF, scale).auraFrozen);
    const bumped = group.map((p, j) =>
      frozenScore(j === 0 ? { ...p, medianEngagement: p.medianEngagement * 3 } : p, AS_OF, scale).auraFrozen,
    );
    bumped.forEach((v, j) => (j === 0 ? expect(v).toBeGreaterThan(base[j]) : expect(v).toBe(base[j])));
  });
  it("farm is the 1 dp average of the 1 dp aura and shipping", () => {
    const s = frozenScore(group[1], AS_OF, scale);
    expect(s.farm).toBe(round1(farmScore(s.auraFrozen, s.shippingFrozen)));
  });
  it("frozen percentile: exact at baseline points, interpolated between, clamped outside", () => {
    const d = [1, 2, 2, 4];
    const p = percentiles(d);
    expect(frozenPercentile(1, d)).toBe(p[0]);
    expect(frozenPercentile(2, d)).toBe(p[1]);
    expect(frozenPercentile(4, d)).toBe(p[3]);
    expect(frozenPercentile(3, d)).toBeCloseTo((p[1] + p[3]) / 2);
    expect(frozenPercentile(0, d)).toBe(0);
    expect(frozenPercentile(9, d)).toBe(1);
  });
});

describe("quadrant names and held/moved", () => {
  it("splits on the 50/50 lines", () => {
    expect(quadrant(80, 80)).toBe("lords of london tech");
    expect(quadrant(80, 20)).toBe("all yap");
    expect(quadrant(20, 80)).toBe("silent killer");
    expect(quadrant(20, 20)).toBe("loading…");
    expect(quadrant(50, 50)).toBe("lords of london tech");
    expect(quadrant(49, 50)).toBe("silent killer");
  });
  it("held when the map quadrant is unchanged, moved when it changed, dash if start wasn't captured", () => {
    expect(quadrantMove("all yap", "all yap")).toEqual({ moved: false, word: "held" });
    expect(quadrantMove("silent killer", "lords of london tech")).toEqual({ moved: true, word: "moved" });
    expect(quadrantMove(null, "all yap")).toEqual({ moved: null, word: "–" });
  });
});

describe("growth floor still applies through frozen scores", () => {
  it("a tiny start of 4 growing to 12 is +40%, not +200%", () => {
    expect(growth(12, 4)).toBeCloseTo(40, 10);
  });
});
