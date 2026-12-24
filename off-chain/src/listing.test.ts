import { describe, expect, it } from "vitest";
import {
  mOutputReference,
  pubKeyAddress,
  serializeAddressObj,
  serializeData,
  TxBuilder,
  type UTxO,
} from "@meshsdk/core";
import { type VestingDatum, vestingDatumToData } from "@contracts-library/meshjs";

import {
  buyParts,
  feeOf,
  findInstance,
  type ListedInstance,
  listingAddress,
  listingDatumToData,
  listings,
  listingScript,
  listParts,
  type OpenListing,
  readListingDatum,
  treasuryPaymentOf,
  withdrawListingParts,
} from "./listing.js";
import { ADA, type PayAsset, unitOf } from "./pay-asset.js";
import { lockAddress, payslipName } from "./payslip.js";
import type { ListingProtocol } from "./protocol.js";

const POLICY = "b0".repeat(28);
const SELLER_KEY = "d0".repeat(28);
const seller = serializeAddressObj(pubKeyAddress(SELLER_KEY, "60".repeat(28)), 0);
const treasury = serializeAddressObj(pubKeyAddress("70".repeat(28)), 0);
const PROTOCOL: ListingProtocol = { feeBps: 100, buyerWindowMs: 60_000, treasury };
const builder = new TxBuilder({ network: "preprod" });
const script = listingScript(POLICY, PROTOCOL);
const market = listingAddress(builder, script);
const name = payslipName({ input: { txHash: "c0".repeat(32), outputIndex: 0 } }, 1);
const unit = POLICY + name;

const END = 1_700_000_120_000;
const LOVELACE: PayAsset = { policyId: "", assetName: "" };
const USD: PayAsset = { policyId: "50".repeat(28), assetName: "745553444d" };
const listingTerms = { seller, payslipName: name, price: 40_000_000n, deadline: END, priceAsset: LOVELACE };

const utxo = (
  address: string,
  amount: [string, bigint][],
  plutusData?: string,
  txHash = "f0".repeat(32),
  outputIndex = 0,
): UTxO => ({
  input: { txHash, outputIndex },
  output: {
    address,
    amount: amount.map(([u, q]) => ({ unit: u, quantity: q.toString() })),
    ...(plutusData ? { plutusData } : {}),
  },
});

const listingUtxo = utxo(
  market,
  [["lovelace", 2_000_000n], [unit, 1n]],
  serializeData(listingDatumToData(listingTerms)),
);
const open: OpenListing = { utxo: listingUtxo, listing: listingTerms, unit };

const EMPLOYER_KEY = "e0".repeat(28);
// Halfway through the period of vestingDatum().
const NOW = END - 60_000;
const vestingDatum = (overrides: Partial<VestingDatum> = {}): VestingDatum => ({
  beneficiary: { kind: "script", hash: POLICY },
  locker: { kind: "key", hash: EMPLOYER_KEY },
  vesting: [{ policyId: "", assetName: "", total: 50_000_000n }],
  startTime: END - 120_000,
  endTime: END,
  recoveryTime: END + 120_000,
  ...overrides,
});
const instanceUtxo = (datum = vestingDatum(), lovelace = 50_000_000n, at = lockAddress(builder, name)) =>
  utxo(at, [["lovelace", lovelace]], serializeData(vestingDatumToData(datum)), "a0".repeat(32), 1);
const instance: ListedInstance = { utxo: instanceUtxo(), datum: vestingDatum() };

// Each part is a plain object tagged by `kind`.
type Part = {
  kind: string;
  label?: string;
  output?: { address: string; amount: { coin: string; multiasset?: unknown }; plutus_data?: { value: { hex: string } } };
  witness?: { redeemer?: { data: unknown } };
  invalidHereafter?: string;
  until?: number;
  keyHash?: string;
  [key: string]: unknown;
};
const flat = (entries: unknown): Part[] =>
  Array.isArray(entries) ? entries.flatMap(flat) : entries ? [entries as Part] : [];
const byLabel = (parts: Part[], label: string) => parts.find((p) => p.label === label);
const TAG = serializeData(mOutputReference("f0".repeat(32), 0));

describe("listing", () => {
  it("feeOf rounds down as the validator does [M5]", () => {
    expect(feeOf(40_000_000n, 100)).toBe(400_000n);
    expect(feeOf(99n, 100)).toBe(0n);
    expect(feeOf(40_000_000n, 0)).toBe(0n);
    expect(feeOf(40_000_000n, 10_000)).toBe(40_000_000n);
  });

  it("treasuryPaymentOf raises a small fee to the ledger's minimum and skips a zero fee [M5]", () => {
    expect(treasuryPaymentOf(9_000_000n, ADA, 100)).toEqual({ lovelace: 1_500_000n });
    expect(treasuryPaymentOf(400_000_000n, ADA, 100)).toEqual({ lovelace: 4_000_000n });
    expect(treasuryPaymentOf(40_000_000n, ADA, 0)).toBeNull();
    expect(treasuryPaymentOf(99n, ADA, 100)).toBeNull();
    expect(treasuryPaymentOf(40_000_000n, USD, 100)).toEqual({ lovelace: 1_500_000n, [unitOf(USD)]: 400_000n });
  });

  it("listingDatumToData matches the bytes of the on-chain datum", () => {
    // validators/listing.test.ak checks the same bytes for listing_datum().
    expect(serializeData(listingDatumToData(listingTerms))).toBe(
      "d8799fd8799fd8799f581cd0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0ffd8799fd8799fd8799f581c60606060606060606060606060606060606060606060606060606060ffffffff581c59597c349433a61ea3ee5605a863860564e6c7fa6b03e727b6b839e21a02625a001b0000018bcfe73cc04040ff",
    );
    expect(serializeData(listingDatumToData({ ...listingTerms, priceAsset: USD }))).toBe(
      `d8799fd8799fd8799f581c${SELLER_KEY}ffd8799fd8799fd8799f581c${"60".repeat(28)}ffffffff581c${name}1a02625a001b0000018bcfe73cc0581c${"50".repeat(28)}45745553444dff`,
    );
    // And the same bytes for the tag of listing_ref().
    expect(TAG).toBe(
      "d8799f5820f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f000ff",
    );
  });

  it("readListingDatum reads back the seller's full address and the terms", () => {
    expect(readListingDatum(listingUtxo)).toEqual(listingTerms);
    const enterprise = serializeAddressObj(pubKeyAddress(SELLER_KEY), 0);
    const plain = { ...listingTerms, seller: enterprise, priceAsset: USD };
    expect(readListingDatum(utxo(market, [], serializeData(listingDatumToData(plain))))).toEqual(plain);
  });

  it("readListingDatum returns null for a UTxO without a listing datum", () => {
    expect(readListingDatum(utxo(market, []))).toBeNull();
    expect(readListingDatum(utxo(market, [], serializeData(42)))).toBeNull();
    expect(readListingDatum(utxo(market, [], serializeData(vestingDatumToData(vestingDatum()))))).toBeNull();
  });

  it("listings keeps the listings that hold their payslip [M2]", async () => {
    const withoutPayslip = utxo(market, [["lovelace", 2_000_000n]], listingUtxo.output.plutusData, "f1".repeat(32));
    const junk = utxo(market, [["lovelace", 2_000_000n], [unit, 1n]], serializeData(42), "f2".repeat(32));
    const found = await listings(builder, script, POLICY, async (address) =>
      address === market ? [withoutPayslip, junk, listingUtxo] : [],
    );
    expect(found).toEqual([open]);
  });

  it("listings skips a listing whose price is not positive", async () => {
    const priced = (price: bigint, txHash: string) =>
      utxo(
        market,
        [["lovelace", 2_000_000n], [unit, 1n]],
        serializeData(listingDatumToData({ ...listingTerms, price })),
        txHash,
      );
    const found = await listings(builder, script, POLICY, async (address) =>
      address === market ? [priced(0n, "f3".repeat(32)), priced(-1n, "f4".repeat(32)), listingUtxo] : [],
    );
    expect(found).toEqual([open]);
  });

  it("findInstance keeps an instance the payslip collects with at least the price [M4]", async () => {
    const forged = instanceUtxo(vestingDatum({ beneficiary: { kind: "key", hash: "33".repeat(28) } }), 60_000_000n);
    const tokens = instanceUtxo(
      vestingDatum({ vesting: [{ policyId: "c1".repeat(28), assetName: "", total: 50_000_000n }] }),
      70_000_000n,
    );
    const short = instanceUtxo(vestingDatum(), 39_000_000n);
    const noDatum = utxo(lockAddress(builder, name), [["lovelace", 90_000_000n]]);
    const otherPayslip = instanceUtxo(vestingDatum(), 80_000_000n, lockAddress(builder, "ee".repeat(28)));
    const genuine = instanceUtxo();
    const richer = instanceUtxo(vestingDatum(), 55_000_000n);
    const found = await findInstance(builder, POLICY, { kind: "key", hash: EMPLOYER_KEY }, open, NOW, async (address) =>
      address === lockAddress(builder, name)
        ? [forged, tokens, short, noDatum, otherPayslip, richer, genuine]
        : [],
    );
    expect(found?.utxo).toEqual(richer);
    expect(await findInstance(builder, POLICY, { kind: "key", hash: EMPLOYER_KEY }, open, NOW, async () => [forged, short])).toBeNull();
  });

  it("findInstance skips a richer instance that the buyer would not find among their payslips", async () => {
    // The seller can create any of these at the payslip's address, and recover the first two.
    const seller = instanceUtxo(vestingDatum({ locker: { kind: "key", hash: SELLER_KEY } }), 90_000_000n);
    const withToken = utxo(
      lockAddress(builder, name),
      [["lovelace", 90_000_000n], ["c1".repeat(28), 1n]],
      serializeData(vestingDatumToData(vestingDatum())),
    );
    const neverAccrues = instanceUtxo(
      vestingDatum({ vesting: [{ policyId: "", assetName: "", total: 200_000_000n }] }),
      90_000_000n,
    );
    const find = (utxos: UTxO[]) => findInstance(builder, POLICY, { kind: "key", hash: EMPLOYER_KEY }, open, NOW, async () => utxos);
    const genuine = instanceUtxo();
    for (const forged of [seller, withToken, neverAccrues]) {
      expect(await find([forged])).toBeNull();
      expect((await find([forged, genuine]))?.utxo).toEqual(genuine);
    }
  });

  it("findInstance keeps an instance in the price's token and skips one in ADA [M4]", async () => {
    const vesting = [{ ...USD, total: 50_000_000n }];
    const holding = (quantity: bigint) =>
      utxo(
        lockAddress(builder, name),
        [["lovelace", 90_000_000n], [unitOf(USD), quantity]],
        serializeData(vestingDatumToData(vestingDatum({ vesting }))),
      );
    const priced = { ...open, listing: { ...listingTerms, priceAsset: USD } };
    const find = (utxos: UTxO[]) => findInstance(builder, POLICY, { kind: "key", hash: EMPLOYER_KEY }, priced, NOW, async () => utxos);
    expect((await find([instanceUtxo(), holding(39_999_999n), holding(40_000_000n)]))?.utxo).toEqual(
      holding(40_000_000n),
    );
    expect(await find([instanceUtxo(), holding(39_999_999n)])).toBeNull();
  });

  it("buyParts pays a price in a token and returns the listing's lovelace [M1, M5]", () => {
    const datum = vestingDatum({ vesting: [{ ...USD, total: 50_000_000n }] });
    const held = utxo(
      lockAddress(builder, name),
      [["lovelace", 2_000_000n], [unitOf(USD), 50_000_000n]],
      serializeData(vestingDatumToData(datum)),
    );
    const parts = flat(
      buyParts({
        script,
        open: { ...open, listing: { ...listingTerms, priceAsset: USD } },
        instance: { utxo: held, datum },
        now: END - 60_000,
        protocol: PROTOCOL,
      }),
    );
    const paid = (label: string) =>
      JSON.stringify(byLabel(parts, label)?.output?.amount, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    expect(byLabel(parts, "seller")?.output?.amount.coin).toBe("2000000");
    expect(paid("seller")).toContain("39600000");
    expect(byLabel(parts, "fee")?.output?.amount.coin).toBe("1500000");
    expect(paid("fee")).toContain("400000");
  });

  it("listParts locks the payslip at the market with the listing datum", () => {
    const [part] = flat(listParts({ txBuilder: builder, script, unit, payslipPolicy: POLICY, ...listingTerms }));
    expect(part.output?.address).toBe(market);
    expect(part.output?.plutus_data?.value.hex).toBe(listingUtxo.output.plutusData);
    expect(JSON.stringify(part.output, (_k, v) => (typeof v === "bigint" ? v.toString() : v))).toContain(name);
    expect(() =>
      listParts({ txBuilder: builder, script, unit, payslipPolicy: POLICY, ...listingTerms, price: 0n }),
    ).toThrow("the payslip cannot be listed because the price is not positive");
  });

  it("buyParts pays the seller and the treasury, tagged with the listing [M1, M5]", () => {
    const parts = flat(buyParts({ script, open, instance, now: END - 60_000, protocol: PROTOCOL }));
    const toSeller = byLabel(parts, "seller")?.output;
    expect(toSeller?.address).toBe(seller);
    // The price minus the fee, plus the 2 ADA the listing held.
    expect(toSeller?.amount.coin).toBe("41600000");
    expect(toSeller?.plutus_data?.value.hex).toBe(TAG);
    const toTreasury = byLabel(parts, "fee")?.output;
    expect(toTreasury?.address).toBe(treasury);
    // The 0.4 ADA fee is below the minimum an output holds.
    expect(toTreasury?.amount.coin).toBe("1500000");
    expect(toTreasury?.plutus_data?.value.hex).toBe(TAG);
    expect(byLabel(parts, "instance")?.kind).toBe("referenceInput");
    expect(byLabel(parts, "listing")?.witness?.redeemer?.data).toEqual({ type: "CBOR", hex: "d87980" });
  });

  it("buyParts pays a fee above the minimum in full and skips a zero fee", () => {
    const big = { ...open, listing: { ...listingTerms, price: 200_000_000n } };
    const rich = { ...instance, utxo: instanceUtxo(vestingDatum(), 250_000_000n) };
    const parts = flat(buyParts({ script, open: big, instance: rich, now: END - 60_000, protocol: PROTOCOL }));
    expect(byLabel(parts, "fee")?.output?.amount.coin).toBe("2000000");
    const free = flat(
      buyParts({ script, open, instance, now: END - 60_000, protocol: { ...PROTOCOL, feeBps: 0 } }),
    );
    expect(byLabel(free, "fee")).toBeUndefined();
    expect(byLabel(free, "seller")?.output?.amount.coin).toBe("42000000");
  });

  it("buyParts ends the validity at the earliest of the deadline, the buyer window and the TTL [M3, M4]", () => {
    const until = (now: number, deadline = END, recoveryTime = END + 120_000) => {
      const parts = flat(
        buyParts({
          script,
          open: { ...open, listing: { ...listingTerms, deadline } },
          instance: { ...instance, datum: vestingDatum({ recoveryTime }) },
          now,
          protocol: PROTOCOL,
        }),
      );
      return parts.find((p) => p.kind === "validity")?.until;
    };
    expect(until(END - 60_000)).toBe(END);
    expect(until(END - 60_000, END + 3_600_000)).toBe(END + 60_000);
    expect(until(END - 3_600_000)).toBe(END - 3_000_000);
  });

  it("buyParts refuses a buy the validator rejects", () => {
    const buy = (over: Partial<Parameters<typeof buyParts>[0]>) =>
      buyParts({ script, open, instance, now: END - 60_000, protocol: PROTOCOL, ...over });
    expect(() => buy({ now: END })).toThrow("the payslip cannot be bought because the listing's deadline has passed");
    expect(() => buy({ instance: { ...instance, utxo: instanceUtxo(vestingDatum(), 39_999_999n) } })).toThrow(
      "the payslip cannot be bought because its instance holds less than the price",
    );
    expect(() => buy({ instance: { ...instance, datum: vestingDatum({ recoveryTime: END + 59_999 }) } })).toThrow(
      "the payslip cannot be bought because its recovery time leaves less than the buyer window after its end",
    );
  });

  it("withdrawListingParts spends the listing with Withdraw, signed by the seller's key", () => {
    const parts = flat(withdrawListingParts({ script, open }));
    expect(byLabel(parts, "listing")?.witness?.redeemer?.data).toEqual({ type: "CBOR", hex: "d87a80" });
    expect(parts.find((p) => p.kind === "guard")?.credential).toEqual({ type: "KEY", value: SELLER_KEY });
  });
});
