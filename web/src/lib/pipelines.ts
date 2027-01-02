"use client";

import { useApi } from "@/lib/use-api";

// Matches GET /pipelines (docs/api.md). `inputSchema` is a JSON Schema, and the start form is drawn from it.
type Prop = { type?: string; title?: string; description?: string; default?: unknown; maxLength?: number; "x-artifactKind"?: string };
export type InputSchema = { properties?: Record<string, Prop>; required?: string[] };
export type PipelineInput = { label: string; kind: keyof typeof fieldKindLabel; required: boolean; artifactKind?: string };
export type PipelineStep = { agent: string; approve: boolean };
/** `inputs` and `steps` are what the owner built in the app. A built-in pipeline has neither. */
export type Pipeline = {
  id: string; workspaceId: string; name: string; title: string | null; version: number; description: string | null; inputSchema: InputSchema;
  inputs?: PipelineInput[] | null; steps?: PipelineStep[] | null;
};

export const fieldKindLabel = { text: "Short text", textarea: "Long text", number: "Number", list: "List", artifact: "Approved artifact" } as const;

/** Puts `what` (a row's index, or a new row) at position `at`, counted before anything moves. */
export function place<T extends object>(rows: T[], what: number | T, at: number): T[] {
  const moved = typeof what === "number" ? rows[what] : what;
  const rest = (part: T[]) => part.filter((r) => r !== moved);
  return [...rest(rows.slice(0, at)), moved, ...rest(rows.slice(at))];
}

export const usePipelines = () => useApi<Pipeline[]>("/pipelines");

export type Field = { name: string; label: string; help?: string; kind: "text" | "textarea" | "number" | "list" | "artifact"; artifactKind?: string; required: boolean; initial?: string };

const labelOf = (name: string) => {
  const s = name.replace(/([A-Z])/g, " $1").replaceAll("_", " ").trim().toLowerCase();
  return s[0].toUpperCase() + s.slice(1);
};

// ponytail: strings, numbers, string lists and approved artifacts (`x-artifactKind`), which is what the seeded pipelines use. Anything else shows as text and the
// API's validation error lands on that field. Add a select when a schema gets an `enum`.
export function fieldsOf(schema: InputSchema): Field[] {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {}).map<Field>(([name, p]) => {
    const artifactKind = p["x-artifactKind"];
    const kind = artifactKind ? "artifact" : p.type === "integer" || p.type === "number" ? "number" : p.type === "array" ? "list" : (p.maxLength ?? 0) > 500 ? "textarea" : "text";
    const initial = p.default === undefined ? undefined : Array.isArray(p.default) ? p.default.join("\n") : String(p.default);
    return { name, label: p.title ?? labelOf(name), help: p.description ?? (kind === "list" ? "One per line." : undefined), kind, artifactKind, required: required.has(name), initial };
  }).sort((a, b) => Number(b.required) - Number(a.required)); // the database doesn't keep the schema's order, so what must be filled in comes first
}

const step = (agent: string, approve = false): PipelineStep => ({ agent, approve });
/** The agents and gates of each built-in pipeline, mirrored from worker/src/pipelines (pipelines.test.ts compares them). */
export const BUILT_IN_STEPS: Record<string, PipelineStep[]> = {
  "youtube.ideas_to_script": [step("Idea Researcher", true), step("Competitor Analyst"), step("Scriptwriter", true)],
  "youtube.competitor_ideas": [step("Competitor Analyst"), step("Idea Researcher", true), step("Scriptwriter", true)],
  "instagram.script_to_drafts": [step("Repurposer", true)],
  "product.idea_to_tickets": [step("Market Researcher"), step("Stack Advisor", true), step("Product Manager", true), step("Story Writer"), step("Ticket Planner", true)],
};

/** A built-in pipeline as the editor's own fields and steps, to save as a new pipeline. */
export const copyOf = (p: Pipeline): Pipeline => ({
  ...p,
  title: `${p.title ?? p.name} (copy)`,
  inputs: fieldsOf(p.inputSchema).map(({ label, kind, required, artifactKind }) => ({ label, kind, required, artifactKind })),
  steps: BUILT_IN_STEPS[p.name] ?? [],
});

/** The run's input from what was typed. Blanks are left out so the schema's defaults apply. Lists are one item per line. */
export function readInput(fields: Field[], value: (name: string) => string) {
  const input: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const v = value(f.name).trim();
    if (!v) {
      if (f.required) errors[f.name] = `${f.label} is required.`;
    } else if (f.kind === "number") {
      if (Number.isNaN(Number(v))) errors[f.name] = `${f.label} must be a number.`;
      else input[f.name] = Number(v);
    } else {
      input[f.name] = f.kind === "list" ? v.split("\n").map((s) => s.trim()).filter(Boolean) : v;
    }
  }
  return { input, errors };
}

// The API's own rule for budgetUsd (api/src/runs/runs.schema.ts). The maximum is a server setting, so the API checks that.
export const BUDGET = /^\d{1,6}(\.\d{1,4})?$/;
