import { z } from 'zod';

// Zod versions of docs/output-schemas.md for the artifact kinds the pipelines use.
// An agent's `outputSchema` column holds the key. Agents with no key return free text.

const source = z.object({
  id: z.string(),
  title: z.string().max(200),
  url: z.string().url().startsWith('https://'),
  retrievedAt: z.string(),
  kind: z.enum(['video', 'channel', 'article', 'document', 'user_input', 'other']),
});
const sources = z.array(source);
const level = z.enum(['low', 'medium', 'high']);
const points = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5), z.literal(8), z.null()]);
const risks = z.array(z.object({ risk: z.string(), likelihood: level, impact: level }));
const users = z.array(z.object({ persona: z.string(), need: z.string() })).min(1).max(5);
const unique = (ids: string[]) => new Set(ids).size === ids.length;

export const ideas = z.object({
  ideas: z
    .array(
      z.object({
        title: z.string().min(10).max(100),
        hook: z.string().max(200),
        angle: z.string().max(300),
        rationale: z.string().max(500),
        targetViewer: z.string().max(200),
        estimatedMinutes: z.number().int().min(1).max(60),
        sourceIds: z.array(z.string()).optional(),
      }),
    )
    .min(5)
    .max(8),
  sources: sources.optional(),
});

export const research = z.object({
  items: z.array(
    z.object({
      channel: z.string(),
      videoTitle: z.string().optional(),
      url: z.string(),
      publishedAt: z.string().optional(),
      topic: z.string(),
      hookStyle: z.string().optional(),
      hook: z.string().optional(), // this and the next two only for a video that was watched
      structure: z.array(z.string()).optional(),
      keyPoints: z.array(z.string()).optional(),
      lengthSeconds: z.number().int().optional(),
      status: z.enum(['ok', 'unavailable', 'skipped']),
      note: z.string().optional(),
    }),
  ),
  gaps: z.array(z.string()).max(10).describe('The 10 clearest at most'),
  summary: z.string().max(1000),
  sources,
});

export const script = z.object({
  title: z.string().max(100),
  titleScore: z.object({ title: z.string(), score: z.number().min(0).max(100) }).optional(), // vidIQ's estimate. Holds its title, which may have changed since
  outline: z.array(z.object({ section: z.string(), purpose: z.string().max(200), beats: z.array(z.string()).min(1).max(6) })).min(3).max(10),
  script: z.array(z.object({ section: z.string(), text: z.string(), sourceIds: z.array(z.string()).optional() })),
  wordCount: z.number().int(),
  estimatedMinutes: z.number(),
  claimsToVerify: z.array(z.object({ claim: z.string(), sourceIds: z.array(z.string()).optional() })),
  sources: sources.optional(),
}).superRefine((s, ctx) => {
  const names = new Set(s.outline.map((o) => o.section));
  if (s.script.some((p) => !names.has(p.section))) ctx.addIssue({ code: 'custom', message: 'script section not in outline' });
});

export const brief = z.object({
  name: z.string().max(100),
  problem: z.string().max(1000),
  targetUsers: users,
  constraints: z.array(z.string()).default([]),
  successMetrics: z.array(z.string()).optional(),
  assumptions: z.array(z.string()).default([]),
  openQuestions: z.array(z.string()).default([]),
});

/**
 * The product pipeline's run input (the `pipelines` row: idea, targetUsers, constraints, existingStack, all text)
 * as a `brief`. No model: the owner's words are kept as they are, cut only to the brief's length limits.
 */
export function briefFromInput(input: unknown): z.infer<typeof brief> {
  const i = z.object({ idea: z.string(), targetUsers: z.string(), constraints: z.string().optional(), existingStack: z.string().optional() }).parse(input);
  const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  return brief.parse({
    name: cut(i.idea.split(/[.\n]/)[0].trim() || i.idea, 100), // the first sentence is a fair working name
    problem: cut(i.idea, 1000),
    targetUsers: [{ persona: cut(i.targetUsers, 200), need: cut(i.idea, 300) }],
    constraints: i.constraints ? [i.constraints] : [],
    assumptions: i.existingStack ? [`Existing stack: ${i.existingStack}`] : [],
  });
}

export const market_research = z.object({
  competitors: z
    .array(
      z.object({
        name: z.string(),
        url: z.string(),
        positioning: z.string().max(300),
        strengths: z.array(z.string()).min(1).max(4),
        weaknesses: z.array(z.string()).min(1).max(4),
      }),
    )
    .min(3)
    .max(8),
  gaps: z.array(z.string()).max(6),
  risks,
  sources,
});

export const stack_options = z
  .object({
    options: z
      .array(
        z.object({
          id: z.enum(['A', 'B', 'C']),
          name: z.string(),
          components: z.object({ frontend: z.string(), backend: z.string(), database: z.string(), hosting: z.string(), other: z.string() }),
          pros: z.array(z.string()).min(2).max(5),
          cons: z.array(z.string()).min(2).max(5),
          fitNotes: z.string().max(400),
        }),
      )
      .min(2)
      .max(3),
    recommendedId: z.string(),
    reasoning: z.string().max(800),
  })
  .refine((s) => s.options.some((o) => o.id === s.recommendedId), { message: 'recommendedId matches no option' });

export const prd = z
  .object({
    overview: z.string().max(1000),
    goals: z.array(z.string()).min(2).max(5),
    nonGoals: z.array(z.string()).min(1).max(6),
    users,
    requirements: z
      .array(
        z.object({
          id: z.string().regex(/^REQ-\d{3}$/),
          statement: z.string(),
          priority: z.enum(['must', 'should', 'could']),
          acceptance: z.array(z.string()).min(1).max(4),
        }),
      )
      .min(5)
      .max(40),
    risks,
    openQuestions: z.array(z.string()),
  })
  .refine((p) => unique(p.requirements.map((r) => r.id)), { message: 'duplicate requirement id' });

export const user_stories = z
  .object({
    epics: z
      .array(
        z.object({
          id: z.string().regex(/^EPIC-\d{2}$/),
          title: z.string(),
          goal: z.string().max(300),
          stories: z
            .array(
              z.object({
                id: z.string().regex(/^US-\d{3}$/),
                asA: z.string(),
                iWant: z.string(),
                soThat: z.string(),
                acceptance: z.array(z.string()).min(2).max(6),
                requirementIds: z.array(z.string()),
                estimatePoints: points,
              }),
            )
            .min(1)
            .max(12),
        }),
      )
      .min(1)
      .max(8),
  })
  .refine((u) => unique(u.epics.flatMap((e) => e.stories.map((s) => s.id))), { message: 'duplicate story id' });

export const ticket_batch = z
  .object({
    tickets: z
      .array(
        z.object({
          id: z.string().regex(/^T-\d{3}$/),
          epicId: z.string(),
          title: z.string().min(5).max(120),
          type: z.enum(['task', 'bug', 'spike']),
          description: z.string().max(4000),
          storyIds: z.array(z.string()),
          dependsOn: z.array(z.string()),
          estimatePoints: points,
          labels: z.array(z.string()).max(5).optional(),
        }),
      )
      .min(1)
      .max(200),
    notes: z.string().max(1000).optional(),
  })
  .superRefine((b, ctx) => {
    const ids = b.tickets.map((t) => t.id);
    if (!unique(ids)) return void ctx.addIssue({ code: 'custom', message: 'duplicate ticket id' });
    const deps = new Map(b.tickets.map((t) => [t.id, t.dependsOn]));
    if (b.tickets.some((t) => t.dependsOn.some((d) => !deps.has(d)))) return void ctx.addIssue({ code: 'custom', message: 'dependsOn names an unknown ticket' });
    // Cycle check: depth-first, a node seen again on the current path is a cycle.
    const state = new Map<string, 1 | 2>();
    const visit = (id: string): boolean => {
      if (state.get(id) === 2) return false;
      if (state.get(id) === 1) return true;
      state.set(id, 1);
      const cyc = deps.get(id)!.some(visit);
      state.set(id, 2);
      return cyc;
    };
    if (ids.some(visit)) ctx.addIssue({ code: 'custom', message: 'dependencies form a cycle' });
  });

export const instagram_drafts = z.object({
  captions: z.array(z.object({ text: z.string().max(2200), style: z.string() })).min(3).max(5), // 2,200 is Instagram's caption limit
  hooks: z.array(z.object({ text: z.string().max(150), style: z.string() })).min(5).max(10),
  cta: z.string().max(150),
  hashtags: z.array(z.string()).max(10).optional(),
  publishChecklist: z.array(z.string()),
});

export const SCHEMAS = { ideas, research, script, brief, market_research, stack_options, prd, user_stories, ticket_batch, instagram_drafts } as const;
export type SchemaName = keyof typeof SCHEMAS;
