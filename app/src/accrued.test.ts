import { describe, expect, it } from "vitest";
import type { VestingDatum } from "@contracts-library/meshjs";
import { accruedAmount } from "accrued-off-chain";
import { claimableAt, earnedAt, missesOther, periodPosition, scheduleOf } from "./accrued";

const credential = { kind: "script", hash: "00".repeat(28) } as const;

// A period of 10 ADA that accrues from t=1_000_000 to t=1_120_000.
const datum = {
  beneficiary: credential,
  locker: credential,
  vesting: [{ policyId: "", assetName: "", total: 10_000_000n }],
  startTime: 1_000_000,
  endTime: 1_120_000,
  recoveryTime: 2_000_000,
} as unknown as VestingDatum;

describe("accruedAmount", () => {
  it("is zero before the period starts", () => {
    expect(accruedAmount(datum, 10_000_000n, 999_999)).toBe(0n);
  });

  it("is what remains in the instance once the period ends", () => {
    expect(accruedAmount(datum, 4_000_000n, 1_200_000)).toBe(4_000_000n);
  });

  it("is what accrued so far less what earlier claims took, in the middle of the period", () => {
    // Halfway: 5 ADA accrued. An earlier claim took 2 ADA, so 3 ADA are left to claim.
    expect(accruedAmount(datum, 8_000_000n, 1_060_000)).toBe(3_000_000n);
  });

  it("is zero right after a claim took everything accrued", () => {
    expect(accruedAmount(datum, 5_000_000n, 1_060_000)).toBe(0n);
  });

  it("leaves in ADA the lovelace the output needs until the period ends", () => {
    // At 90%, 1 ADA is still to accrue, and the output needs 1.5 ADA.
    expect(accruedAmount(datum, 2_000_000n, 1_108_000)).toBe(500_000n);
    expect(accruedAmount(datum, 1_500_000n, 1_108_000)).toBe(0n);
    expect(accruedAmount(datum, 1_500_000n, 1_120_000)).toBe(1_500_000n);
    expect(claimableAt(schedule, 1_500_000n, 1_108_000)).toBe(0);
    expect(claimableAt(schedule, 1_500_000n, 1_120_000)).toBe(1_500_000);
  });
});

const ADA = { policyId: "", assetName: "" };
const USD = { policyId: "50".repeat(28), assetName: "745553444d" };
const schedule = { asset: ADA, total: 10_000_000n, startTime: 1_000_000, endTime: 1_120_000 };

describe("scheduleOf", () => {
  it("reads the salary in ADA and its period from the datum", () => {
    expect(scheduleOf(datum)).toEqual(schedule);
  });

  it("reads a salary in a token with its asset", () => {
    const paidInUsd = { ...datum, vesting: [{ ...USD, total: 10_000_000n }] };
    expect(scheduleOf(paidInUsd)).toEqual({ ...schedule, asset: USD });
    expect(accruedAmount(paidInUsd, 8_000_000n, 1_060_000)).toBe(3_000_000n);
  });

  it("is null for a datum that locks nothing", () => {
    expect(scheduleOf({ ...datum, vesting: [] })).toBeNull();
  });
});

describe("earnedAt", () => {
  it("is zero until the period starts and the whole salary once it ends", () => {
    expect(earnedAt(schedule, 1_000_000)).toBe(0);
    expect(earnedAt(schedule, 1_120_000)).toBe(10_000_000);
  });

  it("keeps the fraction of a unit that the chain rounds down", () => {
    // 10 ADA over 120 s accrue 83.33 lovelace every millisecond.
    expect(earnedAt(schedule, 1_000_001)).toBeCloseTo(83.333, 3);
  });
});

describe("claimableAt", () => {
  it("matches accruedAmount at every moment of the period, within one unit", () => {
    for (const now of [999_000, 1_000_001, 1_033_333, 1_060_000, 1_119_999, 1_300_000]) {
      const exact = Number(accruedAmount(datum, 8_000_000n, now));
      expect(Math.abs(claimableAt(schedule, 8_000_000n, now) - exact)).toBeLessThan(1);
    }
  });
});

describe("periodPosition", () => {
  const month = { asset: ADA, total: 1n, startTime: 0, endTime: 30 * 86_400_000 };

  it("counts days in a period of 30 days", () => {
    expect(periodPosition(month, 0)).toBe("Day 1 of 30");
    expect(periodPosition(month, 11.5 * 86_400_000)).toBe("Day 12 of 30");
  });

  it("counts minutes in a period of two minutes", () => {
    expect(periodPosition(schedule, 1_061_000)).toBe("Minute 2 of 2");
  });

  it("says how long until the period starts", () => {
    expect(periodPosition(schedule, 958_500)).toBe("Starts in 42 s");
  });

  it("says when the period ended", () => {
    expect(periodPosition(schedule, 1_120_000)).toBe("Period ended");
  });
});

describe("missesOther", () => {
  it("accepts a read that has every payslip on screen", () => {
    expect(missesOther(["a", "b"], ["b", "a", "c"], "a")).toBe(false);
  });

  it("accepts a read that lacks only the payslip that was claimed", () => {
    expect(missesOther(["a", "b"], ["b"], "a")).toBe(false);
  });

  it("rejects a read that lacks another payslip", () => {
    expect(missesOther(["a", "b"], ["a"], "a")).toBe(true);
    expect(missesOther(["a", "b"], [], "a")).toBe(true);
  });

  it("accepts any read when no payslip is on screen", () => {
    expect(missesOther([], [], "a")).toBe(false);
  });
});
