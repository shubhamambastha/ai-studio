import { parseHosts } from './fetch.js';

/** What the research tools need from the environment. Read once, when the pipelines are built. */
export interface ResearchConfig {
  youtubeKey?: string; // YOUTUBE_API_KEY: without it `youtube_read` is unavailable
  youtubeRunUnits?: number; // YOUTUBE_RUN_UNITS: quota units one run may spend (default 100)
  fetchHosts: string[]; // FETCH_ALLOWED_HOSTS, comma separated: without any, `web_fetch` is unavailable
  fetchImpl?: typeof fetch; // test hook for YouTube
}

export function researchFromEnv(env: NodeJS.ProcessEnv = process.env): ResearchConfig {
  return {
    youtubeKey: env.YOUTUBE_API_KEY?.trim() || undefined,
    youtubeRunUnits: Number(env.YOUTUBE_RUN_UNITS) || undefined,
    fetchHosts: parseHosts(env.FETCH_ALLOWED_HOSTS),
  };
}
