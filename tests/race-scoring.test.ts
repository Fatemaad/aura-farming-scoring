import { describe, it, expect } from "vitest";
import {
  velocityRate, velocity, focus, shippingScore, auraScore, farmScore, growth, raceMedian, compareRank, normCdf, round1, RACE_RULES,
} from "../src/scoring";

describe("shipping velocity V = 100·min(1, ln(1+r)/ln 61), r = 30n/max(d,7)", () => {
  it("anchor values: 0 → 0, 1 → ~17, 3 → ~34, 10 → ~58, 30 → ~84, 60 → 100", () => {
    expect(velocity(0, 30)).toBe(0);
    expect(velocity(1, 30)).toBeCloseTo(16.86, 1);
    expect(velocity(3, 30)).toBeCloseTo(33.72, 1);
    expect(velocity(10, 30)).toBeCloseTo(58.33, 1);
    expect(velocity(30, 30)).toBeCloseTo(83.53, 1);
    expect(velocity(60, 30)).toBe(100);
  });
  it("half marks at about 7 a month", () => {
    expect(velocity(7, 30)).toBeGreaterThan(49); expect(velocity(7, 30)).toBeLessThan(51);
  });
  it("cap at r = 60: flat after that (posting past 2 a day earns nothing extra)", () => {
    expect(velocityRate(60, 30)).toBe(60);
    expect(velocity(60, 30)).toBe(100);
    expect(velocity(90, 30)).toBe(100);
    expect(velocity(500, 30)).toBe(100);
    expect(velocity(59, 30)).toBeLessThan(100);
  });
  it("d < 7 counts as 7 (day 1 isn't extrapolated)", () => {
    expect(velocityRate(2, 2)).toBeCloseTo(30 * 2 / 7, 10);
    expect(velocity(2, 0.5)).toBe(velocity(2, 7));
    expect(velocity(2, 6.99)).toBe(velocity(2, 7));
    expect(velocity(2, 14)).toBeLessThan(velocity(2, 7));
    expect(velocityRate(3, 0)).toBeCloseTo(30 * 3 / 7, 10);
  });
});

describe("shipping focus Q = 100·(n + 3g)/(t + 3) and H = 0.6V + 0.4Q", () => {
  it("1 shipping post out of 1 scores about 50, not 100 (readme §5)", () => {
    expect(focus(1, 1, 0.34)).toBeCloseTo(50.5, 1);
  });
  it("no posts = the group rate", () => expect(focus(0, 0, 0.34)).toBeCloseTo(34, 10));
  it("converges to the raw share with many posts", () => expect(focus(500, 1000, 0.34)).toBeCloseTo(50, 0));
  it("weights 60/40", () => {
    expect(shippingScore(100, 0)).toBe(60); expect(shippingScore(0, 100)).toBe(40);
    expect(RACE_RULES.shipVelocityWeight + RACE_RULES.shipFocusWeight).toBe(1);
  });
});

describe("aura A = 100·Φ(T/σT)", () => {
  it("Φ is the standard normal cdf", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 7);
    expect(normCdf(1)).toBeCloseTo(0.841345, 5);
    expect(normCdf(-1.96)).toBeCloseTo(0.024998, 5);
  });
  it("worked example: steps +1, +0.8, -0.5, +0.2 → T = 0.65 → with σT 0.65, aura 84", () => {
    const t = 0.4375 * 1 + 0.3125 * 0.8 + 0.125 * -0.5 + 0.125 * 0.2;
    expect(t).toBeCloseTo(0.65, 10);
    expect(Math.round(auraScore(t, 0.65))).toBe(84);
    expect(Math.round(auraScore(t, 1))).toBe(74);
    expect(auraScore(0, 0.65)).toBeCloseTo(50, 5);
  });
});

describe("farm score, growth %, the P0 floor at 20", () => {
  it("P = (A + H)/2", () => expect(farmScore(52, 36)).toBe(44));
  it("growth = 100·(P − P0)/max(P0, 20)", () => {
    expect(growth(55, 44)).toBeCloseTo(25, 10);
    expect(growth(40, 50)).toBeCloseTo(-20, 10);
  });
  it("floor: P0 below 20 divides by 20 (4 → 12 is +40%, not +200%)", () => {
    expect(growth(12, 4)).toBeCloseTo(40, 10);
    expect(growth(36.7, 9.5)).toBeCloseTo(136, 1);
    expect(growth(30, 20)).toBeCloseTo(50, 10);
    expect(growth(30, 19.99)).toBeCloseTo(50.05, 2);
    expect(growth(100, 0)).toBe(500);
  });
});

describe("worked example (g = 0.35), farmers a, b, c", () => {
  const g = 0.35;
  const h = (vn: number, vd: number, n: number, t: number) => shippingScore(velocity(vn, vd), focus(n, t, g));
  it("start shipping: a 36.0, b 7.0, c 43.9", () => {
    expect(round1(h(4, 30, 3, 10))).toBe(36.0);
    expect(round1(h(0, 30, 0, 3))).toBe(7.0);
    expect(round1(h(6, 30, 4, 10))).toBe(43.9);
  });
  it("now shipping: a 65.1, b 55.4, c 53.3 (c's 2 days count as 7)", () => {
    expect(round1(h(9, 14, 9, 16))).toBe(65.1);
    expect(round1(h(4, 14, 4, 6))).toBe(55.4);
    expect(round1(h(2, 2, 2, 3))).toBe(53.3);
  });
  it("growth: a ≈ +40%, b +136% (floor), c ≈ +9.1%; rank b, a, c", () => {
    const rows = [
      { handle: "a", farmBase: farmScore(52, h(4, 30, 3, 10)), farm: farmScore(58, h(9, 14, 9, 16)), t0: "2026-12-03T12:00:00Z" },
      { handle: "b", farmBase: farmScore(12, h(0, 30, 0, 3)), farm: farmScore(18, h(4, 14, 4, 6)), t0: "2026-12-03T12:00:00Z" },
      { handle: "c", farmBase: farmScore(70, h(6, 30, 4, 10)), farm: farmScore(71, h(2, 2, 2, 3)), t0: "2026-12-15T09:00:00Z" },
    ];
    const gr = Object.fromEntries(rows.map((r) => [r.handle, growth(r.farm, r.farmBase)]));
    expect(gr.a).toBeCloseTo(40, 0);
    expect(gr.b).toBeCloseTo(136, 0);
    expect(gr.c).toBeCloseTo(9.1, 1);
    expect([...rows].sort(compareRank).map((r) => r.handle)).toEqual(["b", "a", "c"]);
  });
});

describe("fill-to-3 race median (readme §4.4)", () => {
  it("0 posts = E0; 1 post 40 with start 20 = 20; 2 posts 40, 50 = 40; 3+ only race posts", () => {
    expect(raceMedian([], 20)).toBe(20);
    expect(raceMedian([40], 20)).toBe(20);
    expect(raceMedian([40, 50], 20)).toBe(40);
    expect(raceMedian([40, 50, 60], 20)).toBe(50);
    expect(raceMedian([1, 2, 3, 4], 1000)).toBe(2.5);
  });
  it("no posts in the start window: E0 = 0", () => expect(raceMedian([], 0)).toBe(0));
});

describe("tiebreaks: growth to 1 dp, then more farm points gained, then earlier start", () => {
  const T = "2026-12-03T12:00:00Z";
  it("higher growth wins", () => {
    const r = [{ handle: "x", farmBase: 50, farm: 55, t0: T }, { handle: "y", farmBase: 50, farm: 60, t0: T }];
    expect(r.sort(compareRank).map((p) => p.handle)).toEqual(["y", "x"]);
  });
  it("same growth to 1 dp: more points gained wins", () => {
    const r = [{ handle: "small", farmBase: 40, farm: 44, t0: T }, { handle: "big", farmBase: 50, farm: 55, t0: T }];
    expect(round1(growth(44, 40))).toBe(round1(growth(55, 50)));
    expect(r.sort(compareRank).map((p) => p.handle)).toEqual(["big", "small"]);
  });
  it("growth equal only after rounding to 1 dp still counts as a tie", () => {
    const r = [{ handle: "p", farmBase: 50, farm: 55.02, t0: T }, { handle: "q", farmBase: 60, farm: 66, t0: T }];
    expect(round1(growth(55.02, 50))).toBe(10);
    expect(r.sort(compareRank).map((p) => p.handle)).toEqual(["q", "p"]);
  });
  it("same growth and same points: the earlier start wins", () => {
    const r = [{ handle: "late", farmBase: 50, farm: 55, t0: "2026-12-10T08:00:00Z" }, { handle: "early", farmBase: 50, farm: 55, t0: T }];
    expect(r.sort(compareRank).map((p) => p.handle)).toEqual(["early", "late"]);
  });
});

describe("rounding", () => {
  it("1 decimal for maths, half away from zero, float-safe", () => {
    expect(round1(35.95)).toBe(36); expect(round1(0.05)).toBe(0.1); expect(round1(-4.25)).toBe(-4.3); expect(round1(61.544)).toBe(61.5);
  });
});
