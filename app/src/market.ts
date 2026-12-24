import type { VestingDatum } from "@contracts-library/meshjs";
import {
  ADA,
  buyUntil,
  describeAsset,
  feeOf,
  formatAmount,
  isAda,
  type ListingProtocol,
  type MarketListing,
  parseAmount,
  type PayAsset,
  PROTOCOL,
  quantityIn,
  treasuryPaymentOf,
  unitOf,
} from "accrued-off-chain";

/** How long a listing stays open, as the seller can choose it. */
export const LISTING_OPTIONS = [
  { label: "10 minutes", ms: 10 * 60_000 },
  { label: "1 hour", ms: 60 * 60_000 },
  { label: "1 day", ms: 24 * 60 * 60_000 },
] as const;

/**
 * latestDeadline returns the last moment a buy of a payslip with `datum` can
 * be valid at: its recovery time less the market's buyer window.
 */
export const latestDeadline = (
  datum: Pick<VestingDatum, "recoveryTime">,
  protocol: ListingProtocol = PROTOCOL,
): number => datum.recoveryTime - protocol.buyerWindowMs;

/**
 * sellBlocked says why nobody could buy a payslip with `datum` at `now`, or
 * returns null when someone could. The market needs the recovery time to leave
 * the buyer window both after the end of the period and after the buy.
 */
export const sellBlocked = (
  datum: Pick<VestingDatum, "endTime" | "recoveryTime">,
  now: number,
  protocol: ListingProtocol = PROTOCOL,
): string | null => {
  if (latestDeadline(datum, protocol) < datum.endTime) {
    return "the payslip cannot be listed because its recovery time leaves less than the buyer window after its end";
  }
  if (latestDeadline(datum, protocol) <= now) {
    return "the payslip cannot be listed because its recovery time leaves no time for a buyer";
  }
  return null;
};

/**
 * readListing reads the sell form of a payslip whose instance holds
 * `remaining` of the salary's asset: the price in that asset, fee included,
 * and how long the listing stays open from `now`. The deadline is cut at
 * `latestDeadline`.
 *
 * It throws when the price is not an amount greater than zero, when it is
 * more than `remaining`, and for the reasons of `sellBlocked`.
 */
export const readListing = (input: {
  priceText: string;
  openForMs: number;
  remaining: bigint;
  datum: Pick<VestingDatum, "vesting" | "endTime" | "recoveryTime">;
  now: number;
  protocol?: ListingProtocol;
}): { price: bigint; priceAsset: PayAsset; deadline: number } => {
  const { priceText, openForMs, remaining, datum, now, protocol = PROTOCOL } = input;
  const [{ policyId, assetName }] = datum.vesting;
  const priceAsset = { policyId, assetName };
  const price = parseAmount(priceText, priceAsset);
  if (price === null || price <= 0n) {
    const { ticker } = describeAsset(priceAsset);
    throw new Error(`field "price" of the listing must be an amount of ${ticker} greater than zero`);
  }
  if (price > remaining) {
    throw new Error(
      `field "price" of the listing must be at most the ${formatAmount(remaining, priceAsset)} left in the payslip`,
    );
  }
  const blocked = sellBlocked(datum, now, protocol);
  if (blocked !== null) throw new Error(blocked);
  return { price, priceAsset, deadline: Math.min(now + openForMs, latestDeadline(datum, protocol)) };
};

/**
 * buyBlocked says why `open` cannot be bought at `now`, or returns null when
 * it can. It checks what the buy checks before the chain does.
 */
export const buyBlocked = (
  open: MarketListing,
  now: number,
  protocol: ListingProtocol = PROTOCOL,
): string | null => {
  const { instance, listing } = open;
  if (instance === null) {
    return "the payslip cannot be bought because the instance it collects is not found";
  }
  if (quantityIn(instance.utxo.output.amount, listing.priceAsset) < listing.price) {
    return "the payslip cannot be bought because its instance holds less than the price";
  }
  if (instance.datum.recoveryTime < instance.datum.endTime + protocol.buyerWindowMs) {
    return "the payslip cannot be bought because its recovery time leaves less than the buyer window after its end";
  }
  if (buyUntil(open, instance, now, protocol) <= now) {
    return "the payslip cannot be bought because the listing has expired";
  }
  return null;
};

/** What a buy moves before the network fee, in base units of the price's asset unless noted. */
export type BuyCost = {
  fee: bigint;
  sellerGets: bigint;
  /** What the buyer pays in the price's asset. */
  total: bigint;
  /** The lovelace the treasury output holds besides a fee in a token, or 0n for a price in ADA. */
  treasuryLovelace: bigint;
};

/**
 * buyCost returns what a buy at `price` of `priceAsset` moves: the market fee,
 * what the seller gets and what the buyer pays. In ADA, the treasury output is
 * the fee raised to the lowest lovelace an output holds, so on small prices the
 * buyer pays more than the price. In a token, the buyer pays the price and adds
 * the lovelace of the treasury output.
 */
export const buyCost = (
  price: bigint,
  priceAsset: PayAsset,
  protocol: Pick<ListingProtocol, "feeBps"> = PROTOCOL,
): BuyCost => {
  const fee = feeOf(price, protocol.feeBps);
  const treasury = treasuryPaymentOf(price, priceAsset, protocol.feeBps);
  const sellerGets = price - fee;
  return {
    fee,
    sellerGets,
    total: sellerGets + (treasury?.[unitOf(priceAsset)] ?? 0n),
    treasuryLovelace: isAda(priceAsset) ? 0n : (treasury?.[unitOf(ADA)] ?? 0n),
  };
};

/**
 * minimumTopUp returns the lovelace a buyer pays above the price because the
 * treasury output has to hold a minimum, or 0n when the fee alone reaches it.
 */
export const minimumTopUp = ({ fee, sellerGets, total, treasuryLovelace }: BuyCost): bigint =>
  treasuryLovelace > 0n ? treasuryLovelace : total - sellerGets - fee;

/** costText writes what the buyer pays before the network fee, such as `9 tUSDM and 1.5 ADA`. */
export const costText = ({ total, treasuryLovelace }: BuyCost, priceAsset: PayAsset): string =>
  formatAmount(total, priceAsset) + (treasuryLovelace > 0n ? ` and ${formatAmount(treasuryLovelace, ADA)}` : "");
