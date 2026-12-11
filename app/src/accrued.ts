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

/** The schedule of a salary: its total in lovelace and when it starts and stops accruing. */
export type Schedule = { total: bigint; startTime: number; endTime: number };

/** scheduleOf returns the schedule of the salary in ADA that `datum` locks, or null when it locks none. */
export const scheduleOf = (datum: VestingDatum): Schedule | null => {
  const salary = datum.vesting.find((asset) => asset.policyId === "" && asset.assetName === "");
  if (salary === undefined) return null;
  return { total: salary.total, startTime: datum.startTime, endTime: datum.endTime };
};

/**
 * earnedAt returns the lovelace that `schedule` has accrued at `now`, with the
 * fraction of a lovelace that the chain rounds down. The meter draws it on
 * every frame.
 */
export const earnedAt = ({ total, startTime, endTime }: Schedule, now: number): number => {
  if (now <= startTime) return 0;
  if (now >= endTime) return Number(total);
  return (Number(total) * (now - startTime)) / (endTime - startTime);
};

/**
 * claimableAt returns what `accruedLovelace` does for an instance that holds
 * `inInstance` lovelace, with the fraction of a lovelace that the chain rounds
 * down.
 */
export const claimableAt = (schedule: Schedule, inInstance: bigint, now: number): number =>
  Math.max(0, Number(inInstance) - (Number(schedule.total) - earnedAt(schedule, now)));

const UNITS = [
  { name: "Day", ms: 86_400_000 },
  { name: "Hour", ms: 3_600_000 },
  { name: "Minute", ms: 60_000 },
  { name: "Second", ms: 1000 },
] as const;

/**
 * periodPosition says where `now` falls in the period of `schedule`, such as
 * "Day 12 of 30". It counts in the largest unit the period has at least two
 * of.
 *
 * Before the period it says how many seconds are left to its start, and after
 * it, that the period ended.
 */
export const periodPosition = ({ startTime, endTime }: Schedule, now: number): string => {
  if (now < startTime) return `Starts in ${Math.ceil((startTime - now) / 1000)} s`;
  if (now >= endTime) return "Period ended";
  const span = endTime - startTime;
  const unit = UNITS.find(({ ms }) => span >= 2 * ms) ?? UNITS[UNITS.length - 1]!;
  const count = Math.ceil(span / unit.ms);
  const current = Math.min(count, Math.floor((now - startTime) / unit.ms) + 1);
  return `${unit.name} ${current} of ${count}`;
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

/**
 * missesOther tells whether the payslip units `read` lack one of the units
 * `shown` other than `except`. A read taken while the wallet is behind the
 * chain is expected to lack only the payslip that was just claimed in full.
 */
export const missesOther = (shown: string[], read: string[], except: string): boolean => {
  const found = new Set(read);
  return shown.some((unit) => unit !== except && !found.has(unit));
};
