import type { BuiltTx } from "@meshsdk/core";
import type { PayrollProvider } from "accrued-off-chain";
import { afterEach, describe, expect, it } from "vitest";
import { submitWithWallet, type Wallet } from "./chain";
import {
  currentTx,
  elapsedOf,
  formatElapsed,
  messageOf,
  milestonesOf,
  publishTx,
  subscribeTx,
  type TxProgress,
  type TxStage,
} from "./txProgress";

const at = (stage: TxStage, rest: Partial<TxProgress> = {}): TxProgress => ({
  stage,
  walletName: "Lace",
  txHash: null,
  sentAt: null,
  endedAt: null,
  ...rest,
});

const states = (stage: TxStage) => milestonesOf(at(stage)).map(({ state }) => state);

afterEach(() => publishTx(null));

describe("milestonesOf", () => {
  it("marks the stage in progress as current and the earlier ones as done", () => {
    expect(states("sign")).toEqual(["current", "pending", "pending", "pending"]);
    expect(states("send")).toEqual(["done", "current", "pending", "pending"]);
    expect(states("block")).toEqual(["done", "done", "current", "pending"]);
    expect(states("wallet")).toEqual(["done", "done", "done", "current"]);
  });

  it("marks the four milestones of a finished transaction as done", () => {
    expect(states("done")).toEqual(["done", "done", "done", "done"]);
  });

  it("names the wallet in the last milestone", () => {
    expect(milestonesOf(at("sign", { walletName: "Eternl" })).map(({ label }) => label)).toEqual([
      "Signed",
      "Sent",
      "In a block",
      "Eternl up to date",
    ]);
  });
});

describe("messageOf", () => {
  it("names the wallet that has to act or that is behind", () => {
    expect(messageOf(at("sign", { walletName: "Eternl" }))).toBe("Confirm the transaction in Eternl.");
    expect(messageOf(at("wallet", { walletName: "Eternl" }))).toContain("Eternl takes a minute or two");
  });

  it("gives a different sentence for every stage", () => {
    const stages: TxStage[] = ["sign", "send", "block", "wallet", "done"];
    expect(new Set(stages.map((stage) => messageOf(at(stage)))).size).toBe(stages.length);
  });
});

describe("elapsedOf", () => {
  it("has no time for a transaction that has not been sent", () => {
    expect(elapsedOf(at("sign"), 5_000)).toBeNull();
  });

  it("counts from the moment the transaction was sent", () => {
    expect(elapsedOf(at("block", { sentAt: 1_000 }), 43_500)).toBe(42_500);
  });

  it("stops at the moment the transaction finished", () => {
    expect(elapsedOf(at("done", { sentAt: 1_000, endedAt: 91_000 }), 500_000)).toBe(90_000);
  });

  it("does not go below zero when the clock is behind", () => {
    expect(elapsedOf(at("block", { sentAt: 1_000 }), 400)).toBe(0);
  });
});

describe("formatElapsed", () => {
  it("writes minutes and two digits of seconds", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(42_500)).toBe("0:42");
    expect(formatElapsed(61_000)).toBe("1:01");
    expect(formatElapsed(600_000)).toBe("10:00");
  });
});

describe("publishTx", () => {
  it("tells a subscriber about every change until it stops listening", () => {
    const seen: (TxStage | null)[] = [];
    const stop = subscribeTx(() => seen.push(currentTx()?.stage ?? null));
    publishTx(at("sign"));
    publishTx(at("send"));
    publishTx(null);
    stop();
    publishTx(at("block"));
    expect(seen).toEqual(["sign", "send", null]);
  });
});

describe("submitWithWallet", () => {
  const wallet = { name: "Lace", api: {} } as unknown as Wallet;
  const provider = {} as PayrollProvider;

  const stagesOf = async (built: Partial<BuiltTx>) => {
    const stages: (TxStage | null)[] = [];
    const steps: string[] = [];
    const stop = subscribeTx(() => stages.push(currentTx()?.stage ?? null));
    const failure = await submitWithWallet(built as BuiltTx, wallet, provider, (step) => steps.push(step)).then(
      () => null,
      (error: Error) => error,
    );
    stop();
    return { stages, steps, failure };
  };

  it("clears the tracker when the wallet declines to sign", async () => {
    const { stages, steps, failure } = await stagesOf({ sign: () => Promise.reject(new Error("declined")) });
    expect(failure?.message).toBe("declined");
    expect(stages).toEqual(["sign", null]);
    expect(steps).toEqual(["Sign in Lace"]);
    expect(currentTx()).toBeNull();
  });

  it("clears the tracker and names the ledger rule when the submission is refused", async () => {
    const refused = Object.assign(new Error("submit failed"), {
      code: "REJECTED",
      cause: new Error("OutsideValidityIntervalUTxO"),
    });
    const { stages, failure } = await stagesOf({
      sign: () => Promise.resolve({} as BuiltTx),
      submit: () => Promise.reject(refused),
    });
    expect(failure?.message).toBe("the ledger refused the transaction: OutsideValidityIntervalUTxO");
    expect(stages).toEqual(["sign", "send", null]);
    expect(currentTx()).toBeNull();
  });
});
