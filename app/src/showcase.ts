import {
  Market,
  type MarketListing,
  Payroll,
  type PayrollProvider,
  quantityIn,
  readVestingDatum,
  type SettingsDeployment,
  TUSDM,
} from "accrued-off-chain";
import { type Schedule, scheduleOf } from "./accrued";
import { NETWORK } from "./chain";
import { buyBlocked, type BuyCost, buyCost } from "./market";

/**
 * The payment whose payslip the landing page shows accruing, as the hash of
 * its transaction on the app's network, or null to show the example payslip.
 */
export const SHOWCASE_PAY_TX: string | null =
  "a2c8b7ca2e2e224cd03caf913cebef96599378ad73db38da465041201f62bb72";

const DAY_MS = 86_400_000;

/** What the landing page shows: a salary, and whether a payment on chain locked it. */
export type Showcase = { live: boolean; schedule: Schedule };

/** exampleSchedule returns a salary of 1000 tUSDM over 30 days that is 38% into its period at `now`. */
export const exampleSchedule = (now: number): Schedule => {
  const startTime = Math.round(now - 0.38 * 30 * DAY_MS);
  const asset = { policyId: TUSDM.policyId, assetName: TUSDM.assetName };
  return { asset, total: 1_000_000_000n, startTime, endTime: startTime + 30 * DAY_MS };
};

/**
 * readShowcase reads the schedule of the first salary that the payment
 * `txHash` locked. It returns null when the payment locked no salary.
 */
export const readShowcase = async (
  provider: Pick<PayrollProvider, "fetchUTxOs">,
  txHash: string,
): Promise<Schedule | null> => {
  for (const output of await provider.fetchUTxOs(txHash)) {
    const datum = readVestingDatum(output);
    const schedule = datum === null ? null : scheduleOf(datum);
    if (schedule !== null) return schedule;
  }
  return null;
};

/**
 * showcaseAt chooses what the landing page shows at `now`. It is the salary
 * `paid` on chain until its period ends, and `example` when there is none or
 * its period is over.
 */
export const showcaseAt = (paid: Schedule | null, example: Schedule, now: number): Showcase =>
  paid !== null && now < paid.endTime
    ? { live: true, schedule: paid }
    : { live: false, schedule: example };

/** A payslip for sale: what it still collects and until when, and what its buy moves. */
export type Sale = { live: boolean; schedule: Schedule; left: bigint; cost: BuyCost };

/** exampleSale is a payslip of `exampleSchedule` with 667 tUSDM left, for sale at 640. */
export const exampleSale = (schedule: Schedule): Sale => ({
  live: false,
  schedule,
  left: 667_000_000n,
  cost: buyCost(640_000_000n, schedule.asset),
});

/** saleGain returns what the buyer earns by claiming all that is left, in the asset of the salary. */
export const saleGain = ({ left, cost }: Pick<Sale, "left" | "cost">): bigint => left - cost.total;

/**
 * saleAt chooses the listing the landing page shows at `now`: of the ones that
 * can be bought and leave the buyer a gain, the one that leaves the most. It
 * returns null when there is none.
 */
export const saleAt = (open: MarketListing[], now: number): Sale | null =>
  open
    .flatMap((listing) => {
      const { instance } = listing;
      const schedule = instance && scheduleOf(instance.datum);
      if (instance === null || schedule === null || buyBlocked(listing, now) !== null) return [];
      const { price, priceAsset } = listing.listing;
      const left = quantityIn(instance.utxo.output.amount, priceAsset);
      return [{ live: true, schedule, left, cost: buyCost(price, priceAsset) }];
    })
    .filter((sale) => saleGain(sale) > 0n)
    .sort((a, b) => (saleGain(b) > saleGain(a) ? 1 : -1))[0] ?? null;

/** readSale reads the listing that `saleAt` chooses in the market of `deployment`, without a wallet. */
export const readSale = async (
  provider: PayrollProvider,
  deployment: SettingsDeployment,
): Promise<Sale | null> => {
  const wallet = { getChangeAddress: () => Promise.reject(new Error("no wallet is connected")) };
  const { policy, employer } = new Payroll({ provider, wallet, network: NETWORK, deployment });
  const market = new Market({ provider, wallet, network: NETWORK, payslipPolicy: policy, employer });
  return saleAt(await market.listings(), Date.now());
};
