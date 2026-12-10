import { describe, expect, it } from "vitest";
import type { VestingDatum } from "@contracts-library/meshjs";
import type { MarketListing } from "accrued-off-chain";
import { buyBlocked, buyCost, latestDeadline, LISTING_OPTIONS, readListing } from "./market";

const PROTOCOL = { feeBps: 100, buyerWindowMs: 60_000, treasury: "addr_test1treasury" };
const NOW = 1_000_000_000;

const datum = (endTime: number, recoveryTime: number): VestingDatum =>
  ({
    beneficiary: { kind: "script", hash: "00" },
    startTime: NOW - 60_000,
    endTime,
    recoveryTime,
    vesting: [{ policyId: "", assetName: "", total: 10_000_000n }],
  }) as unknown as VestingDatum;

const listing = (input: {
  price: bigint;
  deadline: number;
  instanceLovelace?: bigint;
  recoveryTime?: number;
  endTime?: number;
}): MarketListing => {
  const { price, deadline, instanceLovelace = 10_000_000n } = input;
  const endTime = input.endTime ?? NOW + 600_000;
  const recoveryTime = input.recoveryTime ?? endTime + 120_000;
  return {
    utxo: { input: { txHash: "aa".repeat(32), outputIndex: 0 }, output: { address: "x", amount: [] } },
    listing: { seller: "addr_test1seller", payslipName: "bb", price, deadline },
    unit: "cc",
    instance:
      instanceLovelace === -1n
        ? null
        : {
            utxo: {
              input: { txHash: "dd".repeat(32), outputIndex: 0 },
              output: { address: "y", amount: [{ unit: "lovelace", quantity: instanceLovelace.toString() }] },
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

describe("readListing", () => {
  const slip = datum(NOW + 600_000, NOW + 720_000);
  const read = (priceText: string, openForMs = LISTING_OPTIONS[0].ms, remaining = 8_000_000n) =>
    readListing({ priceText, openForMs, remaining, datum: slip, now: NOW, protocol: PROTOCOL });

  it("reads the price in ADA and opens the listing for the chosen time", () => {
    expect(read("7.5")).toEqual({ price: 7_500_000n, deadline: NOW + 600_000 });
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
      buyBlocked(listing({ price: 5_000_000n, deadline: NOW + 60_000, instanceLovelace: -1n }), NOW, PROTOCOL),
    ).toBe("the payslip cannot be bought because the instance it collects is not found");
  });

  it("blocks a listing whose instance holds less than the price", () => {
    expect(
      buyBlocked(
        listing({ price: 5_000_001n, deadline: NOW + 60_000, instanceLovelace: 5_000_000n }),
        NOW,
        PROTOCOL,
      ),
    ).toBe("the payslip cannot be bought because its instance holds less than the price");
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
  it("adds the treasury's minimum output to what a small buy costs", () => {
    expect(buyCost(9_000_000n, PROTOCOL)).toEqual({
      fee: 90_000n,
      toTreasury: 1_500_000n,
      sellerGets: 8_910_000n,
      total: 10_410_000n,
    });
  });

  it("costs the price when the fee is above the minimum output", () => {
    expect(buyCost(400_000_000n, PROTOCOL).total).toBe(400_000_000n);
  });

  it("costs the price when the market charges no fee", () => {
    expect(buyCost(9_000_000n, { ...PROTOCOL, feeBps: 0 })).toEqual({
      fee: 0n,
      toTreasury: 0n,
      sellerGets: 9_000_000n,
      total: 9_000_000n,
    });
  });
});
