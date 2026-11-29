import { spawn } from 'node:child_process';

export class TimeoutError extends Error {
  constructor(public what: string, public seconds: number) {
    super(`${what} was killed after ${seconds}s (timeout)`);
  }
}

export interface Deadline {
  /** Absolute time (ms since epoch) when the whole job must be dead. One deadline covers every process in a job. */
  at: number;
  seconds: number;
}

export const deadline = (seconds: number): Deadline => ({ at: Date.now() + seconds * 1000, seconds });

export interface RunResult {
  stdout: string;
  stderr: string;
}

/**
 * Run one program, with no shell. Arguments are an array, so nothing a job carries can become a command.
 * SIGKILL at the deadline, to the whole process group: FFmpeg gets no chance to finish a half-written file, a
 * renderer can't leave Chrome processes behind, and the scratch folder is removed afterward anyway.
 */
export function run(
  cmd: string,
  args: string[],
  o: { deadline: Deadline; cwd?: string; env?: NodeJS.ProcessEnv; onStdoutLine?: (line: string) => void },
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const left = o.deadline.at - Date.now();
    if (left <= 0) return reject(new TimeoutError(cmd, o.deadline.seconds));
    // `detached` makes the child its own process group, so one kill reaches Chrome and everything else it started.
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let buf = '';
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid!, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }, left);

    child.stdout.on('data', (d: Buffer) => {
      const s = d.toString();
      if (o.onStdoutLine) {
        buf += s;
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        lines.forEach(o.onStdoutLine);
      } else stdout += s;
    });
    // Keep the last 64 KB. FFmpeg can be chatty, and the useful lines (errors, summaries) come last.
    child.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-65_536);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (timedOut) return reject(new TimeoutError(cmd, o.deadline.seconds));
      if (code === 0) return resolve({ stdout, stderr });
      reject(new Error(`${cmd} exited with ${signal ?? code}: ${stderr.trim().split('\n').slice(-6).join('\n')}`));
    });
  });
}
