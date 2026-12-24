import { deserializeAddress, deserializeDatum, resolveScriptHash, type UTxO } from "@meshsdk/core";
import { type Credential, type VestingDatum, vestedQuantity, vestingScript } from "@contracts-library/meshjs";

import { type Employer, employerCredential } from "./employer.js";
import { isAda, MIN_OUTPUT_LOVELACE, quantityIn, unitOf } from "./pay-asset.js";

// Reading the vesting instances a period payment creates. Each instance is a
// UTxO at the linear vesting script of @contracts-library/meshjs, staked to
// its payslip's name, whose inline datum names the payslip policy as the
// beneficiary and the employer as the locker.

/** vestingHash returns the hash of the linear vesting script the payroll locks salaries in. */
export function vestingHash(): string {
  return resolveScriptHash(vestingScript().code, "V3");
}

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  list?: PlutusJson[];
  bytes?: string;
  int?: number | bigint;
};

const NOT_VESTING = "the datum is not a vesting datum";

function constrIndex(value: PlutusJson | undefined): number | null {
  const index = value?.constructor;
  return typeof index === "number" || typeof index === "bigint" ? Number(index) : null;
}

function fields(value: PlutusJson | undefined, index: number, count: number): PlutusJson[] {
  if (constrIndex(value) !== index || value?.fields?.length !== count) throw new Error(NOT_VESTING);
  return value.fields;
}

function bytes(value: PlutusJson | undefined): string {
  if (typeof value?.bytes !== "string") throw new Error(NOT_VESTING);
  return value.bytes;
}

function int(value: PlutusJson | undefined): bigint {
  const n = value?.int;
  if (typeof n !== "number" && typeof n !== "bigint") throw new Error(NOT_VESTING);
  return BigInt(n);
}

function credential(value: PlutusJson | undefined): Credential {
  const kind = constrIndex(value);
  if (kind !== 0 && kind !== 1) throw new Error(NOT_VESTING);
  const [hash] = fields(value, kind, 1);
  return { kind: kind === 0 ? "key" : "script", hash: bytes(hash) };
}

/**
 * decodeVestingDatum reads the CBOR of an inline datum as a `VestingDatum`,
 * the layout the vesting script and the `payslip` validator decode.
 *
 * It throws when the datum has any other shape, such as a Settings datum.
 */
export function decodeVestingDatum(cbor: string): VestingDatum {
  const json = deserializeDatum<PlutusJson>(cbor);
  const [beneficiary, locker, vesting, start, end, recovery] = fields(json, 0, 6);
  if (!Array.isArray(vesting?.list)) throw new Error(NOT_VESTING);
  return {
    beneficiary: credential(beneficiary),
    locker: credential(locker),
    vesting: vesting.list.map((asset) => {
      const [policyId, assetName, total] = fields(asset, 0, 3);
      return { policyId: bytes(policyId), assetName: bytes(assetName), total: int(total) };
    }),
    startTime: Number(int(start)),
    endTime: Number(int(end)),
    recoveryTime: Number(int(recovery)),
  };
}

/**
 * isPayableInstance reports whether `utxo`, holding `datum`, is a salary lock
 * that the payroll of `payslipPolicy` and `employer` can create: rules
 * P4 to P7 of the `payslip` validator, without the limits that Settings sets
 * (the maximum per payslip, the minimum claim window and the pay asset). The
 * pay asset is not checked because the employer can change it after a payment:
 * whoever shows an instance names its asset with `describeAsset`. The value has
 * to hold only lovelace and the asset of the datum, but not the whole total,
 * because a partial claim leaves the rest of the salary at the same address.
 *
 * Reading payslips uses it to skip UTxOs that anyone can send to a lock
 * address with a datum of their own.
 */
export function isPayableInstance(
  utxo: UTxO,
  datum: VestingDatum,
  payslipPolicy: string,
  employer: Employer,
): boolean {
  const { scriptHash, stakeScriptCredentialHash } = deserializeAddress(utxo.output.address);
  if (scriptHash !== vestingHash() || !stakeScriptCredentialHash) return false;
  if (utxo.output.scriptRef) return false;
  const { beneficiary, locker, vesting, startTime, endTime, recoveryTime } = datum;
  if (beneficiary.kind !== "script" || beneficiary.hash !== payslipPolicy) return false;
  const { kind, hash } = employerCredential(employer);
  if (locker.kind !== kind || locker.hash !== hash) return false;
  if (!(startTime < endTime && endTime < recoveryTime)) return false;
  const [asset, ...rest] = vesting;
  if (!asset || rest.length > 0 || asset.total <= 0n) return false;
  const unit = unitOf(asset);
  return utxo.output.amount.every(
    (a) => a.unit === "lovelace" || a.unit === unit || BigInt(a.quantity) === 0n,
  );
}

/** unaccruedAt returns how much of the salary of `datum` is still to accrue at `at`. */
function unaccruedAt(datum: VestingDatum, at: number): bigint {
  const [{ total }] = datum.vesting;
  return total - vestedQuantity(total, datum.startTime, datum.endTime, at);
}

/**
 * holdsUnaccrued reports whether `utxo`, holding `datum`, has at least what its
 * salary is still to accrue at `at`. Every instance of a payment does, also
 * after partial claims, because a claim leaves that much. A claim on one that
 * holds less has to add the difference from the wallet of the holder.
 */
export function holdsUnaccrued(utxo: UTxO, datum: VestingDatum, at: number): boolean {
  return quantityIn(utxo.output.amount, datum.vesting[0]) >= unaccruedAt(datum, at);
}

/**
 * accruedAmount returns how much the holder of a payslip can claim at `now`
 * from its instance, which holds `inInstance` of the salary's asset: what the
 * schedule of `datum` has accrued so far, less what earlier claims took. A
 * salary in ADA leaves the lovelace that its output needs until the period
 * ends.
 *
 * It is 0n before the period starts, and everything left in the instance once
 * the period ends.
 */
export function accruedAmount(datum: VestingDatum, inInstance: bigint, now: number): bigint {
  const [salary] = datum.vesting;
  if (salary === undefined || now < datum.startTime) return 0n;
  const unaccrued = unaccruedAt(datum, now);
  const floor = isAda(salary) && unaccrued > 0n ? MIN_OUTPUT_LOVELACE : 0n;
  const claimable = inInstance - (unaccrued > floor ? unaccrued : floor);
  return claimable > 0n ? claimable : 0n;
}

/**
 * readVestingDatum returns the inline datum of `utxo` decoded as a
 * `VestingDatum`, or null when the UTxO has no inline datum or another one.
 */
export function readVestingDatum(utxo: UTxO): VestingDatum | null {
  if (!utxo.output.plutusData) return null;
  try {
    return decodeVestingDatum(utxo.output.plutusData);
  } catch {
    return null;
  }
}
