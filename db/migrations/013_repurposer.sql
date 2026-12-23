-- The Repurposer now has a pipeline (instagram.script_to_drafts). It was seeded disabled, and a re-seed never changes an
-- existing agent, so it is enabled here. 2,000 output tokens can cut three long captions off, so the untouched default is raised.
update agents a set enabled = true,
  max_output_tokens = case when a.max_output_tokens = 2000 then 6000 else a.max_output_tokens end
from workspaces w where w.id = a.workspace_id and w.kind = 'instagram' and a.name = 'Repurposer';
