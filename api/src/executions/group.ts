// Puts each model call and tool call under the step it belongs to. Calls with no step (a run-level call) are returned apart.
export function groupByStep<S extends { id: string }, C extends { stepId: string | null }>(steps: S[], modelCalls: C[], toolCalls: C[]) {
  const by = <T extends { stepId: string | null }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) if (r.stepId) m.set(r.stepId, [...(m.get(r.stepId) ?? []), r]);
    return m;
  };
  const models = by(modelCalls);
  const tools = by(toolCalls);
  return {
    executions: steps.map((s) => ({ ...s, modelCalls: models.get(s.id) ?? [], toolCalls: tools.get(s.id) ?? [] })),
    unassigned: { modelCalls: modelCalls.filter((c) => !c.stepId), toolCalls: toolCalls.filter((c) => !c.stepId) },
  };
}
