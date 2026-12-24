-- Channels the owner follows for video ideas. Only the channel and its name are kept: videos and their numbers are read live,
-- because YouTube's terms limit how long its data may be stored.
create table competitors (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  channel_id    text not null,
  title         text not null,
  handle        text,
  created_at    timestamptz not null default now(),
  refreshed_at  timestamptz not null default now(), -- when title and handle were last read from YouTube
  unique (workspace_id, channel_id)
);

-- The ideas run uses three existing agents. A re-seed never changes an agent that exists, so what they need is added here,
-- after whatever the owner has written. On a new database there are no agents yet, and the seed files already have it.
update agents a set
  allowed_tools = case when 'video_watch' = any(a.allowed_tools) then a.allowed_tools else a.allowed_tools || 'video_watch'::text end,
  max_output_tokens = case when a.max_output_tokens = 3000 then 6000 else a.max_output_tokens end, -- notes on five videos can be long
  system_prompt = a.system_prompt || E'\n\n' || $p$- When the input lists `videos`, read them all with one youtube_read call, then watch each one once with video_watch. If one can't be watched, work from its title and description and say so in `note`.
- For a video you watched, fill in `hook`, `structure` and `keyPoints` in your own words.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Competitor Analyst';

update agents a set
  system_prompt = a.system_prompt || E'\n\n' || $p$- When the inputs include competitor research, build each idea on a gap or a pattern in it, and say which in the rationale. List the videos that inspired the idea in `sourceIds`, and copy those entries into `sources`.
- Never reuse a competitor's title, wording or examples. An idea must stand on its own for a viewer who has seen the original.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Idea Researcher';

update agents a set
  system_prompt = a.system_prompt || E'\n\n' || $p$- When the research describes competitor videos, learn from what works in them, but write something new: don't reuse their wording, jokes, examples or order of sections.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Scriptwriter';
