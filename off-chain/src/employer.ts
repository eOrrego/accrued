import {
  certificate,
  guard,
  type NativeScript,
  type PartEntry,
  resolveNativeScriptHash,
  withdrawal,
} from "@meshsdk/core";
import type { Credential } from "@contracts-library/meshjs";

/** The most members of a team. */
export const MAX_TEAM_MEMBERS = 10;

/**
 * A group of keys that runs a payroll together. `members` are the payment key
 * hashes of its members, and `required` is how many of them approve each
 * action.
 */
export type Team = { kind: "team"; required: number; members: string[] };

/** Who runs a payroll: the holder of one key, or a team. */
export type Employer = { kind: "key"; hash: string } | Team;

const KEY_HASH = /^[0-9a-f]{56}$/;

/**
 * teamOf returns the team where `required` of `members` approve. The members
 * are sorted, so the same people make the same team in any order.
 *
 * It throws for fewer than two members, more than `MAX_TEAM_MEMBERS`, a
 * repeated member, a malformed key hash, and a number of approvals that the
 * team cannot give.
 */
export function teamOf(required: number, members: string[]): Team {
  if (members.length < 2 || members.length > MAX_TEAM_MEMBERS) {
    throw new Error(`field "members" of team must have between 2 and ${MAX_TEAM_MEMBERS} members`);
  }
  if (!members.every((member) => KEY_HASH.test(member))) {
    throw new Error('field "members" of team must be payment key hashes');
  }
  if (new Set(members).size !== members.length) {
    throw new Error('field "members" of team must not repeat a member');
  }
  if (!Number.isInteger(required) || required < 1 || required > members.length) {
    throw new Error(`field "required" of team must be between 1 and ${members.length}`);
  }
  return { kind: "team", required, members: [...members].sort() };
}

/** teamScript returns the native script that `required` members of `team` satisfy. */
export function teamScript({ required, members }: Team): NativeScript {
  return {
    type: "atLeast",
    required,
    scripts: members.map((keyHash) => ({ type: "sig", keyHash })),
  };
}

/**
 * employerCredential returns the credential that the contracts know the
 * employer by: its key, or the script of its team.
 */
export function employerCredential(employer: Employer): Credential {
  return employer.kind === "key"
    ? { kind: "key", hash: employer.hash }
    : { kind: "script", hash: resolveNativeScriptHash(teamScript(employer)) };
}

/** isMember reports whether the key `keyHash` can approve for `employer`. */
export function isMember(employer: Employer, keyHash: string): boolean {
  return employer.kind === "key" ? employer.hash === keyHash : employer.members.includes(keyHash);
}

/**
 * approvalParts returns the parts that make a transaction approved by
 * `employer`. A key signs. A team withdraws zero with its script, and the
 * members in `approvers` are required signers, so each wallet knows that its
 * signature is needed and the fee counts exactly those signatures.
 *
 * It throws when `approvers` is not `required` different members of the team.
 */
export function approvalParts(employer: Employer, approvers: string[] = []): PartEntry[] {
  if (employer.kind === "key") return [guard.pubKey({ keyHash: employer.hash })];
  const { required, members } = employer;
  const chosen = new Set(approvers);
  if (chosen.size !== approvers.length || chosen.size !== required) {
    throw new Error(
      `the transaction cannot be approved because the team needs ${required} different approvers and got ${chosen.size}`,
    );
  }
  if (!approvers.every((approver) => members.includes(approver))) {
    throw new Error("the transaction cannot be approved because an approver is not a member of the team");
  }
  return [
    withdrawal.native({ script: teamScript(employer), amount: 0n, label: "team" }),
    ...approvers.map((keyHash) => guard.pubKey({ keyHash })),
  ];
}

/**
 * registerTeamParts registers the stake credential of `team`, which its zero
 * withdrawals need. The ledger checks the withdrawals of a transaction before
 * its certificates, so the registration goes in an earlier transaction than
 * the first approval. It is needed once per team and pays the key deposit.
 *
 * The certificate takes no witness, so any wallet can send it.
 *
 * @todo use `certificate.stakeRegistration`, which the team has to approve.
 * REVISIT-IF: the network enters the era after Conway, which drops this one.
 */
export function registerTeamParts(team: Team): PartEntry[] {
  const { hash } = employerCredential(team);
  return [certificate.legacyStakeRegistration({ stake: { type: "SCRIPT", value: hash } })];
}
