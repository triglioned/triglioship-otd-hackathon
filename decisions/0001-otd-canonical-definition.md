# ADR-0001: OTD Canonical Definition v1.0.0

- **Status:** Accepted
- **Date:** 2026-04-28
- **Decision-makers:** DomenicoT (Architect)

## Context

Forty dashboards across three BI tools currently calculate On-Time Delivery in four incompatible ways. Each owner believes their version is correct:

- **A — Original Promise Date** (Sales): "we promised X, did we hit X?"
- **B — Latest Committed Date** (Operations): "after legitimate reschedules, did we hit?"
- **C — Contractual SLA Window** (Customer Success): "did we hit the contract?"
- **D — Carrier Handoff** (Logistics): "did we hand off on time? After that it's not our fault."

The new VP needs **one number she can defend** in a room where each owner thinks the others are wrong. She also needs the number to be honest: false confidence is worse than refusal.

## Decision

Adopt a constrained variant of **definition B (Latest Committed Date)** as the canonical metric, versioned `otd@v1.0.0`.

Constraints (full spec in `definitions/otd/v1.0.0.yaml`):

1. Reference date is the **latest committed date**.
2. All comparisons in the **customer's local timezone**.
3. **Business days** with the customer-country holiday calendar, with a 17:00 customer-local order cutoff.
4. **`max_customer_reschedules = 2`**: orders rescheduled more than twice for customer-caused reasons are **excluded** from OTD, not counted as on-time or late.
5. Multi-package orders use **last-package-wins**.
6. Only customer-caused reschedules increment the cap counter (carrier strikes, weather, customs do not).

Every result emitted by the engine carries the definition version (`otd@v1.0.0`) so a downstream consumer can tell which ruleset produced it.

## Consequences

**Positive**
- One number, one definition, defensible in the room.
- The reschedule cap closes the obvious gaming loophole (endless re-commit).
- Customer-timezone + business-days matches lived customer experience.
- Versioned definition enables side-by-side comparison with the legacy four (see The Reconciliation).

**Negative / accepted tradeoffs**
- Sales will object: their original commitments are ignored after the first reschedule. *Mitigation:* keep definition A available as a secondary metric called "Promise Hit Rate" (visible but not the headline).
- The "excluded" bucket needs its own visibility or it becomes a hiding place. *Mitigation:* dashboard surfaces `excluded_count` and trend prominently, with a per-region drill-down.
- A fixed cap of 2 is a judgment call. *Mitigation:* the cap is a parameter on the engine, not a hardcode; future definition versions can re-tune it with a YAML bump.

## Alternatives Considered

- **Adopt A unmodified.** Rejected: punishes ops for reschedules the customer accepted.
- **Adopt C unmodified.** Rejected: many orders ship without a contractual SLA, requiring synthetic values that obscure intent.
- **Adopt D unmodified.** Rejected: ignores the customer outcome, which is what the VP is measured on.
- **Composite metric (weighted blend of A/B/C/D).** Rejected: unexplainable in the room. The VP needs something she can describe in one sentence.
- **No reschedule cap.** Rejected: lets ops endlessly push the committed date and report ~100% OTD.

## Re-evaluation triggers

- A new contractual SLA program is rolled out → re-evaluate C as the basis.
- Reschedule-cap exclusions exceed 5% of monthly volume → revisit cap value.
- Material change in carrier contracts → revisit D's relevance.
- VP requests a customer-segment-specific cap (e.g. enterprise vs SMB) → bump to v2.
