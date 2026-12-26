export {
  CONFIG_FILE,
  AGENTS,
  ARM_TYPES,
  DEFAULTS,
  ConfigValidationError,
  loadConfig,
  normalizeConfig,
  isLocalPath,
  exampleConfig,
  type AgentKind,
  type ArmType,
  type HiddenTestsSpec,
  type TaskSpec,
  type TaskInput,
  type ArmConfig,
  type ProveItConfig,
  type ProveItConfigInput,
  type ExampleConfigOptions,
} from './config.js';

export {
  planCells,
  runOneCell,
  runExperiment,
  loadResults,
  type ExperimentCell,
  type RunOneCellParams,
  type RunExperimentOptions,
  type ExperimentRunOutput,
} from './run.js';

export {
  METRICS,
  analyze,
  analyzeResults,
  verdict,
  headline,
  type MetricKey,
  type NumericMetricKey,
  type MetricFormat,
  type VerdictKind,
  type MetricSpec,
  type RunRecord,
  type MetricSummary,
  type ArmSummary,
  type MetricComparison,
  type ArmMetricComparisons,
  type ArmComparison,
  type TaskArmSummary,
  type PerTaskSummary,
  type ExperimentAnalysis,
  type AnalyzeOptions,
} from './analyze.js';

export {
  fmt,
  renderMarkdown,
  renderHtml,
  renderBadge,
  writeReports,
  generateReports,
  type ArmMeta,
  type ExperimentMeta,
  type WrittenReports,
} from './report.js';

export {
  MIN_N,
  mean,
  median,
  stdev,
  wilson,
  mulberry32,
  bootstrapDiff,
  judge,
  type WilsonInterval,
  type BootstrapOptions,
  type BootstrapInterval,
  type OutcomeJudgment,
} from './stats.js';

export {
  isTestPath,
  tasksFromGit,
  type TasksFromGitOptions,
} from './tasks.js';

export {
  STRIP,
  withRepoLock,
  isGitRepo,
  createWorkspace,
  applyArm,
  parseGithubSource,
  resolveSkills,
  findSkillDirs,
  defaultCacheDir,
  diffStats,
  restoreHiddenTests,
  type WorkspaceMode,
  type WorkspaceHandle,
  type CreateWorkspaceParams,
  type ApplyArmParams,
  type GithubSourceSpec,
  type ResolvedSkill,
  type DiffStatsResult,
} from './workspace.js';

export {
  runAgent,
  claudeArgs,
  parseClaudeJson,
  parseCodexJsonl,
  parseCommandStdout,
  type ClaudeArgsOptions,
  type ParsedAgentMetrics,
  type AgentRunResult,
  type RunAgentParams,
} from './runners.js';

export {
  runWizard,
  detectTestCommand,
  type WizardOptions,
} from './wizard.js';

export {
  MCP_TOOLS,
  handleMcpMessage,
  startMcpServer,
  type JsonRpcId,
  type JsonRpcRequest,
  type JsonRpcErrorObject,
  type JsonRpcResponse,
  type McpToolDefinition,
  type McpToolCallResult,
  type McpServerOptions,
} from './mcp-server.js';
