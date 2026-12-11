import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answered, steadyReads } from "./answered";

const never = <T>() => new Promise<T>(() => {});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("answered", () => {
  it("returns the answer of the first call and asks once when it comes in time", async () => {
    const ask = vi.fn(async () => "utxos");
    const result = answered(ask, [4000, 8000]);
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(result).resolves.toBe("utxos");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("asks again when the first call gives no answer", async () => {
    const ask = vi.fn<() => Promise<string>>().mockReturnValueOnce(never()).mockResolvedValueOnce("utxos");
    const result = answered(ask, [4000, 8000]);
    await vi.advanceTimersByTimeAsync(3999);
    expect(ask).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe("utxos");
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("uses an answer of the first call that arrives after it asked again", async () => {
    let answerFirst: (value: string) => void = () => {};
    const ask = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockReturnValueOnce(never());
    const result = answered(ask, [4000, 8000]);
    await vi.advanceTimersByTimeAsync(5000);
    answerFirst("late");
    await expect(result).resolves.toBe("late");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("waits for the last call without a limit", async () => {
    let answerLast: (value: string) => void = () => {};
    const ask = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(never())
      .mockReturnValueOnce(new Promise((resolve) => (answerLast = resolve)));
    const result = answered(ask, [4000]);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(ask).toHaveBeenCalledTimes(2);
    answerLast("slow");
    await expect(result).resolves.toBe("slow");
  });

  it("fails with the error of a call without asking again", async () => {
    const ask = vi.fn(async () => {
      throw new Error("refused");
    });
    const result = answered(ask, [4000, 8000]);
    const failure = expect(result).rejects.toThrow("refused");
    await vi.advanceTimersByTimeAsync(60_000);
    await failure;
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("steadyReads", () => {
  it("asks a read again when the wallet gives no answer", async () => {
    const getUtxos = vi.fn<() => Promise<string[]>>().mockReturnValueOnce(never()).mockResolvedValueOnce(["a"]);
    const api = steadyReads({ getUtxos }, [4000]);
    const result = api.getUtxos();
    await vi.advanceTimersByTimeAsync(4000);
    await expect(result).resolves.toEqual(["a"]);
    expect(getUtxos).toHaveBeenCalledTimes(2);
  });

  it("asks for a signature once, however long the wallet takes", async () => {
    const signTx = vi.fn((_tx: string) => never<string>());
    const api = steadyReads({ signTx, getUtxos: async () => [] }, [4000]);
    void api.signTx("tx");
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(signTx).toHaveBeenCalledTimes(1);
    expect(signTx).toHaveBeenCalledWith("tx");
  });

  it("calls the wallet's members on the wallet and passes its other fields through", async () => {
    const wallet = {
      id: 7,
      experimental: { tag: "x" },
      async getNetworkId() {
        return this.id;
      },
      async getBalance() {
        return this.id + 1;
      },
    };
    const api = steadyReads(wallet, [4000]);
    await expect(api.getNetworkId()).resolves.toBe(7);
    await expect(api.getBalance()).resolves.toBe(8);
    expect(api.experimental).toBe(wallet.experimental);
    expect(api.id).toBe(7);
  });

  it("leaves a frozen wallet as it is", async () => {
    const getUtxos = vi.fn(async () => ["a"]);
    const api = steadyReads(Object.freeze({ getUtxos }), [4000]);
    await expect(api.getUtxos()).resolves.toEqual(["a"]);
    expect(api.getUtxos).toBe(getUtxos);
  });
});
