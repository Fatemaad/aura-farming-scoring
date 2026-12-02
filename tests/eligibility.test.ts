import { describe, it, expect } from "vitest";
import { checkEligibility, BAR, londonSignal, eligibilityFromPosts } from "../src/eligibility";

const ok = {
  ageYears: 3,
  totalPosts: 500,
  followers: 900,
  listed: 5,
  medianEngagement: 10,
  originalPosts: 6,
};

describe("map eligibility bars (readme §8)", () => {
  it("publishes the stated thresholds", () => {
    expect(BAR.minAgeYears).toBe(0.5);
    expect(BAR.minTotalPosts).toBe(100);
    expect(BAR.minFollowers).toBe(250);
    expect(BAR.minListed).toBe(2);
    expect(BAR.minMedianEngagement).toBe(5);
    expect(BAR.minOriginalPosts60d).toBe(3);
  });

  it("passes a farmer who clears every bar", () => {
    expect(checkEligibility(ok).result).toBe("pass");
    expect(checkEligibility(ok).failed).toEqual([]);
  });

  it("reach: 250+ followers and (2+ lists OR median 5+)", () => {
    expect(checkEligibility({ ...ok, followers: 249, listed: 10, medianEngagement: 20 }).result).toBe("fail");
    expect(checkEligibility({ ...ok, followers: 250, listed: 2, medianEngagement: 0 }).result).toBe("pass");
    expect(checkEligibility({ ...ok, followers: 250, listed: 1, medianEngagement: 5 }).result).toBe("pass");
    expect(checkEligibility({ ...ok, followers: 250, listed: 1, medianEngagement: 4 }).result).toBe("fail");
  });

  it("fails a new or quiet account, and low activity", () => {
    expect(checkEligibility({ ...ok, ageYears: 0.49 }).failed).toContain("age");
    expect(checkEligibility({ ...ok, totalPosts: 99 }).failed).toContain("age");
    expect(checkEligibility({ ...ok, originalPosts: 2 }).failed).toContain("activity");
  });

  it("location is not used", () => {
    expect(checkEligibility({ ...ok, londonSignal: false }).result).toBe("pass");
    expect(checkEligibility({ ...ok, londonSignal: true }).result).toBe("pass");
    // the helper itself can still detect a london string, but the check ignores it
    expect(londonSignal("Berlin", "building in public")).toBe(false);
    expect(londonSignal("London, UK", "")).toBe(true);
  });

  it("tells which check failed", () => {
    const r = checkEligibility({
      ageYears: 3,
      totalPosts: 500,
      followers: 90,
      listed: 1,
      medianEngagement: 1,
      originalPosts: 6,
    });
    expect(r.result).toBe("fail");
    expect(r.failed).toEqual(["reach"]);
  });
});


describe("eligibility uses the thread-root original-post rule", () => {
  const me = "me";
  const t = (id: string, day: number, extra: Record<string, unknown> = {}) => ({
    id,
    createdAt: new Date(Date.UTC(2020, 0, day)).toISOString(),
    authorId: me,
    inReplyToUserId: (extra.inReplyToUserId as string | null | undefined) ?? null,
    conversationId: (extra.conversationId as string | undefined) ?? id,
    engagement: (extra.engagement as number | undefined) ?? 10,
  });

  it("does not count thread replies toward the 3 originals or the last-10 median", () => {
    const posts = [
      t("a", 2, { engagement: 20 }),
      t("a1", 2, { conversationId: "a", inReplyToUserId: me, engagement: 100 }),
      t("a2", 2, { conversationId: "a", inReplyToUserId: me, engagement: 100 }),
      t("b", 4, { engagement: 4 }),
    ];
    const stats = eligibilityFromPosts(posts, me);
    expect(stats.originalPosts).toBe(2);
    expect(stats.medianEngagement).toBe(12);
    expect(checkEligibility({
      ageYears: 3, totalPosts: 500, followers: 900, listed: 1,
      medianEngagement: stats.medianEngagement, originalPosts: stats.originalPosts,
    }).failed).toContain("activity");
  });

  it("treats a launch thread as one original, and three roots pass activity", () => {
    const posts = [
      t("launch", 1, { engagement: 8 }),
      t("launch-a", 1, { conversationId: "launch", inReplyToUserId: me, engagement: 50 }),
      t("c", 3, { engagement: 8 }),
      t("d", 5, { engagement: 8 }),
    ];
    const stats = eligibilityFromPosts(posts, me);
    expect(stats.originalPosts).toBe(3);
    expect(stats.medianEngagement).toBe(8);
    expect(checkEligibility({
      ageYears: 3, totalPosts: 500, followers: 900, listed: 1,
      medianEngagement: stats.medianEngagement, originalPosts: stats.originalPosts,
    }).result).toBe("pass");
  });
});
