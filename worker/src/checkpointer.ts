import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';

/** Checkpoints live in the `langgraph` schema, written by the aistudio_worker role. Nothing goes to `public`. */
export async function openCheckpointer(databaseUrl: string): Promise<PostgresSaver> {
  const saver = PostgresSaver.fromConnString(databaseUrl, { schema: 'langgraph' });
  await saver.setup(); // creates the tables once, then does nothing
  return saver;
}
