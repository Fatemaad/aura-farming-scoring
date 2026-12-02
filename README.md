# aura farming: scoring

You're ranked by how much your farm score grows from your start, as the average of **aura** (your engagement on X, both raw and normalised for your account size) and **shipping** (how much you post about what you build). The site runs exactly this code. If you think a choice below is wrong, please open an issue (see the end).

> Constants marked "v21" come from the 30-person London chart and will be replaced by the real start-group values at race start. The current scoring version is `v2.2-2026-12-02`.

## 1. What we're trying to measure

The race should reward people who ship more, post more about what they build, and earn more attention for it over the month. That gives two components:

- **Aura**: whether people actually react when you post, both in raw numbers and relative to your audience, plus other signs of reputation like being added to lists. Measured against everyone at the race start.
- **Shipping**: how much you build in public during the race, by velocity and by focus.

Ranking is on **relative growth** of the average of the two, so a small account and a large account compete on equal terms.

## 2. Definitions

- **Original post**: a post authored by the farmer that is not a repost and not a reply to another user. quote posts count. only the first tweet of each thread counts. a launch thread is one post, not ten. a self-reply inside your own thread (`in_reply_to_user_id` equals the author and it shares the same `conversation_id`) is excluded. we keep paging back until we have 10 originals.
- **Shipping post**: an original post about something the farmer made or runs (launch, demo, update, build log, milestone, an event they host; announcing your own event counts). Each original post is labelled once by an LLM with a fixed prompt (published in `prompts/shipping.txt`, version `v22-note-event-1`); labels are never recomputed unless the prompt version changes. Labelling uses the full post text (`note_tweet` when X truncates `text`).
- **Interactions** of a post: `like_count + reply_count + retweet_count + quote_count` from the post's `public_metrics`. Impressions and bookmarks are excluded.
- **Start time** $t_0^{(i)}$ for each farmer: the race start, or their join time if later. Joining is open until the end.
- **Counted race post**: an original post created after $t_0^{(i)}$ that is at least 48 hours old at scoring time.
- **Start group** $\mathcal{G}$: a fixed set frozen at race start. It includes everyone who has already signed up by then and meets the map criteria, plus a reference set used only to set the scale. The host account (@fatemallk) is in the start group. Late joiners are scored on this frozen scale and never move it. All normalising constants ($\mu_k, \sigma_k, \sigma_T, g$) are computed once on $\mathcal{G}$ and frozen.

## 3. Data sources (X API v2)

| Endpoint | Fields used |
|---|---|
| `GET /2/users/by` | `public_metrics.followers_count` ($F$), `public_metrics.following_count` ($G$), `public_metrics.listed_count` ($\ell$), `created_at` |
| `GET /2/users/:id/tweets` | `created_at`, `public_metrics.{like,reply,retweet,quote}_count`, `referenced_tweets`, `in_reply_to_user_id`, `author_id`, `conversation_id`, `note_tweet` |

reposts are dropped via `referenced_tweets.type = retweeted`. replies to others are dropped via `in_reply_to_user_id ≠ author_id`. a self-reply inside your own thread (`in_reply_to_user_id` equals the author and the same `conversation_id`) is also dropped, so only the first tweet of the thread is kept. we store only per-post IDs, timestamps, interaction counts and labels, never post text, and only to compute these numbers.

## 4. Aura

### 4.1 Raw metrics

For each farmer at scoring time $\tau$:

$$
E = \mathrm{median}\{\,\text{interactions}(p) : p \in \mathcal{P}\,\}
$$

where $\mathcal{P}$ is

- **at the start**: the last 10 original posts ending 48 hours before $t_0$ (`created_at < t_0 - 48\mathrm{h}`). only the first tweet of each thread counts, and we keep paging back until we have 10 originals;
- **during the race**: all counted race posts, subject to the fill rule in 4.4.

$$
S = \frac{E + 1}{F + 1}\cdot 1000,\qquad
L = \frac{\ell}{\max(a, 0.25)},\qquad
R = \frac{F + 1}{G + 1}
$$

with $a$ the account age in years.

### 4.2 Log transform

$$
x_1 = \log_{10}(E + 1),\quad x_2 = \log_{10} S,\quad x_3 = \log_{10}(L + 1),\quad x_4 = \log_{10} R
$$

See [FAQ](#what-does-the-log-transform-do-to-the-aura-metrics).

### 4.3 Standardise against the frozen start group

$$
z_k = \frac{x_k - \mu_k}{\sigma_k},\qquad \mu_k, \sigma_k \text{ = mean and population s.d. of } x_k \text{ over } \mathcal{G} \text{ at race start}
$$

See [FAQ](#what-purpose-does-standardising-the-four-metrics-as-z-scores-serve) and [FAQ](#does-it-matter-whether-the-normalising-constants-are-frozen-at-the-start-or-recomputed-daily).

### 4.4 Engagement during the race

- **Median, not mean.** See [FAQ](#is-engagement-better-summarised-by-the-median-per-post-or-the-mean).
- **48h maturity.** Counted race posts are at least 48 hours old; a younger post waits for the next weekly pull. See [FAQ](#should-a-post-count-before-it-is-48-hours-old).
- **One read.** Each weekly pull reads originals aged 2-9 days exactly once, after a 48-hour wait, using the same thread-root rule as the start window. Engagement is frozen at that read. See [FAQ](#how-long-should-a-posts-interaction-counts-keep-updating).
- **Fill-to-3.** With $k < 3$ counted race posts, $E$ is the median of the $k$ race values plus $(3-k)$ copies of the start value $E_0$. So $k=0$ gives $E_0$. See [FAQ](#how-is-engagement-handled-before-a-farmer-has-3-race-posts).
- **No posts in the start window.** $E_0 = 0$. Such accounts fail the map criteria anyway but can still race.
- **Deleted posts.** A post that has been read is kept even if it's deleted later.
- $F, G, \ell$ use the values from that week's user read.

### 4.5 Combine

$$
T = 0.4375\,z_1 + 0.3125\,z_2 + 0.125\,z_3 + 0.125\,z_4
$$

See [FAQ](#how-were-the-aura-weights-0-4375-0-3125-0-125-0-125-chosen).

### 4.6 Map to 0 to 100

$$
A = 100\,\Phi\!\left(\frac{T}{\sigma_T}\right),\qquad \sigma_T = \mathrm{sd}_{\mathcal{G}}(T)
$$

with $\Phi$ the standard normal CDF and $\sigma_T$ frozen at the start ($\approx 0.647$ on v21).

See [FAQ](#what-does-dividing-the-combined-aura-score-by-its-start-group-spread-achieve) and [FAQ](#should-aura-be-mapped-to-0-100-with-a-normal-curve-or-a-rank-percentile).

## 5. Shipping

Shipping has two parts: **shipping velocity** $V$ (60%) and **shipping focus** $Q$ (40%). For each farmer since $t_0$: $n$ = shipping posts, $t$ = original posts, $d$ = days elapsed. $n$ and $t$ use the same original-post rule: thread replies don't count, so a launch thread counts as one post.

$$
r = \frac{30\,n}{\max(d, 7)},\qquad
V = 100\cdot\min\!\left(1, \frac{\ln(1 + r)}{\ln 61}\right)
$$

$$
Q = 100\cdot\frac{n + 3g}{t + 3},\qquad
H = 0.6\,V + 0.4\,Q
$$

where $g = \sum_{\mathcal{G}} n_0^{Q} / \sum_{\mathcal{G}} t_0^{Q}$ is the start group's pooled shipping share over their start windows (below), frozen at the start ($\approx 0.34$ on v21).

**Starting shipping** $H_0 = 0.6\,V_0 + 0.4\,Q_0$, with both parts from the same last 10 original posts ending 48 hours before $t_0$ as $E_0$. only the first tweet of each thread counts in those 10:

- $V_0$: shipping posts among those 10, with $d$ = time from the oldest of those posts to $t_0$, floored at 7 days (or $d = 30$ if there are none).
- $Q_0 = 100\,(n_0^{Q} + 3g)/(t_0^{Q} + 3)$ over those same 10. So $t_0^{Q} \le 10$.

See [FAQ](#faq-shipping).

## 6. Farm score, growth, ranking

$$
P = \frac{A + H}{2},\qquad
\Gamma = 100\cdot\frac{P_\tau - P_0}{\max(P_0, 20)}
$$

Farmers are ranked by $\Gamma$, descending, computed after each weekly pull.

**Ties** (equal $\Gamma$ to 1 dp): larger $P_\tau - P_0$ wins, then earlier $t_0$.

See [FAQ](#faq-growth-and-ranking).

## 7. Late joiners

They get their own $t_0$, $E_0$, $H_0$, $P_0$, but are scored on the frozen $\mu_k, \sigma_k, \sigma_T, g$ of the start group. Their scores are directly comparable and they never move anyone else. $\Gamma$ is size-neutral but **not time-neutral**. See [FAQ](#do-late-joiners-have-a-fair-chance-given-they-have-less-time-to-grow).

## 8. The map

this is separate from ranking. everyone races. to appear on the map after the race starts:

- account age ≥ 6 months and ≥ 100 total posts
- $F \ge 250$, and either $\ell \ge 2$ or the median interactions over the last 10 original posts (60-day lookback) ≥ 5
- ≥ 3 original posts in the last 60 days

these originals use the same thread-root rule: thread replies don't count, so a launch thread counts as one post.

the axes: $x$ is the shipping score $H$ plotted directly (the raw score, not a percentile). $y$ is the frozen aura score $A = 100\cdot\Phi(T/\sigma_T)$, also plotted directly. The vertical centre line sits at the median of $H$ in the start group (the 50th percentile of $H$), and the horizontal centre line sits at the median of $A$. The crosshairs are the median, not the average, so a few very large or very small scores cannot pull them off-centre.

before the race starts, the launch page shows a smaller map. Some people in the start group stay off that launch map unless they sign up; they still count in the scale and in the centre-line medians. Once the race starts, the map shows everyone who meets the criteria above. The progress card shows a mini map with 12 reference farmers as unnamed dots.

## 9. Update cadence

- the start-group scale is frozen at race start.
- weekly pulls, plus a final pull at race end: pull profiles, read originals aged 2-9 days once (only the first tweet of each thread), label new originals, and recompute everything.
- the start baseline is the last 10 original posts ending 48 hours before race start. only the first tweet of each thread counts, and we keep paging back until we have 10 originals. posts newer than that are not part of the start window.
- the final snapshot is at race end.

## 10. Known limitations and tradeoffs

- **Small start group.** With about 30 to 150 farmers, $\mu_k, \sigma_k, \sigma_T$ are noisy. They're frozen anyway, so the noise is constant rather than drifting.
- **Normality.** $\Phi$ assumes $T$ is roughly normal. With a small, skewed group, tails won't match true percentiles.
- **Follower growth lowers $S$.** Gaining followers without gaining engagement reduces engagement-per-follower. This is intended (reach without reaction isn't aura) but it can feel odd.
- **Gameable parts.** $R$ can be gamed by mass-unfollowing, and engagement by engagement pods. We flag suspicious jumps for manual review rather than auto-penalising.
- **LLM labels** will sometimes be wrong. Labels are stored per post, can be disputed, and are only regenerated on a prompt version change.
- **One read after 48 hours** undercounts posts with a long tail of interactions. A post is never re-read.
- **% growth** is noisier for low scorers even with the floor, and isn't time-neutral for late joiners.
- **Weights and constants** (0.4375, 0.3125, 0.6, 3, 7, 20, 60, 48h) are judgement calls, not fitted to anything.

## 11. Reproduce and verify

1. Get your own public numbers from the X API (fields in section 3), or read them off your profile and posts.
2. Use the exported functions in `src/scoring.ts` (TypeScript) to compute your own score. The normalising constants ($\mu_k, \sigma_k, \sigma_T, g$) get published at race start.
3. Run `npm install && npm test`. Tests in `tests/` cover every formula and edge case above with synthetic fixtures. No real farmer data is in this repo.

## 12. Disagree?

If you think a rule is wrong, open an issue with the section number and what you'd change, ideally with a counterexample. Ideas that make the scoring better are just as welcome as complaints. PRs with tests are very welcome. Disputes about your own score before the race starts: DM [@fatemallk](https://x.com/messages/compose?recipient_id=1336279196214157312).

## FAQ

<a id="faq-aura"></a>

**Aura**

<a id="what-does-the-log-transform-do-to-the-aura-metrics"></a>

### What does the log transform do to the aura metrics?

Engagement, followers, list counts and their ratios are heavy-tailed, roughly lognormal across accounts. On a linear scale a handful of large accounts set the scale and everyone else is compressed near zero. On a log scale, multiplicative differences (10 → 100 vs 100 → 1000) are treated equally, which matches how attention actually scales. The $+1$ terms keep zeros finite.

<a id="what-purpose-does-standardising-the-four-metrics-as-z-scores-serve"></a>

### What purpose does standardising the four metrics as z-scores serve?

The four metrics have different units and spreads. Standardising puts them on a common "how unusual is this" scale, so the weights mean what they say.

<a id="does-it-matter-whether-the-normalising-constants-are-frozen-at-the-start-or-recomputed-daily"></a>

### Why are the normalising constants frozen at the start?

they're frozen at the start, so your score changes only when your own numbers change, and late joiners are measured on the same ruler as everyone else. if the constants moved with the group, scores would be zero-sum: when everyone improves, nobody's score moves, and every new joiner would shift everyone else.

<a id="is-engagement-better-summarised-by-the-median-per-post-or-the-mean"></a>

### Is engagement better summarised by the median per post or the mean?

One viral post shouldn't decide a month. The median is robust to a single outlier in either direction.

<a id="should-a-post-count-before-it-is-48-hours-old"></a>

### Should a post count before it is 48 hours old?

Interactions accrue over a post's first day or two. Including a two-hour-old post would bias $E$ down for active posters, which punishes exactly the behaviour we want. A post younger than 48 hours waits for the next weekly pull.

<a id="how-long-should-a-posts-interaction-counts-keep-updating"></a>

### How long should a post's interaction counts keep updating?

each post is read once, after a 48-hour wait, on a weekly pull (originals aged 2-9 days, only the first tweet of each thread). engagement is frozen at that read. almost all engagement arrives in the first few days, and this bounds API cost: a post is never re-read.

<a id="how-is-engagement-handled-before-a-farmer-has-3-race-posts"></a>

### How is engagement handled before a farmer has 3 race posts?

A single post can move $E$ only if it's confirmed by a second. Without this, not posting would either freeze you or crash you, and one post would set your whole engagement score.

<a id="how-were-the-aura-weights-0-4375-0-3125-0-125-0-125-chosen"></a>

### How were the aura weights (0.4375, 0.3125, 0.125, 0.125) chosen?

Weights reflect what we think aura is: mostly whether people react to what you post (absolute, then relative to audience size), with slower reputation signals (lists, follower ratio) as a minority. They are a judgement call, not fitted.

<a id="what-does-dividing-the-combined-aura-score-by-its-start-group-spread-achieve"></a>

### What does dividing the combined aura score by its start-group spread achieve?

$\mathrm{Var}(T) = \sum_{j,k} w_j w_k \rho_{jk}$. With weights summing to 1 and imperfect correlation, $\sigma_T < 1$, so $\Phi(T)$ alone would squeeze most farmers into roughly 25 to 75. Dividing by $\sigma_T$ restores a unit-variance score, so 50 is the start-group average and about 84 is one overall s.d. above.

<a id="should-aura-be-mapped-to-0-100-with-a-normal-curve-or-a-rank-percentile"></a>

### Should aura be mapped to 0–100 with a normal curve or a rank percentile?

A rank percentile within a frozen group hard-caps at 100: the top farmer at the start could never grow. $\Phi$ is bounded, monotone and smooth with no hard cap, and agrees closely with the rank percentile near the middle. Rank order matches the v21 chart, and values agree within a few points.

<a id="faq-shipping"></a>

**Shipping**

<a id="should-velocity-and-focus-share-the-same-start-window"></a>

### Should velocity and focus share the same start window?

they share the same start window: the last 10 original posts ending 48 hours before $t_0$, the same window as $E_0$. only the first tweet of each thread counts, so a launch thread is one of those 10. velocity is a rate, so $d$ is the time from the oldest of those 10 to $t_0$, floored at 7 days (or 30 days if there are none). focus is a share, and a share is best estimated on a fixed number of posts. reusing the aura window means one fetch and one set of labels for the start, and very occasional posters still get a defined value.

<a id="should-velocity-count-every-post-since-the-start-or-only-the-last-10"></a>

### Should velocity count every post since the start, or only the last 10?

The chart's shipping looked at the last 10 posts; over a month that ignores most of what someone posted. $r$ uses every original post since the start.

<a id="is-velocity-better-as-a-30-day-rate-or-a-raw-count"></a>

### Is velocity better as a 30-day rate or a raw count?

Raw counts would favour early joiners. A 30-day rate compares farmers who've been in for different lengths of time, and matches the 30-day baseline.

<a id="what-stops-one-early-post-from-inflating-velocity"></a>

### What stops one early post from inflating velocity?

On day 1, one post would extrapolate to 30 a month. The floor damps the first week.

<a id="is-there-a-point-where-posting-more-stops-increasing-velocity"></a>

### Is there a point where posting more stops increasing velocity?

Diminishing returns: going from 0 to 3 shipping posts a month matters far more than going from 57 to 60 (half marks at about 7 a month). The cap sits at about two shipping posts a day, where public X data shows per-post engagement has clearly fallen while total engagement is still rising, but with sharply diminishing returns:

- UNKRYPT, 4,341 Japanese X accounts with 10k+ followers: engagement rate is highest at 0.3 to 1.5 posts/day (0.56% to 0.63%) and falls to 0.13% at 6+ posts/day; going from 3–6 posts/day to 6+ adds only +31% total daily likes while impressions per post halve. https://note.com/unkrypt/n/n4eb0224a0979?hl=en
- Candid, a six-month single-account experiment: 11.8 to 16.1 engagements per tweet at 2 to 3 tweets/day, 7.8 to 9.2 at about 10/day, 7.5 to 8.9 at about 18/day; total engagement rose while per-tweet engagement fell. https://candid.org/blogs/experiment-does-posting-more-on-twitter-pay-off/
- Buffer, State of Social Media Engagement 2026 (15.7M posts): more posting goes with more total engagement and follower growth, but reach per post declines at higher frequencies. https://buffer.com/resources/state-of-social-media-engagement-2026/

Two a day keeps headroom for genuinely busy shipping weeks (launch days, events) without rewarding spam. Over-posting is also penalised naturally by aura, because diluted posts pull your median engagement down. The evidence is observational and mostly from brands or large accounts, and counts all posts rather than shipping posts, so treat the cap as a reasonable default rather than a fitted value. Full notes, including a check on our own data: [`docs/cap-evidence.md`](docs/cap-evidence.md).

<a id="how-is-focus-estimated-for-farmers-with-very-few-posts"></a>

### How is focus estimated for farmers with very few posts?

In plain terms: it treats you as roughly average until you've posted enough to show otherwise. Formally it's a beta-binomial posterior mean, i.e. Bayesian shrinkage with a prior worth 3 posts centred on the group rate. One shipping post out of one scores about 50, not 100. With many posts it converges to the raw share.

<a id="how-are-velocity-and-focus-balanced-within-shipping"></a>

### How are velocity and focus balanced within shipping?

The race is mainly about doing more. Focus matters, but shouldn't let someone with two perfect posts beat someone with twenty good ones.

<a id="faq-growth-and-ranking"></a>

**Growth and ranking**

<a id="do-aura-and-shipping-count-equally-in-the-farm-score"></a>

### Do aura and shipping count equally in the farm score?

Aura and shipping are both on 0 to 100. The race is meant to reward both, and nothing justifies preferring one.

<a id="is-growth-measured-on-the-combined-score-or-on-each-part-separately"></a>

### Is growth measured on the combined score or on each part separately?

Taking a % per component fails when shipping starts at 0, and averaging two noisy ratios adds variance. One ratio on one combined score is simpler and more stable.

<a id="is-percentage-growth-fairer-than-points-gained"></a>

### Is percentage growth fairer than points gained?

Absolute point gains favour whoever has the most room or the most reach. % growth makes size roughly irrelevant.

<a id="what-keeps-very-low-starting-scores-from-producing-extreme-growth"></a>

### What keeps very low starting scores from producing extreme growth?

For tiny $P_0$, $\Gamma$ explodes (2 → 6 is +200%). Clamping the denominator at 20 bounds $\Gamma \le 500\%$ and damps noise at the bottom, while leaving everyone with $P_0 \ge 20$ unaffected.

<a id="do-late-joiners-have-a-fair-chance-given-they-have-less-time-to-grow"></a>

### Do late joiners have a fair chance, given they have less time to grow?

$\Gamma$ is size-neutral but **not time-neutral**: someone joining three days before the end has three days to grow. That is a deliberate tradeoff for keeping joining open.
