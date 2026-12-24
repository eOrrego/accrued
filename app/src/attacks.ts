import {
  certificate,
  deserializeAddress,
  mConStr0,
  type NetworkInput,
  type PartEntry,
  type PayerSnapshotInput,
  referenceInput,
  TxBuilder,
  type UTxO,
} from "@meshsdk/core";
import { claimParts, slotStart, type VestingDatum } from "@contracts-library/meshjs";
import {
  chainTime,
  claimWithPayslipParts,
  lockFloor,
  Payroll,
  type PayrollProvider,
  type SettingsDeployment,
  TREASURY_ADDRESS,
} from "accrued-off-chain";
import { SHOWCASE_PAY_TX } from "./showcase";

/**
 * The address whose UTxOs pay the fee and the collateral of every attack: the
 * project's treasury on preprod. Nothing is signed or submitted, so its funds
 * never move.
 */
export const PAYER = TREASURY_ADDRESS;

/** The demo salary the attacks target, and what building them needs. */
export type Target = {
  builder: TxBuilder;
  payroll: Payroll;
  /** The vesting instance that the showcase payment locked, with its datum. */
  instance: UTxO;
  datum: VestingDatum;
  /** The UTxO that holds the instance's payslip, or null when none is found. */
  holding: UTxO | null;
  /** A UTxO of the payer that holds another payslip of the payroll, or null. */
  other: UTxO | null;
  /** The payer's UTxOs without payslips of the payroll, so none of them joins a build. */
  payer: PayerSnapshotInput;
  validFrom: number;
};

/** A forbidden transaction, the rule of the spec that forbids it and the Aiken test that covers it. */
export type Attack = {
  id: string;
  title: string;
  story: string;
  rule: string;
  ruleText: string;
  test: string;
  /** The part whose script has to fail for the rejection to be the rule's. */
  part: "withdrawal" | "certificate";
  parts: (target: Target) => PartEntry[];
};

const need = <T,>(value: T | null, missing: string): T => {
  if (value === null) throw new Error(`the transaction cannot be built because ${missing}`);
  return value;
};

/** The vesting claim of the demo salary, authorized by the payslip withdrawal, with no payslip input. */
const bareClaim = (t: Target): PartEntry[] =>
  claimParts({
    vestingUtxo: t.instance,
    datum: t.datum,
    validFrom: t.validFrom,
    authorizer: { scriptCbor: t.payroll.payslip.code },
    minUtxoLovelace: lockFloor(t.datum.vesting[0]),
  });

/** honestClaim is the claim the payslip holder builds: it spends the UTxO that holds the payslip. */
export const honestClaim = (t: Target): PartEntry[] =>
  claimWithPayslipParts({
    payslip: t.payroll.payslip,
    instance: t.instance,
    datum: t.datum,
    holding: need(t.holding, "nobody holds the payslip of the demo salary"),
    validFrom: t.validFrom,
  });

const W2 =
  "Every spent instance needs another spent input, outside the vesting addresses, that holds its payslip. A reference input does not count.";

export const ATTACKS: Attack[] = [
  {
    id: "no-payslip",
    title: "Claim the salary without the payslip",
    story: "Claim what the demo salary has accrued and leave the payslip out of the transaction.",
    rule: "W2",
    ruleText: W2,
    test: "rejects_claim_without_payslip",
    part: "withdrawal",
    parts: bareClaim,
  },
  {
    id: "reference",
    title: "Show the payslip without handing it over",
    story: "Read the holder's payslip as a reference input, which needs no signature, instead of spending it.",
    rule: "W2",
    ruleText: W2,
    test: "rejects_payslip_as_reference_input",
    part: "withdrawal",
    parts: (t) => [
      bareClaim(t),
      referenceInput({ utxo: need(t.holding, "nobody holds the payslip of the demo salary"), label: "payslip" }),
    ],
  },
  {
    id: "other-payslip",
    title: "Claim with the payslip of another salary",
    story: "Spend a payslip of another salary of the same payroll, which the payer holds, to claim the demo salary.",
    rule: "W2",
    ruleText: W2,
    test: "rejects_payslip_of_other_instance",
    part: "withdrawal",
    parts: (t) =>
      claimWithPayslipParts({
        payslip: t.payroll.payslip,
        instance: t.instance,
        datum: t.datum,
        holding: need(t.other, "the payer holds no other payslip of the demo payroll"),
        validFrom: t.validFrom,
      }),
  },
  {
    id: "deregister",
    title: "Deregister the claim credential",
    story: "Deregister the payslip credential to pocket its 2 ADA deposit and stop every claim of the payroll.",
    rule: "R2",
    ruleText: "Any certificate on the payslip credential other than its registration fails, deregistration included.",
    test: "rejects_deregistration",
    part: "certificate",
    parts: (t) => [
      certificate.stakeDeregistration({
        stake: t.builder.rewardAddress(t.payroll.payslip),
        witness: { plutus: t.payroll.payslip, redeemer: { data: mConStr0([]) } },
        label: "deregistration",
      }),
    ],
  },
];

/** withoutPayslips lists the UTxOs of `utxos` that hold no payslip of the payslip policy `policy`. */
export const withoutPayslips = (utxos: UTxO[], policy: string): UTxO[] =>
  utxos.filter((u) => u.output.amount.every((a) => !a.unit.startsWith(policy)));

/**
 * readTarget reads the demo salary from the chain: the instance that the
 * showcase payment locked, the UTxO that holds its payslip, and the UTxOs of
 * `PAYER`. It throws when the payment locks no salary any more.
 */
export const readTarget = async (
  provider: PayrollProvider,
  deployment: SettingsDeployment,
  network: NetworkInput,
): Promise<Target> => {
  if (SHOWCASE_PAY_TX === null) throw new Error("the app names no demo payment");
  const payroll = new Payroll({ provider, network, deployment, wallet: { getChangeAddress: async () => PAYER } });
  const builder = new TxBuilder({ network, provider });
  const [found] = await payroll.recoverable(SHOWCASE_PAY_TX);
  if (found === undefined) throw new Error("the demo payment locks no salary any more");
  const unit = payroll.policy + deserializeAddress(found.instance.output.address).stakeScriptCredentialHash;
  const [holder] = await provider.fetchAssetAddresses(unit);
  const [holding] = holder === undefined ? [] : await provider.fetchAddressUTxOs(holder.address, unit);
  const owned = await provider.fetchAddressUTxOs(PAYER);
  const other = owned.find((u) => u.output.amount.some((a) => a.unit.startsWith(payroll.policy) && a.unit !== unit));
  return {
    builder,
    payroll,
    ...found,
    holding: holding ?? null,
    other: other ?? null,
    payer: { changeAddress: PAYER, utxos: withoutPayslips(owned, payroll.policy) },
    validFrom: slotStart(builder, await chainTime(provider)),
  };
};

/** What building a transaction gave: it evaluated, or the error it failed with. */
export type Outcome = { ok: true } | { ok: false; error: unknown };

/** evaluate builds the transaction of `parts` and runs its scripts with the local evaluator. It never signs. */
export const evaluate = async (target: Target, parts: (target: Target) => PartEntry[]): Promise<Outcome> => {
  try {
    await target.builder.build(parts(target), { payer: target.payer });
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
};

/** How an attack ended. */
export type Verdict =
  /** The script of the attack's part failed: its rule rejects the transaction. */
  | { kind: "rejected"; rule: string; test: string; message: string }
  /** A script failed, but in another part, so the attack's rule is not what stopped it. */
  | { kind: "other-script"; part: string; message: string }
  /** Every script passed. */
  | { kind: "accepted" }
  /** No script gave a verdict: the transaction could not be built or evaluated. */
  | { kind: "error"; message: string };

type Failure = { part: string; message: string };

/** failuresOf lists the scripts that failed, or none when `error` is not a failed script evaluation. */
const failuresOf = (error: unknown): Failure[] => {
  const { code, details } = (error ?? {}) as { code?: unknown; details?: { failures?: unknown } };
  return code === "EVALUATION_FAILED" && Array.isArray(details?.failures) ? (details.failures as Failure[]) : [];
};

/** messageOf returns the text of an error. */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * verdictOf names how `attack` ended from the `outcome` of its build. Only a
 * failed script counts as a rejection: an evaluation error without failed
 * scripts, a missing UTxO or a provider error is an error.
 */
export const verdictOf = (attack: Pick<Attack, "part" | "rule" | "test">, outcome: Outcome): Verdict => {
  if (outcome.ok) return { kind: "accepted" };
  const failures = failuresOf(outcome.error);
  const own = failures.find((failure) => failure.part === attack.part);
  if (own !== undefined) return { kind: "rejected", rule: attack.rule, test: attack.test, message: own.message };
  const [first] = failures;
  if (first !== undefined) return { kind: "other-script", part: first.part, message: first.message };
  return { kind: "error", message: messageOf(outcome.error) };
};
