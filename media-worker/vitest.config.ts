import { defineConfig } from 'vitest/config';

// FFmpeg runs are real, so give them room. Tests skip what the local FFmpeg build can't do.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 60_000 } });
