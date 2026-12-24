import { type PayrollProvider, readVestingDatum, TUSDM } from "accrued-off-chain";
import { type Schedule, scheduleOf } from "./accrued";

/**
 * The payment whose payslip the landing page shows accruing, as the hash of
 * its transaction on the app's network, or null to show the example payslip.
 */
export const SHOWCASE_PAY_TX: string | null =
  "978e5ca24ed48d4eca3bd1bc2d430fc0c45255c750a812317de2ef8f2a49745f";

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
