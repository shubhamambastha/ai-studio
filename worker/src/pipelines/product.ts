import type { PipelineDef } from '../pipeline.js';

// FLOWS Flow 3: product idea to an approved ticket plan. After Gate 3 the approved plan is created in ClickUp (part 6), behind the `clickup.create_tasks` approval policy.
export const product: PipelineDef = {
  name: 'product.idea_to_tickets',
  version: 1,
  items: [
    { type: 'intake', key: 'intake', kind: 'brief' },
    { type: 'agent', key: 'market_researcher', agent: 'Market Researcher', kind: 'market_research', inputs: ['intake'] },
    { type: 'agent', key: 'stack_advisor', agent: 'Stack Advisor', kind: 'stack_options', inputs: ['intake', 'market_researcher'] },
    { type: 'gate', key: 'gate_stack', reviews: 'stack_advisor', reworkTo: 'stack_advisor' },
    { type: 'agent', key: 'product_manager', agent: 'Product Manager', kind: 'prd', inputs: ['intake', 'market_researcher', 'stack_advisor'] },
    { type: 'gate', key: 'gate_prd', reviews: 'product_manager', reworkTo: 'product_manager' },
    { type: 'agent', key: 'story_writer', agent: 'Story Writer', kind: 'user_stories', inputs: ['product_manager'] },
    { type: 'agent', key: 'ticket_planner', agent: 'Ticket Planner', kind: 'ticket_batch', inputs: ['product_manager', 'story_writer'] },
    { type: 'gate', key: 'gate_tickets', reviews: 'ticket_planner', reworkTo: 'ticket_planner' },
    { type: 'actClickUp', key: 'act_clickup', tickets: 'ticket_planner', stories: 'story_writer' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'ticket_planner' },
  ],
};
