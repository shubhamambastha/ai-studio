-- What YouTube answered, so the page and the agents read it from here and YouTube is asked only when it is a day old or the
-- owner presses Refresh. Old rows are kept until the owner runs db/delete-old-youtube.sh (YouTube's terms allow 30 days
-- without a refresh). db/backup.sh leaves the rows out, because a backup would keep what the script deletes.
create table youtube_answers (
  request     text primary key, -- the Data API path and its parameters, never the key
  answer      jsonb not null,
  fetched_at  timestamptz not null default now()
);
create index on youtube_answers (fetched_at);
