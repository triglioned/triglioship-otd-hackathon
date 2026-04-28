# ADR-0002: Deterministic PII Redaction in Code, Not in Prompt

- **Status:** Accepted
- **Date:** 2026-04-28
- **Decision-makers:** DomenicoT (Architect)

## Context

Customer identifiers leave the trust boundary in three places:

- **MCP responses** (`explain_calculation` returns per-order detail).
- **Dashboard API responses** (the "Top 10 Customers" rollup at `/api/dashboard`).
- **Logs and exports** (future: CSV download of the reconciliation table).

In the current synthetic dataset there is no real PII — customer IDs are generated like `CUST-USEast-B2C-03`. But the architecture has to behave as if there were, because:

1. The hackathon scenario explicitly calls for "a `PostToolUse` hook that redacts PII deterministically beats trusting the prompt to do it" (Challenge 8).
2. A future swap to a real dataset (or a live system) must not require re-thinking the redaction layer.

The choice is **where** the redaction happens, and **how**.

## Decision

Redaction is a **pure function in the engine**, applied at the API boundary by every callsite that emits a customer identifier.

- **Where it lives:** `engine/src/redact.ts`, exported from `@engine/index`. Every consumer (MCP server, Next.js API routes, future CSV exporter) imports the same function. There is one redactor, not three.
- **What it produces:** `redactCustomerId("CUST-USEast-B2C-03") → "C-J1TNS8"`. Six characters of base-36, deterministic via FNV-1a 32-bit hash. Same input → same output forever; the same anonymous label can be referenced across responses without any agent or human seeing the original ID.
- **What it is NOT:** not a security primitive. FNV-1a is non-cryptographic; it is a labelling function. Anyone with the source set can rebuild the mapping. That is acceptable for an internal anonymization layer; it is not acceptable for compliance-grade tokenization.
- **When to apply it:** every time a customer identifier is rendered into a response payload. The redactor is called by the producer of the response, not the consumer. The agent never sees raw IDs.

## Why deterministic code, not prompt-time redaction

Three reasons.

1. **The agent will leak under pressure.** A system prompt that says "do not show customer IDs" is one creative user request away from showing them. Deterministic redaction at the data layer cannot be talked out of.
2. **Probabilistic vs deterministic is a cert distinction we want to honor.** Hooks (and pure code) are deterministic guardrails. Prompts are probabilistic preferences. PII handling is the canonical case where deterministic wins — the cost of a single leak is much higher than the cost of strict redaction.
3. **One source of truth.** A single function called from every emit site means a single audit. Adding a fourth surface (CSV export) means importing the function, not copy-pasting prompt text.

## Consequences

**Positive**
- Identical anonymous label across MCP, dashboard, future exports — joinable without exposure.
- Adding a new emit surface is one import, not a new policy review.
- Eval and audit can verify a single function rather than auditing prompts.

**Negative / accepted tradeoffs**
- Six-character labels may collide on very large customer bases (~16M). For TriglioShip's scale (~thousands of distinct customers) this is well below the birthday-paradox threshold. If the dataset grows past ~64K customers we'll widen the label.
- Determinism means anyone with the customer-ID set can reverse the mapping. For real PII this is wrong; the fix is a salted/HMAC variant with the salt held server-side. We will swap the implementation, not the call sites, when that day comes.
- A `PostToolUse` hook is *not* the implementation here — the redactor is invoked synchronously inside the tool. The hook pattern (deterministic, runtime, framework-enforced) remains the right answer for a future where the same tool is shared across agents we don't fully trust to call the redactor themselves.

## Alternatives Considered

- **Prompt-time redaction.** Rejected: probabilistic, leakable, no audit trail.
- **A single shared anonymized export at ingest time.** Rejected: forces the dataset to live in two shapes (raw and anonymized), doubles storage, and breaks lineage for the engine which needs the raw IDs to compute `customer_caused_reschedule_count`.
- **Per-emit-surface redactors.** Rejected: drift over time, and the anonymous labels would no longer be joinable across surfaces.
- **A `PostToolUse` Claude Code hook on the dashboard API.** Considered as a backstop. The hook would be redundant when the API already redacts, but worth adding as defense in depth once a second team starts shipping tools that touch the dataset. Tracked as future work.

## Re-evaluation triggers

- A real customer dataset (not synthetic) lands in `data/samples/` → switch to HMAC with server-side salt.
- A new emit surface (CSV export, BI connector, push notification) is added → verify it imports the same redactor.
- Customer count grows past 64K → widen the label to 8 characters.
- A consumer needs to recover the original ID for a legitimate reason (support escalation) → introduce a second mapping table held under separate access controls; the redactor stays one-way.
