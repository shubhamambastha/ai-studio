import { z } from 'zod';

// Instagram drafts are not a table: each one is an entry in an `instagram_drafts` artifact (docs/output-schemas.md).
// The one thing the owner adds, "I posted this", is kept in the artifact's metadata: { published: { "hook:0": <time> } }.
export const DRAFT_KINDS = ['hook', 'caption', 'cta'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const markDraftSchema = z.strictObject({ kind: z.enum(DRAFT_KINDS), index: z.number().int().min(0).max(100), published: z.boolean() });
export type MarkDraft = z.infer<typeof markDraftSchema>;

export interface DraftSet {
  artifactId: string;
  title: string;
  approved: boolean;
  createdAt: Date;
  content: unknown;
  metadata: unknown;
}

export const draftKey = (kind: DraftKind, index: number) => `${kind}:${index}`;

const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** One row per hook, caption and call to action. The API stores artifact content unchecked, so entries without text are skipped. */
export function draftsIn(set: DraftSet) {
  const content = obj(set.content);
  const published = obj(obj(set.metadata).published);
  const list = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => obj(x).text);
  const texts: Record<DraftKind, unknown[]> = { hook: list(content.hooks), caption: list(content.captions), cta: [content.cta] };
  return DRAFT_KINDS.flatMap((kind) =>
    texts[kind].flatMap((text, index) => {
      if (typeof text !== 'string' || !text.trim()) return [];
      const key = draftKey(kind, index);
      return [{
        id: `${set.artifactId}:${key}`, artifactId: set.artifactId, kind, index, text, title: set.title,
        approved: set.approved, publishedAt: (published[key] as string | undefined) ?? null, createdAt: set.createdAt,
      }];
    }));
}
