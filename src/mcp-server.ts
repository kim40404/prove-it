import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import {
  analyze,
  type ExperimentAnalysis,
  type RunRecord,
  type VerdictKind,
} from './analyze.js';
import {
  CONFIG_FILE,
  ConfigValidationError,
  loadConfig,
  type ArmConfig,
  type ProveItConfig,
  type TaskSpec,
} from './config.js';
import { loadResults, planCells } from './run.js';
import { tasksFromGit } from './tasks.js';
import { isGitRepo } from './workspace.js';

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: JsonRpcErrorObject;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export interface McpToolCallResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface McpServerOptions {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  cwd?: string;
}

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

function getServerVersion(): string {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version?: string };
    return pkg.version ?? '0.1.2';
  } catch {
    return '0.1.2';
  }
}

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'prove_it_validate_config',
    description:
      'Validate a prove-it.config.json A/B benchmark config and return structured arms, tasks, planned run counts, and any validation errors.',
    inputSchema: {
      type: 'object',
      properties: {
        configPath: {
          type: 'string',
          description: 'Path to prove-it.config.json (defaults to "prove-it.config.json" in cwd).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'prove_it_extract_git_tasks',
    description:
      'Preview SWE-bench style held-out test tasks extracted from recent git commits using tasksFromGit.',
    inputSchema: {
      type: 'object',
      properties: {
        repoDir: {
          type: 'string',
          description: 'Path to the git repository (defaults to current working directory).',
        },
        count: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Maximum number of tasks to extract (default: 5).',
        },
        verifyCommand: {
          type: 'string',
          description: 'Shell command used to verify task completion (default: "npm test").',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'prove_it_summarize_results',
    description:
      'Read saved prove-it results (results.json, results.jsonl, summary.json, or run directory) and return the statistical verdict (PROVEN/MIXED/INCONCLUSIVE/WORSE/HURTS), pass rates, Wilson & bootstrap 95% CIs, and cost/token deltas.',
    inputSchema: {
      type: 'object',
      properties: {
        resultsPath: {
          type: 'string',
          description: 'Path to results.json, results.jsonl, summary.json, or a prove-it run output directory.',
        },
      },
      required: ['resultsPath'],
      additionalProperties: false,
    },
  },
];

function toolResult(payload: Record<string, unknown>, isError = false): McpToolCallResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

function callValidateConfig(args: Record<string, unknown>, cwd: string): McpToolCallResult {
  const rawPath = typeof args.configPath === 'string' && args.configPath.trim() ? args.configPath.trim() : CONFIG_FILE;
  const resolvedPath = path.resolve(cwd, rawPath);

  try {
    const cfg = loadConfig(resolvedPath);
    const cells = planCells(cfg);
    return toolResult({
      valid: true,
      configPath: resolvedPath,
      repo: cfg.repo,
      agent: cfg.agent,
      model: cfg.model,
      runsPerArm: cfg.runsPerArm,
      parallel: cfg.parallel,
      compareTo: cfg.compareTo,
      totalPlannedRuns: cells.length,
      arms: cfg.arms.map((a) => ({
        name: a.name,
        type: a.type,
        source: a.source ?? a.path ?? null,
      })),
      tasks: cfg.tasks.map((t) => ({
        id: t.id,
        prompt: t.prompt,
        verify: t.verify,
        base: t.base ?? 'HEAD',
        hiddenTests: t.hiddenTests ?? null,
      })),
      errors: [],
    });
  } catch (e: unknown) {
    if (e instanceof ConfigValidationError) {
      return toolResult({
        valid: false,
        configPath: resolvedPath,
        arms: [],
        tasks: [],
        errors: e.validation,
      });
    }
    const msg = e instanceof Error ? e.message : String(e);
    return toolResult(
      {
        valid: false,
        configPath: resolvedPath,
        arms: [],
        tasks: [],
        errors: [msg],
      },
      true,
    );
  }
}

async function callExtractGitTasks(args: Record<string, unknown>, cwd: string): Promise<McpToolCallResult> {
  const rawRepo = typeof args.repoDir === 'string' && args.repoDir.trim() ? args.repoDir.trim() : '.';
  const repoDir = path.resolve(cwd, rawRepo);
  const rawCount = typeof args.count === 'number' ? Math.floor(args.count) : 5;
  const count = Number.isFinite(rawCount) && rawCount >= 1 ? rawCount : 5;
  const verifyCommand =
    typeof args.verifyCommand === 'string' && args.verifyCommand.trim()
      ? args.verifyCommand.trim()
      : 'npm test';

  if (!(await isGitRepo(repoDir))) {
    return toolResult(
      {
        repoDir,
        count: 0,
        verifyCommand,
        tasks: [],
        error: `Directory is not a git repository: ${repoDir}`,
      },
      true,
    );
  }

  const tasks: TaskSpec[] = await tasksFromGit(repoDir, { count, verify: verifyCommand });
  return toolResult({
    repoDir,
    count: tasks.length,
    verifyCommand,
    tasks,
  });
}

function loadAnalysisFromResultsPath(targetPath: string): ExperimentAnalysis {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Results path not found: ${targetPath}`);
  }

  let records: RunRecord[] | null = null;
  let cfgHint: Partial<Pick<ProveItConfig, 'arms' | 'compareTo' | 'tasks'>> | null = null;
  let baseDir = targetPath;

  const stat = fs.statSync(targetPath);
  if (stat.isDirectory()) {
    const jsonlFile = path.join(targetPath, 'results.jsonl');
    const jsonFile = path.join(targetPath, 'results.json');
    const summaryFile = path.join(targetPath, 'summary.json');
    if (fs.existsSync(jsonlFile)) {
      records = loadResults(targetPath);
    } else if (fs.existsSync(jsonFile)) {
      return loadAnalysisFromResultsPath(jsonFile);
    } else if (fs.existsSync(summaryFile)) {
      const parsedSummary = JSON.parse(fs.readFileSync(summaryFile, 'utf8')) as {
        analysis?: ExperimentAnalysis;
      };
      if (parsedSummary.analysis) return parsedSummary.analysis;
      throw new Error(`Invalid summary.json in ${targetPath}`);
    } else {
      throw new Error(`No results.jsonl, results.json, or summary.json found in ${targetPath}`);
    }
  } else {
    baseDir = path.dirname(targetPath);
    const text = fs.readFileSync(targetPath, 'utf8').trim();
    if (!text) {
      throw new Error(`Results file is empty: ${targetPath}`);
    }
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) {
        records = parsed as RunRecord[];
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (obj.analysis && typeof obj.analysis === 'object') {
          return obj.analysis as ExperimentAnalysis;
        }
        if (Array.isArray(obj.results)) {
          records = obj.results as RunRecord[];
          if (obj.config && typeof obj.config === 'object') {
            cfgHint = obj.config as Partial<Pick<ProveItConfig, 'arms' | 'compareTo' | 'tasks'>>;
          } else {
            cfgHint = {
              arms: Array.isArray(obj.arms) ? (obj.arms as ProveItConfig['arms']) : undefined,
              compareTo: typeof obj.compareTo === 'string' ? obj.compareTo : undefined,
              tasks: Array.isArray(obj.tasks) ? (obj.tasks as ProveItConfig['tasks']) : undefined,
            };
          }
        }
      }
    } catch {
      // Fall back to newline-delimited JSONL
      records = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l) as RunRecord);
    }
  }

  if (!records) {
    throw new Error(`Unrecognized results payload in ${targetPath}`);
  }

  if (!cfgHint) {
    const siblingCfg = path.join(baseDir, 'config.json');
    if (fs.existsSync(siblingCfg)) {
      cfgHint = JSON.parse(fs.readFileSync(siblingCfg, 'utf8')) as Partial<
        Pick<ProveItConfig, 'arms' | 'compareTo' | 'tasks'>
      >;
    }
  }

  const uniqueArmNames = Array.from(new Set(records.map((r) => r.arm)));
  const arms: ReadonlyArray<Pick<ArmConfig, 'name'>> =
    cfgHint?.arms && cfgHint.arms.length > 0
      ? cfgHint.arms
      : uniqueArmNames.map((name) => ({ name }));

  const compareTo =
    cfgHint?.compareTo && arms.some((a) => a.name === cfgHint.compareTo)
      ? cfgHint.compareTo
      : arms.find((a) => a.name === 'baseline')?.name ?? arms[0]?.name ?? 'baseline';

  const uniqueTaskIds = Array.from(new Set(records.map((r) => r.task).filter(Boolean)));
  const tasks =
    cfgHint?.tasks && cfgHint.tasks.length > 0
      ? cfgHint.tasks
      : uniqueTaskIds.map((id) => ({ id }));

  return analyze(records, { arms, compareTo, tasks });
}

function callSummarizeResults(args: Record<string, unknown>, cwd: string): McpToolCallResult {
  if (typeof args.resultsPath !== 'string' || !args.resultsPath.trim()) {
    return toolResult({ error: '"resultsPath" is required and must be a non-empty string.' }, true);
  }
  const resolvedPath = path.resolve(cwd, args.resultsPath.trim());
  try {
    const analysis = loadAnalysisFromResultsPath(resolvedPath);
    const armSummaries = Object.fromEntries(
      Object.entries(analysis.summary).map(([armName, s]) => [
        armName,
        {
          runs: s.runs,
          passes: s.passes,
          errors: s.errors,
          passRate: s.passRate.p,
          wilson95Ci: [s.passRate.lo, s.passRate.hi],
          meanCostUsd: s.costUsd.mean,
          meanTokens: s.totalTokens.mean,
          meanLinesChanged: s.linesChanged.mean,
          meanDurationMs: s.durationMs.mean,
        },
      ]),
    );

    const comparisons = Object.fromEntries(
      Object.entries(analysis.comparisons).map(([armName, comp]) => [
        armName,
        {
          verdict: comp.verdict,
          headline: comp.headline,
          passRateDelta: {
            diff: comp.passed.diff,
            bootstrap95Ci: [comp.passed.lo, comp.passed.hi],
            outcome: comp.passed.outcome,
          },
          costUsdDelta: {
            diff: comp.costUsd.diff,
            rel: comp.costUsd.rel,
            bootstrap95Ci: [comp.costUsd.lo, comp.costUsd.hi],
            outcome: comp.costUsd.outcome,
          },
          tokensDelta: {
            diff: comp.totalTokens.diff,
            rel: comp.totalTokens.rel,
            bootstrap95Ci: [comp.totalTokens.lo, comp.totalTokens.hi],
            outcome: comp.totalTokens.outcome,
          },
          linesChangedDelta: {
            diff: comp.linesChanged.diff,
            rel: comp.linesChanged.rel,
            bootstrap95Ci: [comp.linesChanged.lo, comp.linesChanged.hi],
            outcome: comp.linesChanged.outcome,
          },
          durationMsDelta: {
            diff: comp.durationMs.diff,
            rel: comp.durationMs.rel,
            bootstrap95Ci: [comp.durationMs.lo, comp.durationMs.hi],
            outcome: comp.durationMs.outcome,
          },
        },
      ]),
    );

    const primaryCandidate = Object.values(analysis.comparisons)[0];
    const primaryVerdict: VerdictKind = primaryCandidate?.verdict ?? 'INCONCLUSIVE';

    return toolResult({
      resultsPath: resolvedPath,
      compareTo: analysis.compareTo,
      totalRuns: analysis.totalRuns,
      verdict: primaryVerdict,
      headline: primaryCandidate?.headline ?? 'no candidate comparison arm',
      arms: armSummaries,
      comparisons,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return toolResult({ resultsPath: resolvedPath, error: msg }, true);
  }
}

export async function handleMcpMessage(
  raw: unknown,
  { cwd = process.cwd() }: { cwd?: string } = {},
): Promise<JsonRpcResponse | null> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const msg = raw as Partial<JsonRpcRequest>;
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  const id: JsonRpcId = hasId ? (msg.id ?? null) : null;

  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    if (!hasId) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    };
  }

  // Notifications have no id and MUST NOT receive a response on stdout.
  if (!hasId) {
    return null;
  }

  const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Record<
    string,
    unknown
  >;

  switch (msg.method) {
    case 'initialize': {
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      const negotiated = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
        ? requested
        : DEFAULT_PROTOCOL_VERSION;
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiated,
          capabilities: {
            tools: {
              listChanged: false,
            },
          },
          serverInfo: {
            name: 'prove-it',
            version: getServerVersion(),
          },
        },
      };
    }

    case 'ping':
      return {
        jsonrpc: '2.0',
        id,
        result: {},
      };

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };

    case 'tools/call': {
      const toolName = params.name;
      if (typeof toolName !== 'string' || !toolName) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Invalid params: missing tool "name"' },
        };
      }
      const toolArgs =
        params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};

      if (toolName === 'prove_it_validate_config') {
        return { jsonrpc: '2.0', id, result: callValidateConfig(toolArgs, cwd) };
      }
      if (toolName === 'prove_it_extract_git_tasks') {
        return { jsonrpc: '2.0', id, result: await callExtractGitTasks(toolArgs, cwd) };
      }
      if (toolName === 'prove_it_summarize_results') {
        return { jsonrpc: '2.0', id, result: callSummarizeResults(toolArgs, cwd) };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown tool: "${toolName}"` },
      };
    }

    default:
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${msg.method}` },
      };
  }
}

/**
 * Start the newline-delimited JSON-RPC 2.0 MCP server over stdio.
 * Writes strictly JSON-RPC messages to `output` (default `process.stdout`).
 */
export async function startMcpServer(options: McpServerOptions = {}): Promise<void> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const cwd = path.resolve(options.cwd ?? process.cwd());

  const rl = createInterface({
    input,
    crlfDelay: Infinity,
    terminal: false,
  });

  const send = (payload: JsonRpcResponse | JsonRpcResponse[]): void => {
    output.write(JSON.stringify(payload) + '\n');
  };

  let chain = Promise.resolve();

  rl.on('line', (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;

    chain = chain.then(async () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        send({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error: invalid JSON' },
        });
        return;
      }

      if (Array.isArray(parsed)) {
        if (parsed.length === 0) {
          send({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32600, message: 'Invalid Request: empty batch' },
          });
          return;
        }
        const responses: JsonRpcResponse[] = [];
        for (const item of parsed) {
          const resp = await handleMcpMessage(item, { cwd });
          if (resp) responses.push(resp);
        }
        if (responses.length > 0) send(responses);
        return;
      }

      const response = await handleMcpMessage(parsed, { cwd });
      if (response) send(response);
    });
  });

  await new Promise<void>((resolve) => {
    rl.on('close', () => {
      void chain.then(resolve, resolve);
    });
  });
}
