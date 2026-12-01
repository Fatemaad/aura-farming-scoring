# shipping velocity cap: evidence (fatema t1950u)

question: at what posting rate on X does posting more start to give less?

## public sources

| source | sample | finding |
|---|---|---|
| UNKRYPT / note.com, "How many times should you post on X per day?" (2026) https://note.com/unkrypt/n/n4eb0224a0979?hl=en | 4,341 Japanese accounts with 10k+ followers, frequency from last 20 posts (reposts included) | engagement rate (interactions ÷ followers) highest at 0.3 to 1.5 posts/day (0.56% to 0.63%). at 6+ posts/day it's 0.13%, about one fifth. total daily likes still rise with frequency (190 at 0.3 to 0.7/day, 1,056 at 6+/day), but going from 3–6 posts/day to 6+ adds only +31% total likes while impressions per post halve. median account posts 1.2/day |
| Candid, "Experiment: Does posting more on Twitter pay off?" (Aug 2022) https://candid.org/blogs/experiment-does-posting-more-on-twitter-pay-off/ | one nonprofit account, 6 months | 2.25 to 3.1 tweets/day: 11.8 to 16.1 engagements per tweet. 10 to 11/day: 7.8 to 9.2. 17 to 18/day: 7.5 to 8.9. total engagement rose with volume, per-tweet fell, flattening after ~10/day |
| IMGE testing hub https://imge.com/testing-hub/2-will-posting-on-x-more-increase-post-performance | one account, 3 months | concludes 3 to 4 posts/day is best for that account |
| Buffer, "State of Social Media Engagement 2026" https://buffer.com/resources/state-of-social-media-engagement-2026/ | 15.7M posts (frequency study), 4.8M channel-weeks | top performers post more than the median. 10+ posts/week gives the biggest follower gains vs silent weeks. "reach per post tends to decline at higher frequencies". no break point given |
| Buffer data blog, "Posting frequency and engagement" (Jun 2025) https://symphonious-shortbread-cd2770.netlify.app/posts/posting-frequency-eda/ | same Buffer data | median engagement rate rises with posting consistency up to ~50% of weeks, then seems to decline |
| Rival IQ 2025 benchmark https://www.rivaliq.com/blog/social-media-industry-benchmark-report/ | 2,100 brands | median brand posts 2.16/week. media posts most (~50/week) but "more tweets don't mean more engagement" |
| eye-tracking study cited in KAUST thesis "Scheduling Broadcasts in a Network of Timelines" https://doi.org/10.25781/kaust-sfazp | lab study | less attention to users whose posts appear 5+ times in a short viewing window |

## our own data (v21 pull)

- sample: 31 accounts, ~329 original posts (last 5 to 20 per account), rate = posts ÷ days spanned. small and noisy
- engagement per 1,000 followers vs posting rate: spearman −0.26 (n = 26). median per 1,000 followers: 17.6 below 0.5/day (n=10), 15.7 at 0.5 to 1/day (n=9), 7.8 at 1 to 2/day (n=3), 5.9 at 2+/day (n=4)
- raw median interactions rise with rate (spearman +0.66), but bigger accounts post more, so that's confounded by size
- within-person, posts on days with 2 or 3+ posts didn't do worse than that person's median (n = 143 / 80 / 93 posts). no visible same-day dilution at this scale
- verdict: direction matches the public data (efficiency drops above ~1 post/day), but too small to set a number from

## decision

cap set at **60 shipping posts per 30 days (about 2 a day)** by fatema (t1951u). score = 100 × min(1, ln(1 + rate) ÷ ln(61)).
- the public data puts peak per-post efficiency at up to ~1.5 posts/day, with clear dilution by 3+ a day while totals still rise. 2 a day sits between the efficiency peak and the point where extra posts stop adding much in total
- shipping posts are a subset of all posts, so 2 shipping posts a day is already a very active account. it leaves room for launch days and event weeks
- the log curve front-loads (half marks at ~7 per 30 days, 30 per 30 days ≈ 84), so the first few posts matter most
- past the cap, aura already punishes over-posting, because diluted posts pull the median down
- the evidence is weak for our exact use (observational, mostly brands or large accounts, total posts not shipping posts). the cap is a reasonable default, not a fitted value
