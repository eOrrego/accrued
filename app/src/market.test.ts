import { describe, expect, it } from "vitest";
import type { VestingDatum } from "@contracts-library/meshjs";
import { ADA, type MarketListing, type PayAsset, TUSDM, unitOf } from "accrued-off-chain";
import { buyBlocked, buyCost, costText, latestDeadline, LISTING_OPTIONS, minimumTopUp, readListing, sellBlocked } from "./market";

const PROTOCOL = { feeBps: 100, buyerWindowMs: 60_000, treasury: "addr_test1treasury" };
const NOW = 1_000_000_000;

const LOVELACE = { policyId: "", assetName: "" };
const USD = { policyId: TUSDM.policyId, assetName: TUSDM.assetName };

const datum = (endTime: number, recoveryTime: number, asset: PayAsset = LOVELACE): VestingDatum =>
  ({
    beneficiary: { kind: "script", hash: "00" },
    startTime: NOW - 60_000,
    endTime,
    recoveryTime,
    vesting: [{ ...asset, total: 10_000_000n }],
  }) as unknown as VestingDatum;

const listing = (input: {
  price: bigint;
  deadline: number;
  held?: bigint;
  heldIn?: PayAsset;
  priceAsset?: PayAsset;
  recoveryTime?: number;
  endTime?: number;
}): MarketListing => {
  const { price, deadline, held = 10_000_000n, priceAsset = LOVELACE, heldIn = priceAsset } = input;
  const endTime = input.endTime ?? NOW + 600_000;
  const recoveryTime = input.recoveryTime ?? endTime + 120_000;
  return {
    utxo: { input: { txHash: "aa".repeat(32), outputIndex: 0 }, output: { address: "x", amount: [] } },
    listing: { seller: "addr_test1seller", payslipName: "bb", price, deadline, priceAsset },
    unit: "cc",
    instance:
      held === -1n
        ? null
        : {
            utxo: {
              input: { txHash: "dd".repeat(32), outputIndex: 0 },
              output: { address: "y", amount: [{ unit: unitOf(heldIn), quantity: held.toString() }] },
            },
            datum: datum(endTime, recoveryTime),
          },
  } as unknown as MarketListing;
};

describe("latestDeadline", () => {
  it("is the recovery time less the buyer window", () => {
    expect(latestDeadline(datum(NOW, NOW + 120_000), PROTOCOL)).toBe(NOW + 60_000);
  });
});

describe("sellBlocked", () => {
  it("allows a payslip with the buyer window after its end", () => {
    expect(sellBlocked(datum(NOW + 600_000, NOW + 660_000), NOW, PROTOCOL)).toBeNull();
  });

  it("blocks a payslip whose recovery time leaves less than the buyer window after its end", () => {
    expect(sellBlocked(datum(NOW + 600_000, NOW + 659_999), NOW, PROTOCOL)).toBe(
      "the payslip cannot be listed because its recovery time leaves less than the buyer window after its end",
    );
  });

  it("blocks a payslip once the recovery time is within the buyer window", () => {
    expect(sellBlocked(datum(NOW - 120_000, NOW + 60_000), NOW, PROTOCOL)).toBe(
      "the payslip cannot be listed because its recovery time leaves no time for a buyer",
    );
  });
});

describe("readListing", () => {
  const slip = datum(NOW + 600_000, NOW + 720_000);
  const read = (priceText: string, openForMs = LISTING_OPTIONS[0].ms, remaining = 8_000_000n) =>
    readListing({ priceText, openForMs, remaining, datum: slip, now: NOW, protocol: PROTOCOL });

  it("reads the price in ADA and opens the listing for the chosen time", () => {
    expect(read("7.5")).toEqual({ price: 7_500_000n, priceAsset: LOVELACE, deadline: NOW + 600_000 });
  });

  it("prices a payslip in the asset of its salary", () => {
    const input = { openForMs: 600_000, remaining: 8_000_000n, now: NOW, protocol: PROTOCOL };
    const inUsd = datum(NOW + 600_000, NOW + 720_000, USD);
    expect(readListing({ ...input, priceText: "7.5", datum: inUsd }).priceAsset).toEqual(USD);
    expect(() => readListing({ ...input, priceText: "9", datum: inUsd })).toThrow("at most the 8 tUSDM left");
  });

  it("cuts the deadline at the last moment a buy can be valid", () => {
    expect(read("7.5", 24 * 3_600_000).deadline).toBe(NOW + 660_000);
  });

  it("rejects a price that is not an amount of ADA greater than zero", () => {
    for (const text of ["", "0", "-1", "abc"]) {
      expect(() => read(text)).toThrow('field "price" of the listing must be an amount of ADA greater than zero');
    }
  });

  it("rejects a price above what is left in the payslip", () => {
    expect(() => read("8.000001")).toThrow(
      'field "price" of the listing must be at most the 8 ADA left in the payslip',
    );
    expect(read("8").price).toBe(8_000_000n);
  });

  it("rejects a payslip whose recovery time leaves no time for a buyer", () => {
    expect(() =>
      readListing({
        priceText: "1",
        openForMs: 600_000,
        remaining: 8_000_000n,
        datum: datum(NOW - 120_000, NOW + 30_000),
        now: NOW,
        protocol: PROTOCOL,
      }),
    ).toThrow("the payslip cannot be listed because its recovery time leaves no time for a buyer");
  });
});

describe("buyBlocked", () => {
  it("allows a listing with its instance, before its deadline", () => {
    expect(buyBlocked(listing({ price: 5_000_000n, deadline: NOW + 60_000 }), NOW, PROTOCOL)).toBeNull();
  });

  it("blocks a listing whose instance is not found", () => {
    expect(
      buyBlocked(listing({ price: 5_000_000n, deadline: NOW + 60_000, held: -1n }), NOW, PROTOCOL),
    ).toBe("the payslip cannot be bought because the instance it collects is not found");
  });

  it("blocks a listing whose instance holds less than the price", () => {
    expect(
      buyBlocked(
        listing({ price: 5_000_001n, deadline: NOW + 60_000, held: 5_000_000n }),
        NOW,
        PROTOCOL,
      ),
    ).toBe("the payslip cannot be bought because its instance holds less than the price");
  });

  it("blocks a listing priced in another asset than its instance holds", () => {
    const mixed = listing({ price: 5_000_000n, deadline: NOW + 60_000, priceAsset: USD, heldIn: LOVELACE });
    expect(buyBlocked(mixed, NOW, PROTOCOL)).toBe(
      "the payslip cannot be bought because its instance holds less than the price",
    );
  });

  it("blocks a listing after its deadline", () => {
    expect(buyBlocked(listing({ price: 5_000_000n, deadline: NOW }), NOW, PROTOCOL)).toBe(
      "the payslip cannot be bought because the listing has expired",
    );
  });

  it("blocks a listing once the recovery time is within the buyer window", () => {
    const late = listing({ price: 5_000_000n, deadline: NOW + 600_000, endTime: NOW - 60_000, recoveryTime: NOW + 30_000 });
    expect(buyBlocked(late, NOW, PROTOCOL)).toBe("the payslip cannot be bought because the listing has expired");
  });

  it("blocks a payslip whose recovery time leaves less than the buyer window after its end", () => {
    const short = listing({ price: 5_000_000n, deadline: NOW + 60_000, recoveryTime: NOW + 600_000 + 30_000 });
    expect(buyBlocked(short, NOW, PROTOCOL)).toBe(
      "the payslip cannot be bought because its recovery time leaves less than the buyer window after its end",
    );
  });
});

describe("buyCost", () => {
  it("adds the treasury's minimum output to what a small buy in ADA costs", () => {
    expect(buyCost(9_000_000n, ADA, PROTOCOL)).toEqual({
      fee: 90_000n,
      sellerGets: 8_910_000n,
      total: 10_410_000n,
      treasuryLovelace: 0n,
    });
  });

  it("costs the price when the fee is above the minimum output", () => {
    expect(buyCost(400_000_000n, ADA, PROTOCOL).total).toBe(400_000_000n);
  });

  it("costs the price when the market charges no fee", () => {
    const free = { fee: 0n, sellerGets: 9_000_000n, total: 9_000_000n, treasuryLovelace: 0n };
    expect(buyCost(9_000_000n, ADA, { ...PROTOCOL, feeBps: 0 })).toEqual(free);
    expect(buyCost(9_000_000n, USD, { ...PROTOCOL, feeBps: 0 })).toEqual(free);
  });

  it("costs the price in a token plus the ADA of the treasury output", () => {
    const cost = buyCost(9_000_000n, USD, PROTOCOL);
    expect(cost).toEqual({
      fee: 90_000n,
      sellerGets: 8_910_000n,
      total: 9_000_000n,
      treasuryLovelace: 1_500_000n,
    });
    expect(costText(cost, USD)).toBe("9 tUSDM and 1.5 ADA");
    expect(costText(buyCost(9_000_000n, ADA, PROTOCOL), ADA)).toBe("10.41 ADA");
  });

  it("minimumTopUp is what the buyer pays above the price for the treasury's minimum output", () => {
    expect(minimumTopUp(buyCost(9_000_000n, ADA, PROTOCOL))).toBe(1_410_000n);
    expect(minimumTopUp(buyCost(400_000_000n, ADA, PROTOCOL))).toBe(0n);
    expect(minimumTopUp(buyCost(9_000_000n, USD, PROTOCOL))).toBe(1_500_000n);
    expect(minimumTopUp(buyCost(9_000_000n, USD, { ...PROTOCOL, feeBps: 0 }))).toBe(0n);
  });
});
