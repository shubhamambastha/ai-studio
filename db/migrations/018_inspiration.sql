-- Videos the owner likes, to make ideas from later. Only the video's ID and the owner's own note are kept: titles and numbers
-- are read live, because YouTube's terms limit how long its data may be stored.
create table liked_videos (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  video_id      text not null,
  note          text not null default '',
  created_at    timestamptz not null default now(),
  unique (workspace_id, video_id)
);

-- Notes on five videos, with their titles, need more room than 1,000 characters.
update pipelines set definition = jsonb_set(definition, '{inputSchema,properties,notes,maxLength}', '2000')
where name = 'youtube.competitor_ideas' and definition #> '{inputSchema,properties,notes}' is not null;

-- What the three agents need. A re-seed never changes an agent that exists, so it is added here, after whatever the owner has
-- written. On a new database there are no agents yet, and the seed files already have it.
update agents a set
  system_prompt = a.system_prompt || E'\n\n' || $p$- `notes` may say what the owner likes about a video and how far it beat its channel's usual views. Look for that part when you watch, and say in `note` what probably made the video work. That is your judgement, so call it one.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Competitor Analyst';

update agents a set
  system_prompt = replace(a.system_prompt, 'use it once or twice to check demand', 'use it once to check demand') || E'\n\n' || $p$- Put the strongest idea first. When the owner's notes say what they like about a video, at least one idea keeps that quality.
- Keep titles under 60 characters, with the subject in the first 40. A number, a name or a date beats an adjective. Use capitals for one word at most, and promise only what the video will show.
- Write each hook on a pattern that suits it, such as a number and its consequence, a common mistake, accepted advice turned around, an experiment with a real cost, a before and after, or the exact question a viewer would type. Name the pattern in the rationale.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Idea Researcher';

update agents a set
  allowed_tools = case when 'vidiq_title_score' = any(a.allowed_tools) then a.allowed_tools else a.allowed_tools || 'vidiq_title_score'::text end,
  system_prompt = a.system_prompt || E'\n\n' || $p$- Draft five hooks on different patterns and keep the strongest. In its first 15 seconds the script confirms what the title promised, opens a question, and shows that the answer is coming. No channel introduction and no request to subscribe there.
- Start each section with what is on screen, as `[ON SCREEN: ...]`, and leave it out of the word count. Estimate 150 spoken words a minute.
- Deliver what the hook promised, and say so when you do. End with one request, not several.
- When vidiq_title_score is available, score your final title once. Put that title and its score in `titleScore`. You may improve the title after a low score, but don't score it again. Leave `titleScore` out if the tool fails.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Scriptwriter';
