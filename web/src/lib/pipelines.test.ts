import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { BUILT_IN_STEPS, copyOf, type Pipeline } from "@/lib/pipelines";

it("the built-in steps match the worker's graphs", () => {
  // Read as text: the worker is another package, which neither Vitest nor the web build can import.
  const source = ["youtube", "instagram", "product"].map((f) => readFileSync(`../worker/src/pipelines/${f}.ts`, "utf8")).join("\n");
  const steps = Object.fromEntries(source.split(/^ {2}name: '/m).slice(1).map((def) => [
    def.slice(0, def.indexOf("'")),
    [...def.matchAll(/type: 'agent', key: '(\w+)', agent: '([^']+)'/g)].map(([, key, agent]) => ({ agent, approve: def.includes(`reviews: '${key}'`) })),
  ]));
  expect(BUILT_IN_STEPS).toEqual(steps);
});

it("a copy has the start form's fields and the steps", () => {
  const p: Pipeline = {
    id: "p1", workspaceId: "w1", name: "instagram.script_to_drafts", title: "Drafts", version: 1, description: null, steps: null,
    inputSchema: { required: ["scriptArtifactId"], properties: { scriptArtifactId: { type: "string", title: "Script", "x-artifactKind": "script" } } },
  };
  expect(copyOf(p)).toMatchObject({
    title: "Drafts (copy)", inputs: [{ label: "Script", kind: "artifact", required: true, artifactKind: "script" }], steps: [{ agent: "Repurposer", approve: true }],
  });
});
