# UI screens

**Status:** Draft. Describes each screen the owner uses, what it shows, what it can do, and its empty, loading, and error states. The API endpoints are in [api.md](api.md). Visual design is a separate step: a component library and a theme, chosen in part 5.

**To reach Final:** The component library and theme are chosen in part 5, and each screen is built and checked, including the editing workspace.

![UI screens and navigation](images/ui-navigation.png)

## Principles

1. **Decisions first.** Anything waiting for the owner is visible from every screen, with a count.
2. **Plain words.** Labels say what happens: "Approve cut" rather than "Gate 1". Technical terms appear only in the detail views.
3. **Show what will happen.** Any action that changes something outside the app shows its exact preview before it runs.
4. **Works on a phone.** The approval flow must work with one hand on a phone.
5. **Never lose work.** Typed notes and edits are kept when a request fails.
6. **Spacing shows what belongs together.** Gaps, padding and margins use five steps: 8px inside one thing, 16px between things in a group, 24px between panels side by side, 32px between sections, 48px around empty states. Every screen starts at the same left edge as the top bar: 16px on phones, 32px from tablets up.

## Navigation

**Desktop:** a left sidebar with Dashboard, the three workspaces (YouTube, Instagram, Products), Approvals with a count badge, Artifacts, Memory, Audit log, and Settings. Every place has an icon on a coloured tile, and its screen starts with the same tile. The button at the left of the top bar (or Cmd/Ctrl+B) slides the sidebar down to icons and back; the choice is remembered on the device. A top bar shows the current workspace and a bell for new approvals and failures.

**Phone:** a bottom bar with Home, Approvals (with a badge), Runs, and More. More holds Artifacts, Memory, Audit log, and Settings.

## Status labels

| Status | Label | Colour role |
|---|---|---|
| `queued` | Queued | Neutral |
| `running` | Running | Information |
| `waiting_approval` | Needs your decision | Attention |
| `done` | Done | Success |
| `failed` | Failed | Danger |
| `cancelled` | Cancelled | Neutral |

The label is always shown with the colour, so the status doesn't depend on colour alone.

## Screens

### 1. Login

- **Purpose:** the owner signs in.
- **Shows:** a password field and a sign-in button.
- **Actions:** sign in.
- **States:** wrong password (generic message, no hint); locked out (time remaining); session expired (returns the owner to where they were after sign-in).
- **Phone:** one field, one button.

### 2. Dashboard

- **Purpose:** what needs attention now.
- **Shows:** a headline with how many decisions wait. The oldest one large, with the screen's one filled button (Review), and the others as rows. Then key figures (running, finished and failed runs, and spend this month), integration warnings, runs (running first), and workspaces. With nothing waiting, New run is the filled button.
- **Actions:** open an approval, open a run, start a new run from a pipeline.
- **States:** empty (a short message and a button to start a first run); loading (skeleton cards); error (the cause and a retry button).
- **Phone:** approvals first, then running runs.

### 3. Workspace home (YouTube, Instagram, Products)

- **Purpose:** everything for one workspace.
- **Shows:** key figures (running, finished and failed runs, and decisions waiting), the pipelines it can run (Content Studio has a group for YouTube and one for Instagram, each with a link to that workspace), recent runs, its artifacts, and its brand summary (name and first lines of the brand memory).
- **Actions:** start a pipeline, open the brand memory, open the artifacts.
- **States:** a workspace with no runs shows the pipelines and a hint about the first step.

### 3a. Inspiration (a tab of the YouTube workspace, not a separate sidebar entry)

- **Purpose:** keep the channels and videos you like, see which videos took off, and turn them into your own ideas.
- **Shows:** two lists. "Channels I follow" has the open channel's latest 50 uploads, filtered by length. "Videos I like" has single videos, each with your note. Every video shows its thumbnail, views, length and date, and with scores on, its boom score ("Booming" from 2 times the channel's usual views), views per subscriber and engagement, labelled as the studio's estimates. A video under 7 days old says "Still growing".
- **Actions:** add a video by link, or a channel by name, @handle or link, in one box; save a channel's video; write a note; remove one; pick up to 5 videos across both lists, or a channel's 3 biggest; show a channel's newest or biggest first, of any length, over 3 minutes or up to 3 minutes; refresh every channel and liked video from YouTube, instead of using the numbers saved in the last day (the page says when they were updated); start "Ideas from competitor videos" with the notes filled in.
- **States:** nothing saved (a hint); scores off (how to switch them on); a deleted video (says so, can only be removed); no key or a YouTube error (the reason).

### 3b. Analytics (a tab of the YouTube workspace)

- **Purpose:** how the channel did in the last 28 days.
- **Shows:** the connected channel's subscribers, views, watch time and revenue with their change; views per day; the latest public uploads with live view counts; the top videos. Until the channel is connected: sample data, labelled on the screen, which also has views per hour for the last 48 hours. Numbers use lakh and crore.
- **States:** not connected (sample data and a Connect YouTube button, which opens Settings); sign-in expired (the reason and a link to Settings); a YouTube error (the reason and a retry). An error never falls back to the sample.
- **Actions:** read a day on the chart by pointing or with the arrow keys; show the chart as a table.
- **Layout:** the sidebar starts as icons on this screen. Opening it here does not change the choice for other screens.
- **Motion:** figures count up and the line draws once. With reduced motion, both appear finished.

### 4. Agents

- **Purpose:** see and manage the agents.
- **Shows:** a table of name, workspace, provider and model, status (enabled or disabled), and last used.
- **Actions:** create, open, enable or disable.
- **Filters:** workspace, status, provider.
- **States:** empty (a button to create an agent, and a link to the seeded agents).
- **Phone:** a list of cards.

### 5. Agent editor

- **Purpose:** create or change one agent.
- **Create with AI** (new agents only): describe the agent, and AI fills in the form to review. It asks before replacing anything you typed. Nothing is saved until you press Create agent, and permissions stay off.
- **Shows:** sections in this order: Identity (name, purpose, workspace), Model (provider, model, temperature, output limit), Instructions (a text area with a character count), Tools (checkboxes, with the side effect of each shown), Memory (scope), Permissions (external writes, network), Output (the schema, shown as a plain description), and Advanced (provider options).
- **Actions:** save, cancel, disable. Saving shows the field errors from the API next to each field.
- **Rules shown to the owner:** changes apply to new runs only. Past runs keep the settings they used.
- **States:** unsaved changes warn before leaving. A failed save keeps what was typed.

### 6. Pipelines and the start form

- **Purpose:** choose a pipeline and give it input.
- **Shows:** pipelines grouped by workspace, each group with its logo and name. A card per pipeline, with its description and the steps in plain language (for example "Ideas, then your pick, then research, then the script, then your approval").
- **Start form:** built from the pipeline's input schema. Each field has help text. The budget field shows the default and the maximum.
- **Actions:** start the run. Starting goes straight to the run's page.
- **Builder** (`/pipelines/new`, `/pipelines/:id/edit`): name and workspace, the start form's fields, and the steps. Drag agents in and reorder them, or use the Add and arrow buttons (keyboard and touch). Every pipeline's card and page has an Edit button. A built-in pipeline can't be changed, so its button is **Edit a copy**: the builder opens filled in with its fields and steps, and saves a new pipeline. A copy of Idea to tickets ends at the approved plan and creates nothing in ClickUp.
- **States:** a pipeline that needs a key the owner hasn't set shows a clear message and a link to Settings.

### 7. Run detail

This is the main screen for a run.

- **Purpose:** follow one run, decide at its gates, and recover from failures.
- **Shows:**
  - A header with the run's name, status, spend against budget, and start time.
  - A timeline of steps, each with its status, duration, and cost.
  - A gate panel, when the run is waiting: the preview, the decision buttons, and a note field. Rejection requires a note.
  - The output, when the run is done: the newest artifact with the main button (Open output), and links to the earlier ones.
  - A detail drawer for the selected step: its output, its tool calls, its model calls, its errors, and its retry count.
- **Actions:** approve, reject with a note, retry a failed step, cancel the run, open the execution history.
- **Live updates:** the timeline updates as events arrive. If the connection drops, a small notice says so and the page keeps polling.
- **States:**
  - Running: progress on the current step.
  - Waiting: the gate panel is open and pinned to the top.
  - Failed: the error in plain words, the step that failed, and the retry button.
  - Cancelled: a note on what was saved before cancelling.
  - Done: links to the artifacts produced.
- **Phone:** the gate panel comes first. The timeline is collapsed under it. The detail drawer becomes a full screen.

### 8. Approvals inbox

- **Purpose:** every decision waiting for the owner, in one list.
- **Shows:** each approval with its workspace, the run's name, the step, when it was requested, and a short preview.
- **Actions:** open the approval (which opens the run's gate panel), or decide in place for simple previews.
- **Sorting:** oldest first by default.
- **States:** empty ("Nothing needs you right now"). Each item shows whether it's a gate or an external action.

### 9. Artifacts library

- **Purpose:** find and read what the pipelines produced.
- **Shows:** a list with kind, title, workspace, run, and date. Filters: kind, workspace, date.
- **Viewer:** rendered markdown, with the sources listed at the bottom and a link to each. Copy button. For scripts, a view that shows the outline and the script side by side.
- **States:** empty (a short message that artifacts appear after a run). Loading and error states as usual.
- **Phone:** the list and the viewer are separate screens.

### 10. Memory

- **Purpose:** see, correct, and delete what the workspace remembers.
- **Shows:** grouped by kind: Brand, Facts, Feedback, Decisions. Each item shows its text, its source (a link to the artifact or "you wrote this"), and its date.
- **Actions:** edit text, change kind, delete (with a confirmation that says it can't be undone), add a note.
- **Rule shown:** memories from other workspaces are never used here.
- **States:** empty per group, with a sentence on what goes there.

### 11. Execution history

- **Purpose:** debug a run, or check cost.
- **Shows:** each agent execution in order. Expanding one shows its model calls (provider, model, tokens, cost, latency, status), its tool calls (name, redacted input, output summary, duration), its errors, and its retries. Prompt metadata shows as a hash and a size, never the text.
- **Totals:** tokens and cost for the run, by step and by provider.
- **Actions:** copy the run ID, open the related artifact.
- **States:** a run with no executions yet (queued) shows that.

### 12. Audit log

- **Purpose:** the record of significant actions.
- **Shows:** time, action, target, outcome. Filter by action type and date.
- **Actions:** none, except filter and export as CSV.
- **States:** empty, and a note that the log can't be edited.

### 13. Settings

- **Purpose:** the owner's preferences and the health of the connections.
- **Sections:**
  - **Providers:** each provider, whether its key is set (never the key itself), and its status.
  - **Approval policy:** one switch per action type, with the reason shown. Turning off an approval asks for confirmation.
  - **Budgets:** the default run budget, and the maximum.
  - **Notifications:** which events send a message.
  - **Integrations:** Drive, ClickUp, Telegram, and YouTube, each with health and a reauthorise action where needed.
- **States:** a setting that's invalid shows the reason next to it.

## Shared components

| Component | Used on | Behaviour |
|---|---|---|
| Gate panel | Run detail, Approvals | Shows the preview, the decision buttons, and the note field. Keeps typed notes on a failed request |
| Step timeline | Run detail | One row per step, with its status label, duration, and cost |
| Status label | Everywhere | Text and colour together |
| Cost chip | Run detail, Dashboard, Execution history | Shows spend and budget, and turns amber at 80 percent |
| Markdown viewer | Artifacts, Gate panel | Sanitised. Shows sources at the bottom |
| Confirm dialog | Delete, cancel, disable approval | States the consequence in one sentence |
| Empty state | Every list | One sentence and one action |
| Error banner | Every screen | The cause in plain words and a retry |

## Accessibility

- Every control works with the keyboard. Focus is visible.
- Every field has a label. Errors are linked to their fields.
- Text and background meet contrast requirements in both light and dark themes.
- Motion is reduced when the system asks for it. The timeline doesn't animate by default.
- Live updates are announced politely, not on every event.

## Content rules

- Button labels are verbs: "Approve cut", "Reject with note", "Cancel run".
- Error messages say what happened and what to do next.
- Nothing shows raw JSON or a stack trace. Those are available only in the execution history, behind a "show details" control.

## Responsive behaviour

The layout changes at two points: below 768 pixels, the sidebar becomes the bottom bar; below 480 pixels, tables become cards. Screens don't scroll sideways at any width.
