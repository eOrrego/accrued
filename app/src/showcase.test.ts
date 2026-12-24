import { describe, expect, it } from "vitest";
import { TUSDM } from "accrued-off-chain";
import { earnedAt } from "./accrued";
import { exampleSchedule, showcaseAt } from "./showcase";

const NOW = 1_800_000_000_000;
const example = exampleSchedule(NOW);
const paid = { asset: { policyId: "", assetName: "" }, total: 500_000_000n, startTime: NOW - 1000, endTime: NOW + 60_000 };

describe("exampleSchedule", () => {
  it("is a salary of 1000 tUSDM that has accrued 380 tUSDM of its 30 days", () => {
    expect(example.asset).toEqual({ policyId: TUSDM.policyId, assetName: TUSDM.assetName });
    expect(example.total).toBe(1_000_000_000n);
    expect(example.endTime - example.startTime).toBe(30 * 86_400_000);
    expect(earnedAt(example, NOW)).toBeCloseTo(380_000_000, -1);
  });
});

describe("showcaseAt", () => {
  it("shows the salary paid on chain while its period runs", () => {
    expect(showcaseAt(paid, example, NOW)).toEqual({ live: true, schedule: paid });
  });

  it("shows the salary paid on chain before its period starts", () => {
    expect(showcaseAt(paid, example, paid.startTime - 5000).live).toBe(true);
  });

  it("shows the example once the period of the paid salary ends", () => {
    expect(showcaseAt(paid, example, paid.endTime)).toEqual({ live: false, schedule: example });
  });

  it("shows the example when no salary was read", () => {
    expect(showcaseAt(null, example, NOW)).toEqual({ live: false, schedule: example });
  });
});
