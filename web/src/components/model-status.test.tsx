import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ModelStatus, usd, type ModelStatusData } from "@/components/model-status";

const sums = (costUsd: number, tokens: number) => ({ calls: 1, inputTokens: tokens, outputTokens: 0, costUsd });
let status: ModelStatusData;
const puts: unknown[] = [];
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: { model: string | null } } = {}) => {
    if (o.method === "PUT") { puts.push(o.body); status = { ...status, active: o.body!.model }; return undefined; }
    return status;
  }),
}));

afterEach(cleanup);

it("shows spend, and picking a model saves it for every agent", async () => {
  status = {
    active: null, configured: true, last: { model: "anthropic/claude-opus-5.5", at: "" },
    today: sums(0.528, 107_000), month: sums(0.928, 457_000),
    models: [{ model: "anthropic/claude-sonnet-5.5", inputPerMTok: 2, outputPerMTok: 10 }],
  };
  render(<ModelStatus />);
  expect(await screen.findByText("$0.53 · 107K tokens")).toBeTruthy();
  expect(screen.getByText("Last used: anthropic/claude-opus-5.5")).toBeTruthy();

  await userEvent.selectOptions(screen.getByLabelText("Model"), "anthropic/claude-sonnet-5.5");
  expect(puts).toEqual([{ model: "anthropic/claude-sonnet-5.5" }]);
  expect(await screen.findByText("$2 in · $10 out, per 1M tokens")).toBeTruthy();
  expect(screen.queryByText(/Last used/)).toBeNull();

  expect([usd(0), usd(0.00042), usd(3.5)]).toEqual(["$0.00", "$0.0004", "$3.50"]);
});
