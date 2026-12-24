import { type Employer, isMember, type SettingsDeployment, teamOf } from "accrued-off-chain";

const STORAGE_KEY = "accrued.payrolls";
const HEX = /^[0-9a-f]*$/;
const DIGITS = /^[0-9]+$/;

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/**
 * encodePayrollId writes a payroll's Settings deployment as the id that a
 * payroll link carries in `?payroll=`: the seed transaction, its output index,
 * the employer and the apply delay, separated by dots. The employer is a key
 * hash, or the approvals a team requires and the key hashes of its members,
 * separated by hyphens.
 */
export const encodePayrollId = ({ seedUtxo, employer, applyDelay }: SettingsDeployment): string =>
  [
    seedUtxo.txHash,
    seedUtxo.outputIndex,
    employer.kind === "key" ? employer.hash : [employer.required, ...employer.members].join("-"),
    applyDelay,
  ].join(".");

/** decodeEmployer reads the employer of a payroll id, or null when it is malformed. */
const decodeEmployer = (text: string): Employer | null => {
  const [required = "", ...members] = text.split("-");
  if (members.length === 0) {
    return text.length === 56 && HEX.test(text) ? { kind: "key", hash: text } : null;
  }
  try {
    return DIGITS.test(required) ? teamOf(Number(required), members) : null;
  } catch {
    return null;
  }
};

/** decodePayrollId reads the deployment back from an id of `encodePayrollId`. */
export const decodePayrollId = (id: string): SettingsDeployment => {
  const parts = id.split(".");
  const [txHash = "", outputIndex = "", employerText = "", applyDelay = ""] = parts;
  const employer = decodeEmployer(employerText);
  const wellFormed =
    parts.length === 4 &&
    txHash.length === 64 &&
    HEX.test(txHash) &&
    DIGITS.test(outputIndex) &&
    DIGITS.test(applyDelay);
  if (!wellFormed || employer === null) throw new Error("the payroll link cannot be opened because its id is malformed");
  return {
    seedUtxo: { txHash, outputIndex: Number(outputIndex) },
    employer,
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

export type PayrollTag = "Yours" | "Your team" | "Shared with you" | "Demo";

const TAG_ORDER: PayrollTag[] = ["Yours", "Your team", "Shared with you", "Demo"];

/**
 * tagPayrolls tags each payroll by its relation to the wallet whose key hash
 * is `walletKeyHash`: the ones it runs alone, the ones a team with it runs, the
 * ones shared with it, and `demo`.
 * The demo payroll keeps its tag even when the wallet owns it.
 *
 * It returns the wallet's payrolls first, then the ones of its teams, the shared ones, and the demo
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
      : isMember(deployment.employer, walletKeyHash)
        ? deployment.employer.kind === "team"
          ? "Your team"
          : "Yours"
        : "Shared with you";
  return payrolls
    .map((deployment) => ({ deployment, tag: tagOf(deployment) }))
    .sort((a, b) => TAG_ORDER.indexOf(a.tag) - TAG_ORDER.indexOf(b.tag));
};
