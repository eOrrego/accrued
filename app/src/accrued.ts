import { vestedQuantity, type VestingDatum } from "@contracts-library/meshjs";

/**
 * accruedLovelace returns the lovelace that the holder of a payslip can claim
 * at `now` from its instance, which holds `inInstance` lovelace: what the
 * schedule of `datum` has accrued so far, less what earlier claims took. The
 * view calls it every second with the local clock, without reading the chain.
 *
 * It is 0n before the period starts, and everything left in the instance once
 * the period ends.
 */
export const accruedLovelace = (datum: VestingDatum, inInstance: bigint, now: number): bigint => {
  const salary = datum.vesting.find((asset) => asset.policyId === "" && asset.assetName === "");
  if (salary === undefined || now < datum.startTime) return 0n;
  const stillLocked = salary.total - vestedQuantity(salary.total, datum.startTime, datum.endTime, now);
  const claimable = inInstance - stillLocked;
  return claimable > 0n ? claimable : 0n;
};

/** lovelaceOf returns the lovelace in a list of Mesh amounts. */
export const lovelaceOf = (amount: { unit: string; quantity: string }[]): bigint =>
  BigInt(amount.find((asset) => asset.unit === "lovelace")?.quantity ?? "0");

/** formatAda formats lovelace as ADA with six decimals. */
export const formatAda = (lovelace: bigint): string => {
  const whole = lovelace / 1_000_000n;
  const fraction = (lovelace % 1_000_000n).toString().padStart(6, "0");
  return `${whole}.${fraction}`;
};
