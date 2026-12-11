import {
  type Employee,
  MAX_EMPLOYEES_PER_PAYMENT,
  type PayrollParams,
  type SettingsState,
} from "accrued-off-chain";

/** A row of the period form, as the employer typed it. */
export type EmployeeRow = { address: string; ada: string };

/** The period lengths the employer can choose, in milliseconds. */
export const PERIOD_OPTIONS = [
  { label: "2 minutes", ms: 120_000 },
  { label: "10 minutes", ms: 600_000 },
  { label: "1 hour", ms: 3_600_000 },
  { label: "30 days", ms: 30 * 86_400_000 },
] as const;

/** The minimum time between proposing a change to a payroll and applying it. */
export const APPLY_DELAY_MS = 60_000;

const ADA_TEXT = /^[0-9]+(\.[0-9]{1,6})?$/;
const WHOLE = /^[0-9]+$/;

/**
 * parseAda reads an amount of ADA with at most 6 decimals, as typed in a form,
 * and returns it in lovelace. It returns null for text that is not such an
 * amount, such as a negative number or a comma as the decimal separator.
 */
export const parseAda = (text: string): bigint | null => {
  const trimmed = text.trim();
  if (!ADA_TEXT.test(trimmed)) return null;
  const [whole = "0", fraction = ""] = trimmed.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
};

/** adaText writes lovelace as ADA without trailing zeros, such as `1000` or `2.5`. */
export const adaText = (lovelace: bigint): string => {
  const whole = lovelace / 1_000_000n;
  const fraction = (lovelace % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction === "" ? whole.toString() : `${whole}.${fraction}`;
};

/**
 * readEmployees reads the rows of the period form as the employees to pay,
 * skipping blank rows. Each address has to belong to `network`, and each
 * amount has to be greater than zero and at most the payroll's
 * `maxPerPayslip`. The list holds at most `MAX_EMPLOYEES_PER_PAYMENT`
 * employees, the most one transaction pays. Errors name the row by its
 * position in the form.
 */
export const readEmployees = (
  rows: EmployeeRow[],
  maxPerPayslip: bigint,
  network: string,
): Employee[] => {
  const prefix = network === "mainnet" ? "addr1" : "addr_test1";
  const employees = rows.flatMap((row, i) => {
    const address = row.address.trim();
    if (address === "" && row.ada.trim() === "") return [];
    const position = i + 1;
    if (!address.startsWith(prefix)) {
      throw new Error(`field "address" of employee ${position} must be a ${network} address`);
    }
    const lovelace = parseAda(row.ada);
    if (lovelace === null || lovelace === 0n) {
      throw new Error(`field "amount" of employee ${position} must be an amount of ADA greater than 0`);
    }
    if (lovelace > maxPerPayslip) {
      throw new Error(
        `field "amount" of employee ${position} must be at most ${adaText(maxPerPayslip)} ADA`,
      );
    }
    return [{ address, lovelace }];
  });
  if (employees.length === 0) {
    throw new Error("the period cannot be paid because the employee list is empty");
  }
  if (employees.length > MAX_EMPLOYEES_PER_PAYMENT) {
    throw new Error(`field "employees" of the period must have at most ${MAX_EMPLOYEES_PER_PAYMENT} entries`);
  }
  return employees;
};

/**
 * readPayrollParams reads the form that creates a payroll: the maximum salary
 * per payslip in ADA and the claim window in whole minutes. A new payroll
 * starts unpaused.
 */
export const readPayrollParams = (maxAda: string, windowMinutes: string): PayrollParams => {
  const maxPerPayslip = parseAda(maxAda);
  if (maxPerPayslip === null || maxPerPayslip === 0n) {
    throw new Error('field "max per payslip" of payroll must be an amount of ADA greater than 0');
  }
  const minutes = windowMinutes.trim();
  if (!WHOLE.test(minutes) || Number(minutes) === 0) {
    throw new Error('field "claim window" of payroll must be a whole number of minutes greater than 0');
  }
  return { paused: false, maxPerPayslip, minClaimWindow: Number(minutes) * 60_000 };
};

/**
 * payBlocked says why the connected wallet cannot pay a period of the payroll
 * in `state`, or returns null when it can. A paused payroll blocks every
 * wallet, and only the employer's key can sign a payment.
 */
export const payBlocked = (state: SettingsState, isEmployer: boolean): string | null => {
  if (state.params.paused) return "the period cannot be paid because the payroll is paused";
  if (!isEmployer) return "the period cannot be paid because this wallet is not the payroll's employer";
  return null;
};
