# Integrations

**Status:** Draft. The limits below were checked on 2026-11-28 from public documentation and secondary sources. Check each service's current documentation before you rely on a number. Where a source conflicted, the conflict is noted.

**To reach Final:** Each service limit is checked against the service's current documentation, and the transcription provider is chosen in part 9.

![Integrations map](images/integrations-map.png)

![ClickUp write after approval](images/clickup-write.png)

## Summary

| Integration | Used for | Phase | Connects through | Main limit |
|---|---|---|---|---|
| Anthropic, OpenAI, Google Gemini | Agent reasoning, embeddings | MVP | Worker, via LangChain.js | Provider spend caps and rate limits |
| YouTube Data API | Competitor reads, channel and video metadata | MVP | API: the Inspiration page, and the worker's `youtube_read` tool | Daily quota per Google Cloud project |
| vidIQ | Keyword demand and breakout videos for the YouTube agents | MVP | API: the worker's `vidiq_keywords`, `vidiq_outliers` and `vidiq_title_score` tools | 5 credits a lookup, from your vidIQ plan |
| Web search | Current facts for research agents | MVP | Worker tool | Provider or search API limits. Decided: start with the provider's built-in search |
| ClickUp | Product tickets | MVP | n8n, with approval | 100 requests per minute per token on lower plans |
| Telegram | Notifications | MVP | n8n | Per-chat and bulk send limits |
| Email (SMTP) | Notifications, alternative | MVP | n8n | Your provider's sending limits |
| Google Drive | Footage in, renders out | MVP | Media worker, direct | Quota per project and per user. OAuth token expiry |
| NAS (SMB or NFS) | Footage and renders | MVP | Media worker, mounts | Network speed |
| DaVinci Resolve | Manual finishing | Later | Not connected. Files are handed over by hand | None |
| n8n | Connector hub for notifications and ClickUp | MVP | Webhooks from the API | Self-hosted. Limited by the host |

## Model providers

- **Keys:** each provider's key is set in `.env` and read only by the worker.
- **Spend caps:** set a monthly cap in each provider's console before the first run. The application's per-run budget is a second line of defence.
- **Rate limits:** the worker retries rate-limit responses with backoff, up to three attempts. Limits differ by provider and by account tier. Check the console for yours.
- **Transcription:** speech-to-text runs through a cloud transcription API, because the server has no GPU and 16 GB RAM or less (decided 2026-11-28). The provider is chosen in part 9. Audio leaves the server, so check the provider's data terms first.
- **Embeddings:** OpenAI `text-embedding-3-small`, 1536 dimensions. The OpenAI key is needed for embeddings even if agents use Claude.

## YouTube Data API

**Purpose:** read competitor channels and videos you list, and your own channel's metadata if you choose.

**Quota:** each Google Cloud project gets a default of 10,000 units per day, plus a separate 100 `search.list` calls per day (Google's quota calculator, read 2026-12-24). Quota resets at midnight Pacific Time. The costs below come from Google's quota calculator at the time of writing. Check them in the calculator before you plan:
- `videos.list`: 1 unit per call.
- `search.list`: 1 of the 100 daily searches, not taken from the 10,000 units.
- Every call costs at least 1 unit, including invalid ones.

**What this means for the design:**
- Prefer reading a known channel's uploads (channel and playlist reads, then `videos.list` for details) over search queries. Only the owner's channel search on the Inspiration page uses `search.list`. Agents never do.
- The API holds the key and saves answers in the database (`youtube_answers`) and uses each for a day, shared by the page and every run. Refresh on the page asks again at once.
- Each run has a quota budget. The competitor step stops and reports when it would exceed it.

**Terms:** follow the YouTube API Services terms. Store only the fields the pipeline needs, and don't republish the data. Data may be kept for at most 30 days without a refresh, and nothing deletes it for you (decided 2027-01-02): run `db/delete-old-youtube.sh` at least monthly to stay inside that. Answers for saved channels and videos are replaced whenever they are refreshed. Backups leave the answers out. Run results can mention titles and view counts too, and the script does not touch those.

**Boom scores:** YouTube bans new metrics made from its data, except for analytics tools it has approved under an amendment to the Developer Policies ([derived metrics policy](https://developers.google.com/youtube/terms/derived-metrics-policy), read 2027-01-02). It then allows scores and ratios that are clearly told apart from YouTube's own figures. So the Inspiration page's boom score, views per subscriber and engagement are off by default. To switch them on:
1. Apply with YouTube's [audit form](https://support.google.com/youtube/contact/yt_api_form), which holds the amendment in section 5 under "Analytics & Reporting". It is a full compliance review, and YouTube decides whether the use qualifies (form read 2027-01-02). It asks for your legal name and address, the Google Cloud project number, an `https://` address for the app, a public privacy policy, and screenshots of both and of the terms of service. An app that isn't public also needs a screencast.
2. Once YouTube has approved it, set `YOUTUBE_SCORES=on` in `.env`.
3. Run `docker compose up -d api`.

How each figure is calculated is in `api/src/youtube/boom.ts`.

**Setup:** create a Google Cloud project, enable the YouTube Data API v3, and create an API key restricted to that API. Put the key in `YOUTUBE_API_KEY`. Request a quota extension only if you need one. `YOUTUBE_RUN_UNITS` (default 100) caps what one run may spend. Built 2026-11-29, moved into the API 2026-12-25. Not yet checked with a real key.

**Your own channel's analytics:** the Analytics tab shows sample data until you connect the channel, then views by day, watch time, subscribers, revenue and top videos from the YouTube Analytics API. Built 2027-01-02 and connected to the real channel the same day. **Latest uploads** uses the Data API's live view counts, so a new video shows before the reports reach its day.
- **Why a sign-in:** an API key only reads what is public. Watch time, revenue and past daily views need Google sign-in (OAuth).
- **Access:** read-only: `youtube.readonly`, `yt-analytics.readonly` and `yt-analytics-monetary.readonly`. The last one is optional, and revenue also needs a monetised channel.
- **Setup:** in Google Cloud, enable the YouTube Analytics API and the YouTube Data API v3. Create an OAuth client of type **Web application** with the redirect address `PUBLIC_ORIGIN` + `/api/v1/integrations/youtube_analytics/callback`. Set `DRIVE_CREDENTIAL_KEY`, `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET` in `.env` and recreate the API (`docker compose up -d api`). Without the client in `.env`, Settings asks for it. Then Settings, Integrations, YouTube channel, **Authorize**. Pick the account or brand channel that owns the channel.
- **Storage:** the sign-in is encrypted in `youtube.enc`, next to the Drive file and with the same key. The figures are read on every visit and never saved.
- **Testing status:** a sign-in expires after seven days while the Google app is in Testing. See [Google Drive](#google-drive).
- **Freshness:** YouTube runs a few days behind, so the 28 days end on the last day it has figures for. It rounds the subscriber count to three figures, for the owner too.
- **48-hour realtime chart:** no YouTube API gives it, so a connected channel doesn't show it. Decided 2027-01-01: estimate it by reading the channel's public view count regularly, and label it an estimate. Not built. Check the terms on derived metrics and the 30-day limit first.

**What competitors say in a video:** YouTube gives captions only to people who can edit the video. Agents use `video_watch` instead, where Gemini watches the public video ([openrouter.md](openrouter.md#watching-youtube-videos)).

## vidIQ

**Purpose:** data the YouTube API doesn't give: search volume, competition, rising keywords, and videos that beat their channel's usual views.

**How it connects:** the API calls vidIQ's MCP server (`https://mcp.vidiq.com/mcp`) with an API key. vidIQ also offers sign-in (OAuth), but a key is simpler and can't publish posts or change YouTube videos (vidIQ's MCP page, read 2027-01-01). It can still run paid tools, so the API only ever calls four: `vidiq_keyword_research`, `vidiq_outliers`, `vidiq_score_title`, and the free `vidiq_balance` behind **Test connection**.

**Credits:** each lookup costs 5 credits. `VIDIQ_RUN_CREDITS` (default 15, which is three lookups) caps one run, and answers are cached in memory for a day.

**Terms:** vidIQ's terms (effective 2026-10-19) allow use through its MCP server as documented, and forbid reselling or redistributing the data. YouTube data that comes through it still follows YouTube's terms, including storage limits. Agents may quote figures in an artifact, named as vidIQ's. Raw answers are never saved. The breakout and title scores are vidIQ's own, and only agents use them. The Inspiration page never spends credits.

**Setup:** create a key at `app.vidiq.com/account/settings/mcp`, set `VIDIQ_API_KEY`, run the migrations, and restart the API and the worker. Built 2027-01-01 and checked the same day with a real key: one keyword and one outlier lookup from the worker, 5 credits each.

## Web search

**Purpose:** current facts for the research agents: competitor pages, version numbers, availability.

**Decision (2026-11-28):** start with the model provider's built-in web search tool, which keeps the number of providers down. Later, move to separate search APIs, using each one within its free limit and switching between them as the limits run out. Keep `web_search` behind one tool interface so the backend can change without touching the agents. Check each API's current free limit before relying on it.

**Built 2026-11-29, moved 2026-12-20:** the search is a small call on the cheapest OpenRouter model with OpenRouter's `openrouter:web_search` tool on the Exa engine ([openrouter.md](openrouter.md#web-search)). It costs $0.007 a search plus the tokens of the results (OpenRouter docs, read 2026-12-20), and a run's spend includes both, as OpenRouter billed them. `web_fetch` reads only the hosts in `FETCH_ALLOWED_HOSTS` (see [security.md](security.md), T4). Part 4, "Research tools", has the details.

**Rules for both:**
- Results are untrusted content. They're stored with their URL and retrieval time.
- Fetching a page goes through the allowlisted fetcher, not an open browser.
- Agents cite what they read. The citation rules are in [agents.md](agents.md).

## ClickUp

**Purpose:** create the approved ticket batch as tasks in one list.

**Authentication:** a personal API token, stored as an n8n credential, not in `.env`. If you use OAuth later, the same rule applies.

**Limits:** ClickUp rate-limits by token and by plan. The published figures are 100 requests per minute on Free Forever, Unlimited, and Business plans, 1,000 on Business Plus, and 10,000 on Enterprise. A response over the limit is HTTP 429. Some secondary sources report a different figure for the lower plans, so check the current documentation for your plan. The ClickUp feedback board also reports long suspensions after heavy overuse, so keep a margin below the limit.

**Mapping from the ticket plan:**

| Plan item | ClickUp |
|---|---|
| Epic (`user_stories.epics`) | A parent task named `[EPIC-01] title`, with the goal in the description |
| Story | A task under the epic, or a subtask, with the acceptance checks in the description |
| Ticket (`ticket_batch.tickets`) | A task with its description, its estimate, and labels |
| Dependencies | Recorded in the description as links to the other task IDs. ClickUp dependencies are added after creation, if you want them |
| Estimate | The task's points field, if your list has one |

**Creating tasks:** an n8n workflow receives the approved batch, creates tasks in order (parents first), and returns each task's ID and URL. A failure on one task doesn't stop the rest. The API records each result in `external_actions`.

**Idempotency:** the idempotency key is derived from the run, the step, and a hash of the approved batch. A repeat never creates duplicates. A later edit to the plan creates a new batch with a new key.

**Editing after creation:** the MVP doesn't update tasks that already exist. Changes are made in ClickUp, or as a new batch.

## Telegram

**Purpose:** notifications, such as an approval waiting, a run finishing, or a run failing.

**Setup:** create a bot with BotFather, and get the chat ID of your own chat with the bot. Store the bot token as an n8n credential.

**Limits:** Telegram doesn't publish exact per-chat numbers in one place. The guidance is about one message per second in a single chat, with short bursts allowed. Bulk sends are limited to about 30 per second, and exceeding limits returns HTTP 429 with a retry-after value. Honour the retry-after value.

**For this project:** one owner, a few messages a day. The limits don't come into play. They matter only if you add a shared chat.

**Content:** messages say what happened and link to the run. They never include content from an artifact, only the title and a link. Approval links open the dashboard, which requires Tailscale access.

## Email (alternative)

Use an SMTP account through n8n if you prefer email. The same rules apply: messages carry a title and a link, not the content. Check your provider's sending limits.

## Google Drive

**Purpose:** footage in, finished files out (Later phase).

**Scopes:** `drive.readonly` to read the footage folder you choose, and `drive.file` for files the app creates. No broader scope.

**Consent screen and token expiry:** while the app is in Testing status, authorisations expire after seven days, and Testing status allows up to 100 test users. Moving the app to production removes both limits. Google's guidance is that a token issued during Testing may still carry the seven-day limit, so regenerate the token after you switch. Community advice also suggests regenerating it with the production client. Check Google's current policy before you depend on it.

**Quota:** Drive has per-project and per-user quotas. Uploads use resumable sessions, so an interrupted upload resumes rather than starting over.

**Where the work happens:** the media worker calls the Drive API directly, not through n8n, because large files don't belong in webhooks. See [build/08-google-drive.md](build/08-google-drive.md).

## NAS

**Purpose:** footage, staging, renders, and backups.

**Protocols:** NFS for TrueNAS, SMB for ZimaOS or Synology. See [build/07-nas-media-storage.md](build/07-nas-media-storage.md) for mounts and permissions.

**Network:** the VM and the NAS sit on a restricted network. Keep traffic inside the host where you can.

## DaVinci Resolve

**Purpose:** the manual finishing pass.

**How files move:** the pipeline delivers a render and, if you want, an export package (for example an XML or project file that Resolve imports). The system doesn't control Resolve. Scripting Resolve needs a Studio licence, and this project doesn't depend on it.

## n8n

**Purpose:** a single place for the connectors that are simplest in n8n: notifications and ClickUp.

**Where it runs:** on your own server, outside this project's Docker Compose. The API reaches it by `N8N_WEBHOOK_URL`.

**Contract:** the API calls two webhooks, `notify` and `clickup-create`. Each request carries the shared secret header. The workflows are exported to `n8n/workflows/` without credentials. The request and response shapes are in [build/06-n8n.md](build/06-n8n.md).

**Retries:** a failed ClickUp task is retried by the API, which sends only the tasks that have not succeeded. n8n's own retry setting is off for ClickUp, because it re-runs the whole node and would create the successful tasks a second time. Telegram sends one message per call, so its retry is on.

**Why not everything:** pipelines, approvals, and file transfers stay in the API and the workers. n8n isn't the source of workflow truth.

## Adding an integration

1. Write its entry here: purpose, authentication, limits (with the source and the date you checked them), the mapping from our data, and the failure behaviour.
2. Add its settings to [configuration.md](configuration.md).
3. Add it to the approval policy if it changes anything outside the app.
4. Add its health check to the monitoring list in [operations.md](operations.md).
