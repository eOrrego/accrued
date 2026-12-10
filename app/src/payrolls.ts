import type { SettingsDeployment } from "accrued-off-chain";

const STORAGE_KEY = "accrued.payrolls";
const HEX = /^[0-9a-f]*$/;
const DIGITS = /^[0-9]+$/;

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/**
 * encodePayrollId writes a payroll's Settings deployment as the id that a
 * payroll link carries in `?payroll=`: the seed transaction, its output index,
 * the employer's key hash and the apply delay, separated by dots.
 */
export const encodePayrollId = ({ seedUtxo, authKeyHash, applyDelay }: SettingsDeployment): string =>
  [seedUtxo.txHash, seedUtxo.outputIndex, authKeyHash, applyDelay].join(".");

/** decodePayrollId reads the deployment back from an id of `encodePayrollId`. */
export const decodePayrollId = (id: string): SettingsDeployment => {
  const parts = id.split(".");
  const [txHash = "", outputIndex = "", authKeyHash = "", applyDelay = ""] = parts;
  const wellFormed =
    parts.length === 4 &&
    txHash.length === 64 &&
    HEX.test(txHash) &&
    DIGITS.test(outputIndex) &&
    authKeyHash.length === 56 &&
    HEX.test(authKeyHash) &&
    DIGITS.test(applyDelay);
  if (!wellFormed) throw new Error("the payroll link cannot be opened because its id is malformed");
  return {
    seedUtxo: { txHash, outputIndex: Number(outputIndex) },
    authKeyHash,
    applyDelay: Number(applyDelay),
  };
};

const storedIds = (storage: Storage): string[] => {
  try {
    const ids: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

/**
 * knownPayrolls lists the payrolls this browser knows: `fallback`, the payroll
 * the project deployed, followed by every payroll opened from a link. Stored
 * ids that no longer decode are skipped.
 */
export const knownPayrolls = (storage: Storage, fallback: SettingsDeployment): SettingsDeployment[] => {
  const ids = [encodePayrollId(fallback), ...storedIds(storage)];
  return [...new Set(ids)].flatMap((id) => {
    try {
      return [decodePayrollId(id)];
    } catch {
      return [];
    }
  });
};

/** rememberPayroll stores a payroll opened from a link, once. */
export const rememberPayroll = (storage: Storage, deployment: SettingsDeployment): void => {
  const ids = storedIds(storage);
  const id = encodePayrollId(deployment);
  if (!ids.includes(id)) storage.setItem(STORAGE_KEY, JSON.stringify([...ids, id]));
};

export type PayrollTag = "Yours" | "Shared with you" | "Demo";

const TAG_ORDER: PayrollTag[] = ["Yours", "Shared with you", "Demo"];

/**
 * tagPayrolls tags each payroll by its relation to the wallet whose key hash
 * is `walletKeyHash`: its own payrolls, the ones shared with it, and `demo`.
 * The demo payroll keeps its tag even when the wallet owns it.
 *
 * It returns the wallet's payrolls first, then the shared ones, and the demo
 * payroll last, keeping the given order within each tag.
 */
export const tagPayrolls = (
  payrolls: SettingsDeployment[],
  demo: SettingsDeployment,
  walletKeyHash: string,
): { deployment: SettingsDeployment; tag: PayrollTag }[] => {
  const demoId = encodePayrollId(demo);
  const tagOf = (deployment: SettingsDeployment): PayrollTag =>
    encodePayrollId(deployment) === demoId
      ? "Demo"
      : deployment.authKeyHash === walletKeyHash
        ? "Yours"
        : "Shared with you";
  return payrolls
    .map((deployment) => ({ deployment, tag: tagOf(deployment) }))
    .sort((a, b) => TAG_ORDER.indexOf(a.tag) - TAG_ORDER.indexOf(b.tag));
};
