import {
  type Approval,
  describeAsset,
  formatAmount,
  isMember,
  type PayrollParams,
  type SettingsDeployment,
  type Team,
  teamOf,
} from "accrued-off-chain";
import { deserializeAddress } from "@meshsdk/core";
import { decodePayrollId, encodePayrollId } from "./payrolls";
import { durationText } from "./employer";

const PREFIX = "accrued-approval";
const CBOR = /^[0-9a-f]+$/;

/**
 * encodeApproval writes a transaction that a team has to approve as the code
 * its members pass to each other: the payroll's id and the CBOR of the
 * transaction with the signatures it has so far.
 */
export const encodeApproval = (deployment: SettingsDeployment, tx: string): string =>
  [PREFIX, encodePayrollId(deployment), tx].join(":");

/** decodeApproval reads the payroll and the transaction back from a code of `encodeApproval`. */
export const decodeApproval = (code: string): { deployment: SettingsDeployment; tx: string } => {
  const [prefix, id = "", tx = "", ...rest] = code.replace(/\s/g, "").split(":");
  if (prefix !== PREFIX || rest.length > 0 || !CBOR.test(tx)) {
    throw new Error("the transaction cannot be read because its code is incomplete or is not from accrued");
  }
  return { deployment: decodePayrollId(id), tx };
};

/**
 * readTeam reads the form that names a team: the address of the connected
 * wallet, who is always in the team, the addresses of its teammates as typed,
 * and how many members approve each action. Blank rows are skipped.
 */
export const readTeam = (ownAddress: string, rows: string[], required: number, network: string): Team => {
  const prefix = network === "mainnet" ? "addr1" : "addr_test1";
  const keys = [ownAddress, ...rows].flatMap((row, i) => {
    const address = row.trim();
    if (address === "") return [];
    const who = i === 0 ? "this wallet" : `teammate ${i}`;
    const malformed = `field "address" of ${who} must be a ${network} wallet address`;
    if (!address.startsWith(prefix)) throw new Error(malformed);
    let key: string | undefined;
    try {
      key = deserializeAddress(address).pubKeyHash;
    } catch {
      throw new Error(malformed);
    }
    if (!key) throw new Error(malformed);
    return [key];
  });
  return teamOf(required, keys);
};

/** memberLabel names a member of `team` by its place in it and the start of its key hash. */
export const memberLabel = (team: Team, keyHash: string): string =>
  `Member ${team.members.indexOf(keyHash) + 1} (key ${keyHash.slice(0, 8)}…)`;

/**
 * approversWith returns the members who approve with `own`: `own` and the
 * members in `chosen`, completed in the order of the team when they are too
 * few. A team where one approval is enough has only `own`.
 */
export const approversWith = (team: Team, own: string, chosen: string[]): string[] => {
  if (!isMember(team, own)) return [];
  const others = team.members.filter((member) => member !== own);
  const picked = [
    ...others.filter((member) => chosen.includes(member)),
    ...others.filter((member) => !chosen.includes(member)),
  ];
  return [own, ...picked.slice(0, team.required - 1)];
};

const rules = ({ maxPerPayslip, minClaimWindow, payAsset }: PayrollParams) =>
  `Salaries in ${describeAsset(payAsset).ticker}, at most ${formatAmount(maxPerPayslip, payAsset)} each, with ` +
  `${durationText(minClaimWindow)} to claim after a period ends.`;

const timeText = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/**
 * describeApproval writes what a member approves: a title and one line for each
 * thing the transaction does, with every address in full.
 */
export const describeApproval = (approval: Approval): { title: string; lines: string[] } => {
  switch (approval.kind) {
    case "launch":
      return { title: "Create this payroll", lines: [rules(approval.params)] };
    case "pay":
      return {
        title: `Pay ${approval.salaries.length} ${approval.salaries.length === 1 ? "salary" : "salaries"}`,
        lines: approval.salaries.map(({ address, datum }) => {
          const [salary] = datum.vesting;
          return (
            `${formatAmount(salary.total, salary)} to ${address}, accruing from ${timeText(datum.startTime)} ` +
            `to ${timeText(datum.endTime)}. The team can recover what is not claimed by ${timeText(datum.recoveryTime)}.`
          );
        }),
      };
    case "recover":
      return {
        title: "Recover an unclaimed salary",
        lines: [`${formatAmount(approval.amount, approval.asset)} goes to ${approval.to}.`],
      };
    case "propose":
      return {
        title: approval.params.paused ? "Propose to pause this payroll" : "Propose new rules for this payroll",
        lines: [rules(approval.params), `It can be applied from ${timeText(approval.applyAfter)}.`],
      };
    case "apply":
      return {
        title: approval.params.paused ? "Pause this payroll" : "Apply the new rules of this payroll",
        lines: [rules(approval.params)],
      };
  }
};
