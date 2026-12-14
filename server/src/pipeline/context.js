// @ts-check
import { Usage } from "../tinyfish/client.js";

/**
 * Everything a stage needs: the API client, budgets, a way to report progress,
 * and a list of sources that failed (shown to the student, never hidden).
 * @typedef {ReturnType<typeof createContext>} RunContext
 */

/**
 * @param {{ client: import("../tinyfish/client.js").TinyFishClient, config: typeof import("../config.js").config,
 *   emit?: (event: string, data: any) => void, signal?: AbortSignal }} o
 */
export function createContext(o) {
  /** @type {{ source: string, reason: string, company: string | null, at: string }[]} */
  const failures = [];
  let agentRunsUsed = 0;
  const emit = o.emit ?? (() => {});
  return {
    client: o.client,
    config: o.config,
    signal: o.signal,
    usage: new Usage(),
    failures,
    emit,
    /** @param {string} source @param {string} reason @param {string | null} [company] */
    failSource(source, reason, company = null) {
      const entry = { source, reason, company: company ?? null, at: new Date().toISOString() };
      failures.push(entry);
      emit("source_failed", entry);
    },
    agentBudget: () => o.config.maxAgentRuns - agentRunsUsed,
    spendAgent: () => {
      agentRunsUsed++;
    },
  };
}
