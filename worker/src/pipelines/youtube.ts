import type { PipelineDef } from '../pipeline.js';

// FLOWS Flow 1: YouTube ideas to approved script. Brand memories reach every agent through its prompt, so load_context is not a node.
export const youtube: PipelineDef = {
  name: 'youtube.ideas_to_script',
  version: 1,
  items: [
    { type: 'agent', key: 'idea_researcher', agent: 'Idea Researcher', kind: 'ideas', inputs: ['input'] },
    { type: 'gate', key: 'gate_pick_idea', reviews: 'idea_researcher', reworkTo: 'idea_researcher' },
    { type: 'agent', key: 'competitor_analyst', agent: 'Competitor Analyst', kind: 'research', inputs: ['input', 'idea_researcher'] },
    { type: 'agent', key: 'scriptwriter', agent: 'Scriptwriter', kind: 'script', inputs: ['input', 'idea_researcher', 'competitor_analyst'] },
    { type: 'gate', key: 'gate_script', reviews: 'scriptwriter', reworkTo: 'scriptwriter' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'scriptwriter' },
    { type: 'notify', key: 'notify' },
  ],
};

// The same agents, starting from competitor videos the owner picked instead of a topic: the videos are studied before the ideas.
export const competitorIdeas: PipelineDef = {
  name: 'youtube.competitor_ideas',
  version: 1,
  items: [
    { type: 'agent', key: 'competitor_analyst', agent: 'Competitor Analyst', kind: 'research', inputs: ['input'] },
    { type: 'agent', key: 'idea_researcher', agent: 'Idea Researcher', kind: 'ideas', inputs: ['input', 'competitor_analyst'] },
    { type: 'gate', key: 'gate_pick_idea', reviews: 'idea_researcher', reworkTo: 'idea_researcher' },
    { type: 'agent', key: 'scriptwriter', agent: 'Scriptwriter', kind: 'script', inputs: ['input', 'idea_researcher', 'competitor_analyst'] },
    { type: 'gate', key: 'gate_script', reviews: 'scriptwriter', reworkTo: 'scriptwriter' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'scriptwriter' },
    { type: 'notify', key: 'notify' },
  ],
};
