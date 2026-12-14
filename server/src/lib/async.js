// @ts-check

/**
 * Creates a limiter that runs at most `max` tasks at once.
 * Same idea as the p-limit package, kept local to avoid a dependency.
 * @param {number} max
 */
export function createLimiter(max) {
  let active = 0;
  /** @type {Array<() => void>} */
  const queue = [];

  const next = () => {
    if (active >= max || queue.length === 0) return;
    active++;
    const start = queue.shift();
    start?.();
  };

  /**
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  return function limit(task) {
    return new Promise((resolve, reject) => {
      queue.push(() => {
        task()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      });
      next();
    });
  };
}

export class TimeoutError extends Error {
  /** @param {string} label @param {number} ms */
  constructor(label, ms) {
    super(`${label} timed out after ${Math.round(ms / 1000)}s`);
    this.name = "TimeoutError";
    this.code = "timeout";
  }
}

/**
 * Runs `fn` with an AbortSignal that fires after `ms`.
 * @template T
 * @param {(signal: AbortSignal) => Promise<T>} fn
 * @param {number} ms
 * @param {string} label
 * @param {AbortSignal} [parent] aborts the task when the whole search is cancelled
 * @returns {Promise<T>}
 */
export async function withTimeout(fn, ms, label, parent) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parent?.reason);
  parent?.addEventListener("abort", onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new TimeoutError(label, ms)), ms);
  try {
    return await fn(controller.signal);
  } catch (err) {
    if (controller.signal.aborted && controller.signal.reason instanceof TimeoutError) {
      throw controller.signal.reason;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Transient = worth one more try: rate limits, 5xx, dropped connections.
 * Auth, credit and 4xx errors are not retried because retrying cannot fix them.
 * @param {any} err
 */
export function isTransient(err) {
  if (!err) return false;
  if (err.name === "AbortError") return false;
  if (typeof err.status === "number") return err.status === 429 || err.status >= 500;
  return err.code === "ECONNRESET" || err.code === "ETIMEDOUT" || err.name === "TypeError";
}

/**
 * Retries only on transient failure, with a short backoff.
 * @template T
 * @param {() => Promise<T>} fn
 * @param {{ retries?: number, baseDelayMs?: number }} [opts]
 * @returns {Promise<T>}
 */
export async function retryTransient(fn, opts = {}) {
  const retries = opts.retries ?? 1;
  const base = opts.baseDelayMs ?? 800;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isTransient(err)) throw err;
      attempt++;
      await new Promise((r) => setTimeout(r, base * attempt));
    }
  }
}

/** Session cache: the same page is never processed twice for the same query. */
export class TtlCache {
  /** @param {number} ttlMs */
  constructor(ttlMs) {
    this.ttlMs = ttlMs;
    /** @type {Map<string, { at: number, value: any }>} */
    this.map = new Map();
  }
  /** @param {string} key */
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }
  /** @param {string} key @param {any} value */
  set(key, value) {
    this.map.set(key, { at: Date.now(), value });
    if (this.map.size > 2000) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }
}
