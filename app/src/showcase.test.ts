import { describe, expect, it } from "vitest";
import { type MarketListing, TUSDM } from "accrued-off-chain";
import { earnedAt } from "./accrued";
import { exampleSale, exampleSchedule, saleAt, saleGain, showcaseAt } from "./showcase";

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

describe("exampleSale", () => {
  it("is the sale of the README: Ana gets 633.60 and the buyer earns 27", () => {
    const sale = exampleSale(example);
    expect(sale.cost.sellerGets).toBe(633_600_000n);
    expect(saleGain(sale)).toBe(27_000_000n);
  });
});

describe("saleAt", () => {
  const DAY = 86_400_000;
  const ada = { policyId: "", assetName: "" };
  const open = (price: bigint, held: bigint, recoveryTime = NOW + 40 * DAY): MarketListing => {
    const datum = {
      beneficiary: { kind: "script", hash: "aa" },
      locker: { kind: "key", hash: "bb" },
      vesting: [{ ...ada, total: held }],
      startTime: NOW - DAY,
      endTime: NOW + 29 * DAY,
      recoveryTime,
    };
    return {
      listing: { price, priceAsset: ada, deadline: NOW + DAY, seller: "addr_test1" },
      instance: { datum, utxo: { output: { address: "", amount: [{ unit: "lovelace", quantity: `${held}` }] } } },
    } as unknown as MarketListing;
  };

  it("shows the listing that leaves its buyer the most", () => {
    const sale = saleAt([open(59_000_000n, 60_000_000n), open(27_000_000n, 30_000_000n)], NOW);
    expect(sale).toMatchObject({ live: true, left: 30_000_000n });
    expect(sale && saleGain(sale)).toBe(1_770_000n);
  });

  it.each([
    ["no listing", []],
    ["a listing without its instance", [{ ...open(27_000_000n, 30_000_000n), instance: null }]],
    ["a price that leaves no gain", [open(30_000_000n, 30_000_000n)]],
    ["a payslip that is about to be recoverable", [open(27_000_000n, 30_000_000n, NOW + 30 * DAY)]],
  ])("shows nothing for %s", (_, listings) => {
    expect(saleAt(listings, NOW)).toBeNull();
  });
});
