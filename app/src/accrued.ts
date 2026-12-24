import { vestedQuantity, type VestingDatum } from "@contracts-library/meshjs";
import type { PayAsset } from "accrued-off-chain";

/**
 * accruedAmount returns how much the holder of a payslip can claim at `now`
 * from its instance, which holds `inInstance` of the salary's asset: what the
 * schedule of `datum` has accrued so far, less what earlier claims took. The
 * view calls it every second with the local clock, without reading the chain.
 *
 * It is 0n before the period starts, and everything left in the instance once
 * the period ends.
 */
export const accruedAmount = (datum: VestingDatum, inInstance: bigint, now: number): bigint => {
  const [salary] = datum.vesting;
  if (salary === undefined || now < datum.startTime) return 0n;
  const stillLocked = salary.total - vestedQuantity(salary.total, datum.startTime, datum.endTime, now);
  const claimable = inInstance - stillLocked;
  return claimable > 0n ? claimable : 0n;
};

/** The schedule of a salary: its asset, its total and when it starts and stops accruing. */
export type Schedule = { asset: PayAsset; total: bigint; startTime: number; endTime: number };

/** scheduleOf returns the schedule of the salary that `datum` locks, or null when it locks none. */
export const scheduleOf = (datum: VestingDatum): Schedule | null => {
  const [salary] = datum.vesting;
  if (salary === undefined) return null;
  const { policyId, assetName, total } = salary;
  return { asset: { policyId, assetName }, total, startTime: datum.startTime, endTime: datum.endTime };
};

/**
 * earnedAt returns what `schedule` has accrued at `now`, in base units, with
 * the fraction of a unit that the chain rounds down. The meter draws it on
 * every frame.
 */
export const earnedAt = ({ total, startTime, endTime }: Schedule, now: number): number => {
  if (now <= startTime) return 0;
  if (now >= endTime) return Number(total);
  return (Number(total) * (now - startTime)) / (endTime - startTime);
};

/**
 * claimableAt returns what `accruedAmount` does for an instance that holds
 * `inInstance` of the salary's asset, with the fraction of a unit that the
 * chain rounds down.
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

/**
 * missesOther tells whether the payslip units `read` lack one of the units
 * `shown` other than `except`. A read taken while the wallet is behind the
 * chain is expected to lack only the payslip that was just claimed in full.
 */
export const missesOther = (shown: string[], read: string[], except: string): boolean => {
  const found = new Set(read);
  return shown.some((unit) => unit !== except && !found.has(unit));
};
