import type { TaskSpec } from './config.js';
import { git } from './util.js';

const TEST_RE = /(^|\/)(tests?|__tests__|spec)(\/|$)|\.(test|spec)\.[cm]?[jt]sx?$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$/i;

export interface TasksFromGitOptions {
  count?: number;
  verify?: string;
  scan?: number;
}

export function isTestPath(p: string): boolean {
  return TEST_RE.test(p);
}

/**
 * Turn recent commits into benchmark tasks (SWE-bench style):
 * - the workspace starts at the commit's parent,
 * - the prompt is the commit message,
 * - test files changed by the commit are hidden from the agent and restored before verification.
 * Only commits that touch both source and test files are used, so every task has a real check.
 */
export async function tasksFromGit(
  repo: string,
  { count = 5, verify = 'npm test', scan = 200 }: TasksFromGitOptions = {},
): Promise<TaskSpec[]> {
  const logOut = await git(repo, 'log', '--no-merges', `-n${scan}`, '--format=%H%x1f%s%x1f%b%x1e');
  const tasks: TaskSpec[] = [];
  for (const entry of logOut.split('\x1e').map((e) => e.trim()).filter(Boolean)) {
    if (tasks.length >= count) break;
    const [sha, subject, body] = entry.split('\x1f');
    const parent = await git(repo, 'rev-parse', `${sha}^`).catch(() => null);
    if (!parent) continue;
    const files = (await git(repo, 'diff', '--name-only', parent, sha)).split('\n').filter(Boolean);
    const tests = files.filter(isTestPath);
    const src = files.filter((f) => !isTestPath(f) && !/\.(md|txt|lock)$|package-lock\.json$/i.test(f));
    if (!tests.length || !src.length) continue;
    tasks.push({
      id: `${sha.slice(0, 7)}-${subject.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/-$/, '')}`,
      base: parent,
      prompt: [
        `Implement the following change in this repository.`,
        ``,
        `${subject}`,
        body?.trim() ? `\n${body.trim()}` : '',
        ``,
        `Files that will likely need changes: ${src.join(', ')}`,
        `Do not modify test files; hidden tests will verify your change.`,
      ].join('\n').replace(/\n{3,}/g, '\n\n'),
      verify,
      hiddenTests: { ref: sha, paths: tests },
    });
  }
  return tasks;
}
