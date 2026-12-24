import { describe, expect, it } from "vitest";
import { type PaidPeriod, periodsOf, rememberPeriod } from "./periods";

const memory = (initial: Record<string, string> = {}) => {
  const values = { ...initial };
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => {
      values[key] = value;
    },
  };
};

const period = (payrollId: string, txHash: string, paidAt: number): PaidPeriod => ({
  payrollId,
  txHash,
  paidAt,
  endTime: paidAt + 180_000,
  asset: { policyId: "", assetName: "" },
  employees: [{ address: "addr_test1alice", amount: "10000000" }],
});

describe("periods", () => {
  it("lists the periods of one payroll, the newest first", () => {
    const storage = memory();
    rememberPeriod(storage, period("p1", "a".repeat(64), 1_000));
    rememberPeriod(storage, period("p2", "b".repeat(64), 2_000));
    rememberPeriod(storage, period("p1", "c".repeat(64), 3_000));
    expect(periodsOf(storage, "p1").map((p) => p.txHash)).toEqual(["c".repeat(64), "a".repeat(64)]);
    expect(periodsOf(storage, "p3")).toEqual([]);
  });

  it("stores a period once", () => {
    const storage = memory();
    rememberPeriod(storage, period("p1", "a".repeat(64), 1_000));
    rememberPeriod(storage, period("p1", "a".repeat(64), 1_000));
    expect(periodsOf(storage, "p1")).toHaveLength(1);
  });

  it("ignores stored periods that cannot be read", () => {
    expect(periodsOf(memory({ "accrued.periods": "{not json" }), "p1")).toEqual([]);
    expect(periodsOf(memory({ "accrued.periods": '[{"payrollId":"p1"}]' }), "p1")).toEqual([]);
    const { asset: _, ...withoutAsset } = period("p1", "a".repeat(64), 1_000);
    expect(periodsOf(memory({ "accrued.periods": JSON.stringify([withoutAsset]) }), "p1")).toEqual([]);
  });
});
