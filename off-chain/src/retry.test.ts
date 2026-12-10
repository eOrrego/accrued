import { describe, expect, it } from "vitest";

import { isRateLimited, withRetry } from "./retry.js";

const rateLimited = JSON.stringify({ data: "Too Many Requests", headers: {}, status: 429 });

describe("withRetry", () => {
  it("retries a method that answers 429 twice and then responds", async () => {
    let calls = 0;
    const waits: number[] = [];
    const provider = withRetry(
      {
        async fetchUTxOs(hash: string) {
          calls += 1;
          if (calls <= 2) throw rateLimited;
          return [hash];
        },
      },
      { sleep: async (ms) => void waits.push(ms) },
    );
    await expect(provider.fetchUTxOs("tx")).resolves.toEqual(["tx"]);
    expect(calls).toBe(3);
    expect(waits).toEqual([1_000, 2_000]);
  });

  it("tries a method that fails with 500 only once", async () => {
    let calls = 0;
    const provider = withRetry(
      {
        async fetchUTxOs() {
          calls += 1;
          throw { status: 500 };
        },
      },
      { sleep: async () => {} },
    );
    await expect(provider.fetchUTxOs()).rejects.toEqual({ status: 500 });
    expect(calls).toBe(1);
  });

  it("gives up after the last wait and rethrows the 429", async () => {
    let calls = 0;
    const provider = withRetry(
      {
        async submitTx() {
          calls += 1;
          throw rateLimited;
        },
      },
      { delays: [1, 1], sleep: async () => {} },
    );
    await expect(provider.submitTx()).rejects.toBe(rateLimited);
    expect(calls).toBe(3);
  });

  it("isRateLimited reads a JSON string or an object", () => {
    expect(isRateLimited(rateLimited)).toBe(true);
    expect(isRateLimited({ status: 429 })).toBe(true);
    expect(isRateLimited("not json")).toBe(false);
    expect(isRateLimited(new Error("429"))).toBe(false);
  });
});
