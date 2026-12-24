import { describe, expect, it } from "vitest";

import {
  ADA,
  describeAsset,
  fixedAmount,
  formatAmount,
  lockFloor,
  MIN_OUTPUT_LOVELACE,
  parseAmount,
  TOKEN_LOCK_LOVELACE,
  TUSDM,
  unitOf,
  valueOf,
} from "./pay-asset.js";

const fake = { policyId: "ab".repeat(28), assetName: TUSDM.assetName };

describe("pay asset", () => {
  it("unitOf returns lovelace for ADA and the policy with the name for a token", () => {
    expect(unitOf(ADA)).toBe("lovelace");
    expect(unitOf(TUSDM)).toBe(TUSDM.policyId + TUSDM.assetName);
  });

  it("describeAsset does not give a known ticker to a token of another policy", () => {
    expect(describeAsset({ policyId: TUSDM.policyId, assetName: TUSDM.assetName }).ticker).toBe("tUSDM");
    expect(describeAsset(fake)).toEqual({ ...fake, ticker: "unknown token abababab…", decimals: 0 });
  });

  it("formatAmount writes the decimals of the asset without trailing zeros", () => {
    expect(formatAmount(1_500_000n, TUSDM)).toBe("1.5 tUSDM");
    expect(formatAmount(1_000_000_000n, ADA)).toBe("1000 ADA");
    expect(formatAmount(1n, TUSDM)).toBe("0.000001 tUSDM");
    expect(formatAmount(-2_500_000n, ADA)).toBe("-2.5 ADA");
    expect(formatAmount(0n, TUSDM)).toBe("0 tUSDM");
    expect(formatAmount(1_500_000n, fake)).toBe("1500000 unknown token abababab…");
  });

  it("fixedAmount writes every decimal of the asset", () => {
    expect(fixedAmount(1_500_000n, TUSDM)).toBe("1.500000");
    expect(fixedAmount(0n, ADA)).toBe("0.000000");
    expect(fixedAmount(7n, fake)).toBe("7");
  });

  it("parseAmount reads whole and fractional amounts in base units", () => {
    expect(parseAmount("10", TUSDM)).toBe(10_000_000n);
    expect(parseAmount(" 1.5 ", ADA)).toBe(1_500_000n);
    expect(parseAmount("0.000001", ADA)).toBe(1n);
    expect(parseAmount("7", fake)).toBe(7n);
  });

  it("parseAmount rejects text that is not an amount of the asset", () => {
    for (const text of ["", "abc", "-1", "1.0000001", "1,5", "1e3", "1."]) {
      expect(parseAmount(text, TUSDM)).toBeNull();
    }
    expect(parseAmount("1.5", fake)).toBeNull();
  });

  it("valueOf adds ADA to the lovelace and keeps a token apart", () => {
    expect(valueOf(ADA, 5_000_000n, { lovelace: 2_000_000n })).toEqual({ lovelace: 7_000_000n });
    expect(valueOf(ADA, 1n)).toEqual({ lovelace: MIN_OUTPUT_LOVELACE });
    expect(valueOf(TUSDM, 5n, { lovelace: 1_700_000n })).toEqual({ lovelace: 1_700_000n, [unitOf(TUSDM)]: 5n });
    expect(valueOf(TUSDM, 5n, { floor: lockFloor(TUSDM) })).toEqual({
      lovelace: TOKEN_LOCK_LOVELACE,
      [unitOf(TUSDM)]: 5n,
    });
  });
});
