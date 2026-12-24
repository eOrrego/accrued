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

import { employerCredential } from "./employer.js";
import { type PayAsset, quantityIn } from "./pay-asset.js";
import { lockAddressParts, payslipPolicy, payslipScript } from "./payslip.js";
import {
  decodeSettings,
  type PayrollParams,
  type SettingsDeployment,
  settingsRefFor,
} from "./settings.js";
import { isPayableInstance, readVestingDatum, vestingHash } from "./vesting-datum.js";

// Reading a transaction that another member of a team built. A signature of a
// team's member approves everything in the transaction, so this module names
// the one action of the payroll that the transaction takes, and refuses a
// transaction that does anything else.

/** What a transaction of a payroll does, as the members who approve it see it. */
export type Approval =
  | { kind: "launch"; params: PayrollParams }
  | { kind: "pay"; salaries: { address: string; datum: VestingDatum }[] }
  | { kind: "recover"; amount: bigint; asset: PayAsset; to: string }
  | { kind: "propose"; params: PayrollParams; applyAfter: number }
  | { kind: "apply"; params: PayrollParams };

/** The members of a transaction that `readApproval` reads. */
export type ReadableTx = Pick<
  BuiltTx,
  "prototype" | "inputs" | "outputs" | "redeemers" | "signers"
>;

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
 * it spends or puts at risk what the member's wallet holds, and when it does
 * anything besides one launch, payment, recovery, proposal or apply of this
 * payroll.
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
  if (asked.roles.some((role) => role !== "guard")) {
    return refuse("it spends funds of this wallet, and an approval never does");
  }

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
    body.donation
  ) {
    return refuse(MORE_THAN_ONE);
  }

  const scriptInputs = tx.inputs.map(toMeshUtxo).filter((u) => scriptHashAt(u.output.address));
  const outputs = tx.outputs.map(toMeshUtxo);
  const mints = Object.entries(body.mint ?? {});
  const certificates = body.certs?.length ?? 0;
  const runs = tx.redeemers.map(({ tag }) => tag).sort().join(" ");
  const settingsOutput = outputs.find((u) => isSettings(u, settings));

  if (runs === "CERT MINT" && certificates === 1 && scriptInputs.length === 0 && settingsOutput) {
    const minted = mints.length === 1 && mints[0][0] === settings.policyId;
    const registered = JSON.stringify(body.certs).includes(payslip);
    if (minted && registered) {
      return { kind: "launch", params: decodeSettings(settingsOutput.output.plutusData!).state.params };
    }
  }
  if (certificates > 0) return refuse(MORE_THAN_ONE);

  if (runs === "MINT" && scriptInputs.length === 0 && mints.length === 1 && mints[0][0] === payslip) {
    const names = Object.keys(mints[0][1]);
    return { kind: "pay", salaries: names.map((name) => salaryOf(name, payslip, outputs)) };
  }

  if (runs === "SPEND" && mints.length === 0 && scriptInputs.length === 1) {
    const [spent] = scriptInputs;
    if (isSettings(spent, settings) && settingsOutput) {
      const { params, pending } = decodeSettings(settingsOutput.output.plutusData!).state;
      return pending
        ? { kind: "propose", params: pending.params, applyAfter: pending.applyAfter }
        : { kind: "apply", params };
    }
    const datum = readVestingDatum(spent);
    if (datum && isPayableInstance(spent, datum, payslip, employer)) {
      const [to, ...others] = new Set(outputs.map((u) => u.output.address));
      if (to === undefined || others.length > 0) {
        return refuse("it sends the recovered salary to more than one address");
      }
      const [salary] = datum.vesting;
      return { kind: "recover", amount: quantityIn(spent.output.amount, salary), asset: salary, to };
    }
  }
  return refuse(MORE_THAN_ONE);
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

/** salaryOf returns who gets the payslip `name` in `outputs`, and the datum of its lock. */
function salaryOf(name: string, policy: string, outputs: UTxO[]) {
  const slip = outputs.find((u) => u.output.amount.some((a) => a.unit === policy + name));
  const lock = outputs.find((u) => {
    const { payment, stake } = lockAddressParts(u.output.address);
    return payment === vestingHash() && stake === name;
  });
  const datum = lock && readVestingDatum(lock);
  if (!slip || !datum) return refuse("one of its payslips has no salary");
  return { address: slip.output.address, datum };
}
