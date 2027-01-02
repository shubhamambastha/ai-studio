# YouTube Inspiration: design and build plan

Approved 2027-01-02.

**Why:** choose the next video from ideas that are proven to work, instead of guessing.

## What it does

- The Competitors tab becomes **Inspiration** (`/youtube/inspiration`; the old address redirects). One box takes a channel or a video link.
- **Channels I follow** works as before. **Videos I like** is a new list of up to 100 videos, each with the owner's note (200 characters).
- Each video shows its boom score, views, views per subscriber and engagement. Lists are sorted by boom score.
- Up to 5 videos, from either list, start the existing "Ideas from competitor videos" run. "Pick its top 3" picks a whole channel. Notes and scores are filled into the run's notes.
- The run itself is unchanged: study the videos, 5 to 8 ideas, the owner picks one, script, the owner approves.

## Rules for the numbers

- **Usual views:** the median of the channel's latest 50 uploads of the same format, without the video itself and without videos under 7 days old. Fewer than 4 left: no score. Short means 3 minutes or less.
- **Boom score:** views / usual views. 2 or more is labelled "Booming". A video under 7 days old is labelled "Still growing".
- **Views per subscriber:** views / subscribers. None when the channel hides its subscribers.
- **Engagement:** (likes + comments) / views. None when either is hidden.
- Watch time of other people's videos is not public, so it is not shown.

## Constraints

- YouTube allows scores like these only once it has approved the use, through its audit form. `YOUTUBE_SCORES=on` switches them on; the default is off, and the page then sorts by views and says so.
- Scores are labelled as the studio's own. Only IDs and notes are saved. Titles and numbers are read live, cached for a day in memory.
- A run may spend 15 vidIQ credits: one breakout search, one keyword lookup, one title score.

## Approaches considered

1. **Calculate scores from YouTube's data (chosen).** Free and covers every video. Needs the amendment.
2. vidIQ's own breakout score. No amendment, but 5 credits a lookup from 150 a month.
3. A separate page and a new pipeline. Duplicates a working picker and run.

The `yt-*` Claude skills can't run inside the studio, so their rules (hook formulas, script shape, title limits) go into the agents' instructions.

## Build plan

1. **Scores** `api/src/youtube/boom.ts`: `withBoom(videos, uploads, subscribers, now)`, a pure function. Test: medians by format, new videos left out, hidden figures, too few uploads.
2. **Saved videos** migration `018_inspiration.sql` (`liked_videos`), `GET/POST/PATCH/DELETE /liked-videos`. Test: add twice, bad link, removed video, limit, one channel failing.
3. **Page** `web/src/components/inspiration.tsx`, replacing `competitors.tsx`. Test: route a link to the right list, save a note, pick a top 3, start a run with notes.
4. **Agents** new instructions in the seed files and the migration, `vidiq_title_score` for the Scriptwriter, `titleScore` in the script schema, run cap 20 to 15.
5. **Docs**, then one real run up to the idea choice.

## Most likely to go wrong

- A liked video is deleted or made private: it stays in the list, says so, and can be removed but not picked.
- A link without `https://`, from the phone app, or with extra parameters: still works.
- One channel can't be read: its videos show without a score and the rest still load.
- A scheduled or live video has no views or length: no score, no division by zero.
- The same video sits in both lists: picking it in one shows it as picked in the other.
