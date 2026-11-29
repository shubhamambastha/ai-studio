import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A fake NAS: `footage/` and `renders/` under a temp folder, with clips made by FFmpeg's own test sources. */
export function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'media-test-'));
  for (const d of ['footage', 'broll', 'renders']) mkdirSync(join(root, d));
  const ff = (...a: string[]) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'pipe' });
  const enc = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-shortest'];

  // 10 s, 1280x720, 25 fps, a 440 Hz tone at about -20 dBFS. The frame counter changes every frame.
  ff('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:duration=10', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=10', '-af', 'volume=-14dB', ...enc, join(root, 'footage/tone-10s.mp4'));

  // 9 s: the middle 3 s (from 3.0 to 6.0) are black, with tone running throughout.
  ff('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:duration=9', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=9',
    '-vf', "drawbox=enable='between(t,3,6)':x=0:y=0:w=iw:h=ih:color=black:t=fill", ...enc, join(root, 'footage/black-middle.mp4'));

  // 8 s with silence from 3 to 6.
  ff('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=8',
    '-af', "volume=enable='between(t,3,6)':volume=0", ...enc, join(root, 'footage/silence-3s.mp4'));

  // Video only.
  ff('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'footage/no-audio.mp4'));

  writeFileSync(join(root, 'footage/captions.srt'), '1\n00:00:01,000 --> 00:00:03,000\nHello caption\n\n2\n00:00:05,000 --> 00:00:07,000\nSecond line\n');
  return root;
}

export const hasFilter = (name: string) => {
  const out = execFileSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' });
  return new RegExp(`\\s${name}\\s`).test(out);
};

/** Whether HyperFrames can find a Chrome to render with. The image has one; a laptop may not. */
export const hasChrome = () => {
  try {
    const bin = new URL('../node_modules/hyperframes/bin/hyperframes.mjs', import.meta.url).pathname;
    const path = execFileSync(process.execPath, [bin, 'browser', 'path'], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1' } }).trim().split('\n').pop()!;
    process.env.HYPERFRAMES_BROWSER_PATH ||= path; // the worker needs it set, as the image does
    return true;
  } catch {
    return false;
  }
};
