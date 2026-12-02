import { describe, it, expect } from "vitest";
import {
  RACE_RULES, SCORING_VERSION, pickStartWindow, startWindowCutoff, startVelocityDays,
  startWindowStats, mapCentreFromScores, quadrant,
} from "../src/scoring";
import { PROMPT_VERSION, LABEL_PROMPT } from "../src/labeler";

// generic t0 for the 48h window tests; not a race calendar date
const t0 = new Date("2020-01-10T12:00:00Z");

describe("48h start window", () => {
  it("ends at t0 − 48h (X end_time exclusive)", () => {
    expect(RACE_RULES.matureHours).toBe(48);
    expect(startWindowCutoff(t0).toISOString()).toBe("2020-01-08T12:00:00.000Z");
  });
  it("picks the last 10 originals ending at the cutoff and drops anything younger", () => {
    const posts = Array.from({ length: 14 }, (_, i) => ({
      id: String(20 - i),
      createdAt: new Date(t0.getTime() - (3 + i) * 86400_000).toISOString(),
      engagement: i,
    }));
    posts.unshift({ id: "young", createdAt: new Date(t0.getTime() - 24 * 3600_000).toISOString(), engagement: 99 });
    const w = pickStartWindow(posts, t0, 10);
    expect(w).toHaveLength(10);
    expect(w.some((p) => p.id === "young")).toBe(false);
    expect(w[0].createdAt < startWindowCutoff(t0).toISOString()).toBe(true);
  });
  it("velocity d is time from the oldest of the window to t0, floored at 7 (or 30 if none)", () => {
    expect(startVelocityDays([], t0)).toBe(RACE_RULES.startVelocityDays);
    const posts = [
      { createdAt: new Date(t0.getTime() - 7 * 86400_000).toISOString() },
      { createdAt: new Date(t0.getTime() - 4 * 86400_000).toISOString() },
    ];
    expect(startVelocityDays(posts, t0)).toBeCloseTo(7, 10);
    const long = [{ createdAt: new Date(t0.getTime() - 15 * 86400_000).toISOString() }];
    expect(startVelocityDays(long, t0)).toBeCloseTo(15, 10);
  });
  it("startWindowStats counts shipping labels and median engagement on the window", () => {
    const posts = [
      { id: "a", createdAt: new Date(t0.getTime() - 10 * 86400_000).toISOString(), engagement: 2 },
      { id: "b", createdAt: new Date(t0.getTime() - 11 * 86400_000).toISOString(), engagement: 8 },
    ];
    const labels = new Map([["a", "shipping"], ["b", "yapping"]]);
    const s = startWindowStats(posts, labels, t0);
    expect(s.postsConsidered).toBe(2);
    expect(s.shippingPosts).toBe(1);
    expect(s.velocityPosts).toBe(1);
    expect(s.medianEngagement).toBe(5);
  });
  it("weekly pull reads originals aged 2-9 days once", () => {
    expect(RACE_RULES.pullMinAgeHours).toBe(48);
    expect(RACE_RULES.pullMaxAgeDays).toBe(9);
  });
});

describe("labeller prompt v22", () => {
  it("is location-neutral, states announcing your own event = shipping, and bumps the version", () => {
    expect(PROMPT_VERSION).toBe("v22-note-event-1");
    expect(LABEL_PROMPT.toLowerCase()).not.toContain("london tech scene");
    expect(LABEL_PROMPT.toLowerCase()).toContain("announcing your own event counts as shipping");
    expect(LABEL_PROMPT.startsWith("you label x posts as")).toBe(true);
  });
});

describe("map plots raw A and H; centre is the median, not the average", () => {
  it("centre lines sit at the start-group medians of frozen A and H", () => {
    const group = [
      { auraFrozen: 10, shippingFrozen: 10 },
      { auraFrozen: 20, shippingFrozen: 30 },
      { auraFrozen: 90, shippingFrozen: 80 },
    ];
    const c = mapCentreFromScores(group);
    expect(c.aura).toBe(20);
    expect(c.shipping).toBe(30);
    // mean of these scores is 40 / 40; the centre must not follow the mean
    expect((10 + 20 + 90) / 3).toBe(40);
    expect((10 + 30 + 80) / 3).toBe(40);
    expect(c.aura).not.toBe(40);
    expect(c.shipping).not.toBe(40);
    // a person at the median sits on the crosshairs; raw H=30 is plotted at 30, not remapped to 50
    expect(quadrant(20, 30, c)).toBe("lords of london tech");
    expect(quadrant(19, 29, c)).toBe("loading…");
    expect(quadrant(20, 29, c)).toBe("all yap");
    expect(quadrant(19, 30, c)).toBe("silent killer");
  });
});

describe("scoring version", () => {
  it("is v2.2-2026-12-02 after the 48h start-window change", () => {
    expect(SCORING_VERSION).toBe("v2.2-2026-12-02");
  });
});
