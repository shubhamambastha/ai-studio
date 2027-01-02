-- vidIQ lookups for two YouTube agents. A re-seed never changes an agent that exists, so what they need is added here, after
-- whatever the owner has written. On a new database there are no agents yet, and the seed files already have it.
-- Without VIDIQ_API_KEY the tools are left out of a run, so this changes nothing until the key is set.

update agents a set
  allowed_tools = a.allowed_tools || 'vidiq_keywords'::text,
  system_prompt = a.system_prompt || E'\n\n' || $p$- When vidiq_keywords is available, use it once or twice to check demand for the topic before you choose ideas. Put the figures you used in the rationale and name vidIQ as their source. If it fails, go on without it and say so.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Idea Researcher' and not 'vidiq_keywords' = any(a.allowed_tools);

update agents a set
  allowed_tools = a.allowed_tools || 'vidiq_outliers'::text,
  system_prompt = a.system_prompt || E'\n\n' || $p$- When vidiq_outliers is available, use it once to find breakout videos on the topic, or on the subject the listed videos share. Report them as separate items, give their video addresses, and say that the breakout score is vidIQ's estimate.$p$
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Competitor Analyst' and not 'vidiq_outliers' = any(a.allowed_tools);
