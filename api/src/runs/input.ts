import { z } from 'zod';

type Issue = { message: string; path?: readonly (PropertyKey | { key: PropertyKey })[] };

// Checks a run's input against the pipeline's JSON Schema (docs/api.md: "must match the input schema").
// Returns the parsed input, with the schema's defaults filled in, or the issues keyed under `input`.
export function parseRunInput(inputSchema: object, input: unknown): { ok: true; value: Record<string, unknown> } | { ok: false; issues: Issue[] } {
  const r = z.fromJSONSchema(inputSchema as never).safeParse(input);
  if (r.success) return { ok: true, value: r.data as Record<string, unknown> };
  return { ok: false, issues: r.error.issues.map((i) => ({ message: i.message, path: ['input', ...i.path] })) };
}

/** Input fields that name an approved artifact. The pipeline's schema marks them with `x-artifactKind`. */
export function artifactFields(inputSchema: object): { name: string; kind: string }[] {
  const props = (inputSchema as { properties?: Record<string, { 'x-artifactKind'?: string }> }).properties ?? {};
  return Object.entries(props).flatMap(([name, p]) => (p['x-artifactKind'] ? [{ name, kind: p['x-artifactKind'] }] : []));
}

// A decimal string in dollars, as numeric(10,4) holds it. Compared in whole ten-thousandths to avoid float error.
export const toUnits = (usd: string) => Math.round(Number(usd) * 10_000);
