# Output schemas

**Status:** Draft. These are the structures each agent must return. The worker validates every structured output against its schema before saving it. Invalid output gets one repair attempt, then the step fails.

**To reach Final:** The worker has validated real agent output against each schema, and the `crop_plan` schema is written when that agent is built.

**Conventions**
- Field names are `camelCase` in JSON. Enumerations are lowercase words.
- Every source is referenced by a `sourceId` that points to an entry in the artifact's `sources` list. Facts without a source must say so.
- Every list has a stated minimum and maximum. The schema enforces them.
- Text fields have a maximum length. Long text belongs in an artifact, not in state.
- Optional fields are marked. Everything else is required.

**Common `sources` entry** (used by any artifact that cites outside information):

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | yes | Short, unique within the artifact, for example `S1` |
| `title` | string | yes | Max 200 characters |
| `url` | string | yes | Absolute URL, `https` |
| `retrievedAt` | timestamp | yes | When the source was read |
| `kind` | enum | yes | `video`, `channel`, `article`, `document`, `user_input`, `other` |

---

![Artifact kinds](images/artifact-kinds.png)

## `ideas`: YouTube idea list

Produced by Idea Researcher. Stored with kind `ideas`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `ideas` | array | yes | 5 to 8 items |
| `ideas[].title` | string | yes | 10 to 100 characters |
| `ideas[].hook` | string | yes | One sentence, max 200 characters |
| `ideas[].angle` | string | yes | What makes this video's take different, max 300 characters |
| `ideas[].rationale` | string | yes | Why this idea suits the brand and audience, max 500 characters |
| `ideas[].targetViewer` | string | yes | Max 200 characters |
| `ideas[].estimatedMinutes` | integer | yes | 1 to 60 |
| `ideas[].sourceIds` | string array | no | References to `sources` |
| `sources` | array | no | Common sources list |

---

## `research`: competitor scan

Produced by Competitor Analyst. Stored with kind `research`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `items` | array | yes | One per competitor video or channel that was read. May be empty |
| `items[].channel` | string | yes | Channel name |
| `items[].videoTitle` | string | no | Absent when the item is a channel |
| `items[].url` | string | yes | Must match an entry in `sources` |
| `items[].publishedAt` | timestamp | no | From the platform |
| `items[].topic` | string | yes | One phrase |
| `items[].hookStyle` | string | no | For example, "question", "result first", "story" |
| `items[].hook` | string | no | What the opening says and promises. Only for a video that was watched |
| `items[].structure` | string array | no | The sections in order. Only for a video that was watched |
| `items[].keyPoints` | string array | no | Only for a video that was watched |
| `items[].lengthSeconds` | integer | no | |
| `items[].status` | enum | yes | `ok`, `unavailable`, `skipped` |
| `items[].note` | string | no | Why an item is unavailable or skipped |
| `gaps` | string array | yes | Topics the competitors don't cover well. Max 10 |
| `summary` | string | yes | 3 to 6 sentences, max 1,000 characters |
| `sources` | array | yes | Every URL read, with its retrieval time |

Rules: the analyst never claims view counts or revenue it did not read. An unreadable item has `status: unavailable` and a note.

---

## `script`: scriptwriter output

Produced by Scriptwriter. Stored with kind `script`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `title` | string | yes | Max 100 characters |
| `titleScore` | object | no | vidIQ's estimate: `{ title, score }`, 0 to 100. `title` is the one that was scored |
| `outline` | array | yes | 3 to 10 sections |
| `outline[].section` | string | yes | Name, for example "Hook" or "Demo" |
| `outline[].purpose` | string | yes | Max 200 characters |
| `outline[].beats` | string array | yes | 1 to 6 short beats |
| `script` | array | yes | Same sections, in order |
| `script[].section` | string | yes | Must match an outline section |
| `script[].text` | string | yes | The spoken words for this section |
| `script[].sourceIds` | string array | no | Sources behind the factual claims in this section |
| `wordCount` | integer | yes | Computed from `script[].text` |
| `estimatedMinutes` | number | yes | Words divided by 150, rounded to one decimal |
| `claimsToVerify` | array | yes | Factual claims that need a check. May be empty |
| `claimsToVerify[].claim` | string | yes | |
| `claimsToVerify[].sourceIds` | string array | no | Sources that support it, if any |
| `sources` | array | no | Common sources list |

Rules: the hook appears in the first section. Each factual claim is either cited or listed in `claimsToVerify`.

---

## `brief`: product idea intake

Produced by the intake step of the product pipeline. Stored with kind `brief`. Built from the owner's input; no model is required.

| Field | Type | Required | Rules |
|---|---|---|---|
| `name` | string | yes | Working name, max 100 characters |
| `problem` | string | yes | Max 1,000 characters |
| `targetUsers` | array | yes | 1 to 5 |
| `targetUsers[].persona` | string | yes | |
| `targetUsers[].need` | string | yes | |
| `constraints` | string array | yes | May be empty. Budget, platform, timeline, team |
| `successMetrics` | string array | no | |
| `assumptions` | string array | yes | May be empty |
| `openQuestions` | string array | yes | May be empty |

---

## `market_research`: competitor and market review

Produced by Market Researcher. Stored with kind `market_research`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `competitors` | array | yes | 3 to 8 |
| `competitors[].name` | string | yes | |
| `competitors[].url` | string | yes | Must match an entry in `sources` |
| `competitors[].positioning` | string | yes | Max 300 characters |
| `competitors[].strengths` | string array | yes | 1 to 4 |
| `competitors[].weaknesses` | string array | yes | 1 to 4 |
| `gaps` | string array | yes | Max 6 |
| `risks` | array | yes | |
| `risks[].risk` | string | yes | |
| `risks[].likelihood` | enum | yes | `low`, `medium`, `high` |
| `risks[].impact` | enum | yes | `low`, `medium`, `high` |
| `sources` | array | yes | Common sources list |

---

## `stack_options`: technology options

Produced by Stack Advisor. Stored with kind `stack_options`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `options` | array | yes | 2 or 3 |
| `options[].id` | string | yes | `A`, `B`, or `C` |
| `options[].name` | string | yes | For example "Next.js + Postgres on a VM" |
| `options[].components` | object | yes | Keys: `frontend`, `backend`, `database`, `hosting`, `other` (each a string) |
| `options[].pros` | string array | yes | 2 to 5 |
| `options[].cons` | string array | yes | 2 to 5 |
| `options[].fitNotes` | string | yes | How well it fits the brief. Max 400 characters |
| `recommendedId` | string | yes | Must match one option's `id` |
| `reasoning` | string | yes | Why the recommended option wins. Max 800 characters |

Rules: the advisor doesn't pick a stack the owner has ruled out. A stack that needs a service the owner hasn't set up is marked so in `fitNotes`.

---

## `prd`: product requirements

Produced by Product Manager. Stored with kind `prd`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `overview` | string | yes | Max 1,000 characters |
| `goals` | string array | yes | 2 to 5 |
| `nonGoals` | string array | yes | 1 to 6. Things deliberately out of scope |
| `users` | array | yes | Same shape as `brief.targetUsers` |
| `requirements` | array | yes | 5 to 40 |
| `requirements[].id` | string | yes | `REQ-001` form, unique |
| `requirements[].statement` | string | yes | One testable sentence |
| `requirements[].priority` | enum | yes | `must`, `should`, `could` |
| `requirements[].acceptance` | string array | yes | 1 to 4 checks |
| `risks` | array | yes | Same shape as `market_research.risks` |
| `openQuestions` | string array | yes | May be empty |

---

## `user_stories`: stories grouped by epic

Produced by Story Writer. Stored with kind `user_stories`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `epics` | array | yes | 1 to 8 |
| `epics[].id` | string | yes | `EPIC-01` form, unique |
| `epics[].title` | string | yes | |
| `epics[].goal` | string | yes | Max 300 characters |
| `epics[].stories` | array | yes | 1 to 12 |
| `epics[].stories[].id` | string | yes | `US-001` form, unique across the artifact |
| `epics[].stories[].asA` | string | yes | |
| `epics[].stories[].iWant` | string | yes | |
| `epics[].stories[].soThat` | string | yes | |
| `epics[].stories[].acceptance` | string array | yes | 2 to 6 checks, each testable |
| `epics[].stories[].requirementIds` | string array | yes | References to `prd.requirements` |
| `epics[].stories[].estimatePoints` | integer or null | yes | Story points from a fixed set: 1, 2, 3, 5, 8, or null if unsure |

---

## `ticket_batch`: tickets ready for the tracker

Produced by Ticket Planner. Stored with kind `ticket_batch`. This is what the owner approves before anything is created in ClickUp.

| Field | Type | Required | Rules |
|---|---|---|---|
| `tickets` | array | yes | 1 to 200 |
| `tickets[].id` | string | yes | `T-001` form, unique |
| `tickets[].epicId` | string | yes | References `user_stories.epics[].id` |
| `tickets[].title` | string | yes | 5 to 120 characters |
| `tickets[].type` | enum | yes | `task`, `bug`, `spike` |
| `tickets[].description` | string | yes | Markdown. Max 4,000 characters |
| `tickets[].storyIds` | string array | yes | References to stories it implements |
| `tickets[].dependsOn` | string array | yes | References to other ticket IDs. Must not form a cycle |
| `tickets[].estimatePoints` | integer or null | yes | Same set as stories |
| `tickets[].labels` | string array | no | Max 5 |
| `notes` | string | no | Anything the owner should read before approving. Max 1,000 characters |

Rules: the planner checks that every story is covered by at least one ticket, and that dependencies form no cycle. Failures are shown in the preview.

---

## `shot_list`: shot list for filming (Next)

Produced by Shot-List Writer. Stored with kind `shot_list`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `shots` | array | yes | 3 to 80 |
| `shots[].n` | integer | yes | Sequential from 1 |
| `shots[].scene` | string | yes | Scene name from the script |
| `shots[].location` | string | yes | |
| `shots[].shotType` | enum | yes | `wide`, `medium`, `close`, `insert`, `screen`, `b-roll` |
| `shots[].description` | string | yes | What to film, max 300 characters |
| `shots[].durationSeconds` | integer | yes | 1 to 120 |
| `shots[].scriptRef` | string | no | Section name in the script |

---

## `instagram_drafts`: captions and hooks (Next)

Produced by Repurposer. Stored with kind `instagram_drafts`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `captions` | array | yes | 3 to 5 |
| `captions[].text` | string | yes | Max 2,200 characters, which is Instagram's caption limit |
| `captions[].style` | string | yes | For example "story", "list", "question" |
| `hooks` | array | yes | 5 to 10 |
| `hooks[].text` | string | yes | Max 150 characters |
| `hooks[].style` | string | yes | |
| `cta` | string | yes | One call to action, max 150 characters |
| `hashtags` | string array | no | Max 10. Optional |
| `publishChecklist` | string array | yes | Items the owner checks before posting by hand |

---

## `fact_check`: verification report (Next)

Produced by Fact-Checker. Stored with kind `fact_check`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `claims` | array | yes | One per claim in `script.claimsToVerify` |
| `claims[].claim` | string | yes | |
| `claims[].verdict` | enum | yes | `supported`, `unsupported`, `unclear` |
| `claims[].sourceIds` | string array | yes | May be empty when `unsupported` |
| `claims[].note` | string | yes | Max 300 characters |

---

## `cut_plan`: footage cut plan

Produced by the footage pipeline. Stored with kind `cut_plan`.

| Field | Type | Required | Rules |
|---|---|---|---|
| `sourceAssetId` | UUID | yes | References `assets` |
| `segments` | array | yes | 1 to 300, in playback order |
| `segments[].inSeconds` | number | yes | Source time |
| `segments[].outSeconds` | number | yes | Source time, greater than `inSeconds` |
| `segments[].label` | string | yes | |
| `segments[].keep` | boolean | yes | Whether it's in the output |
| `segments[].reason` | string | yes | Why it's kept or removed. Max 200 characters |
| `transcriptRef` | string | no | Reference to the transcript artifact |
| `estimatedOutputSeconds` | number | yes | Sum of kept segments |

Rules: segments don't overlap, and every `outSeconds` is within the source's duration.

---

## Other artifact kinds

These are referenced by the pipelines but their schemas are written when the feature is built:

| Kind | Produced by | Feature |
|---|---|---|
| `transcript` | Transcription (optional) | YT-06, Later |
| `qc_report` | QC node | YT-07, Later |
| `crop_plan` | Crop Planner | IG-03, Later |
| `fact_check` | Fact-Checker | Next. Schema above |
