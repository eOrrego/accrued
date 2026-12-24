import { describe, expect, it } from "vitest";
import {
  pubKeyAddress,
  serializeAddressObj,
  serializeData,
  TxBuilder,
  type UTxO,
} from "@meshsdk/core";
import { type VestingDatum, vestingDatumToData } from "@contracts-library/meshjs";

import type { SettingsRef } from "./contract.js";
import { TUSDM, unitOf } from "./pay-asset.js";
import {
  claimWithPayslipParts,
  lockAddress,
  payParts,
  payslipName,
  payslipPolicy,
  payslips,
  payslipScript,
} from "./payslip.js";
import { DEFAULT_PAYROLL_PARAMS, type PayrollParams } from "./settings.js";

const EMPLOYER = { kind: "key", hash: "e0".repeat(28) } as const;
const SETTINGS: SettingsRef = {
  policyId: "5e".repeat(28),
  tokenName: "",
  address: serializeAddressObj(pubKeyAddress("5f".repeat(28)), 0),
};
const builder = new TxBuilder({ network: "preprod" });
const payslip = payslipScript(SETTINGS, EMPLOYER);
const policy = payslipPolicy(payslip);
const keyAddress = (hash: string) => serializeAddressObj(pubKeyAddress(hash), 0);

const seed: UTxO = {
  input: { txHash: "c0".repeat(32), outputIndex: 0 },
  output: { address: keyAddress(EMPLOYER.hash), amount: [{ unit: "lovelace", quantity: "20000000" }] },
};
const settingsUtxo: UTxO = {
  input: { txHash: "5d".repeat(32), outputIndex: 0 },
  output: {
    address: SETTINGS.address,
    amount: [
      { unit: "lovelace", quantity: "2000000" },
      { unit: SETTINGS.policyId, quantity: "1" },
    ],
    plutusData: serializeData(0),
  },
};
const employees = [
  { address: keyAddress("d0".repeat(28)), amount: 5_000_000n },
  { address: keyAddress("d1".repeat(28)), amount: 10_000_000n },
];
const END = 1_700_000_180_000;
const USD: PayrollParams = {
  ...DEFAULT_PAYROLL_PARAMS,
  payAsset: { policyId: TUSDM.policyId, assetName: TUSDM.assetName },
};
const pay = (list = employees, params = DEFAULT_PAYROLL_PARAMS, until = END) =>
  payParts({
    txBuilder: builder,
    payslip,
    settingsUtxo,
    seed,
    employer: EMPLOYER,
    employees: list,
    startTime: 1_700_000_060_000,
    periodMs: 120_000,
    until,
    params,
  });

// Each part is a plain object tagged by `kind`.
type Part = { kind: string; [key: string]: unknown };
const flat = (entries: unknown): Part[] =>
  Array.isArray(entries) ? entries.flatMap(flat) : entries ? [entries as Part] : [];

describe("payslip", () => {
  it("payslipName matches the on-chain name [P8]", () => {
    expect(payslipName(seed, 3)).toBe("b499554b8fa85627e08d2024041f75ccf5864fe75c80447cf4eafb62");
    expect(payslipName(seed, 25)).toBe("b0a36248add8ff6f7b9ad0d6487b4d404a7c8154e8894935744d03b3");
  });

  it("payParts rejects an empty employee list", () => {
    expect(() => pay([])).toThrow("the period cannot be paid because the employee list is empty");
  });

  it("payParts rejects a salary above the payroll's maximum [P7]", () => {
    const rich = [{ address: employees[0].address, amount: 1_000_000_001n }];
    expect(() => pay(rich)).toThrow(
      "the period cannot be paid because the salary of employee 1 is not above zero and up to 1000 ADA",
    );
  });

  it("payParts counts the claim window from the later of the end and the validity [P6]", () => {
    const recoveryAt = (until: number) => pay(employees, DEFAULT_PAYROLL_PARAMS, until).slips[0].datum.recoveryTime;
    expect(recoveryAt(END - 60_000)).toBe(END + 120_000);
    expect(recoveryAt(END)).toBe(END + 120_000);
    expect(recoveryAt(END + 60_000)).toBe(END + 180_000);
    const { parts } = pay(employees, DEFAULT_PAYROLL_PARAMS, END + 60_000);
    expect(flat(parts).find((p) => p.kind === "validity")?.until).toBe(END + 60_000);
  });

  it("payParts locks a salary in the payroll's token with the lovelace its output needs [P7]", () => {
    const { parts, slips } = pay(employees, USD);
    expect(slips.map((s) => s.datum.vesting)).toEqual([
      [{ ...USD.payAsset, total: 5_000_000n }],
      [{ ...USD.payAsset, total: 10_000_000n }],
    ]);
    const lock = flat(parts).find((p) => p.label === "lock 1") as unknown as {
      output: { amount: { coin: string } };
    };
    expect(lock.output.amount.coin).toBe("2150000");
    expect(JSON.stringify(lock.output, (_k, v) => (typeof v === "bigint" ? v.toString() : v))).toContain(
      TUSDM.assetName,
    );
    expect(() => pay([{ ...employees[0], amount: 1_000_000_001n }], USD)).toThrow("up to 1000 tUSDM");
  });

  it("payslips finds a salary in the payroll's token", async () => {
    const [slip] = pay(employees, USD).slips;
    const instance: UTxO = {
      input: { txHash: "f1".repeat(32), outputIndex: 0 },
      output: {
        address: slip.address,
        amount: [
          { unit: "lovelace", quantity: "2000000" },
          { unit: unitOf(TUSDM), quantity: "5000000" },
        ],
        plutusData: serializeData(vestingDatumToData(slip.datum)),
      },
    };
    const holding: UTxO = {
      input: { txHash: "f2".repeat(32), outputIndex: 0 },
      output: { address: employees[0].address, amount: [{ unit: slip.unit, quantity: "1" }] },
    };
    const found = await payslips(builder, payslip, EMPLOYER, [holding], END - 60_000, async () => [instance]);
    expect(found.map((p) => p.instance)).toEqual([instance]);
  });

  it("payParts mints one payslip per employee and puts each payslip before its lock [P4, P8, P9]", () => {
    const { parts, slips } = pay();
    const names = [payslipName(seed, 1), payslipName(seed, 3)];
    expect(slips.map((s) => s.unit)).toEqual(names.map((n) => policy + n));
    expect(slips.map((s) => s.address)).toEqual(names.map((n) => lockAddress(builder, n)));
    expect(slips.map((s) => s.datum.vesting[0].total)).toEqual([5_000_000n, 10_000_000n]);
    expect(slips[0].datum).toMatchObject({
      beneficiary: { kind: "script", hash: policy },
      locker: EMPLOYER,
      startTime: 1_700_000_060_000,
      endTime: 1_700_000_180_000,
      recoveryTime: 1_700_000_300_000,
    });

    const all = flat(parts);
    const mints = all.filter((p) => p.kind === "mint");
    expect(mints).toHaveLength(1);
    expect(mints[0].policyId).toBe(policy);
    // The same CBOR the on-chain test pay_redeemer_matches_off_chain_vector decodes.
    expect(mints[0].witness).toMatchObject({
      redeemer: {
        data: {
          hex: "d8799fd8799f5820c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c000ff9fd8799f0100ffd8799f0302ffffff",
        },
      },
    });
    const outputs = all.filter((p) => p.kind === "output").map((p) => p.label);
    expect(outputs).toEqual(["payslip 1", "lock 1", "payslip 2", "lock 2"]);
    expect(all.filter((p) => p.kind === "referenceInput")).toHaveLength(1);
    expect(all.filter((p) => p.kind === "guard")).toHaveLength(1);
    expect(all.filter((p) => p.kind === "spend")).toHaveLength(1);
  });

  it("claimWithPayslipParts spends the payslip holder and withdraws zero from the payslip script [W1, W2]", () => {
    const { slips } = pay();
    const instance: UTxO = {
      input: { txHash: "f0".repeat(32), outputIndex: 1 },
      output: {
        address: slips[0].address,
        amount: [{ unit: "lovelace", quantity: "5000000" }],
        plutusData: serializeData(vestingDatumToData(slips[0].datum)),
      },
    };
    const holding: UTxO = {
      input: { txHash: "f0".repeat(32), outputIndex: 0 },
      output: {
        address: employees[0].address,
        amount: [
          { unit: "lovelace", quantity: "1200000" },
          { unit: slips[0].unit, quantity: "1" },
        ],
      },
    };
    const parts = flat(
      claimWithPayslipParts({
        payslip,
        instance,
        datum: slips[0].datum,
        holding,
        validFrom: slips[0].datum.startTime + 60_000,
      }),
    );
    expect(parts.filter((p) => p.kind === "spend")).toHaveLength(2);
    expect(parts.filter((p) => p.kind === "withdrawal")).toHaveLength(1);
    expect(parts.filter((p) => p.kind === "validity")).toHaveLength(1);
  });

  it("a claim never adds funds to an instance that holds less than its salary needs", async () => {
    // Anyone can send an instance with a large total and little salary in it.
    const [slip] = pay(employees, USD).slips;
    const holdingSalary = (quantity: number): UTxO => ({
      input: { txHash: "f1".repeat(32), outputIndex: 1 },
      output: {
        address: slip.address,
        amount: [
          { unit: "lovelace", quantity: "2150000" },
          { unit: unitOf(TUSDM), quantity: `${quantity}` },
        ],
        plutusData: serializeData(vestingDatumToData(slip.datum)),
      },
    });
    const holding: UTxO = {
      input: { txHash: "f2".repeat(32), outputIndex: 0 },
      output: { address: employees[0].address, amount: [{ unit: slip.unit, quantity: "1" }] },
    };
    // Halfway through the period, 2.5 of the 5 tUSDM are still to accrue.
    const halfway = END - 60_000;
    const [short, exact] = [holdingSalary(2_499_999), holdingSalary(2_500_000)];
    const claim = (instance: UTxO) =>
      claimWithPayslipParts({ payslip, instance, datum: slip.datum, holding, validFrom: halfway });
    expect(() => claim(short)).toThrow("holds less than what is still to accrue");
    expect(() => claim(exact)).not.toThrow();
    const found = await payslips(builder, payslip, EMPLOYER, [holding], halfway, async () => [short, exact]);
    expect(found.map((p) => p.instance)).toEqual([exact]);
  });

  it("payslips ignores UTxOs that do not decode or are not payable, and keeps the genuine instance", async () => {
    const { slips } = pay();
    const [slip] = slips;
    const at = (outputIndex: number, plutusData?: string): UTxO => ({
      input: { txHash: "f1".repeat(32), outputIndex },
      output: {
        address: slip.address,
        amount: [{ unit: "lovelace", quantity: "5000000" }],
        plutusData,
      },
    });
    const foreign: VestingDatum = { ...slip.datum, locker: { kind: "key", hash: "e1".repeat(28) } };
    const genuine = at(3, serializeData(vestingDatumToData(slip.datum)));
    const lockUtxos = [
      at(0),
      at(1, serializeData(42)),
      at(2, serializeData(vestingDatumToData(foreign))),
      genuine,
    ];
    const holding: UTxO = {
      input: { txHash: "f2".repeat(32), outputIndex: 0 },
      output: {
        address: employees[0].address,
        amount: [
          { unit: "lovelace", quantity: "1200000" },
          { unit: slip.unit, quantity: "1" },
        ],
      },
    };
    const plain: UTxO = {
      input: { txHash: "f2".repeat(32), outputIndex: 1 },
      output: { address: employees[0].address, amount: [{ unit: "lovelace", quantity: "9000000" }] },
    };
    const asked: string[] = [];
    const found = await payslips(builder, payslip, EMPLOYER, [plain, holding], END - 60_000, async (address) => {
      asked.push(address);
      return address === slip.address ? lockUtxos : [];
    });
    expect(asked).toEqual([slip.address]);
    expect(found).toEqual([{ unit: slip.unit, holding, instance: genuine, datum: slip.datum }]);
  });
});
