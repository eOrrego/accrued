const STORAGE_KEY = "accrued.periods";

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/**
 * A period paid from this browser: the payroll it belongs to, the payment
 * transaction, when it was paid and when it stops accruing, and the employees
 * with their salary in lovelace, kept as text because JSON has no bigint.
 */
export type PaidPeriod = {
  payrollId: string;
  txHash: string;
  paidAt: number;
  endTime: number;
  employees: { address: string; lovelace: string }[];
};

const isPeriod = (value: unknown): value is PaidPeriod => {
  const period = value as Partial<PaidPeriod> | null;
  return (
    typeof period?.payrollId === "string" &&
    typeof period.txHash === "string" &&
    typeof period.paidAt === "number" &&
    typeof period.endTime === "number" &&
    Array.isArray(period.employees)
  );
};

const stored = (storage: Storage): PaidPeriod[] => {
  try {
    const periods: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(periods) ? periods.filter(isPeriod) : [];
  } catch {
    return [];
  }
};

/** rememberPeriod stores a period paid from this browser, once per payment. */
export const rememberPeriod = (storage: Storage, period: PaidPeriod): void => {
  const periods = stored(storage);
  if (periods.some((p) => p.txHash === period.txHash)) return;
  storage.setItem(STORAGE_KEY, JSON.stringify([...periods, period]));
};

/**
 * periodsOf lists the periods this browser paid for the payroll `payrollId`,
 * the newest first. Stored entries that cannot be read are skipped.
 */
export const periodsOf = (storage: Storage, payrollId: string): PaidPeriod[] =>
  stored(storage)
    .filter((p) => p.payrollId === payrollId)
    .sort((a, b) => b.paidAt - a.paidAt);
