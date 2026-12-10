import type { VestingDatum } from "@contracts-library/meshjs";
import { buyUntil, feeOf, type ListingProtocol, type MarketListing, PROTOCOL, treasuryPaymentOf } from "accrued-off-chain";
import { lovelaceOf } from "./accrued";
import { adaText, parseAda } from "./employer";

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
 * readListing reads the sell form of a payslip whose instance holds
 * `remaining` lovelace: the price in ADA, fee included, and how long the
 * listing stays open from `now`. The deadline is cut at `latestDeadline`.
 *
 * It throws when the price is not an amount greater than zero, when it is
 * more than `remaining`, and when no buy could be valid after `now`.
 */
export const readListing = (input: {
  priceText: string;
  openForMs: number;
  remaining: bigint;
  datum: Pick<VestingDatum, "recoveryTime">;
  now: number;
  protocol?: ListingProtocol;
}): { price: bigint; deadline: number } => {
  const { priceText, openForMs, remaining, datum, now, protocol = PROTOCOL } = input;
  const price = parseAda(priceText);
  if (price === null || price <= 0n) {
    throw new Error('field "price" of the listing must be an amount of ADA greater than zero');
  }
  if (price > remaining) {
    throw new Error(
      `field "price" of the listing must be at most the ${adaText(remaining)} ADA left in the payslip`,
    );
  }
  const deadline = Math.min(now + openForMs, latestDeadline(datum, protocol));
  if (deadline <= now) {
    throw new Error("the payslip cannot be listed because its recovery time leaves no time for a buyer");
  }
  return { price, deadline };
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
  if (lovelaceOf(instance.utxo.output.amount) < listing.price) {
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

/**
 * buyCost returns what a buy at `price` moves, in lovelace: the market fee,
 * the treasury output, what the seller gets and what the buyer pays before the
 * network fee. The treasury output is the fee raised to the lowest lovelace an
 * output holds, so on small prices the buyer pays more than the price.
 */
export const buyCost = (
  price: bigint,
  protocol: Pick<ListingProtocol, "feeBps"> = PROTOCOL,
): { fee: bigint; toTreasury: bigint; sellerGets: bigint; total: bigint } => {
  const fee = feeOf(price, protocol.feeBps);
  const toTreasury = treasuryPaymentOf(price, protocol.feeBps);
  return { fee, toTreasury, sellerGets: price - fee, total: price - fee + toTreasury };
};
