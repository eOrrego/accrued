import { describe, expect, it } from "vitest";
import { ADA, MAX_EMPLOYEES_PER_PAYMENT, type SettingsState, TUSDM } from "accrued-off-chain";
import { durationText, payBlocked, readEmployees, readPayrollParams, sellable, WINDOW_OPTIONS } from "./employer";

const ALICE = "addr_test1qzylz8ssm92j78n7vapnq60e4ygw0fpyut3xnk4upphdglzk7cyk75hglksgldqr2pwvhg2s082lwscze7vgzg3rrresu0mxzr";
const BOB = "addr_test1qqrjrunlz6xqmqgx0uz3lpa3rtqe4zs8vcmuuz0kv7tn5g4nfhs3tsm7l3dqlx38nf5hm5y5w2ksypfx3r3vk0d7lgxsj66h95";
const MAINNET = "addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x";

const USD = { policyId: TUSDM.policyId, assetName: TUSDM.assetName };
const LIMITS = { maxPerPayslip: 1_000_000_000n, payAsset: ADA };

const state = (paused: boolean): SettingsState => ({
  params: { paused, maxPerPayslip: 1_000_000_000n, minClaimWindow: 120_000, payAsset: ADA },
  pending: null,
});

describe("readEmployees", () => {
  it("reads each row as an employee and skips blank rows", () => {
    const rows = [
      { address: ALICE, amount: "10" },
      { address: "", amount: "" },
      { address: BOB, amount: "2.5" },
    ];
    expect(readEmployees(rows, LIMITS, "preprod")).toEqual([
      { address: ALICE, amount: 10_000_000n },
      { address: BOB, amount: 2_500_000n },
    ]);
  });

  it("rejects an empty list", () => {
    expect(() => readEmployees([{ address: "", amount: "" }], LIMITS, "preprod")).toThrow(
      "the period cannot be paid because the employee list is empty",
    );
  });

  it("rejects more employees than one payment pays", () => {
    const rows = Array.from({ length: MAX_EMPLOYEES_PER_PAYMENT + 1 }, () => ({ address: ALICE, amount: "1" }));
    expect(() => readEmployees(rows, LIMITS, "preprod")).toThrow(
      `field "employees" of the period must have at most ${MAX_EMPLOYEES_PER_PAYMENT} entries`,
    );
    expect(readEmployees(rows.slice(1), LIMITS, "preprod")).toHaveLength(MAX_EMPLOYEES_PER_PAYMENT);
    expect(() => readEmployees(rows.slice(0, 3), LIMITS, "preprod", 2)).toThrow("must have at most 2 entries");
  });

  it("rejects an address of another network", () => {
    expect(() => readEmployees([{ address: MAINNET, amount: "1" }], LIMITS, "preprod")).toThrow(
      'field "address" of employee 1 must be a preprod address',
    );
  });

  it("rejects an amount that is not positive", () => {
    expect(() =>
      readEmployees(
        [
          { address: ALICE, amount: "1" },
          { address: BOB, amount: "0" },
        ],
        LIMITS,
        "preprod",
      ),
    ).toThrow('field "amount" of employee 2 must be an amount of ADA greater than 0');
  });

  it("rejects an amount above the payroll's maximum", () => {
    expect(() => readEmployees([{ address: ALICE, amount: "1000.000001" }], LIMITS, "preprod")).toThrow(
      'field "amount" of employee 1 must be at most 1000 ADA',
    );
    expect(() =>
      readEmployees([{ address: ALICE, amount: "1001" }], { ...LIMITS, payAsset: USD }, "preprod"),
    ).toThrow('field "amount" of employee 1 must be at most 1000 tUSDM');
  });
});

describe("readPayrollParams", () => {
  it("reads the maximum in the pay asset", () => {
    expect(readPayrollParams("1000", 120_000, TUSDM)).toEqual({
      paused: false,
      maxPerPayslip: 1_000_000_000n,
      minClaimWindow: 120_000,
      payAsset: USD,
    });
  });

  it("rejects a maximum that is not positive", () => {
    expect(() => readPayrollParams("0", 120_000, TUSDM)).toThrow(
      'field "max per payslip" of payroll must be an amount of tUSDM greater than 0',
    );
  });
});

describe("claim window", () => {
  it("offers first a window that lets the payslips be sold", () => {
    expect(sellable(WINDOW_OPTIONS[0].ms)).toBe(true);
    expect(WINDOW_OPTIONS.filter(({ ms }) => !sellable(ms)).map(({ label }) => label)).toEqual([
      "1 day",
      "2 minutes, to try the recovery",
    ]);
  });

  it("durationText writes days and minutes", () => {
    expect(durationText(7 * 86_400_000)).toBe("7 days");
    expect(durationText(86_400_000)).toBe("1 day");
    expect(durationText(120_000)).toBe("2 minutes");
  });
});

describe("payBlocked", () => {
  it("allows the employer to pay while the payroll runs", () => {
    expect(payBlocked({ state: state(false), registered: true }, true)).toBeNull();
  });

  it("blocks the payment while the payroll is paused", () => {
    expect(payBlocked({ state: state(true), registered: true }, true)).toBe("the period cannot be paid because the payroll is paused");
    expect(payBlocked({ state: state(true), registered: true }, false)).toBe("the period cannot be paid because the payroll is paused");
  });

  it("blocks a wallet that is not the employer", () => {
    expect(payBlocked({ state: state(false), registered: true }, false)).toBe(
      "the period cannot be paid because this wallet is not the payroll's employer",
    );
  });

  it("blocks a payroll whose payslips nobody could claim", () => {
    for (const registered of [false, null]) {
      expect(payBlocked({ state: state(false), registered }, true)).toMatch(/payslip credential of the payroll was not found/);
    }
  });
});
