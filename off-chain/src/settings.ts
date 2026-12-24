import {
  type BuiltTx,
  type Data,
  deserializeAddress,
  deserializeDatum,
  type IFetcher,
  mConStr0,
  mConStr1,
  networkConfig,
  type NetworkInput,
  type PartEntry,
  resolveScriptHash,
  toMeshUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
} from "@meshsdk/core";
import {
  applyParts,
  launchParts,
  proposalTiming,
  proposeParts,
  SETTINGS_TOKEN_NAME,
  type SettingsDatum,
  type SettingsParams,
  settingsScriptAddress,
  settingsTypedScript,
} from "@contracts-library/meshjs";

import { findSettingsUtxo, type PayrollProvider, type SettingsRef } from "./contract.js";
import { approvalParts, type Employer, employerCredential } from "./employer.js";
import { mergeParts, withDeadline } from "./parts.js";
import { ADA, type PayAsset } from "./pay-asset.js";

// Version note: @contracts-library/meshjs (package.json) ships the Settings
// validator that the on-chain code reads through contracts-library-aiken
// (../on-chain/aiken.toml). Bump the two together.
//
// The protocol's Settings instance, driven through @contracts-library/meshjs
// (beta). It holds the payroll parameters, `PayrollParams`, that the on-chain
// validators read. Changing them takes two transactions: `propose` writes
// the new value as pending, and `apply` makes it current once `applyDelay` ms
// have passed since the proposal's validity window closed. The library gives
// each transaction as Mesh `TxBuilder` parts; this module builds them.
//
// Like ./contract.ts, this module has no Node-only dependencies.

/**
 * How long a propose transaction stays valid. It must outlast block production
 * (about 20 s on public networks) plus submission; apply waits for it to end.
 */
export const PROPOSE_TTL_MS = 180_000;

/**
 * The chain's "now": the latest block's time (POSIX ms). Validity ranges built
 * from it never start ahead of the slot the node checks them against, as the
 * local clock can while the next block is pending.
 */
export async function chainTime(fetcher: IFetcher): Promise<number> {
  const block = await fetcher.get("blocks/latest");
  return Number(block.time) * 1000;
}

/**
 * The time to check instances at when reading them: the later of the chain's
 * time and the local clock. A provider can report a block older than the last
 * claim, and an instance would seem to hold less than its salary needs.
 */
export async function readTime(fetcher: IFetcher): Promise<number> {
  return Math.max(Date.now(), await chainTime(fetcher));
}

/**
 * Everything needed to re-derive a Settings instance: its one-shot seed UTxO,
 * the employer that may propose and apply changes, and the apply delay. Persist it
 * (see `saveDeployment` in ./node.ts); the payroll is bound to it.
 */
export type SettingsDeployment = {
  seedUtxo: { txHash: string; outputIndex: number };
  /** Who may propose and apply changes, pay periods and recover salaries. */
  employer: Employer;
  /** Minimum ms between a proposal's validity window and its apply. */
  applyDelay: number;
};

/**
 * The parameters an employer sets for a payroll. While `paused` is true, no new
 * pay period can be paid. `maxPerPayslip` caps the salary locked for one payslip,
 * in base units of `payAsset`. `minClaimWindow` is the minimum number of
 * milliseconds between the later of a period's end and its payment, and the
 * period's recovery time. `payAsset` is the asset that salaries are paid in.
 */
export type PayrollParams = {
  paused: boolean;
  maxPerPayslip: bigint;
  minClaimWindow: number;
  payAsset: PayAsset;
};

/** The parameters a new payroll starts with. */
export const DEFAULT_PAYROLL_PARAMS: PayrollParams = {
  paused: false,
  maxPerPayslip: 1_000_000_000n,
  minClaimWindow: 120_000,
  payAsset: { policyId: ADA.policyId, assetName: ADA.assetName },
};

/** The current value and any pending proposal. */
export type SettingsState = {
  params: PayrollParams;
  pending: { params: PayrollParams; applyAfter: number } | null;
};

/** The contracts-library parameters of a deployment. */
export function settingsParams(deployment: SettingsDeployment): SettingsParams {
  const auth = employerCredential(deployment.employer);
  return {
    seedUtxo: deployment.seedUtxo,
    proposeAuth: auth,
    applyAuth: auth,
    applyDelay: deployment.applyDelay,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  };
}

/**
 * The parameterised settings script. The typed variant only accepts values
 * shaped `Constr(0, [_])`, which `ProtocolSettings` is.
 */
export function settingsScriptFor(deployment: SettingsDeployment) {
  return settingsTypedScript(settingsParams(deployment));
}

/** The settings NFT and address the `payslip` validator reads. */
export function settingsRefFor(
  deployment: SettingsDeployment,
  networkId: number,
): SettingsRef {
  const script = settingsScriptFor(deployment);
  return {
    policyId: resolveScriptHash(script.code, script.version),
    tokenName: SETTINGS_TOKEN_NAME,
    address: settingsScriptAddress(script, networkId),
  };
}

/**
 * `ProtocolSettings { params }` as Plutus data:
 * `Constr 0 [Constr 0 [Bool, Int, Int, Bytes, Bytes]]`, where `False` is `Constr 0 []` and
 * `True` is `Constr 1 []`.
 */
export function protocolSettingsData(params: PayrollParams): Data {
  return mConStr0([
    mConStr0([
      params.paused ? mConStr1([]) : mConStr0([]),
      params.maxPerPayslip,
      params.minClaimWindow,
      params.payAsset.policyId,
      params.payAsset.assetName,
    ]),
  ]);
}

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint;
  bytes?: string;
};

/**
 * A Plutus constructor index, or null for any other value. Every JS object
 * inherits a `constructor` property, so check its type, not its presence.
 */
function constrIndex(value: PlutusJson | undefined): number | null {
  const index = value?.constructor;
  return typeof index === "number" || typeof index === "bigint" ? Number(index) : null;
}

function decodeParams(value: PlutusJson | undefined): PayrollParams {
  const inner = value?.fields?.[0];
  const [flag, max, window, policy, name] = inner?.fields ?? [];
  const paused = constrIndex(flag);
  if (constrIndex(value) === 0 && constrIndex(inner) === 0 && inner?.fields?.length === 3) {
    throw new Error(
      "the payroll cannot be opened because its Settings names no pay asset, so it belongs to other contracts than the ones of this app",
    );
  }
  if (
    constrIndex(value) !== 0 ||
    value?.fields?.length !== 1 ||
    constrIndex(inner) !== 0 ||
    inner?.fields?.length !== 5 ||
    (paused !== 0 && paused !== 1) ||
    max?.int === undefined ||
    window?.int === undefined ||
    typeof policy?.bytes !== "string" ||
    typeof name?.bytes !== "string"
  ) {
    throw new Error("Settings value is not a ProtocolSettings record");
  }
  return {
    paused: paused === 1,
    maxPerPayslip: BigInt(max.int),
    minClaimWindow: Number(window.int),
    payAsset: { policyId: policy.bytes, assetName: name.bytes },
  };
}

/** Plutus `Option`: `Constr 0 [x]` is Some(x), `Constr 1 []` is None. */
function decodeOption(value: PlutusJson | undefined): PlutusJson | null {
  return constrIndex(value) === 0 ? (value?.fields?.[0] ?? null) : null;
}

/** Decode the Settings UTxO's inline datum. */
export function decodeSettings(datumCbor: string): {
  state: SettingsState;
  datum: SettingsDatum;
} {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const [current, next, nextApply] = json.fields ?? [];
  const params = decodeParams(current);
  const nextValue = decodeOption(next);
  const nextApplyValue = decodeOption(nextApply);
  const pending =
    nextValue && nextApplyValue?.int !== undefined
      ? { params: decodeParams(nextValue), applyAfter: Number(nextApplyValue.int) }
      : null;
  return {
    state: { params, pending },
    datum: {
      current: protocolSettingsData(params),
      next: pending ? protocolSettingsData(pending.params) : null,
      nextApply: pending ? pending.applyAfter : null,
    },
  };
}

/** paymentKeyHash returns the payment key hash of `address`. */
export function paymentKeyHash(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error("The wallet's change address has no payment key");
  return pubKeyHash;
}

/**
 * The lovelace that a new Settings UTxO holds. A proposal keeps the value of
 * the UTxO and adds the proposed parameters to its datum, so the launch covers
 * the minimum of that larger output, with a pay asset whose name has 32 bytes.
 */
const SETTINGS_LOVELACE = 2_000_000n;

export type SettingsInput = {
  /**
   * Reads chain state (UTxOs, protocol parameters, cost models) and submits.
   * Give the wallet the same provider object (see `PayrollProvider`).
   */
  provider: PayrollProvider;
  /** The wallet that pays, signs, and holds the key that may change Settings. */
  wallet: TxWallet;
  /**
   * "preview", "preprod", "mainnet", or a devnet's `customNetwork(...)` (see
   * `resolveNetwork` in ./node.ts). Its slot clock turns the propose/apply
   * validity ranges into slots, and the local evaluator runs the scripts on it.
   */
  network: NetworkInput;
  /**
   * When the employer is a team, the payment key hashes of the members who
   * approve the transactions, as many as the team requires.
   */
  approvers?: string[];
  /**
   * How long the members of a team have to approve a transaction, unless it is
   * a proposal: `TEAM_APPROVAL_MS` unless given. The ledger refuses a moment
   * further ahead than it can tell the time of, which on a devnet is minutes.
   */
  approvalMs?: number;
};

/** How long the members of a team have to approve a transaction that is not a proposal, unless given. */
export const TEAM_APPROVAL_MS = 60 * 60_000;

/**
 * How long the members of a team have to approve a proposal. It is shorter
 * than `TEAM_APPROVAL_MS` because a pause can be applied only once this time
 * and the apply delay have passed.
 */
export const TEAM_PROPOSAL_MS = 15 * 60_000;

/**
 * Build the transaction that launches a new Settings instance owned by
 * `employer`, the wallet's key unless given: it spends a wallet UTxO as the one-shot seed, mints the settings
 * NFT and locks it with the payroll `params`, `DEFAULT_PAYROLL_PARAMS` unless
 * given. Returns the built, UNSIGNED transaction (`await built.sign()` then
 * `await built.submit()`) and the deployment to persist once it is submitted.
 */
export async function launchSettings(
  input: SettingsInput & {
    applyDelay?: number;
    params?: PayrollParams;
    employer?: Employer;
    /** Parts added to the launch transaction, derived from the new deployment. */
    extraParts?: (deployment: SettingsDeployment) => PartEntry[];
  },
): Promise<{ built: BuiltTx; deployment: SettingsDeployment }> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos[0];
  if (seed === undefined) throw new Error("No UTxOs found in wallet");

  const employer = input.employer ?? { kind: "key", hash: paymentKeyHash(changeAddress) };
  const deployment: SettingsDeployment = {
    seedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
    employer,
    applyDelay: input.applyDelay ?? 0,
  };

  const parts = launchParts({
    script: settingsScriptFor(deployment),
    seedUtxo: toMeshUtxo(seed),
    datum: {
      current: protocolSettingsData(input.params ?? DEFAULT_PAYROLL_PARAMS),
      next: null,
      nextApply: null,
    },
    applyAuth: employerCredential(employer),
    authorizer: { manual: true },
    networkId: networkConfig(input.network).networkId === 1 ? 1 : 0,
    minUtxoLovelace: SETTINGS_LOVELACE,
  });
  const all = mergeParts(
    parts,
    approvalParts(employer, input.approvers),
    input.extraParts?.(deployment) ?? [],
  );
  const limited =
    employer.kind === "team"
      ? withDeadline(all, (await chainTime(input.provider)) + (input.approvalMs ?? TEAM_APPROVAL_MS))
      : all;
  const built = await builder.build(limited, { payer: input.wallet });
  return { built, deployment };
}

/** A launched Settings instance: read it, propose a change, apply it. */
export class ProtocolSettings {
  readonly ref: SettingsRef;
  private readonly input: SettingsInput;
  private readonly deployment: SettingsDeployment;
  private readonly builder: TxBuilder;

  constructor(input: SettingsInput & { deployment: SettingsDeployment }) {
    this.input = input;
    this.deployment = input.deployment;
    this.ref = settingsRefFor(input.deployment, networkConfig(input.network).networkId);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
  }

  /** The Settings UTxO and its decoded datum. */
  async fetch(): Promise<{ utxo: UTxO; state: SettingsState; datum: SettingsDatum }> {
    const utxo = await findSettingsUtxo(this.input.provider, this.ref);
    if (utxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.ref.address}. ` +
          "Launch it first (`just settings-init`).",
      );
    }
    return { utxo, ...decodeSettings(utxo.output.plutusData!) };
  }

  /** The current value and any pending proposal. */
  async read(): Promise<SettingsState> {
    return (await this.fetch()).state;
  }

  /**
   * Build the transaction that proposes `params` as the new payroll
   * parameters, valid from `now` (default: the chain's) for `ttlMs`, by default
   * `PROPOSE_TTL_MS`, or `TEAM_PROPOSAL_MS` when a team has to approve. Returns
   * the built, UNSIGNED transaction and the earliest time (POSIX ms) it can be
   * applied.
   */
  async proposeParams(
    params: PayrollParams,
    now?: number,
    ttlMs = this.deployment.employer.kind === "team" ? TEAM_PROPOSAL_MS : PROPOSE_TTL_MS,
  ): Promise<{ built: BuiltTx; applyAfter: number }> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const timing = {
      validFrom,
      applyDelay: this.deployment.applyDelay,
      ttlMs,
    };
    const parts = proposeParts({
      ...timing,
      script: settingsScriptFor(this.deployment),
      settingsUtxo: utxo,
      datum,
      newValue: protocolSettingsData(params),
      proposeAuth: employerCredential(this.deployment.employer),
      authorizer: { manual: true },
    });
    const built = await this.builder.build(this.approved(parts, validFrom), { payer: this.input.wallet });
    return { built, applyAfter: proposalTiming(timing).nextApply };
  }

  /**
   * Build the transaction that makes the pending proposal current, valid from
   * `now` (default: the chain's). Fails if there is none, or if that time has
   * not reached its `applyAfter`. Returns the built, UNSIGNED transaction.
   */
  async apply(now?: number): Promise<BuiltTx> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const parts = applyParts({
      script: settingsScriptFor(this.deployment),
      settingsUtxo: utxo,
      datum,
      validFrom,
      applyAuth: employerCredential(this.deployment.employer),
      authorizer: { manual: true },
    });
    return this.builder.build(this.approved(parts, validFrom), { payer: this.input.wallet });
  }

  /** approved adds the employer's approval to the parts of a Settings change built at `now`. */
  private approved(parts: PartEntry[], now: number): PartEntry[] {
    const { employer } = this.deployment;
    const all = mergeParts(parts, approvalParts(employer, this.input.approvers));
    return employer.kind === "team"
      ? withDeadline(all, now + (this.input.approvalMs ?? TEAM_APPROVAL_MS))
      : all;
  }
}
