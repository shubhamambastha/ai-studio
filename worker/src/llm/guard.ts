// ADR 0001: LangSmith is never used. Refuse to run if anything could turn it on.
const TRUE = /^(1|true|yes|on)$/i;

export function assertNoLangsmith(env: NodeJS.ProcessEnv = process.env): void {
  const bad: string[] = [];
  for (const k of ['LANGSMITH_TRACING', 'LANGCHAIN_TRACING_V2', 'LANGCHAIN_TRACING']) {
    if (TRUE.test(env[k] ?? '')) bad.push(k);
  }
  // A key being present at all is enough.
  for (const k of ['LANGSMITH_API_KEY', 'LANGCHAIN_API_KEY']) {
    if (env[k] !== undefined) bad.push(k);
  }
  if (bad.length) {
    throw new Error(`LangSmith is not allowed (ADR 0001). Unset: ${bad.join(', ')}`);
  }
}
