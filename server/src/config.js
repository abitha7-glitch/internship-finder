// @ts-check
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(here, "..", "..");

/**
 * Minimal .env loader so the server runs on any Node >= 20 without extra packages.
 * Values already present in process.env win, which keeps CI and shells in control.
 * @param {string} file
 */
export function loadEnvFile(file) {
  if (!existsSync(file)) return;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(path.join(ROOT_DIR, ".env"));

/** @param {string} name @param {number} fallback */
function int(name, fallback) {
  const raw = process.env[name];
  const n = raw === undefined ? NaN : Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export const config = Object.freeze({
  port: int("PORT", 8787),
  tinyfishApiKey: process.env.TINYFISH_API_KEY ?? "",
  // Budget controls. Search and Fetch are cheap; Agent runs draw from the wallet.
  maxSearchQueries: int("MAX_SEARCH_QUERIES", 12),
  maxDetailPages: int("MAX_DETAIL_PAGES", 30),
  maxAgentRuns: int("MAX_AGENT_RUNS", 3),
  verifyTopN: int("VERIFY_TOP_N", 10),
  // Concurrency and timeouts per call type, in milliseconds.
  searchConcurrency: int("SEARCH_CONCURRENCY", 4),
  fetchConcurrency: int("FETCH_CONCURRENCY", 3),
  agentConcurrency: int("AGENT_CONCURRENCY", 2),
  searchTimeoutMs: int("SEARCH_TIMEOUT_MS", 20_000),
  fetchTimeoutMs: int("FETCH_TIMEOUT_MS", 150_000),
  agentTimeoutMs: int("AGENT_TIMEOUT_MS", 150_000),
  cacheTtlMs: int("CACHE_TTL_MS", 30 * 60_000),
});
