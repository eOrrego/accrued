import {
  BUYER_WINDOW_MS,
  describeAsset,
  type Employee,
  formatAmount,
  MAX_EMPLOYEES_PER_PAYMENT,
  parseAmount,
  type PayAsset,
  type PayrollParams,
  type SettingsState,
} from "accrued-off-chain";

/** A row of the period form, as the employer typed it. */
export type EmployeeRow = { address: string; amount: string };

/** The period lengths the employer can choose, in milliseconds. */
export const PERIOD_OPTIONS = [
  { label: "2 minutes", ms: 120_000 },
  { label: "10 minutes", ms: 600_000 },
  { label: "1 hour", ms: 3_600_000 },
  { label: "30 days", ms: 30 * 86_400_000 },
] as const;

const DAY_MS = 86_400_000;

/**
 * How long employees can keep to claim after a period ends, as the employer
 * can choose it. Only the options of at least `BUYER_WINDOW_MS` let the
 * payslips be sold.
 */
export const WINDOW_OPTIONS = [
  { label: "7 days", ms: 7 * DAY_MS },
  { label: "30 days", ms: 30 * DAY_MS },
  { label: "1 day", ms: DAY_MS },
  { label: "2 minutes, to try the recovery", ms: 120_000 },
] as const;

/** sellable reports whether the payslips of a payroll with `minClaimWindow` can be sold. */
export const sellable = (minClaimWindow: number): boolean => minClaimWindow >= BUYER_WINDOW_MS;

/** durationText writes milliseconds in whole days when they are, and in minutes otherwise. */
export const durationText = (ms: number): string => {
  const [count, unit] = ms % DAY_MS === 0 ? [ms / DAY_MS, "day"] : [ms / 60_000, "minute"];
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
};

/** The minimum time between proposing a change to a payroll and applying it. */
export const APPLY_DELAY_MS = 60_000;

/**
 * readEmployees reads the rows of the period form as the employees to pay,
 * skipping blank rows. Each address has to belong to `network`, and each
 * amount has to be greater than zero and at most `maxPerPayslip`, in the
 * payroll's `payAsset`. The list holds at most `max` employees, the most one
 * transaction of the payroll pays. Errors name the row by its
 * position in the form.
 */
export const readEmployees = (
  rows: EmployeeRow[],
  { maxPerPayslip, payAsset }: Pick<PayrollParams, "maxPerPayslip" | "payAsset">,
  network: string,
  max = MAX_EMPLOYEES_PER_PAYMENT,
): Employee[] => {
  const prefix = network === "mainnet" ? "addr1" : "addr_test1";
  const employees = rows.flatMap((row, i) => {
    const address = row.address.trim();
    if (address === "" && row.amount.trim() === "") return [];
    const position = i + 1;
    if (!address.startsWith(prefix)) {
      throw new Error(`field "address" of employee ${position} must be a ${network} address`);
    }
    const amount = parseAmount(row.amount, payAsset);
    if (amount === null || amount === 0n) {
      const { ticker } = describeAsset(payAsset);
      throw new Error(`field "amount" of employee ${position} must be an amount of ${ticker} greater than 0`);
    }
    if (amount > maxPerPayslip) {
      throw new Error(
        `field "amount" of employee ${position} must be at most ${formatAmount(maxPerPayslip, payAsset)}`,
      );
    }
    return [{ address, amount }];
  });
  if (employees.length === 0) {
    throw new Error("the period cannot be paid because the employee list is empty");
  }
  if (employees.length > max) {
    throw new Error(`field "employees" of the period must have at most ${max} entries`);
  }
  return employees;
};

/**
 * readPayrollParams reads the form that creates a payroll: the asset salaries
 * are paid in, the maximum salary per payslip as typed, and the claim window. A
 * new payroll starts unpaused.
 */
export const readPayrollParams = (
  maxText: string,
  minClaimWindow: number,
  { policyId, assetName }: PayAsset,
): PayrollParams => {
  const payAsset = { policyId, assetName };
  const maxPerPayslip = parseAmount(maxText, payAsset);
  if (maxPerPayslip === null || maxPerPayslip === 0n) {
    const { ticker } = describeAsset(payAsset);
    throw new Error(`field "max per payslip" of payroll must be an amount of ${ticker} greater than 0`);
  }
  return { paused: false, maxPerPayslip, minClaimWindow, payAsset };
};

/**
 * payBlocked says why the connected wallet cannot pay a period of the payroll
 * in `state`, or returns null when it can. A paused payroll blocks every
 * wallet, and only the employer can approve a payment. `registered` is whether
 * the payslip credential is registered, or null when it was not found: without
 * it nobody can claim.
 */
export const payBlocked = (
  { state, registered }: { state: SettingsState; registered: boolean | null },
  isEmployer: boolean,
): string | null => {
  if (state.params.paused) return "the period cannot be paid because the payroll is paused";
  if (!isEmployer) return "the period cannot be paid because this wallet is not the payroll's employer";
  if (registered !== true) {
    return "the period cannot be paid because the payslip credential of the payroll was not found, and nobody could claim without it. Refresh checks it again";
  }
  return null;
};
