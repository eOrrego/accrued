// Demeter's plan answers 429 when a client goes over its rate limit, and frees
// the limit about a second later. Mesh providers throw the HTTP error as a JSON
// string with its `status`, or as an object with a `status` field.

export type RetryOptions = {
  /** Waits before each new attempt, in milliseconds. */
  delays?: number[];
  sleep?: (ms: number) => Promise<void>;
};

const DEFAULT_DELAYS = [1_000, 2_000, 4_000, 8_000];

/** isRateLimited reports whether `error` is an HTTP 429 answer from a provider. */
export function isRateLimited(error: unknown): boolean {
  if (typeof error === "string") {
    try {
      return isRateLimited(JSON.parse(error));
    } catch {
      return false;
    }
  }
  return typeof error === "object" && error !== null && (error as { status?: unknown }).status === 429;
}

/**
 * withRetry wraps `target` so that each of its asynchronous methods is tried
 * again when it fails with a 429, after each wait in `delays` (1, 2, 4 and 8
 * seconds by default). Any other failure, and the last 429, reach the caller
 * unchanged. Synchronous methods and fields are passed through.
 */
export function withRetry<T extends object>(target: T, options: RetryOptions = {}): T {
  const delays = options.delays ?? DEFAULT_DELAYS;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  return new Proxy(target, {
    get(object, key) {
      const value = Reflect.get(object, key, object);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        const first = value.apply(object, args);
        if (!(first instanceof Promise)) return first;
        return (async () => {
          let attempt: Promise<unknown> = first;
          for (let i = 0; ; i++) {
            try {
              return await attempt;
            } catch (error) {
              if (i >= delays.length || !isRateLimited(error)) throw error;
              await sleep(delays[i]!);
              attempt = value.apply(object, args);
            }
          }
        })();
      };
    },
  });
}
