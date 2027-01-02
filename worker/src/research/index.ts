import { parseHosts } from './fetch.js';

/** What the research tools need from the environment. Read once, when the pipelines are built. */
export interface ResearchConfig {
  youtube: boolean; // YOUTUBE_ENABLED: the API has a YouTube key. Without one, `youtube_read` and `video_watch` are unavailable
  vidiq?: boolean; // VIDIQ_ENABLED: the API has a vidIQ key. Without one, `vidiq_keywords` and `vidiq_outliers` are unavailable
  fetchHosts: string[]; // FETCH_ALLOWED_HOSTS, comma separated: without any, `web_fetch` is unavailable
  fetchImpl?: typeof fetch; // test hook for OpenRouter
}

export function researchFromEnv(env: NodeJS.ProcessEnv = process.env): ResearchConfig {
  return {
    youtube: env.YOUTUBE_ENABLED === '1',
    vidiq: env.VIDIQ_ENABLED === '1',
    fetchHosts: parseHosts(env.FETCH_ALLOWED_HOSTS),
  };
}
