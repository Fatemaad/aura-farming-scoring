/**
 * Map eligibility (README §8). All checks use aggregate public metrics only. Location is not used.
 * Median 5+ OR 2+ lists, plus the age, reach and activity bars below.
 * Separate from ranking: everyone in the race stays on the leaderboard.
 */

export const BAR = {
  minAgeYears: 0.5,
  minTotalPosts: 100,
  minFollowers: 250,
  minListed: 2,
  minMedianEngagement: 5, // scope §2 + readme §8
  minOriginalPosts60d: 3,
} as const;

export interface EligibilityInput {
  ageYears: number;
  totalPosts: number; // tweet_count
  followers: number;
  listed: number;
  medianEngagement: number; // last 10 original posts
  originalPosts: number; // original posts in the lookback window (capped at 10 is fine)
  londonSignal?: boolean; // collected for display only. not a criterion (readme §8: location is not used)
}

export type CheckId = "age" | "reach" | "activity";
export interface CheckResult { id: CheckId; label: string; ok: boolean }
export type EligibilityResult = "pass" | "review" | "fail";

export const CHECK_LABELS: Record<CheckId, string> = {
  age: "account 6+ months, 100+ posts",
  reach: "250+ followers + listed/engagement",
  activity: "3+ posts in last 60 days",
};

export function londonSignal(location?: string | null, bio?: string | null): boolean {
  return /london|ldn/i.test(`${location ?? ""} ${bio ?? ""}`);
}

export function checkEligibility(m: EligibilityInput): { result: EligibilityResult; checks: CheckResult[]; failed: CheckId[] } {
  const ok: Record<CheckId, boolean> = {
    age: m.ageYears >= BAR.minAgeYears && m.totalPosts >= BAR.minTotalPosts,
    reach: m.followers >= BAR.minFollowers && (m.listed >= BAR.minListed || m.medianEngagement >= BAR.minMedianEngagement),
    activity: m.originalPosts >= BAR.minOriginalPosts60d,
  };
  const checks = (Object.keys(ok) as CheckId[]).map((id) => ({ id, label: CHECK_LABELS[id], ok: ok[id] }));
  const failed = checks.filter((c) => !c.ok).map((c) => c.id);
  let result: EligibilityResult;
  // "review" is no longer produced by the check (it only came from the london signal); fatema can still approve rejected entries in admin
  if (!ok.age || !ok.reach || !ok.activity) result = "fail";
  else result = "pass";
  return { result, checks, failed };
}

export const RESULT_MESSAGES: Record<EligibilityResult, string> = {
  pass: "you're in. one more step.",
  review: "no london signal. a vouch from a farmer or fatema's ok gets you in.",
  fail: "not enough reach yet. try again later, or ask fatema.",
};

export function failMessage(failed: CheckId[]): string {
  if (failed.includes("age")) return "your account is too new or has under 100 posts. try again later, or ask fatema.";
  if (failed.includes("reach")) return "not enough reach yet. try again later, or ask fatema.";
  if (failed.includes("activity")) return "not enough original posts in the last 60 days. post a bit, then try again, or ask fatema.";
  return RESULT_MESSAGES.fail;
}
