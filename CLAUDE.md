# CLAUDE.md — Project Conventions

This repo is a submission for the **Claude Code Hackathon Scenario 4 (Data & Analytics)**. The domain is logistics; the contested metric is **On-Time Delivery (OTD)**.

## What this project does

Replaces 40 disagreeing dashboards with one definition, one calculation engine, and one dashboard. Builds an MCP server over the semantic layer so a fresh Claude session can answer plain-English questions about OTD on the first try.

## Source of truth

`definitions/otd/v{X.Y.Z}.yaml` is the **first-class citizen** of this codebase. Every engine result, API response, dashboard tile and NL answer **must carry the definition version** that produced it. If a calculation cannot be tagged with a version, it is a bug.

The current canonical definition is `otd@v1.0.0`. See `decisions/0001-otd-canonical-definition.md` for the rationale.

## Layout

| Path | Purpose |
|---|---|
| `definitions/otd/` | Versioned metric definitions (YAML). Read-only at runtime. |
| `decisions/` | ADRs. One file per material call. Append, don't rewrite. |
| `engine/` | Pure-TS calculator. No I/O. Importable from `app/` and `mcp-server/`. |
| `app/` | Next.js 15 App Router. UI + API route handlers. |
| `data/generators/` | Synthetic data generation (The Mess). |
| `data/samples/` | Generated samples (gitignored). |
| `evals/` | The Scorecard: golden-set Q&A + harness. |
| `mcp-server/` | MCP tools over the semantic layer (The Question). |

## Conventions

**Engine**
- Pure functions. Never read files or hit network from inside `engine/`.
- Inputs are typed (Zod schemas in `engine/src/types.ts`).
- Every output struct includes `{ definition_version: 'otd@v1.0.0' }`.

**Definitions**
- Never edit a published version. Bump to `v1.1.0` (or `v2.0.0` for breaking changes) instead.
- Always update boundary examples *before* changing logic — they are the test inputs.

**Tests**
- `engine/tests/reconciliation/*.test.ts` is the comparison table (rows = edge cases, columns = the 5 definitions). This is **The Reconciliation** artifact — keep it readable, not just runnable.
- Boundary examples in `definitions/otd/v*.yaml` are the authoritative test inputs for unit tests.

**Refusal beats false confidence**
- The NL/eval layer's `false_confidence_rate` is the single most-watched number. Confident-and-wrong is the failure mode that loses trust. When in doubt, the system refuses with a reason.

**Hooks (when added)**
- `PostToolUse` for deterministic PII redaction in row-level drill-downs.
- Document each hook with an ADR explaining why it is deterministic and not prompt-based.

## What not to do

- Don't bury calculation logic in SQL or BI views. The engine is the only place numbers are produced.
- Don't add a "miscellaneous" outcome bucket. New cases either fit `on_time / late / excluded` or trigger a definition bump.
- Don't make the dashboard prettier before The Reconciliation table exists. Reconciliation wins the room; polish doesn't.
- Don't trust the LLM to redact PII. Use the deterministic hook.
