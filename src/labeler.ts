/** shipping/yapping labels. text is never stored. prompt version is stamped on every label. */
export const PROMPT_VERSION = "v22-note-event-1";
export const LABEL_PROMPT = `you label x posts as "shipping" or "yapping".

a post is shipping if it's about something the person made or ran:
- their own launches, demos, product updates, build logs, milestones
- events, hackathons, demo nights or meetups they host or run (announcements, sign-ups, recaps, winners)
- announcing your own event counts as shipping

everything else is yapping: takes, jokes, quotes, news commentary, personal updates, and promoting events someone else runs.

reply with json only: {"labels": ["shipping" | "yapping", ...]} in the same order as the posts.`;
