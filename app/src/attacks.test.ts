import { describe, expect, it } from "vitest";
import { ProviderError, TxBuildError, type UTxO } from "@meshsdk/core";
import { ATTACKS, type Outcome, verdictOf, withoutPayslips } from "./attacks";

const [noPayslip] = ATTACKS;
const deregister = ATTACKS.find((attack) => attack.id === "deregister")!;

// The message the local evaluator gave for the claim without the payslip on preprod.
const REWARD_FAILURE =
  "Reward[0] failed: Error evaluated\nscript: 0438d5dc18612cce2e7feb1c4679739707c70066a1b27a0381051089";

const failed = (error: unknown): Outcome => ({ ok: false, error });

const scriptFailure = (part: string, message: string) =>
  new TxBuildError("EVALUATION_FAILED", `script evaluation failed: ${message}`, {
    details: { tx: "84a4", failures: [{ tag: "REWARD", index: 0, message, logs: [], part }] },
  } as never);

describe("withoutPayslips", () => {
  const policy = "aa".repeat(28);
  const holding = (outputIndex: number, ...units: string[]): UTxO => ({
    input: { txHash: "00".repeat(32), outputIndex },
    output: { address: "addr_test1x", amount: ["lovelace", ...units].map((unit) => ({ unit, quantity: "1" })) },
  });

  it("keeps ADA and other tokens, and drops the payslips of the payroll", () => {
    const utxos = [holding(0), holding(1, `${"bb".repeat(28)}01`), holding(2, `${policy}01`)];
    expect(withoutPayslips(utxos, policy).map((u) => u.input.outputIndex)).toEqual([0, 1]);
  });
});

describe("verdictOf", () => {
  it("maps a failed script in the attack's part to the attack's rule and test", () => {
    expect(verdictOf(noPayslip, failed(scriptFailure("withdrawal", REWARD_FAILURE)))).toEqual({
      kind: "rejected",
      rule: "W2",
      test: "rejects_claim_without_payslip",
      message: REWARD_FAILURE,
    });
  });

  it("maps a failed certificate script to R2 for the deregistration", () => {
    const verdict = verdictOf(deregister, failed(scriptFailure("certificate", "Cert[0] failed")));
    expect(verdict).toMatchObject({ kind: "rejected", rule: "R2", test: "rejects_deregistration" });
  });

  it("claims no rule when the script that failed is in another part", () => {
    expect(verdictOf(noPayslip, failed(scriptFailure("spend", "Spend[0] failed")))).toEqual({
      kind: "other-script",
      part: "spend",
      message: "Spend[0] failed",
    });
  });

  it("reads a provider error as an error, not as a rejection", () => {
    const rateLimit = new ProviderError("Too Many Requests", { kind: "rateLimited", status: 429 });
    expect(verdictOf(noPayslip, failed(rateLimit))).toEqual({ kind: "error", message: "Too Many Requests" });
  });

  it("reads a build error without failed scripts as an error", () => {
    const missing = new TxBuildError("UTXO_NOT_FOUND", "the output aa#0 is not on chain", {
      details: { input: { txHash: "aa", outputIndex: 0 } },
    } as never);
    expect(verdictOf(noPayslip, failed(missing)).kind).toBe("error");
  });

  it("reads an evaluation that names no failed script as an error", () => {
    const silent = new TxBuildError("EVALUATION_FAILED", "the evaluator returned no execution units", {
      details: { tx: "84a4", failures: [] },
    } as never);
    expect(verdictOf(noPayslip, failed(silent)).kind).toBe("error");
  });

  it("reads a thrown value that is not an Error as an error", () => {
    expect(verdictOf(noPayslip, failed("network down"))).toEqual({ kind: "error", message: "network down" });
  });

  it("reports a transaction whose scripts all pass as accepted", () => {
    expect(verdictOf(noPayslip, { ok: true })).toEqual({ kind: "accepted" });
  });
});
