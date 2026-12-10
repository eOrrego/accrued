import { describe, expect, it } from "vitest";
import { MAX_EMPLOYEES_PER_PAYMENT, type SettingsState } from "accrued-off-chain";
import { parseAda, payBlocked, readEmployees, readPayrollParams } from "./employer";

const ALICE = "addr_test1qzylz8ssm92j78n7vapnq60e4ygw0fpyut3xnk4upphdglzk7cyk75hglksgldqr2pwvhg2s082lwscze7vgzg3rrresu0mxzr";
const BOB = "addr_test1qqrjrunlz6xqmqgx0uz3lpa3rtqe4zs8vcmuuz0kv7tn5g4nfhs3tsm7l3dqlx38nf5hm5y5w2ksypfx3r3vk0d7lgxsj66h95";
const MAINNET = "addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x";

const state = (paused: boolean): SettingsState => ({
  params: { paused, maxPerPayslip: 1_000_000_000n, minClaimWindow: 120_000 },
  pending: null,
});

describe("parseAda", () => {
  it("reads whole and fractional ADA as lovelace", () => {
    expect(parseAda("10")).toBe(10_000_000n);
    expect(parseAda(" 1.5 ")).toBe(1_500_000n);
    expect(parseAda("0.000001")).toBe(1n);
  });

  it("rejects text that is not an amount of ADA", () => {
    for (const text of ["", "abc", "-1", "1.0000001", "1,5", "1e3"]) {
      expect(parseAda(text)).toBeNull();
    }
  });
});

describe("readEmployees", () => {
  it("reads each row as an employee and skips blank rows", () => {
    const rows = [
      { address: ALICE, ada: "10" },
      { address: "", ada: "" },
      { address: BOB, ada: "2.5" },
    ];
    expect(readEmployees(rows, 1_000_000_000n, "preprod")).toEqual([
      { address: ALICE, lovelace: 10_000_000n },
      { address: BOB, lovelace: 2_500_000n },
    ]);
  });

  it("rejects an empty list", () => {
    expect(() => readEmployees([{ address: "", ada: "" }], 1_000_000_000n, "preprod")).toThrow(
      "the period cannot be paid because the employee list is empty",
    );
  });

  it("rejects more employees than one payment pays", () => {
    const rows = Array.from({ length: MAX_EMPLOYEES_PER_PAYMENT + 1 }, () => ({ address: ALICE, ada: "1" }));
    expect(() => readEmployees(rows, 1_000_000_000n, "preprod")).toThrow(
      `field "employees" of the period must have at most ${MAX_EMPLOYEES_PER_PAYMENT} entries`,
    );
    expect(readEmployees(rows.slice(1), 1_000_000_000n, "preprod")).toHaveLength(MAX_EMPLOYEES_PER_PAYMENT);
  });

  it("rejects an address of another network", () => {
    expect(() => readEmployees([{ address: MAINNET, ada: "1" }], 1_000_000_000n, "preprod")).toThrow(
      'field "address" of employee 1 must be a preprod address',
    );
  });

  it("rejects an amount that is not positive", () => {
    expect(() =>
      readEmployees(
        [
          { address: ALICE, ada: "1" },
          { address: BOB, ada: "0" },
        ],
        1_000_000_000n,
        "preprod",
      ),
    ).toThrow('field "amount" of employee 2 must be an amount of ADA greater than 0');
  });

  it("rejects an amount above the payroll's maximum", () => {
    expect(() => readEmployees([{ address: ALICE, ada: "1000.000001" }], 1_000_000_000n, "preprod")).toThrow(
      'field "amount" of employee 1 must be at most 1000 ADA',
    );
  });
});

describe("readPayrollParams", () => {
  it("reads the maximum in ADA and the claim window in minutes", () => {
    expect(readPayrollParams("1000", "2")).toEqual({
      paused: false,
      maxPerPayslip: 1_000_000_000n,
      minClaimWindow: 120_000,
    });
  });

  it("rejects a maximum that is not positive", () => {
    expect(() => readPayrollParams("0", "2")).toThrow(
      'field "max per payslip" of payroll must be an amount of ADA greater than 0',
    );
  });

  it("rejects a claim window that is not a whole number of minutes", () => {
    for (const minutes of ["0", "1.5", "x"]) {
      expect(() => readPayrollParams("1000", minutes)).toThrow(
        'field "claim window" of payroll must be a whole number of minutes greater than 0',
      );
    }
  });
});

describe("payBlocked", () => {
  it("allows the employer to pay while the payroll runs", () => {
    expect(payBlocked(state(false), true)).toBeNull();
  });

  it("blocks the payment while the payroll is paused", () => {
    expect(payBlocked(state(true), true)).toBe("the period cannot be paid because the payroll is paused");
    expect(payBlocked(state(true), false)).toBe("the period cannot be paid because the payroll is paused");
  });

  it("blocks a wallet that is not the employer", () => {
    expect(payBlocked(state(false), false)).toBe(
      "the period cannot be paid because this wallet is not the payroll's employer",
    );
  });
});
