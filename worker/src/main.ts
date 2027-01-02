import { openCheckpointer } from './checkpointer.js';
import { HttpApi } from './api.js';
import { assertNoLangsmith, loadCredentials } from './llm/index.js';
import { PIPELINES } from './pipelines/index.js';
import { startConsumer, startDraftConsumer } from './queue.js';
import { Runner } from './runner.js';

const need = (k: string) => process.env[k] || (() => { throw new Error(`${k} is required`); })();

assertNoLangsmith(); // ADR 0001: refuse to start if tracing could be on

const checkpointer = await openCheckpointer(need('DATABASE_URL')); // aistudio_worker role
const api = new HttpApi(need('API_URL'), need('INTERNAL_SERVICE_TOKEN'));
const runner = new Runner(api, checkpointer, PIPELINES, { creds: (p) => loadCredentials(p) });

const consumer = startConsumer(need('REDIS_URL'), runner, Number(process.env.WORKER_CONCURRENCY ?? 2));
const drafts = startDraftConsumer(need('REDIS_URL'), api);
// Runs left `running` by a crash continue from their last checkpoint. Done steps do not run again.
const resumed = await runner.recover().catch((e) => (process.stderr.write(`recover failed: ${e}\n`), []));
process.stderr.write(`worker ready, recovered ${resumed.length} run(s)\n`);

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, async () => {
    await Promise.all([consumer.close(), drafts.close()]);
    await checkpointer.end();
    process.exit(0);
  });
}
