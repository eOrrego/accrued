import { describe, expect, it } from "vitest";
import type { VestingDatum } from "@contracts-library/meshjs";
import { accruedLovelace } from "./accrued";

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

describe("accruedLovelace", () => {
  it("is zero before the period starts", () => {
    expect(accruedLovelace(datum, 10_000_000n, 999_999)).toBe(0n);
  });

  it("is what remains in the instance once the period ends", () => {
    expect(accruedLovelace(datum, 4_000_000n, 1_200_000)).toBe(4_000_000n);
  });

  it("is what accrued so far less what earlier claims took, in the middle of the period", () => {
    // Halfway: 5 ADA accrued. An earlier claim took 2 ADA, so 3 ADA are left to claim.
    expect(accruedLovelace(datum, 8_000_000n, 1_060_000)).toBe(3_000_000n);
  });

  it("is zero right after a claim took everything accrued", () => {
    expect(accruedLovelace(datum, 5_000_000n, 1_060_000)).toBe(0n);
  });
});
