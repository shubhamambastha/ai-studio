import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StartRunButton } from "@/components/start-run";
import { ApiError } from "@/lib/api";
import type { Pipeline } from "@/lib/pipelines";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const calls: { path: string; method?: string; body?: unknown }[] = [];
let answer: unknown;
let scripts: unknown;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    calls.push({ path, ...o });
    if (path.startsWith("/artifacts")) return scripts;
    if (answer instanceof Error) throw answer;
    return answer;
  }),
}));

// As seeded from api/seed/pipelines/youtube-ideas-to-script.json.
const pipeline: Pipeline = {
  id: "7d0c2a7e-1f3b-4c5d-9e8f-0a1b2c3d4e5f", workspaceId: "w1", name: "youtube.ideas_to_script", title: "Ideas to script", version: 1,
  description: "Turns a topic into ranked ideas, then a script.",
  inputSchema: {
    required: ["topic", "targetMinutes"],
    properties: {
      topic: { type: "string", maxLength: 200 },
      competitors: { type: "array" },
      targetMinutes: { type: "integer", default: 10 },
      notes: { type: "string", maxLength: 1000 },
    },
  },
};

const open = async () => {
  const user = userEvent.setup();
  render(<StartRunButton p={pipeline} />);
  await user.click(screen.getByRole("button", { name: "Start run" }));
  return { user, form: within(await screen.findByRole("dialog")) };
};

beforeEach(() => { calls.length = 0; push.mockClear(); answer = { id: "run-42" }; });
afterEach(cleanup);

describe("StartRunButton", () => {
  it("starts a run with input that matches the schema, a decimal-string budget, and opens it", async () => {
    const { user, form } = await open();
    expect((form.getByLabelText("Target minutes *") as HTMLInputElement).value).toBe("10"); // the schema's default
    await user.type(form.getByLabelText("Topic *"), "  Home server backups ");
    await user.type(form.getByLabelText("Competitors"), "https://youtube.com/@a\n\nhttps://youtube.com/@b");
    await user.type(form.getByLabelText("Budget (USD)"), "1.5");
    await user.click(form.getByRole("button", { name: /start run/i }));

    expect(calls).toEqual([{
      path: "/runs", method: "POST",
      body: {
        pipelineId: pipeline.id,
        input: { topic: "Home server backups", competitors: ["https://youtube.com/@a", "https://youtube.com/@b"], targetMinutes: 10 },
        budgetUsd: "1.5",
      },
    }]);
    expect(push).toHaveBeenCalledWith("/runs/run-42");
  });

  it("checks required fields first, then shows the API's field errors next to their inputs", async () => {
    const { user, form } = await open();
    await user.click(form.getByRole("button", { name: /start run/i }));
    expect(form.getByRole("alert").textContent).toBe("Topic is required.");
    expect(calls).toHaveLength(0);

    answer = new ApiError(400, { code: "RUN_INPUT_INVALID", message: "The input does not match the pipeline.", fields: { "input.topic": "Too short", budgetUsd: "Between 0 and 10.00" } });
    await user.type(form.getByLabelText("Topic *"), "ab");
    await user.type(form.getByLabelText("Budget (USD)"), "50");
    await user.click(form.getByRole("button", { name: /start run/i }));
    expect((await form.findAllByRole("alert")).map((a) => a.textContent)).toEqual(["Too short", "Between 0 and 10.00"]);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("a pipeline that starts from an approved artifact", () => {
  // As seeded from api/seed/pipelines/instagram-script-to-drafts.json.
  const instagram: Pipeline = {
    ...pipeline, name: "instagram.script_to_drafts", title: "Script to Instagram drafts",
    inputSchema: { required: ["scriptArtifactId"], properties: { scriptArtifactId: { type: "string", title: "Script", "x-artifactKind": "script" } } },
  };
  const script = { id: "s2", title: "The 3-2-1 rule", createdAt: "2026-12-21T10:00:00Z" };
  const show = async (initial?: Record<string, string>) => {
    const user = userEvent.setup();
    render(<StartRunButton p={instagram} label="Make drafts" initial={initial} />);
    await user.click(screen.getByRole("button", { name: "Make drafts" }));
    return { user, form: within(await screen.findByRole("dialog")) };
  };

  it("offers the approved scripts by title, and sends the chosen one's ID", async () => {
    scripts = { items: [{ ...script, id: "s1", title: "Another" }, script], nextCursor: null };
    const { user, form } = await show();
    await user.selectOptions(form.getByLabelText("Script *"), await form.findByRole("option", { name: /The 3-2-1 rule/ }));
    await user.click(form.getByRole("button", { name: /start run/i }));
    expect(calls.map((c) => c.path)).toEqual(["/artifacts?limit=200&kind=script&approved=true", "/runs"]);
    expect(calls[1].body).toEqual({ pipelineId: instagram.id, input: { scriptArtifactId: "s2" } });
  });

  it("opens with the script already chosen, and says so when none is approved", async () => {
    scripts = { items: [script], nextCursor: null };
    const { form } = await show({ scriptArtifactId: "s2" });
    await form.findByRole("option", { name: /The 3-2-1 rule/ });
    expect((form.getByLabelText("Script *") as HTMLSelectElement).value).toBe("s2");
    cleanup();
    scripts = { items: [], nextCursor: null };
    const empty = await show();
    expect(await empty.form.findByRole("option", { name: "No approved script yet" })).toBeTruthy();
  });
});
