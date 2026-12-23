import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { usePendingApprovals } from "@/lib/approvals";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("the waiting count reloads after a decision, without blinking, and not after a failed one", async () => {
  let pending = 1;
  let status = 200;
  const gets = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, o: RequestInit) => {
    if (o.method === "POST") return new Response("{}", { status });
    gets();
    return new Response(JSON.stringify(Array.from({ length: pending }, () => ({ id: "ap1", runStatus: "waiting_approval" }))));
  }));
  const seen: (number | undefined)[] = [];
  const { result } = renderHook(() => { const n = usePendingApprovals(); seen.push(n); return n; });
  await waitFor(() => expect(result.current).toBe(1));

  status = 409;
  await act(() => api("/approvals/ap1/decision", { method: "POST", body: {} }).catch(() => {}));
  expect(gets).toHaveBeenCalledTimes(1);

  status = 200; pending = 0; seen.length = 0;
  await act(() => api("/approvals/ap1/decision", { method: "POST", body: {} }));
  await waitFor(() => expect(result.current).toBe(0));
  expect(seen).not.toContain(undefined);
});
