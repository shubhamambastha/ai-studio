import type { PipelineDef } from '../pipeline.js';

// The Instagram half of FLOWS Flow 2: approved script to approved drafts. Publishing stays manual.
export const instagram: PipelineDef = {
  name: 'instagram.script_to_drafts',
  version: 1,
  items: [
    { type: 'load', key: 'approved_script', kind: 'script', from: 'scriptArtifactId' },
    { type: 'agent', key: 'repurposer', agent: 'Repurposer', kind: 'instagram_drafts', inputs: ['approved_script'] },
    { type: 'gate', key: 'gate_instagram_drafts', reviews: 'repurposer', reworkTo: 'repurposer' },
    { type: 'persistFinal', key: 'persist_final', artifact: 'repurposer' },
    { type: 'notify', key: 'notify' },
  ],
};
