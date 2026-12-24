import {
  applyParamsToScript,
  type Data,
  deserializeAddress,
  deserializeDatum,
  guard,
  mConStr0,
  mConStr1,
  mOutputReference,
  mPubKeyAddress,
  mScriptAddress,
  output,
  type PartEntry,
  type PlutusScript,
  type PubKeyAddress,
  referenceInput,
  serializeAddressObj,
  spend,
  type TxBuilder,
  type UTxO,
  validity,
} from "@meshsdk/core";
import type { VestingDatum } from "@contracts-library/meshjs";

import { bundledBlueprint, findValidator } from "./contract.js";
import type { Employer } from "./employer.js";
import { type PayAsset, quantityIn, sameAsset, valueOf } from "./pay-asset.js";
import { lockAddress } from "./payslip.js";
import { type ListingProtocol, PROTOCOL } from "./protocol.js";
import { decodeVestingDatum, holdsUnaccrued, isPayableInstance, vestingHash } from "./vesting-datum.js";

// The payslip market around the `listing` validator. A seller lists a payslip
// at the market address with a price and a deadline. A buyer pays the seller
// and the treasury, reads the vesting instance the payslip collects as a
// reference input, and takes the payslip. The seller can withdraw the listing
// while nobody has bought it.

/** The terms of a listing, as its inline datum holds them. */
export type ListingDatum = {
  /** The seller's full address, which the buy pays. */
  seller: string;
  /** The name of the listed payslip under the payslip policy. */
  payslipName: string;
  /** The price in base units of `priceAsset`, fee included. */
  price: bigint;
  /** The last moment a buy is valid, in POSIX milliseconds. */
  deadline: number;
  /** The asset of the price, which is the one the payslip collects. */
  priceAsset: PayAsset;
};

/** A listing at the market address that holds its payslip. */
export type OpenListing = {
  utxo: UTxO;
  listing: ListingDatum;
  /** The payslip's unit: the payslip policy id followed by its name. */
  unit: string;
};

/** A vesting instance a listed payslip collects, with its datum. */
export type ListedInstance = { utxo: UTxO; datum: VestingDatum };

/** How long a buy stays valid at most, in milliseconds. */
const BUY_TTL_MS = 10 * 60_000;

/**
 * listingScript applies the market's values to the `listing` validator of the
 * bundled blueprint: the payslip policy it sells, the vesting script of the
 * instances, the treasury, the fee and the buyer window.
 */
export function listingScript(payslipPolicy: string, protocol: ListingProtocol = PROTOCOL): PlutusScript {
  if (bundledBlueprint === null) {
    throw new Error(
      "the listing script cannot be built because no blueprint was bundled and the off-chain `just build` has to run first",
    );
  }
  const code = applyParamsToScript(findValidator(bundledBlueprint, "listing.spend"), [
    payslipPolicy,
    vestingHash(),
    addressToData(protocol.treasury),
    protocol.feeBps,
    protocol.buyerWindowMs,
  ]);
  return { code, version: "V3" };
}

/** listingAddress returns the market address, the `listing` script without stake. */
export function listingAddress(txBuilder: Pick<TxBuilder, "scriptAddress">, script: PlutusScript): string {
  return txBuilder.scriptAddress(script);
}

/** feeOf returns the fee on `price` for `feeBps` basis points, rounded down as `listing` does. */
export function feeOf(price: bigint, feeBps: number = PROTOCOL.feeBps): bigint {
  return (price * BigInt(feeBps)) / 10_000n;
}

/**
 * treasuryPaymentOf returns the value a buy at `price` sends to the treasury,
 * or null when the fee is zero. In ADA it is the fee raised to the lowest
 * lovelace an output holds. In a token it is the fee plus the lovelace the
 * output needs. In both cases the buyer adds what goes over the fee.
 */
export function treasuryPaymentOf(
  price: bigint,
  priceAsset: PayAsset,
  feeBps: number = PROTOCOL.feeBps,
): Record<string, bigint> | null {
  const fee = feeOf(price, feeBps);
  return fee > 0n ? valueOf(priceAsset, fee) : null;
}

/**
 * addressToData returns the Plutus data of a bech32 address, with its payment
 * and stake credentials, as a validator compares addresses.
 */
export function addressToData(address: string): Data {
  const { pubKeyHash, scriptHash, stakeCredentialHash, stakeScriptCredentialHash } =
    deserializeAddress(address);
  const stake = stakeCredentialHash || stakeScriptCredentialHash || undefined;
  const stakeIsScript = !stakeCredentialHash && Boolean(stakeScriptCredentialHash);
  return pubKeyHash
    ? mPubKeyAddress(pubKeyHash, stake, stakeIsScript)
    : mScriptAddress(scriptHash, stake, stakeIsScript);
}

/** listingDatumToData returns the inline datum of a listing. */
export function listingDatumToData(listing: ListingDatum): Data {
  return mConStr0([
    addressToData(listing.seller),
    listing.payslipName,
    listing.price,
    listing.deadline,
    listing.priceAsset.policyId,
    listing.priceAsset.assetName,
  ]);
}

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  bytes?: string;
  int?: number | bigint;
};

/** withNumberConstructors returns `value` with every constructor index as a number. */
function withNumberConstructors(value: PlutusJson): PlutusJson {
  if (value.constructor === undefined || !Array.isArray(value.fields)) return value;
  return { constructor: Number(value.constructor), fields: value.fields.map(withNumberConstructors) };
}

/**
 * readListingDatum reads the inline datum of `utxo` as a listing, with the
 * seller's address on the network of `utxo`'s own address.
 *
 * It returns null for a UTxO without an inline datum or with a datum of
 * another shape.
 */
export function readListingDatum(utxo: UTxO): ListingDatum | null {
  const cbor = utxo.output.plutusData;
  if (!cbor) return null;
  try {
    const json = deserializeDatum<PlutusJson>(cbor);
    if (Number(json.constructor) !== 0 || json.fields?.length !== 6) return null;
    const [seller, name, price, deadline, policy, asset] = json.fields;
    if (typeof name.bytes !== "string" || price.int === undefined || deadline.int === undefined) return null;
    if (typeof policy.bytes !== "string" || typeof asset.bytes !== "string") return null;
    const networkId = utxo.output.address.startsWith("addr_test") ? 0 : 1;
    return {
      seller: serializeAddressObj(withNumberConstructors(seller) as PubKeyAddress, networkId),
      payslipName: name.bytes,
      price: BigInt(price.int),
      deadline: Number(deadline.int),
      priceAsset: { policyId: policy.bytes, assetName: asset.bytes },
    };
  } catch {
    return null;
  }
}

function quantityOf(utxo: UTxO, unit: string): bigint {
  return utxo.output.amount
    .filter((a) => a.unit === unit)
    .reduce((sum, a) => sum + BigInt(a.quantity), 0n);
}

/**
 * listings returns the open listings of the market: the UTxOs at the market
 * address whose datum reads as a listing with a positive price and that hold
 * the payslip it names. A UTxO without such a datum, or without its payslip,
 * is skipped.
 */
export async function listings(
  txBuilder: Pick<TxBuilder, "scriptAddress">,
  script: PlutusScript,
  payslipPolicy: string,
  fetchAddressUTxOs: (address: string) => Promise<UTxO[]>,
): Promise<OpenListing[]> {
  const found: OpenListing[] = [];
  for (const utxo of await fetchAddressUTxOs(listingAddress(txBuilder, script))) {
    const listing = readListingDatum(utxo);
    if (!listing || listing.price <= 0n) continue;
    const unit = payslipPolicy + listing.payslipName;
    if (quantityOf(utxo, unit) < 1n) continue;
    found.push({ utxo, listing, unit });
  }
  return found;
}

/**
 * isCollectableInstance reports whether `utxo`, holding `datum`, is an
 * instance that the payslip of `listing` collects with at least its price, in
 * the asset of the price: rule M4 of `listing`, without the timing, which
 * depends on the buy.
 */
export function isCollectableInstance(
  utxo: UTxO,
  datum: VestingDatum,
  payslipPolicy: string,
  listing: Pick<ListingDatum, "payslipName" | "price" | "priceAsset">,
): boolean {
  const { payslipName, price, priceAsset } = listing;
  const { scriptHash, stakeScriptCredentialHash } = deserializeAddress(utxo.output.address);
  if (scriptHash !== vestingHash() || stakeScriptCredentialHash !== payslipName) return false;
  const { beneficiary, vesting, startTime, endTime } = datum;
  if (beneficiary.kind !== "script" || beneficiary.hash !== payslipPolicy) return false;
  const [asset, ...rest] = vesting;
  if (!asset || rest.length > 0 || !sameAsset(asset, priceAsset)) return false;
  if (asset.total <= 0n || startTime >= endTime) return false;
  return quantityIn(utxo.output.amount, priceAsset) >= price;
}

/**
 * findInstance returns the instance the listed payslip collects, read at its
 * lock address with `fetchAddressUTxOs`, or null when none is found. With
 * several, it returns the one that holds the most of the price's asset.
 *
 * The instance passes `isCollectableInstance`, which the buy needs, and also
 * the checks of `payslips` at `now`, so the buyer finds it later among the
 * payslips of the wallet. A seller can create an instance that passes only the
 * first and recover it when nobody claims it.
 */
export async function findInstance(
  txBuilder: Pick<TxBuilder, "scriptAddress">,
  payslipPolicy: string,
  employer: Employer,
  open: OpenListing,
  now: number,
  fetchAddressUTxOs: (address: string) => Promise<UTxO[]>,
): Promise<ListedInstance | null> {
  const { payslipName, priceAsset } = open.listing;
  const held = (utxo: UTxO) => quantityIn(utxo.output.amount, priceAsset);
  let best: ListedInstance | null = null;
  for (const utxo of await fetchAddressUTxOs(lockAddress(txBuilder, payslipName))) {
    if (!utxo.output.plutusData) continue;
    let datum: VestingDatum;
    try {
      datum = decodeVestingDatum(utxo.output.plutusData);
    } catch {
      continue;
    }
    if (!isCollectableInstance(utxo, datum, payslipPolicy, open.listing)) continue;
    if (!isPayableInstance(utxo, datum, payslipPolicy, employer)) continue;
    if (!holdsUnaccrued(utxo, datum, now)) continue;
    if (!best || held(utxo) > held(best.utxo)) {
      best = { utxo, datum };
    }
  }
  return best;
}

/**
 * listParts returns the output that lists the payslip `unit` at the market
 * address. The seller's wallet pays it and provides the payslip.
 *
 * It throws for a price that is not positive.
 */
export function listParts(input: {
  txBuilder: Pick<TxBuilder, "scriptAddress">;
  script: PlutusScript;
  unit: string;
  payslipPolicy: string;
  seller: string;
  price: bigint;
  priceAsset: PayAsset;
  deadline: number;
}): PartEntry[] {
  const { txBuilder, script, unit, payslipPolicy, seller, price, priceAsset, deadline } = input;
  if (price <= 0n) {
    throw new Error("the payslip cannot be listed because the price is not positive");
  }
  const payslipName = unit.slice(payslipPolicy.length);
  return [
    output({
      address: listingAddress(txBuilder, script),
      value: { [unit]: 1n },
      datum: { type: "inline", data: listingDatumToData({ seller, payslipName, price, deadline, priceAsset }) },
      label: "listing",
    }),
  ];
}

/** buyUntil returns the latest moment a buy of `open` can be valid at, from `now`. */
export function buyUntil(
  open: OpenListing,
  instance: ListedInstance,
  now: number,
  protocol: ListingProtocol = PROTOCOL,
): number {
  return Math.min(
    open.listing.deadline,
    instance.datum.recoveryTime - protocol.buyerWindowMs,
    now + BUY_TTL_MS,
  );
}

/**
 * buyParts returns the parts of a buy of `open`: the spend of the listing,
 * the instance as a reference input, the payment to the seller and the fee to
 * the treasury, both tagged with the listing's output reference, and the
 * validity up to `buyUntil`. The seller gets the price minus the fee and the
 * lovelace the listing held, and each payment holds at least the lovelace its
 * output needs.
 * The payslip goes to the buyer with the change.
 *
 * It throws when the instance holds less than the price, when its recovery
 * time leaves less than the buyer window after its end, and when the buy can
 * no longer be valid after `now`.
 */
export function buyParts(input: {
  script: PlutusScript;
  open: OpenListing;
  instance: ListedInstance;
  now: number;
  protocol?: ListingProtocol;
}): PartEntry[] {
  const { script, open, instance, now, protocol = PROTOCOL } = input;
  const { utxo, listing } = open;
  if (quantityIn(instance.utxo.output.amount, listing.priceAsset) < listing.price) {
    throw new Error("the payslip cannot be bought because its instance holds less than the price");
  }
  if (instance.datum.recoveryTime < instance.datum.endTime + protocol.buyerWindowMs) {
    throw new Error(
      "the payslip cannot be bought because its recovery time leaves less than the buyer window after its end",
    );
  }
  const until = buyUntil(open, instance, now, protocol);
  if (until <= now) {
    throw new Error("the payslip cannot be bought because the listing's deadline has passed");
  }
  const fee = feeOf(listing.price, protocol.feeBps);
  const toTreasury = treasuryPaymentOf(listing.price, listing.priceAsset, protocol.feeBps);
  const tag = mOutputReference(utxo.input.txHash, utxo.input.outputIndex);
  return [
    spend.plutus({ utxo, script, redeemer: { data: mConStr0([]) }, label: "listing" }),
    referenceInput({ utxo: instance.utxo, label: "instance" }),
    output({
      address: listing.seller,
      value: valueOf(listing.priceAsset, listing.price - fee, {
        lovelace: quantityOf(utxo, "lovelace"),
      }),
      datum: { type: "inline", data: tag },
      label: "seller",
    }),
    toTreasury !== null &&
      output({
        address: protocol.treasury,
        value: toTreasury,
        datum: { type: "inline", data: tag },
        label: "fee",
      }),
    validity({ until }),
  ];
}

/**
 * withdrawListingParts returns the parts that give the listed payslip back
 * to the seller: the spend of the listing, signed by the seller's payment
 * key. The payslip goes to the seller with the change.
 */
export function withdrawListingParts(input: { script: PlutusScript; open: OpenListing }): PartEntry[] {
  const { script, open } = input;
  const { pubKeyHash } = deserializeAddress(open.listing.seller);
  return [
    spend.plutus({ utxo: open.utxo, script, redeemer: { data: mConStr1([]) }, label: "listing" }),
    guard.pubKey({ keyHash: pubKeyHash }),
  ];
}
