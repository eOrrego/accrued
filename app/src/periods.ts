import type { PayAsset } from "accrued-off-chain";

const STORAGE_KEY = "accrued.periods";

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/**
 * A period paid from this browser: the payroll it belongs to, the payment
 * transaction, when it was paid and when it stops accruing, the asset it was
 * paid in, and the employees with their salary in base units, kept as text
 * because JSON has no bigint. `approveBy` is the last moment a team can send
 * the payment, for one that this browser shared before it was sent.
 */
export type PaidPeriod = {
  payrollId: string;
  txHash: string;
  paidAt: number;
  endTime: number;
  asset: PayAsset;
  employees: { address: string; amount: string }[];
  approveBy?: number;
};

const isPeriod = (value: unknown): value is PaidPeriod => {
  const period = value as Partial<PaidPeriod> | null;
  return (
    typeof period?.payrollId === "string" &&
    typeof period.txHash === "string" &&
    typeof period.paidAt === "number" &&
    typeof period.endTime === "number" &&
    typeof period.asset?.policyId === "string" &&
    typeof period.asset.assetName === "string" &&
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
