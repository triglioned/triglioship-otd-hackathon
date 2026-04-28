/**
 * Deterministic, non-reversible labels for customer identifiers.
 *
 * Pure function. Same input → same output forever. Different inputs almost
 * always → different outputs (FNV-1a 32-bit collision rate is acceptable
 * for a labelling function, not for a security primitive — see ADR-0002).
 *
 * Use everywhere a customer_id leaves the trust boundary:
 * MCP responses, API responses to the browser, logs, exports, screenshots.
 */
export function redactCustomerId(id: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h = (h ^ id.charCodeAt(i)) >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `C-${h.toString(36).slice(0, 6).toUpperCase()}`;
}
