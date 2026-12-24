import {
  type BuiltTx,
  deserializeAddress,
  networkConfig,
  type PlutusScript,
  toMeshUtxo,
  TxBuilder,
  type UTxO,
} from "@meshsdk/core";
import { cancelParts, slotStart, type VestingDatum } from "@contracts-library/meshjs";

import { approvalParts, type Employer, registerTeamParts, type Team } from "./employer.js";
import { mergeParts, withDeadline } from "./parts.js";
import {
  claimWithPayslipParts,
  type Employee,
  payParts,
  type Payslip,
  payslipPolicy,
  payslips,
  payslipScript,
  registerParts,
} from "./payslip.js";
import {
  chainTime,
  readTime,
  launchSettings,
  type PayrollParams,
  ProtocolSettings,
  type SettingsDeployment,
  type SettingsInput,
  settingsRefFor,
  TEAM_APPROVAL_MS,
} from "./settings.js";
import { isPayableInstance, readVestingDatum } from "./vesting-datum.js";

// A payroll is a Settings instance owned by the employer plus the `payslip`
// validator bound to it. This module builds its transactions for a wallet:
// the employer launches the payroll, pays periods and recovers what was not
// claimed, and whoever holds a payslip claims its salary. Like ./settings.ts,
// it has no Node-only dependencies, so the CLI and a frontend share it.

/** How long after a payment its period starts, unless given. */
export const DEFAULT_START_DELAY_MS = 60_000;
/** How long a period takes to accrue in full, unless given. */
export const DEFAULT_PERIOD_MS = 120_000;
/** How long a payment stays valid at most, in milliseconds. */
const PAY_TTL_MS = 10 * 60_000;
/** How long a payment stays valid at least, also when its period ends sooner. */
const MIN_PAY_TTL_MS = 2 * 60_000;

/**
 * payUntil returns the last moment that a payment built at `now` is valid. It
 * is the end of the period when that falls within the limits, so the claim
 * window counts from the end of the period. A payment of a team stays valid
 * for `approvalMs`, the time its members have to approve it.
 */
export function payUntil(
  now: number,
  endTime: number,
  employer: Employer,
  approvalMs = TEAM_APPROVAL_MS,
): number {
  if (employer.kind === "team") return now + approvalMs;
  return Math.min(now + PAY_TTL_MS, Math.max(endTime, now + MIN_PAY_TTL_MS));
}

/**
 * The most employees one payment of a payroll with one key pays. On a devnet, one
 * transaction fits 28 in ADA before its scripts exceed the memory a
 * transaction may use, and 26 in tUSDM before it exceeds the size, as
 * limits.integration.test.ts measures. The limit leaves room for a larger
 * transaction context, such as a wallet that spends more inputs.
 */
export const MAX_EMPLOYEES_PER_PAYMENT = 24;

/**
 * The most employees one payment of a team pays. The script of the team and
 * the signatures of its approvals take room in the transaction, and with ten
 * members who all approve it fits 22 in tUSDM.
 */
export const MAX_EMPLOYEES_PER_TEAM_PAYMENT = 20;

/** maxEmployees returns the most employees that one payment of `employer` pays. */
export function maxEmployees(employer: Employer): number {
  return employer.kind === "team" ? MAX_EMPLOYEES_PER_TEAM_PAYMENT : MAX_EMPLOYEES_PER_PAYMENT;
}

/** An instance of a payment that the employer can recover, with its datum. */
export type Recoverable = { instance: UTxO; datum: VestingDatum };

/**
 * registerTeam builds the transaction that registers the credential of
 * `team`, which its approvals need. Any wallet can send it, once per team and
 * before the team launches its first payroll. The ledger refuses it when the
 * credential is already registered.
 */
export async function registerTeam(input: SettingsInput & { team: Team }): Promise<BuiltTx> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  return builder.build(registerTeamParts(input.team), { payer: input.wallet });
}

/**
 * launchPayroll builds the transaction that launches a payroll: the Settings
 * instance with `params`, owned by `employer`, the wallet's key unless given,
 * and the registration of the payslip stake credential that claims need.
 * Returns the built, UNSIGNED transaction and the deployment to persist once
 * it is submitted.
 */
export async function launchPayroll(
  input: SettingsInput & { applyDelay?: number; params?: PayrollParams; employer?: Employer },
): Promise<{ built: BuiltTx; deployment: SettingsDeployment }> {
  const networkId = networkConfig(input.network).networkId;
  return launchSettings({
    ...input,
    extraParts: (deployment) =>
      registerParts(payslipScript(settingsRefFor(deployment, networkId), deployment.employer)),
  });
}

/** A launched payroll, seen from one wallet. */
export class Payroll {
  readonly settings: ProtocolSettings;
  readonly payslip: PlutusScript;
  readonly policy: string;
  readonly employer: Employer;
  /** The members who approve the transactions of this object, for a team. */
  readonly approvers: string[];
  private readonly input: SettingsInput & { deployment: SettingsDeployment };
  private readonly builder: TxBuilder;

  constructor(input: SettingsInput & { deployment: SettingsDeployment }) {
    this.input = input;
    this.settings = new ProtocolSettings(input);
    this.employer = input.deployment.employer;
    this.approvers = input.approvers ?? [];
    this.payslip = payslipScript(this.settings.ref, this.employer);
    this.policy = payslipPolicy(this.payslip);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
  }

  /**
   * pay builds the payment of a period to `employees`, which the employer
   * approves. A team approves it with the signatures of `approvers`.
   * The period starts at `startTime`, by default `DEFAULT_START_DELAY_MS`
   * after the chain's time, and accrues over `periodMs`. The payment spends
   * the wallet UTxO with the most lovelace as its seed.
   *
   * It fails in the evaluation of the mint while the payroll is paused.
   */
  async pay(
    employees: Employee[],
    options: { startTime?: number; periodMs?: number } = {},
  ): Promise<{ built: BuiltTx; slips: ReturnType<typeof payParts>["slips"] }> {
    const { utxo: settingsUtxo, state } = await this.settings.fetch();
    const seed = await this.seed();
    const now = await chainTime(this.input.provider);
    const startTime = options.startTime ?? now + DEFAULT_START_DELAY_MS;
    const periodMs = options.periodMs ?? DEFAULT_PERIOD_MS;
    const { parts, slips } = payParts({
      txBuilder: this.builder,
      payslip: this.payslip,
      settingsUtxo,
      seed,
      employer: this.employer,
      approvers: this.approvers,
      employees,
      startTime,
      periodMs,
      until: payUntil(now, startTime + periodMs, this.employer, this.input.approvalMs),
      params: state.params,
    });
    const built = await this.builder.build(parts, { payer: this.input.wallet });
    return { built, slips };
  }

  /** payslips lists the payslips of this payroll that the wallet holds. */
  async payslips(): Promise<Payslip[]> {
    const { utxos } = await this.builder.readPayer(this.input.wallet);
    return payslips(
      this.builder,
      this.payslip,
      this.employer,
      utxos.map(toMeshUtxo),
      await readTime(this.input.provider),
      (address) => this.input.provider.fetchAddressUTxOs(address),
    );
  }

  /**
   * claim builds the claim of what `payslip` has accrued by the chain's time.
   * The wallet pays, spends the UTxO that holds the payslip and gets the
   * salary and the payslip back as change.
   */
  async claim(payslip: Payslip): Promise<BuiltTx> {
    const validFrom = slotStart(this.builder, await chainTime(this.input.provider));
    const parts = claimWithPayslipParts({ payslip: this.payslip, ...payslip, validFrom });
    return this.builder.build(parts, { payer: this.input.wallet });
  }

  /**
   * recoverable lists the instances created by the payment `payTxHash` that
   * still hold salary, wherever their claims left them. Each lock output of
   * the payment names an address, and the instances at that address that the
   * payroll could have created are listed.
   */
  async recoverable(payTxHash: string): Promise<Recoverable[]> {
    const outputs = await this.input.provider.fetchUTxOs(payTxHash);
    const addresses = new Set(
      outputs
        .filter((u) => u.output.plutusData && deserializeAddress(u.output.address).scriptHash)
        .map((u) => u.output.address),
    );
    const found: Recoverable[] = [];
    for (const address of addresses) {
      for (const instance of await this.input.provider.fetchAddressUTxOs(address)) {
        const datum = readVestingDatum(instance);
        if (
          datum &&
          isPayableInstance(instance, datum, this.policy, this.employer)
        ) {
          found.push({ instance, datum });
        }
      }
    }
    return found;
  }

  /**
   * recover builds the employer's recovery of `recoverable`, valid once the
   * chain's time reaches its recovery time. The wallet that builds it gets the
   * salary.
   */
  async recover({ instance, datum }: Recoverable): Promise<BuiltTx> {
    const validFrom = slotStart(this.builder, await chainTime(this.input.provider));
    if (validFrom < datum.recoveryTime) {
      throw new Error(
        `the instance cannot be recovered because its recovery time is ${new Date(datum.recoveryTime).toISOString()}`,
      );
    }
    const parts = mergeParts(
      cancelParts({ vestingUtxo: instance, datum, validFrom, authorizer: { manual: true } }),
      approvalParts(this.employer, this.approvers),
    );
    const limited =
      this.employer.kind === "team"
        ? withDeadline(parts, validFrom + (this.input.approvalMs ?? TEAM_APPROVAL_MS))
        : parts;
    return this.builder.build(limited, { payer: this.input.wallet });
  }

  /** seed returns the wallet UTxO with the most lovelace, as a Mesh UTxO. */
  private async seed(): Promise<UTxO> {
    const { utxos } = await this.builder.readPayer(this.input.wallet);
    const meshUtxos = utxos.map(toMeshUtxo);
    const lovelace = (u: UTxO) =>
      BigInt(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0");
    const [seed] = meshUtxos.sort((a, b) => (lovelace(b) > lovelace(a) ? 1 : -1));
    if (seed === undefined) {
      throw new Error("the period cannot be paid because the wallet has no UTxOs");
    }
    return seed;
  }
}
