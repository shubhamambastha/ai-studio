# Part 9, step 1. FFmpeg comes from Debian bookworm: GPL build with libx264 and libass (subtitles). Check
# `ffmpeg -buildconf` and its licence before you ship a render built here (docs/build/09-video-worker.md, "Risks").
FROM node:22.23.2-bookworm-slim AS base
ARG MEDIA_UID=10001
# Fonts: DejaVu has the widest coverage of the free ones. Add your brand fonts here and in the template.
# Chromium is what HyperFrames renders titles and lower thirds in (step 11). Debian's build runs on both amd64 and
# arm64, and installing it here means the running worker never downloads anything.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core chromium \
 && rm -rf /var/lib/apt/lists/* \
 && ffmpeg -version | head -1 && ffprobe -version | head -1 \
 && ffmpeg -hide_banner -filters | grep -q ' subtitles ' \
 && chromium --version \
 && groupadd -g ${MEDIA_UID} media && useradd -u ${MEDIA_UID} -g media -m media
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY templates ./templates
RUN npm run build

# docker build --target test -t media-worker-test . && docker run --rm --cpus 2 --memory 2g media-worker-test
FROM build AS test
ENV HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium
COPY vitest.config.ts ./
COPY test ./test
COPY scripts ./scripts
CMD ["npx", "vitest", "run"]

FROM base AS runtime
ENV NODE_ENV=production HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER media
CMD ["node", "dist/src/main.js"]
