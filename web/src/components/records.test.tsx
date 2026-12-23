import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArtifactViewer } from "@/components/artifact-viewer";
import { ArtifactsList } from "@/components/artifacts-list";
import { AssetsList } from "@/components/assets-list";
import { AuditTable } from "@/components/audit-table";
import { DraftsLibrary } from "@/components/drafts-library";
import { MemoryView } from "@/components/memory-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const calls: { path: string; method?: string; body?: unknown }[] = [];
let answers: Record<string, unknown>;
vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string, o: { method?: string; body?: unknown } = {}) => {
    calls.push({ path, ...o });
    return answers[`${o.method ?? "GET"} ${path}`];
  }),
}));

const empty = { items: [], nextCursor: null };
beforeEach(() => {
  calls.length = 0;
  answers = { "GET /workspaces": [{ id: "w1", kind: "youtube", title: "YouTube", runningRuns: 0, pendingApprovals: 0 }] };
});
afterEach(cleanup);

it("artifacts: the list from the API, its filters as query parameters, and the empty state", async () => {
  answers["GET /artifacts?limit=200"] = { items: [{ id: "a1", workspaceId: "w1", workspaceTitle: "YouTube", runId: "r1", pipelineName: "youtube.ideas_to_script", stepId: "s1", kind: "script", title: "The 3-2-1 rule", approved: true, approvedAt: null, createdAt: "2026-12-21T10:00:00Z" }], nextCursor: null };
  answers["GET /artifacts?limit=200&kind=prd"] = empty;
  render(<ArtifactsList />);
  expect((await screen.findByText("The 3-2-1 rule")).closest("a")?.getAttribute("href")).toBe("/artifacts/a1");
  await userEvent.selectOptions(screen.getByLabelText("Kind"), "prd");
  expect(await screen.findByText("No artifacts match these filters.")).toBeTruthy();
  cleanup();
  answers["GET /artifacts?limit=200"] = empty;
  render(<ArtifactsList />);
  expect(await screen.findByText("Artifacts appear here after a run.")).toBeTruthy();
});

it("artifact: structured content as headed fields, with its sources", async () => {
  answers["GET /artifacts/a1"] = {
    id: "a1", workspaceTitle: "YouTube", runId: "r1", pipelineName: "p", kind: "script", title: "The 3-2-1 rule", approved: false, createdAt: "2026-12-21T10:00:00Z",
    content: { title: "The 3-2-1 rule", wordCount: 420, script: [{ text: "If your server died tonight…", section: "Hook" }], url: "https://example.com/a", sources: [{ url: "https://restic.net", title: "restic" }] },
    metadata: null, uri: null, sources: [{ url: "https://restic.net", title: "restic" }],
  };
  render(<ArtifactViewer id="a1" />);
  expect(await screen.findByRole("heading", { name: "The 3-2-1 rule" })).toBeTruthy();
  expect(screen.getByText("Word count")).toBeTruthy();
  // Postgres returns `text` before `section`; the name still comes first.
  expect(screen.getByText("Hook").compareDocumentPosition(screen.getByText("If your server died tonight…"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.getByRole("link", { name: "https://example.com/a" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "restic" }).getAttribute("href")).toBe("https://restic.net");
});

it("artifact: an approved script offers the pipelines that start from one, an unapproved one doesn't", async () => {
  const script = { id: "a1", workspaceTitle: "YouTube", runId: null, pipelineName: "p", kind: "script", title: "T", createdAt: "2026-12-21T10:00:00Z", content: {}, metadata: null, uri: null, sources: [] };
  answers["GET /pipelines"] = [
    { id: "p1", title: "Ideas to script", inputSchema: { properties: { topic: { type: "string" } } } },
    { id: "p2", title: "Script to Instagram drafts", inputSchema: { properties: { scriptArtifactId: { type: "string", "x-artifactKind": "script" } } } },
  ];
  answers["GET /artifacts/a1"] = { ...script, approved: true };
  render(<ArtifactViewer id="a1" />);
  expect(await screen.findByRole("button", { name: "Script to Instagram drafts" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Ideas to script" })).toBeNull();
  cleanup();
  answers["GET /artifacts/a1"] = { ...script, approved: false };
  render(<ArtifactViewer id="a1" />);
  await screen.findByRole("heading", { name: "T" });
  await new Promise((r) => setTimeout(r)); // the pipelines have answered too
  expect(screen.queryByRole("button", { name: "Script to Instagram drafts" })).toBeNull();
});

it("memory: one workspace's items by kind, and adding one posts it to that workspace", async () => {
  answers["GET /memories?workspaceId=w1"] = [{ id: "m1", workspaceId: "w1", kind: "brand", content: "Calm, practical tone.", source: "owner", sourceArtifactId: null, confidence: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: null, editedBy: null, expiresAt: null }];
  const user = userEvent.setup();
  render(<MemoryView />);
  expect(await screen.findByText("Calm, practical tone.")).toBeTruthy();
  expect(screen.getByText(/Nothing here yet. Things that are true/)).toBeTruthy(); // the empty "Fact" group
  await user.type(screen.getByLabelText("Add a note"), "Videos stay under 10 minutes.");
  await user.selectOptions(screen.getByLabelText("Kind of new note"), "decision");
  await user.click(screen.getByRole("button", { name: "Add" }));
  expect(calls.find((c) => c.method === "POST")).toEqual({ path: "/memories", method: "POST", body: { workspaceId: "w1", kind: "decision", content: "Videos stay under 10 minutes." } });
});

it("audit log: events from the API, older pages on request, and the empty state", async () => {
  const event = (id: string, action: string, outcome: string) => ({ id, createdAt: "2026-12-21T10:00:00Z", actor: "owner", action, target: "t", outcome, detail: null });
  answers["GET /audit-events?limit=100"] = { items: [event("1", "approval.decided", "approved")], nextCursor: "c1" };
  answers["GET /audit-events?limit=100&cursor=c1"] = { items: [event("2", "auth.login", "failure")], nextCursor: null };
  answers["GET /audit-events?limit=100&action=memory"] = empty;
  render(<AuditTable />);
  expect(await screen.findByText("approval.decided")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Load older events" }));
  expect(await screen.findByText("auth.login")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Load older events" })).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Action"), "memory");
  expect(await screen.findByText("No events match these filters.")).toBeTruthy();
});

it("assets: files from the API with name, kind and size, the source filter, and the empty state", async () => {
  const asset = { id: "f1", storageUri: "footage/take-01.mp4", mimeType: "video/mp4", sizeBytes: 2048, source: "drive", rightsNote: null, retentionState: "active", createdAt: "2026-12-21T10:00:00Z" };
  answers["GET /assets?limit=200"] = { items: [asset, { ...asset, id: "f2", storageUri: "x/unknown.bin", mimeType: null, sizeBytes: null }], nextCursor: null };
  answers["GET /assets?limit=200&source=nas"] = empty;
  render(<AssetsList />);
  expect(await screen.findByText("take-01.mp4")).toBeTruthy();
  expect(screen.getByText("Size unknown")).toBeTruthy();
  expect(screen.getByText("2 files · 2.0 KB")).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Source"), "nas");
  expect(await screen.findByText("No assets match these filters.")).toBeTruthy();
  cleanup();
  answers["GET /assets?limit=200"] = empty;
  render(<AssetsList />);
  expect(await screen.findByText(/Footage and renders appear here/)).toBeTruthy();
});

it("drafts: only an approved draft can be marked as published, and the mark is saved and can be taken back", async () => {
  const draft = { id: "a1:hook:1", artifactId: "a1", kind: "hook", index: 1, text: "One wrong cell.", title: "Spreadsheets", approved: true, publishedAt: null as string | null, createdAt: "2026-12-21T10:00:00Z" };
  const waiting = { ...draft, id: "a2:cta:0", artifactId: "a2", kind: "cta", index: 0, text: "Save this.", approved: false };
  answers["GET /drafts"] = [draft, waiting];
  render(<DraftsLibrary />);
  const button = await screen.findByRole("button", { name: "Mark as published" }); // one button: the other draft isn't approved
  answers["GET /drafts"] = [{ ...draft, publishedAt: "2026-12-22T10:00:00Z" }, waiting];
  await userEvent.click(button);
  expect(calls.find((c) => c.method === "PATCH")).toEqual({ path: "/drafts/a1", method: "PATCH", body: { kind: "hook", index: 1, published: true } });
  await userEvent.click(await screen.findByRole("button", { name: "Not published" }));
  expect(calls.filter((c) => c.method === "PATCH").at(-1)?.body).toEqual({ kind: "hook", index: 1, published: false });
});
