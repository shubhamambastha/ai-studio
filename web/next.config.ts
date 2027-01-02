import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image runs .next/standalone, which carries only the files the server needs.
  output: "standalone",
  // The runs list used to live at /workflows, and the YouTube tab used to be called Competitors.
  async redirects() {
    return [
      { source: "/workflows", destination: "/runs", permanent: false },
      { source: "/youtube/competitors", destination: "/youtube/inspiration", permanent: false },
    ];
  },
  // The browser only talks to this app's own origin. /api/v1 is passed through to the API, so the session cookie
  // stays first-party and the API's Origin check sees this app's address. API_URL is the API's internal address.
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${process.env.API_URL ?? "http://localhost:3001"}/api/v1/:path*` }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
