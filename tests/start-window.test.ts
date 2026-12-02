import { describe, it, expect } from "vitest";
import {
  RACE_RULES, SCORING_VERSION, pickStartWindow, startWindowCutoff, startVelocityDays,
  startWindowStats, mapCentreFromScores, quadrant,
  isThreadSelfReply, isCountedOriginal, pickPullPosts,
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


const me = "me";
function post(id: string, hoursAgo: number, extra: Partial<{
  authorId: string; inReplyToUserId: string | null; conversationId: string | null;
  referencedTweets: { type: string }[]; engagement: number;
}> = {}) {
  return {
    id,
    createdAt: new Date(t0.getTime() - hoursAgo * 3600_000).toISOString(),
    authorId: extra.authorId ?? me,
    inReplyToUserId: extra.inReplyToUserId ?? null,
    conversationId: extra.conversationId ?? id,
    referencedTweets: extra.referencedTweets,
    engagement: extra.engagement ?? 1,
  };
}

describe("only the first tweet of each thread counts", () => {
  it("drops a self-reply that shares the author's conversation_id", () => {
    const root = post("root", 80);
    const reply = post("r1", 79, { conversationId: "root", inReplyToUserId: me });
    expect(isThreadSelfReply(root, me)).toBe(false);
    expect(isThreadSelfReply(reply, me)).toBe(true);
    expect(isCountedOriginal(root, me)).toBe(true);
    expect(isCountedOriginal(reply, me)).toBe(false);
  });

  it("keeps a self-reply that starts a different conversation (it is its own thread root)", () => {
    const own = post("own", 80, { inReplyToUserId: me, conversationId: "own" });
    expect(isThreadSelfReply(own, me)).toBe(false);
    expect(isCountedOriginal(own, me)).toBe(true);
  });

  it("still drops replies to other people and reposts", () => {
    expect(isCountedOriginal(post("x", 80, { inReplyToUserId: "other", conversationId: "x" }), me)).toBe(false);
    expect(isCountedOriginal(post("y", 80, { referencedTweets: [{ type: "retweeted" }] }), me)).toBe(false);
  });

  it("builds a 10-post start window by skipping thread replies and paging back", () => {
    const posts = [];
    // 5 counted roots, each followed by two thread replies, plus 8 older roots
    for (let i = 0; i < 5; i++) {
      const id = `launch${i}`;
      posts.push(post(id, 80 + i * 3, { engagement: 10 + i }));
      posts.push(post(`${id}-a`, 80 + i * 3 - 0.5, { conversationId: id, inReplyToUserId: me, engagement: 99 }));
      posts.push(post(`${id}-b`, 80 + i * 3 - 1, { conversationId: id, inReplyToUserId: me, engagement: 99 }));
    }
    for (let i = 0; i < 8; i++) posts.push(post(`older${i}`, 200 + i * 24, { engagement: 2 }));
    const w = pickStartWindow(posts, t0, 10, me);
    expect(w).toHaveLength(10);
    expect(w.map((p) => p.id)).toEqual([
      "launch0", "launch1", "launch2", "launch3", "launch4",
      "older0", "older1", "older2", "older3", "older4",
    ]);
    expect(w.some((p) => p.id.includes("-"))).toBe(false);
  });

  it("counts a launch thread as one shipping post", () => {
    const posts = [
      post("launch", 100, { engagement: 20 }),
      post("launch-a", 99, { conversationId: "launch", inReplyToUserId: me, engagement: 5 }),
      post("launch-b", 98, { conversationId: "launch", inReplyToUserId: me, engagement: 5 }),
      post("other", 90, { engagement: 8 }),
    ];
    const labels = new Map([
      ["launch", "shipping"],
      ["launch-a", "shipping"],
      ["launch-b", "shipping"],
      ["other", "yapping"],
    ]);
    const s = startWindowStats(posts, labels, t0, me);
    expect(s.postsConsidered).toBe(2);
    expect(s.shippingPosts).toBe(1);
    expect(s.velocityPosts).toBe(1);
    expect(s.medianEngagement).toBe(14);
  });

  it("applies the same thread-root rule to weekly pull posts", () => {
    const posts = [
      post("root", 72), // 3 days old, in the 2-9 day window
      post("root-a", 70, { conversationId: "root", inReplyToUserId: me }),
      post("fresh", 24), // too young
      post("stale", 20 * 24), // older than 9 days
      post("also", 5 * 24),
    ];
    const pulled = pickPullPosts(posts, t0, me);
    expect(pulled.map((p) => p.id).sort()).toEqual(["also", "root"]);
  });
});
