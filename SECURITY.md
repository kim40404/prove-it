# Security Policy

## Supported Versions

Security updates and patches are actively provided for the following release series:

| Version | Supported |
|---|---|
| `0.1.x` | :white_check_mark: Yes |
| `< 0.1.0` | :x: No |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

Instead, please report vulnerabilities privately via GitHub Security Advisories:

- **Private Advisory Submission:** <https://github.com/kim40404/prove-it/security/advisories/new>

### What to Include

- Affected `prove-it-cli` version, Node.js version, and operating system
- Minimal reproduction configuration (`prove-it.config.json`) or MCP payload demonstrating the issue
- Impact assessment (e.g., command injection, path traversal outside workspace/worktree, or credential exposure)

### Response SLA & Disclosure Timeline

- **Initial acknowledgment:** within **48 hours** of submission
- **Triage & severity confirmation:** within **5 business days**
- **Patch & coordinated advisory publication:** target within **14 days** for high/critical issues

## Execution Model & Sandboxing Scope

By design, `prove-it` executes user-configured headless coding agents (`claude`, `codex`, or custom `agentCommand`) and verification commands (`verify`) inside ephemeral `git worktree` checkouts. Ephemeral worktrees isolate your repository's working tree and uncommitted changes, **not** your host operating system kernel or network. Only benchmark skills, `CLAUDE.md` files, and MCP servers from sources you trust, or run `prove-it` inside a container or disposable VM when evaluating untrusted third-party configurations.
