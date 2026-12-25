import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ArmConfig, HiddenTestsSpec, ProveItConfig, TaskSpec } from './config.js';
import { git, run, ensureDir, rmrf, copyDir, slug, log } from './util.js';

/** Instruction files removed from every workspace so the baseline is truly clean. */
export const STRIP: readonly string[] = [
  'CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', 'GEMINI.md', '.cursorrules',
  '.claude/CLAUDE.md', '.claude/skills', '.cursor/rules', '.github/copilot-instructions.md',
];

export type WorkspaceMode = 'worktree' | 'copy';

export interface WorkspaceHandle {
  dir: string;
  setupSha: string;
  mode: WorkspaceMode;
  cleanup: () => Promise<void>;
}

export interface CreateWorkspaceParams {
  cfg: ProveItConfig;
  task: TaskSpec;
  arm: ArmConfig;
  runIndex: number;
  root: string;
  skillCache?: string;
}

export interface ApplyArmParams {
  cfg: Pick<ProveItConfig, 'agent'>;
  arm: ArmConfig;
  dir: string;
  skillCache?: string;
}

export interface GithubSourceSpec {
  owner: string;
  repo: string;
  sub: string;
  ref: string | null;
}

export interface ResolvedSkill {
  name: string;
  dir: string;
}

export interface DiffStatsResult {
  added: number;
  removed: number;
  changed: number;
  files: number;
  patch: string;
}

// Serialize worktree add/remove: parallel runs would otherwise race on the repo's git locks.
let repoLock: Promise<unknown> = Promise.resolve();
export function withRepoLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = repoLock.then(fn, fn);
  repoLock = next.catch(() => {});
  return next;
}

export async function isGitRepo(dir: string): Promise<boolean> {
  const r = await run('git', { cwd: dir, args: ['rev-parse', '--show-toplevel'] });
  if (r.code !== 0 || !r.stdout.trim()) return false;
  try {
    return path.relative(fs.realpathSync.native(r.stdout.trim()), fs.realpathSync.native(dir)) === '';
  } catch {
    return false;
  }
}

/**
 * Create an isolated workspace for one (task, arm, run) cell.
 * Returns { dir, setupSha, mode, cleanup() }.
 */
export async function createWorkspace({
  cfg,
  task,
  arm,
  runIndex,
  root,
  skillCache,
}: CreateWorkspaceParams): Promise<WorkspaceHandle> {
  const dir = path.join(root, `${slug(task.id)}__${slug(arm.name)}__${runIndex}`);
  rmrf(dir);
  ensureDir(path.dirname(dir));
  const repoIsGit = await isGitRepo(cfg.repo);
  let mode: WorkspaceMode;
  if (repoIsGit) {
    const base = task.base || 'HEAD';
    await withRepoLock(() => git(cfg.repo, 'worktree', 'add', '--detach', dir, base));
    mode = 'worktree';
  } else {
    copyDir(cfg.repo, dir, { exclude: ['.git', 'node_modules', '.prove-it'] });
    await git(dir, 'init', '-q');
    await git(dir, 'add', '-A');
    await git(dir, 'commit', '-q', '--allow-empty', '-m', 'prove-it: base snapshot');
    mode = 'copy';
  }

  // Share dependencies instead of reinstalling them for every run.
  const srcModules = path.join(cfg.repo, 'node_modules');
  const dstModules = path.join(dir, 'node_modules');
  if (cfg.linkNodeModules && fs.existsSync(srcModules) && !fs.existsSync(dstModules)) {
    try {
      fs.symlinkSync(srcModules, dstModules, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      log(`  ! could not link node_modules: ${msg}`);
    }
  }

  for (const rel of cfg.strip || STRIP) rmrf(path.join(dir, rel));
  await applyArm({ cfg, arm, dir, skillCache });

  if (cfg.setup) {
    const r = await run(cfg.setup, { cwd: dir, timeoutMs: cfg.timeoutSec * 1000 });
    if (r.code !== 0) throw new Error(`setup command failed in ${dir}:\n${r.stderr || r.stdout}`);
  }

  await git(dir, 'add', '-A', '--', '.', ':(exclude)node_modules');
  await git(dir, 'commit', '-q', '--allow-empty', '--no-verify', '-m', `prove-it: arm ${arm.name}`);
  const setupSha = await git(dir, 'rev-parse', 'HEAD');

  const cleanup = async (): Promise<void> => {
    if (mode === 'worktree') {
      await withRepoLock(async () => {
        const r = await run('git', { cwd: cfg.repo, args: ['worktree', 'remove', '--force', dir] });
        if (r.code !== 0) rmrf(dir);
        await run('git', { cwd: cfg.repo, args: ['worktree', 'prune'] });
      });
    } else {
      rmrf(dir);
    }
  };
  return { dir, setupSha, mode, cleanup };
}

export async function applyArm({ cfg, arm, dir, skillCache }: ApplyArmParams): Promise<void> {
  switch (arm.type) {
    case 'baseline':
      return;
    case 'claude-md': {
      if (!arm.path || !fs.existsSync(arm.path)) {
        throw new Error(`Arm "${arm.name}": CLAUDE.md not found at ${arm.path}`);
      }
      const text = fs.readFileSync(arm.path, 'utf8');
      fs.writeFileSync(path.join(dir, 'CLAUDE.md'), text);
      fs.writeFileSync(path.join(dir, 'AGENTS.md'), text);
      return;
    }
    case 'skill': {
      if (!arm.source) {
        throw new Error(`Arm "${arm.name}": missing skill source`);
      }
      const skills = await resolveSkills(arm.source, skillCache);
      if (!skills.length) throw new Error(`Arm "${arm.name}": no SKILL.md found in ${arm.source}`);
      const agentsMd: string[] = [];
      for (const s of skills) {
        const target = path.join(dir, '.claude', 'skills', s.name);
        ensureDir(path.dirname(target));
        copyDir(s.dir, target, { exclude: ['.git'] });
        agentsMd.push(`<!-- skill: ${s.name} -->\n${fs.readFileSync(path.join(s.dir, 'SKILL.md'), 'utf8')}`);
      }
      if (arm.withClaudeMd) {
        if (!arm.claudeMdPath || !fs.existsSync(arm.claudeMdPath)) {
          throw new Error(`Arm "${arm.name}": CLAUDE.md not found at ${arm.claudeMdPath}`);
        }
        fs.writeFileSync(path.join(dir, 'CLAUDE.md'), fs.readFileSync(arm.claudeMdPath, 'utf8'));
      }
      // Codex and other agents do not read .claude/skills: give them the same text via AGENTS.md.
      if (cfg.agent !== 'claude') {
        const prefix = arm.withClaudeMd && arm.claudeMdPath
          ? fs.readFileSync(arm.claudeMdPath, 'utf8') + '\n\n'
          : '';
        fs.writeFileSync(path.join(dir, 'AGENTS.md'), prefix + agentsMd.join('\n\n'));
      }
      return;
    }
    case 'files': {
      for (const [rel, src] of Object.entries(arm.files || {})) {
        const dst = path.join(dir, rel);
        ensureDir(path.dirname(dst));
        const st = fs.statSync(src);
        if (st.isDirectory()) copyDir(src, dst);
        else fs.copyFileSync(src, dst);
      }
      return;
    }
    default:
      throw new Error(`Unknown arm type ${(arm as { type?: string }).type}`);
  }
}

/** Parse "owner/repo[/sub/path][#ref]". */
export function parseGithubSource(src: string): GithubSourceSpec | null {
  const [spec, ref] = src.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').split('#');
  const parts = spec.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  let sub = parts.slice(2);
  if (sub[0] === 'tree' || sub[0] === 'blob') sub = sub.slice(2); // github web URLs: /tree/<branch>/...
  return { owner: parts[0], repo: parts[1], sub: sub.join('/'), ref: ref || null };
}

/** Resolve a skill source to a list of {name, dir}. Remote sources are shallow-cloned once and cached. */
export async function resolveSkills(source: string, cacheDir = defaultCacheDir()): Promise<ResolvedSkill[]> {
  let base: string;
  if (fs.existsSync(source)) {
    base = source;
  } else {
    const gh = parseGithubSource(source);
    if (!gh) throw new Error(`Skill source "${source}" is neither a local folder nor "owner/repo[/path]"`);
    const dest = path.join(cacheDir, `${gh.owner}__${gh.repo}${gh.ref ? '__' + slug(gh.ref) : ''}`);
    if (!fs.existsSync(path.join(dest, '.git'))) {
      ensureDir(cacheDir);
      log(`  ↓ cloning github.com/${gh.owner}/${gh.repo}${gh.ref ? '#' + gh.ref : ''}`);
      const args = [
        'clone',
        '--depth',
        '1',
        ...(gh.ref ? ['--branch', gh.ref] : []),
        `https://github.com/${gh.owner}/${gh.repo}.git`,
        dest,
      ];
      const r = await run('git', { args });
      if (r.code !== 0) throw new Error(`Could not clone ${gh.owner}/${gh.repo}: ${r.stderr.trim()}`);
    }
    base = path.join(dest, gh.sub);
    if (!fs.existsSync(base)) throw new Error(`Path "${gh.sub}" not found in ${gh.owner}/${gh.repo}`);
  }
  return findSkillDirs(base);
}

export function findSkillDirs(base: string, depth = 0): ResolvedSkill[] {
  if (fs.existsSync(path.join(base, 'SKILL.md'))) {
    return [{ name: skillName(base), dir: base }];
  }
  if (depth >= 4) return [];
  const out: ResolvedSkill[] = [];
  for (const e of fs.readdirSync(base, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
    out.push(...findSkillDirs(path.join(base, e.name), depth + 1));
  }
  return out;
}

function skillName(dir: string): string {
  const text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
  const m = text.match(/^---[\s\S]*?^name:\s*["']?([^"'\n]+)["']?\s*$[\s\S]*?^---/m);
  return slug(m ? m[1].trim() : path.basename(dir));
}

export function defaultCacheDir(): string {
  return path.join(os.homedir(), '.cache', 'prove-it', 'skills');
}

/** Lines added/removed by the agent, excluding prove-it setup files. */
export async function diffStats(dir: string, setupSha: string): Promise<DiffStatsResult> {
  await git(dir, 'add', '-A', '--', '.', ':(exclude)node_modules');
  const out = await git(dir, 'diff', '--cached', '--numstat', setupSha);
  let added = 0;
  let removed = 0;
  let files = 0;
  for (const line of out.split('\n').filter(Boolean)) {
    const [a, r] = line.split('\t');
    files++;
    if (a !== '-') added += Number(a);
    if (r !== '-') removed += Number(r);
  }
  const patch = await git(dir, 'diff', '--cached', setupSha);
  return { added, removed, changed: added + removed, files, patch };
}

/** Restore hidden test files from a git ref of the source repo (SWE-bench style). */
export async function restoreHiddenTests(
  cfg: Pick<ProveItConfig, 'repo'>,
  dir: string,
  hidden: HiddenTestsSpec,
): Promise<void> {
  for (const p of hidden.paths) {
    const r = await run('git', { cwd: cfg.repo, args: ['show', `${hidden.ref}:${p}`] });
    const dst = path.join(dir, p);
    if (r.code !== 0) {
      rmrf(dst); // file was deleted at that ref
      continue;
    }
    ensureDir(path.dirname(dst));
    fs.writeFileSync(dst, r.stdout);
  }
}
