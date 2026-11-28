# Testing

**Status:** Draft. The per-part "Done when" checks in [build/](build/README.md) say what must pass. This document says how the tests are organised, what they use, and what they must prove.

**To reach Final:** The test levels run in CI and on the VM, and the regression suite and agent evaluation sets exist.

![Test levels and triggers](images/testing-levels.png)

## Levels

| Level | What it tests | Tools | Where it runs |
|---|---|---|---|
| Unit | Pure logic: schema validation, cost calculation, budget guard, path checks, retry classification, plan checks | Test runner of the package (Vitest or Jest, chosen in part 2) | Every commit |
| Migration | Migrations apply in order, apply twice without change, and grants match the design | A real PostgreSQL 16 with pgvector, and the migration runner | Every change to `db/` |
| Integration | API with a real database and Redis: auth, CRUD, approvals, internal endpoints | A test compose profile, real services | Every pull request |
| Worker scenarios | Graphs run end to end with scripted model responses, including gates, reworks, budgets, cancels, and restarts | In-memory checkpointer for speed, Postgres checkpointer for the restart test | Every pull request |
| Regression | The MVP pipelines run on fixed inputs and produce artifacts of the expected shape | Same as worker scenarios, with recorded responses | Before every deploy |
| Media | Probe, cut, loudness, QC, and mount behaviour on known fixtures | FFmpeg in the media image | Before every deploy that touches media |
| Infrastructure | Mounts, permissions, retention dry run, backup restore | Scripts run on the VM | Monthly, and after any host change |
| UI end to end | Each MVP screen's main path | Playwright | Before every deploy |
| Agent evaluation | Output quality on saved examples | A scoring sheet and rubric, and a script that runs examples | Before switching a model, and after changing an instruction |

## Fixtures

Keep fixtures in `fixtures/` at the project root. They must be small and free to share.

| Fixture | Used for |
|---|---|
| `brand/sample-brand.md` | Brand memory in tests. A fictional brand |
| `briefs/product-brief.json` | Product pipeline input |
| `ideas/topic-sample.json` | YouTube pipeline input |
| `research/competitors-sample.json` | Research parsing, with fake channel data |
| `media/short-tone-5s.mp4` | Probe and render tests. Generated with FFmpeg's test source |
| `media/black-middle.mp4` | QC black-frame test. Black for two seconds in the middle |
| `media/silence-3s.mp4` | QC silence test |
| `media/eicar.txt` | Malware scan test. The standard harmless test string |
| `transcripts/short.srt` | Captions and cut-plan tests |

Generate media fixtures with a script, so they can be recreated. Don't commit large binaries.

## The fake model

Worker scenario tests don't call real providers. They use a fake chat model that returns scripted responses:
- Responses are keyed by agent name and a hash of the prompt's main input.
- A response can be a valid output, an invalid output (to test repair), an error (to test retries), or a delay (to test timeouts).
- The fake records each call, so tests can check which prompts reached it, and that workspace memory didn't leak across workspaces.

Recorded real responses can be replayed the same way. Record them once, when an instruction changes, and keep them with the test.

## Regression suite

The regression suite holds one scenario per acceptance check listed in each pipeline document:
- `youtube-pipeline.md`: 8 scenarios.
- `product-pipeline.md`: 9 scenarios.
- `footage-pipeline.md`: 8 scenarios, run with the media fixtures.

Each scenario asserts:
- The final run status.
- The sequence of step statuses.
- That each gate opened at the expected point, with the expected preview.
- The artifacts saved, and that each validates against its schema.
- The totals for model calls, tool calls, and cost.
- That no secret appears in the logs for the run.

## Agent evaluation

For each agent in [agents.md](agents.md), keep five to ten examples in `evals/<agent-name>/`. Each example has an input and a short rubric.

Score each output on:
1. **Schema:** valid, yes or no.
2. **Accuracy:** every factual claim is cited or flagged, and the citations support the claim.
3. **Brand fit:** follows the voice rules and avoids banned phrases.
4. **Usefulness:** the owner would use it with light edits.
5. **Cost and speed:** tokens, cost, and latency from the model call records.

Before switching an agent to another provider or model, run the examples on both, and compare the scores. Keep the score sheet in `evals/results/` with the date and the model IDs.

## Migration tests

Run these on the VM and in CI:
1. Empty database: run the migration job. Expect all migrations applied and grants set.
2. Run it again: expect nothing applied, and no error.
3. Copy of real data: apply the new migrations, and check row counts before and after.
4. A deliberately broken migration: expect a rollback of that file only, and the earlier files to stay applied.

## Test environments

| Environment | Purpose | Data |
|---|---|---|
| Local | Quick checks while building | Fixtures only |
| CI | Every pull request | Fixtures only |
| VM | Regression, media, and infrastructure tests before deploy | Fixtures and a copy of real data for migrations |
| Production | The running system | Real data |

Never run tests against production data, and never write test data into production.

## Definition of done for a feature

A feature is done when:
1. Its unit and integration tests pass.
2. Its pipeline's acceptance checks pass in the regression suite, if it touches a pipeline.
3. Its documents are updated: the feature row in FEATURES.md, the build step, and any API or data-model change.
4. Its logs contain no secrets in the test run.
5. It's been used once by hand, on the VM, with a real input.

## Commands

These are the commands the project will use. Their exact names will be set when the packages are scaffolded:
- `test:unit` for unit tests.
- `test:integration` for API and worker scenarios, against the test compose profile.
- `test:regression` for the pipeline suite.
- `test:media` for media fixtures. Requires the FFmpeg image.
- `test:e2e` for Playwright.
- `db:migrate:test` for the migration tests.
