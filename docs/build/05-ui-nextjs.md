# Part 5: UI (Next.js)

**Status:** Steps 1 and 3 done: shell, sign-in and sign-out against the real API, and the redirect for logged-out visitors. Step 2 started: the typed client (`web/src/lib/api.ts`) is in place. Every screen reads from the API, and shows an empty state when there is nothing yet: no mock data is left. The editing screen (`/runs/:id/edit`) shows the run's real cut plans, and stays empty until the footage pipeline is built. The browser calls `/api/v1`, which Next passes to the API at `API_URL` (default `http://localhost:3001`). Component library: shadcn/ui.
**Service:** `web` (Next.js, App Router, TypeScript)
**Features:** PL-01 to PL-03, PL-05, AG-01 to AG-03, RN-01 to RN-06, AP-01 to AP-04, ME-01 to ME-04

![UI structure](../images/ui-structure.png)

## Purpose

The owner's dashboard. It works on a desktop and on a phone, and it talks only to the API.

## Scope

**MVP screens:** login, workspace switcher, dashboard, agents (list, create, edit), pipelines (start form), run detail (timeline, gate actions, retry, cancel), approvals inbox, artifacts library, memory (view, edit, delete), audit log (read-only), and execution history for debugging.
**Out:** agent testing and provider settings (Next).

## Depends on

Part 2 (API). You can start with mock data and switch to the real API in step 2.

## Stack

- Next.js App Router with TypeScript.
- A component library. Pick one in step 1.
- `react-markdown` for artifacts, with sanitization. Never render raw HTML from artifacts.
- Server components for lists. Client components with server-sent events for live run views.

## Screens and behavior

- **Dashboard:** running runs, pending approvals, and links to each workspace.
- **Run detail:** the step list with statuses. The current gate shows its preview, with Approve and Reject. Reject requires a note. Shows retry on failed steps and cancel on active runs.
- **Approvals:** one list across all workspaces, linking to each run.
- **Artifacts:** rendered markdown, with sources and metadata, and a copy button.
- **Memory:** grouped by kind (brand, fact, feedback, decision). Inline edit, and delete with confirmation.
- **Start-run form:** built from the pipeline's input schema returned by the API.
- **Execution history:** per run and per agent execution. Shows tool calls, model calls with tokens and cost, errors, retry counts, and approval events.

## Build steps

### Step 1: Scaffold

Create `web/` with the App Router, TypeScript, lint, a layout with navigation, and a workspace switcher using static data. Pick the component library.

**Done when:** every page renders at a desktop width and at a 390-pixel phone width with no horizontal scrolling.

### Step 2: API client

A typed client with consistent error handling. Connect it to the API.

**Done when:** the workspace list shows real data from the API.

### Step 3: Login

Login and logout pages. Redirect unauthenticated visitors to login.

**Done when:** opening a page while logged out goes to login, and logging in returns you to the page.

### Step 4: Agents

List and detail pages. Create and edit forms that show the API's validation errors next to the fields.

**Done when:** you can create an agent, and an unknown tool shows an error on the tools field.

### Step 5: Pipelines and start-run

Pipeline list. The start form is built from the input schema.

**Done when:** starting a run creates a queued run and opens its detail page.

### Step 6: Live run view

Subscribe to `GET /runs/:id/events`. If the stream drops, fall back to polling `GET /runs/:id` every 3 seconds.

**Done when:** step statuses change on screen during a run without a page reload.

### Step 7: Approvals

The approvals inbox, plus a shared gate component on run detail.

**Done when:** approving from either place resumes the run, and the status updates.

### Step 8: Reject and rework

Reject needs a note. Show the rework count on the step. After the second rework, show the forced choice: approve the latest output, or cancel.

**Done when:** a rejected step reruns with the note, and the rework count increases.

### Step 9: Retry and cancel

Retry a failed step. Cancel a run. Both need a confirmation.

**Done when:** each action changes the run or step state correctly.

### Step 10: Artifacts

The artifacts library and a viewer with sanitized markdown.

**Done when:** a script artifact renders, and its sources are listed.

### Step 11: Memory

List, edit, and delete memories.

**Done when:** an edit persists after a reload, and a delete removes the item after confirmation.

### Step 12: Audit log

A read-only table of audit events.

**Done when:** approval decisions appear in it.

### Step 13: Responsive and accessible pass

Check keyboard focus, form labels, and contrast in light and dark themes. Check the main flows on a phone-width screen.

**Done when:** the approval flow works on a phone.

### Step 14: Execution history and debugging

A screen per run and per agent execution. Show inputs and outputs (redacted), tool calls, model calls with tokens and cost, errors, retry counts, and approval events.

**Done when:** a failed step shows its error, its retry count, and the model call that failed.

## Verification

- A component test for the gate component.
- A manual checklist, one item per screen.
- End-to-end tests with Playwright after part 4 works.

## Risks and open questions

- Live updates need the event pipeline from part 4 (step 12). Polling is the fallback.
- Markdown from agents is untrusted. Sanitize it, and never render raw HTML.
- Decide the component library before step 1, so the other steps follow it.

## Done when

- Steps 1 to 14 pass.
- Every MVP screen works against the real API, including on a phone.
