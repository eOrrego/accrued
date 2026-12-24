import {
  type Approval,
  formatAmount,
  isMember,
  type PayAsset,
  type PayrollParams,
  PREPROD_ASSETS,
  sameAsset,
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

/** teamText writes how many members of `team` approve and who they are, with `own` as this wallet. */
export const teamText = (team: Team, own: string): string => {
  const names = team.members.map((member) => (member === own ? "this wallet" : memberLabel(team, member)));
  return `${team.required} of ${team.members.length} approve: ${names.join(", ")}`;
};

const timeText = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/** assetText names `asset` by its ticker, or by its whole policy and name when the app does not know it. */
const assetText = ({ policyId, assetName }: PayAsset): string => {
  const known = PREPROD_ASSETS.find((asset) => sameAsset(asset, { policyId, assetName }));
  return known ? known.ticker : `an unknown token, ${policyId}.${assetName}`;
};

/** amountText writes an amount of `asset`, in base units when the app does not know its decimals. */
const amountText = (amount: bigint, asset: PayAsset): string =>
  PREPROD_ASSETS.some((known) => sameAsset(known, asset))
    ? formatAmount(amount, asset)
    : `${amount} units of ${assetText(asset)}`;

/** The rules of a payroll, one line for each. */
const rulesOf = ({ paused, maxPerPayslip, minClaimWindow, payAsset }: PayrollParams): [string, string][] => [
  ["Payments", paused ? "paused" : "running"],
  ["Salaries in", assetText(payAsset)],
  ["Most per payslip", amountText(maxPerPayslip, payAsset)],
  ["Time to claim after a period ends", durationText(minClaimWindow)],
];

const allRules = (params: PayrollParams) => rulesOf(params).map(([name, value]) => `${name}: ${value}.`);

/** changes writes every rule that differs between two sets of rules, with both values. */
const changes = (before: PayrollParams, after: PayrollParams): string[] => {
  const next = rulesOf(after);
  const lines = rulesOf(before).flatMap(([name, value], i) =>
    value === next[i][1] ? [] : [`${name}: from ${value} to ${next[i][1]}.`],
  );
  return lines.length === 0 ? ["It changes no rule."] : [...lines, "The other rules stay as they are."];
};

const changeTitle = (verb: "Propose to" | "", before: PayrollParams, after: PayrollParams): string => {
  const action =
    before.paused === after.paused ? "change the rules of" : after.paused ? "pause" : "resume";
  const text = verb === "" ? action : `${verb} ${action}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} this payroll`;
};

/**
 * describeApproval writes what a member approves: a title and one line for each
 * thing the transaction does, with every address in full. A change of the rules
 * shows each rule before and after it.
 */
export const describeApproval = (approval: Approval): { title: string; lines: string[] } => {
  switch (approval.kind) {
    case "launch":
      return { title: "Create this payroll", lines: allRules(approval.params) };
    case "pay":
      return {
        title: `Pay ${approval.salaries.length} ${approval.salaries.length === 1 ? "salary" : "salaries"}`,
        lines: approval.salaries.map(({ address, datum }) => {
          const [salary] = datum.vesting;
          return (
            `${amountText(salary.total, salary)} to ${address}, accruing from ${timeText(datum.startTime)} ` +
            `to ${timeText(datum.endTime)}. The team can recover what is not claimed by ${timeText(datum.recoveryTime)}.`
          );
        }),
      };
    case "recover":
      return {
        title: "Recover an unclaimed salary",
        lines: [`${amountText(approval.amount, approval.asset)} goes to ${approval.to}.`],
      };
    case "propose": {
      const { params, before, applyAfter } = approval;
      return {
        title: changeTitle("Propose to", before.params, params),
        lines: [
          ...changes(before.params, params),
          `It can be applied from ${timeText(applyAfter)}.`,
          ...(before.pending
            ? [`It replaces a change that waits to be applied. ${changes(before.params, before.pending.params).join(" ")}`]
            : []),
        ],
      };
    }
    case "apply":
      return {
        title: changeTitle("", approval.before.params, approval.params),
        lines: changes(approval.before.params, approval.params),
      };
  }
};

/**
 * describePayroll writes which payroll a member approves for: its id, who runs
 * it and how long its changes wait. `known` says whether this browser had the
 * payroll. A code carries its own payroll, so anyone can write one that names
 * this wallet as a member.
 */
export const describePayroll = (
  { seedUtxo, employer, applyDelay }: SettingsDeployment,
  own: string,
  known: boolean,
): { lines: string[]; warning: string | null } => ({
  lines: [
    `Payroll ${seedUtxo.txHash}#${seedUtxo.outputIndex}.`,
    ...(employer.kind === "team" ? [`Run by a team where ${teamText(employer, own)}.`] : []),
    `Its changes wait at least ${durationText(applyDelay)}.`,
  ],
  warning: known
    ? null
    : "This browser does not know this payroll. Approve it only if your team told you about it, and check who approves.",
});
