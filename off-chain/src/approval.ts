import {
  type BuiltTx,
  deserializeAddress,
  networkConfig,
  type NetworkInput,
  serializeRewardAddress,
  toMeshUtxo,
  type UTxO,
} from "@meshsdk/core";
import type { VestingDatum } from "@contracts-library/meshjs";

import { employerCredential, isMember } from "./employer.js";
import { lockFloor, type PayAsset, quantityIn, valueOf } from "./pay-asset.js";
import { lockAddressParts, payslipPolicy, payslipScript } from "./payslip.js";
import {
  decodeSettings,
  type PayrollParams,
  type SettingsDeployment,
  settingsRefFor,
  type SettingsState,
} from "./settings.js";
import { isPayableInstance, readVestingDatum } from "./vesting-datum.js";

// Reading a transaction that another member of a team built. A signature of a
// team's member approves everything in the body of the transaction, so this
// module names the one action of the payroll that the body takes, and refuses
// a transaction that does anything else. The redeemers are not read: whoever
// passes the transaction can change them without changing what is signed.

type Certificate = NonNullable<BuiltTx["prototype"]["body"]["certs"]>[number];

/** What a transaction of a payroll does, as the members who approve it see it. */
export type Approval =
  | { kind: "launch"; params: PayrollParams }
  | { kind: "pay"; salaries: { address: string; datum: VestingDatum }[] }
  | { kind: "recover"; amount: bigint; asset: PayAsset; to: string }
  /** `before` is the payroll as the proposal finds it, with the change it replaces. */
  | { kind: "propose"; params: PayrollParams; applyAfter: number; before: SettingsState }
  | { kind: "apply"; params: PayrollParams; before: SettingsState };

/** The members of a transaction that `readApproval` reads. */
export type ReadableTx = Pick<
  BuiltTx,
  "prototype" | "inputs" | "outputs" | "signers" | "missing" | "fee" | "validity"
>;

/**
 * The most lovelace a fee takes. The largest transaction the ledger accepts
 * costs less, so a higher fee only burns the funds that the transaction spends.
 */
export const MAX_FEE_LOVELACE = 5_000_000n;

const refuse = (cause: string): never => {
  throw new Error(`the transaction cannot be approved because ${cause}`);
};

const MORE_THAN_ONE = "it does more than one action of this payroll";

const scriptHashAt = (address: string) => deserializeAddress(address).scriptHash;

/**
 * readApproval returns the action of the payroll in `deployment` that `tx`
 * takes, for the member of its team with the payment key `keyHash`. `tx` comes
 * from `TxBuilder.fromCbor`, with its inputs read from the chain.
 *
 * It throws when the transaction does not ask for that member's signature, when
 * a signature that is still missing would do more than approve, and when it
 * does anything besides one launch, payment, recovery, proposal or apply of
 * this payroll. A missing signature of a key outside the team is one that
 * spends, such as another address of the wallet that approves.
 */
export function readApproval(
  tx: ReadableTx,
  deployment: SettingsDeployment,
  keyHash: string,
  network: NetworkInput,
): Approval {
  const { employer } = deployment;
  if (employer.kind !== "team") return refuse("one key runs this payroll and needs no approvals");
  const { networkId } = networkConfig(network);
  const settings = settingsRefFor(deployment, networkId);
  const payslip = payslipPolicy(payslipScript(settings, employer));

  const asked = tx.signers.keys.find((key) => key.keyHash === keyHash);
  if (asked === undefined) return refuse("it does not ask for the signature of this wallet");
  const onlyApproves = (key: (typeof tx.missing)[number]) =>
    isMember(employer, key.keyHash) && key.roles.every((role) => role === "guard");
  if (![asked, ...tx.missing].every(onlyApproves) || tx.signers.byronAddresses.length > 0) {
    return refuse("it asks for a signature that spends funds, and an approval never does");
  }
  if (tx.fee > MAX_FEE_LOVELACE) return refuse(`its network fee is over ${MAX_FEE_LOVELACE / 1_000_000n} ADA`);
  if (tx.validity?.until === undefined) return refuse("it has no last moment to send it");

  const { body } = tx.prototype;
  const teamHash = employerCredential(employer).hash;
  const withdrawals = Object.entries(body.withdrawals ?? {});
  const teamAccount = serializeRewardAddress(teamHash, true, networkId === 1 ? 1 : 0);
  if (
    withdrawals.length !== 1 ||
    withdrawals[0][0] !== teamAccount ||
    withdrawals[0][1] !== "0" ||
    tx.signers.nativeScripts.length !== 1 ||
    body.voting_procedures?.length ||
    body.voting_proposals?.length ||
    body.donation ||
    body.auxiliary_data_hash
  ) {
    return refuse(MORE_THAN_ONE);
  }

  const scriptInputs = tx.inputs.map(toMeshUtxo).filter((u) => scriptHashAt(u.output.address));
  const outputs = tx.outputs.map(toMeshUtxo);
  const mints = Object.entries(body.mint ?? {});
  const certificates = body.certs ?? [];
  const settingsOutput = outputs.find((u) => isSettings(u, settings));

  if (certificates.length > 0) {
    const launches =
      certificates.length === 1 &&
      registers(certificates[0], payslip) &&
      scriptInputs.length === 0 &&
      mints.length === 1 &&
      mints[0][0] === settings.policyId;
    const state = launches && settingsOutput && stateOf(settingsOutput);
    if (!state || state.pending) return refuse(MORE_THAN_ONE);
    return { kind: "launch", params: state.params };
  }

  if (mints.length > 0) {
    if (mints.length > 1 || mints[0][0] !== payslip || scriptInputs.length > 0) return refuse(MORE_THAN_ONE);
    const names = Object.entries(mints[0][1]).map(([name, quantity]) =>
      quantity === "1" ? name : refuse(MORE_THAN_ONE),
    );
    return { kind: "pay", salaries: names.map((name) => salaryOf(name, payslip, deployment, outputs)) };
  }

  const [spent, ...others] = scriptInputs;
  if (spent === undefined || others.length > 0) return refuse(MORE_THAN_ONE);
  if (isSettings(spent, settings) && settingsOutput) {
    const before = stateOf(spent);
    const { params, pending } = stateOf(settingsOutput);
    return pending ? { kind: "propose", ...pending, before } : { kind: "apply", params, before };
  }
  const datum = readVestingDatum(spent);
  if (!datum || !isPayableInstance(spent, datum, payslip, employer)) return refuse(MORE_THAN_ONE);
  const [to, ...more] = new Set(outputs.map((u) => u.output.address));
  if (to === undefined || more.length > 0) {
    return refuse("it sends the recovered salary to more than one address");
  }
  const [salary] = datum.vesting;
  return { kind: "recover", amount: quantityIn(spent.output.amount, salary), asset: salary, to };
}

/** stateOf returns the parameters and the pending change that a Settings UTxO holds. */
const stateOf = (utxo: UTxO): SettingsState => decodeSettings(utxo.output.plutusData!).state;

/** registers reports whether `certificate` only registers the script credential `hash`. */
function registers(certificate: Certificate, hash: string): boolean {
  if (certificate.type !== "STAKE_REGISTRATION") return false;
  const { type, value } = certificate.value.stake_credential;
  return type === "SCRIPT" && value === hash;
}

/** isSettings reports whether `utxo` is the Settings UTxO of the payroll, with its token. */
function isSettings(
  utxo: UTxO,
  { policyId, tokenName, address }: ReturnType<typeof settingsRefFor>,
): boolean {
  return (
    utxo.output.address === address &&
    utxo.output.plutusData !== undefined &&
    utxo.output.amount.some((a) => a.unit === policyId + tokenName && a.quantity === "1")
  );
}

/**
 * salaryOf returns who gets the payslip `name` in `outputs`, and the datum of
 * its lock. It throws unless one output has the payslip and one locks its
 * salary, with exactly the value that a payment of this payroll locks. The
 * validator checks the lock that the redeemer points to, so with two of them
 * the one shown could be the one it does not check.
 */
function salaryOf(name: string, policy: string, { employer }: SettingsDeployment, outputs: UTxO[]) {
  const slips = outputs.filter((u) => u.output.amount.some((a) => a.unit === policy + name));
  const locks = outputs.filter((u) => lockAddressParts(u.output.address).stake === name);
  if (slips.length !== 1 || locks.length !== 1) return refuse("one of its payslips has no single salary");
  const datum = readVestingDatum(locks[0]);
  if (!datum || !isPayableInstance(locks[0], datum, policy, employer)) {
    return refuse("one of its salaries is not one that this payroll pays");
  }
  const [salary] = datum.vesting;
  const expected = Object.entries(valueOf(salary, salary.total, { floor: lockFloor(salary) }));
  const { amount } = locks[0].output;
  const exact = expected.every(([unit, quantity]) =>
    amount.some((a) => a.unit === unit && BigInt(a.quantity) === quantity),
  );
  if (!exact) return refuse("one of its salaries locks another amount than its payslip collects");
  return { address: slips[0].output.address, datum };
}
