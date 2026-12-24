import { describe, expect, it } from "vitest";
import type { SettingsDeployment } from "accrued-off-chain";
import { decodePayrollId, encodePayrollId, knownPayrolls, rememberPayroll, tagPayrolls } from "./payrolls";

const payroll: SettingsDeployment = {
  seedUtxo: { txHash: "ab".repeat(32), outputIndex: 12 },
  employer: { kind: "key", hash: "cd".repeat(28) },
  applyDelay: 60_000,
};

const other: SettingsDeployment = { ...payroll, seedUtxo: { ...payroll.seedUtxo, outputIndex: 0 } };

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};

describe("payroll id", () => {
  it("decodes what it encodes", () => {
    expect(decodePayrollId(encodePayrollId(payroll))).toEqual(payroll);
  });

  it.each([
    ["an empty id", ""],
    ["a missing part", `${"ab".repeat(32)}.12.${"cd".repeat(28)}`],
    ["a short tx hash", `${"ab".repeat(31)}.12.${"cd".repeat(28)}.60000`],
    ["a tx hash that is not hex", `${"zz".repeat(32)}.12.${"cd".repeat(28)}.60000`],
    ["an output index that is not a number", `${"ab".repeat(32)}.x.${"cd".repeat(28)}.60000`],
    ["a short key hash", `${"ab".repeat(32)}.12.${"cd".repeat(27)}.60000`],
    ["an extra part", `${encodePayrollId(payroll)}.1`],
  ])("rejects %s", (_, id) => {
    expect(() => decodePayrollId(id)).toThrow(
      "the payroll link cannot be opened because its id is malformed",
    );
  });
});

describe("known payrolls", () => {
  it("starts with the default payroll", () => {
    expect(knownPayrolls(memoryStorage(), payroll)).toEqual([payroll]);
  });

  it("adds a remembered payroll once, after the default one", () => {
    const storage = memoryStorage();
    rememberPayroll(storage, other);
    rememberPayroll(storage, other);
    expect(knownPayrolls(storage, payroll)).toEqual([payroll, other]);
  });

  it("ignores a stored list that does not parse", () => {
    const storage = memoryStorage();
    storage.setItem("accrued.payrolls", "{not json");
    expect(knownPayrolls(storage, payroll)).toEqual([payroll]);
  });
});

describe("tagged payrolls", () => {
  const mine: SettingsDeployment = { ...payroll, employer: { kind: "key", hash: "ef".repeat(28) }, seedUtxo: { ...payroll.seedUtxo, outputIndex: 3 } };

  it("lists the wallet's payrolls first and the demo payroll last", () => {
    const tagged = tagPayrolls([payroll, other, mine], payroll, "ef".repeat(28));
    expect(tagged.map(({ tag }) => tag)).toEqual(["Yours", "Shared with you", "Demo"]);
    expect(tagged.map(({ deployment }) => deployment)).toEqual([mine, other, payroll]);
  });

  it("tags the demo payroll as the demo even when the wallet owns it", () => {
    expect(tagPayrolls([payroll], payroll, "cd".repeat(28))).toEqual([{ deployment: payroll, tag: "Demo" }]);
  });
});
