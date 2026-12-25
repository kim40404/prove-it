import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface RunOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
  input?: string;
  shell?: boolean;
  args?: string[];
}

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

export interface CopyDirOptions {
  exclude?: string[];
}

/**
 * Run a shell command. Never throws on non-zero exit; returns a result object.
 */
export function run(cmd: string, opts: RunOptions = {}): Promise<CommandResult> {
  const { cwd = process.cwd(), env = {}, timeoutMs = 0, input, args, shell } = opts;
  return new Promise((resolve) => {
    const started = Date.now();
    const useShell = !args || Boolean(shell);
    const child = spawn(cmd, args || [], {
      cwd,
      env: { ...process.env, ...env },
      shell: useShell,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        killTree(child);
      }, timeoutMs);
    }
    child.stdout.on('data', (d: Buffer | string) => {
      stdout += String(d);
      if (stdout.length > 20e6) stdout = stdout.slice(-10e6);
    });
    child.stderr.on('data', (d: Buffer | string) => {
      stderr += String(d);
      if (stderr.length > 5e6) stderr = stderr.slice(-2e6);
    });
    child.on('error', (err: Error) => {
      if (timer) clearTimeout(timer);
      resolve({ code: 127, stdout, stderr: stderr + String(err), timedOut, durationMs: Date.now() - started });
    });
    child.on('close', (code: number | null) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr, timedOut, durationMs: Date.now() - started });
    });
    if (input != null) child.stdin.write(input);
    child.stdin.end();
  });
}

function killTree(child: ChildProcess): void {
  try {
    if (process.platform === 'win32') {
      if (child.pid != null) {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      }
    } else {
      child.kill('SIGKILL');
    }
  } catch { /* ignore */ }
}

/** Run a git command, throw on failure. */
export async function git(cwd: string, ...args: string[]): Promise<string> {
  const r = await run('git', {
    cwd,
    args: ['-c', 'user.name=prove-it', '-c', 'user.email=prove-it@localhost', '-c', 'commit.gpgsign=false', ...args],
  });
  if (r.code !== 0) {
    throw new Error(`git ${args.join(' ')} failed (${r.code}): ${r.stderr.trim() || r.stdout.trim()}`);
  }
  return r.stdout.trim();
}

export function ensureDir(p: string): string {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function rmrf(p: string): void {
  try {
    fs.rmSync(p, { recursive: true, force: true, maxRetries: 3 });
  } catch { /* ignore */ }
}

export function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
}

export function slug(s: unknown): string {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
}

export function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function copyDir(src: string, dest: string, { exclude = [] }: CopyDirOptions = {}): void {
  fs.cpSync(src, dest, {
    recursive: true,
    filter: (s: string) => {
      const rel = path.relative(src, s);
      if (!rel) return true;
      const first = rel.split(path.sep)[0];
      return !exclude.includes(first);
    },
  });
}

export function log(...a: unknown[]): void {
  if (!process.env.PROVE_IT_QUIET) console.error(...a);
}
