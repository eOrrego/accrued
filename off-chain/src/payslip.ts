import {
  applyParamsToScript,
  cst,
  deserializeAddress,
  mConStr0,
  mint,
  mOutputReference,
  output,
  type PartEntry,
  type PlutusScript,
  referenceInput,
  resolveScriptHash,
  serializeData,
  spend,
  type TxBuilder,
  type UTxO,
  validity,
} from "@meshsdk/core";
import {
  assertLockValue,
  claimParts,
  credentialToData,
  registerWithdrawalScript,
  type VestingDatum,
  vestingDatumToData,
  vestingScript,
} from "@contracts-library/meshjs";

import { bundledBlueprint, findValidator, type SettingsRef } from "./contract.js";
import { approvalParts, type Employer, employerCredential } from "./employer.js";
import { mergeParts } from "./parts.js";
import { formatAmount, lockFloor, valueOf } from "./pay-asset.js";
import type { PayrollParams } from "./settings.js";
import { holdsUnaccrued, isPayableInstance, readVestingDatum, vestingHash } from "./vesting-datum.js";

// The payroll's transactions around the `payslip` validator. Paying a period
// mints one payslip per employee and locks each salary in a linear vesting
// instance whose beneficiary is the payslip policy. Claiming a salary spends
// the instance together with the UTxO that holds its payslip, and the
// `payslip` validator authorizes the claim through a zero withdrawal.
//
// For employee `i` of a period, the payslip output is output `2i` and the
// lock output is output `2i + 1` of the transaction. The payslip's name is
// derived from the seed UTxO and the lock's index, so it is unique.

/** An employee paid in a period, and the salary in base units of the pay asset. */
export type Employee = { address: string; amount: bigint };

/** A payslip a wallet holds, with the vesting instance it can claim. */
export type Payslip = {
  /** The payslip's unit: the payslip policy id followed by its name. */
  unit: string;
  /** The wallet UTxO that holds the payslip. */
  holding: UTxO;
  /** The vesting instance at the payslip's lock address. */
  instance: UTxO;
  datum: VestingDatum;
};

/**
 * payslipScript applies the payroll's parameters to the `payslip` validator
 * of the bundled blueprint: the Settings instance it reads, the vesting
 * script it locks salaries in, and the employer who approves each payment.
 */
export function payslipScript(ref: SettingsRef, employer: Employer): PlutusScript {
  if (bundledBlueprint === null) {
    throw new Error(
      "the payslip script cannot be built because no blueprint was bundled and the off-chain `just build` has to run first",
    );
  }
  const code = applyParamsToScript(findValidator(bundledBlueprint, "payslip.mint"), [
    ref.policyId,
    ref.tokenName,
    vestingHash(),
    credentialToData(employerCredential(employer)),
  ]);
  return { code, version: "V3" };
}

/** payslipPolicy returns the policy id of the payslips, the hash of `payslip`. */
export function payslipPolicy(payslip: PlutusScript): string {
  return resolveScriptHash(payslip.code, "V3");
}

/**
 * payslipName returns the name of the payslip whose lock is output `lockIx`
 * of the transaction that spends `seed`: blake2b-224 over the CBOR of the
 * seed's output reference followed by the CBOR of `lockIx`, as the `payslip`
 * validator computes it.
 */
export function payslipName(seed: Pick<UTxO, "input">, lockIx: number): string {
  const preimage =
    serializeData(mOutputReference(seed.input.txHash, seed.input.outputIndex)) +
    serializeData(lockIx);
  return cst.blake2b.hash(cst.HexBlob(preimage), 28);
}

/**
 * lockAddress returns the address of the salary lock for the payslip `name`:
 * the vesting script as payment credential, staked to the script credential
 * `name`.
 */
export function lockAddress(txBuilder: Pick<TxBuilder, "scriptAddress">, name: string): string {
  return txBuilder.scriptAddress(vestingScript(), { type: "SCRIPT", value: name });
}

/** lockAddressParts returns the script hashes that an address of `lockAddress` is made of. */
export function lockAddressParts(address: string): { payment: string; stake: string } {
  const { scriptHash, stakeScriptCredentialHash } = deserializeAddress(address);
  return { payment: scriptHash, stake: stakeScriptCredentialHash };
}

/**
 * registerParts registers the stake credential of `payslip`, which a zero
 * withdrawal needs before its first claim. The registration runs the
 * validator's `publish` handler and pays the ledger's key deposit.
 */
export function registerParts(payslip: PlutusScript): PartEntry[] {
  return [registerWithdrawalScript(payslip)];
}

export type PayInput = {
  txBuilder: Pick<TxBuilder, "scriptAddress">;
  payslip: PlutusScript;
  /** The UTxO holding the Settings token, read as a reference input. */
  settingsUtxo: UTxO;
  /** A wallet UTxO the payment spends, which makes the payslip names unique. */
  seed: UTxO;
  employer: Employer;
  /** The members who approve the payment when the employer is a team. */
  approvers?: string[];
  employees: Employee[];
  /** When the salaries start to accrue, in POSIX milliseconds. */
  startTime: number;
  /** How long the salaries take to accrue in full, in milliseconds. */
  periodMs: number;
  /** The last moment the payment is valid, in POSIX milliseconds. */
  until: number;
  params: PayrollParams;
};

/**
 * payParts returns the parts of a period payment and, for each employee, the
 * payslip unit, the lock address and the vesting datum of the lock. The
 * salaries are in the payroll's pay asset. The wallet that builds the payment
 * pays them, and the employer approves it. The claim window counts from the later of the period's end and
 * `until`.
 *
 * It throws for an empty employee list and for a salary outside the payroll's
 * limits, which the `payslip` validator rejects.
 */
export function payParts(input: PayInput): {
  parts: PartEntry[];
  slips: { unit: string; address: string; datum: VestingDatum }[];
} {
  const { txBuilder, payslip, seed, employer, employees, startTime, periodMs, until, params } =
    input;
  const { payAsset } = params;
  if (employees.length === 0) {
    throw new Error("the period cannot be paid because the employee list is empty");
  }
  employees.forEach((employee, i) => {
    if (employee.amount <= 0n || employee.amount > params.maxPerPayslip) {
      throw new Error(
        `the period cannot be paid because the salary of employee ${i + 1} is not above zero and up to ${formatAmount(params.maxPerPayslip, payAsset)}`,
      );
    }
  });
  const policy = payslipPolicy(payslip);
  const endTime = startTime + periodMs;
  const recoveryTime = Math.max(endTime, until) + params.minClaimWindow;

  const slips = employees.map((employee, i) => {
    const name = payslipName(seed, 2 * i + 1);
    const datum: VestingDatum = {
      beneficiary: { kind: "script", hash: policy },
      locker: employerCredential(employer),
      vesting: [{ ...payAsset, total: employee.amount }],
      startTime,
      endTime,
      recoveryTime,
    };
    return { name, unit: policy + name, address: lockAddress(txBuilder, name), datum };
  });

  const redeemer = mConStr0([
    mOutputReference(seed.input.txHash, seed.input.outputIndex),
    slips.map((_, i) => mConStr0([2 * i + 1, 2 * i])),
  ]);
  const parts: PartEntry[] = [
    referenceInput({ utxo: input.settingsUtxo, label: "settings" }),
    approvalParts(employer, input.approvers),
    spend.pubKey({ utxo: seed, label: "seed" }),
    mint.plutus({
      script: payslip,
      redeemer: { data: redeemer },
      assets: Object.fromEntries(slips.map((s) => [s.name, 1n])),
      label: "payslips",
    }),
    slips.map((slip, i) => {
      const floor = lockFloor(payAsset);
      const value = valueOf(payAsset, slip.datum.vesting[0].total, { floor });
      assertLockValue(
        slip.datum,
        Object.entries(value).map(([unit, quantity]) => ({ unit, quantity: quantity.toString() })),
        { minLovelace: floor },
      );
      return [
        output({
          address: employees[i].address,
          value: { [slip.unit]: 1n },
          label: `payslip ${i + 1}`,
        }),
        output({
          address: slip.address,
          value,
          datum: { type: "inline", data: vestingDatumToData(slip.datum) },
          label: `lock ${i + 1}`,
        }),
      ];
    }),
    validity({ until }),
  ];
  return {
    parts,
    slips: slips.map(({ unit, address, datum }) => ({ unit, address, datum })),
  };
}

/**
 * claimWithPayslipParts returns the parts of a claim on `instance`: the
 * vesting claim of what has accrued by `validFrom`, authorized by a zero
 * withdrawal of `payslip`, and the spend of `holding`, the UTxO with the
 * payslip. The payslip returns to the payer with the change. While some salary
 * is still to accrue in a token, the instance keeps the lovelace that its
 * output needs, and the last claim takes it.
 *
 * It throws when the instance holds less than the salary is still to accrue,
 * because the holder would add the difference.
 */
export function claimWithPayslipParts(input: {
  payslip: PlutusScript;
  instance: UTxO;
  datum: VestingDatum;
  holding: UTxO;
  validFrom: number;
}): PartEntry[] {
  const { payslip, instance, datum, holding, validFrom } = input;
  if (!holdsUnaccrued(instance, datum, validFrom)) {
    throw new Error(
      "the salary cannot be claimed because its instance holds less than what is still to accrue",
    );
  }
  return mergeParts(
    claimParts({
      vestingUtxo: instance,
      datum,
      validFrom,
      authorizer: { scriptCbor: payslip.code },
      minUtxoLovelace: lockFloor(datum.vesting[0]),
    }),
    [spend.pubKey({ utxo: holding, label: "payslip" })],
  );
}

/**
 * payslips finds, among `walletUtxos`, the payslips of the payroll and the
 * vesting instance each one can claim. For each payslip it reads the UTxOs at
 * the payslip's lock address with `fetchAddressUTxOs`, and keeps those whose
 * datum decodes as a vesting datum, passes `isPayableInstance` and holds what
 * its salary is still to accrue at `now`.
 *
 * A UTxO at a lock address without a datum, with another datum, with a
 * schedule the payroll does not create or with too little salary is skipped.
 */
export async function payslips(
  txBuilder: Pick<TxBuilder, "scriptAddress">,
  payslip: PlutusScript,
  employer: Employer,
  walletUtxos: UTxO[],
  now: number,
  fetchAddressUTxOs: (address: string) => Promise<UTxO[]>,
): Promise<Payslip[]> {
  const policy = payslipPolicy(payslip);
  const found: Payslip[] = [];
  for (const holding of walletUtxos) {
    for (const { unit, quantity } of holding.output.amount) {
      if (!unit.startsWith(policy) || unit.length === policy.length || BigInt(quantity) <= 0n) {
        continue;
      }
      const name = unit.slice(policy.length);
      for (const instance of await fetchAddressUTxOs(lockAddress(txBuilder, name))) {
        const datum = readVestingDatum(instance);
        if (!datum || !isPayableInstance(instance, datum, policy, employer)) continue;
        if (holdsUnaccrued(instance, datum, now)) {
          found.push({ unit, holding, instance, datum });
        }
      }
    }
  }
  return found;
}
