import { describe, expect, it } from "vitest";
import { pubKeyAddress, scriptAddress, serializeAddressObj } from "@meshsdk/core";
import { type Approval, type SettingsDeployment, teamOf } from "accrued-off-chain";
import { approversWith, decodeApproval, describeApproval, describePayroll, encodeApproval, memberLabel, readTeam } from "./approvals";
import { decodePayrollId, encodePayrollId, tagPayrolls } from "./payrolls";

const key = (i: number) => i.toString(16).padStart(2, "0").repeat(28);
const address = (hash: string) => serializeAddressObj(pubKeyAddress(hash), 0);
const [ANA, BRUNO, CARLA, STRANGER] = [key(1), key(2), key(3), key(4)];
const team = teamOf(2, [ANA, BRUNO, CARLA]);
const payroll: SettingsDeployment = {
  seedUtxo: { txHash: "ab".repeat(32), outputIndex: 1 },
  employer: team,
  applyDelay: 60_000,
};

describe("the id of a payroll that a team runs", () => {
  it("decodes what it encodes", () => {
    expect(decodePayrollId(encodePayrollId(payroll))).toEqual(payroll);
  });

  it.each([
    ["more approvals than members", ["4", ANA, BRUNO, CARLA]],
    ["no approvals", ["0", ANA, BRUNO]],
    ["a repeated member", ["1", ANA, ANA]],
    ["one member", ["1", ANA]],
    ["a malformed member", ["1", ANA, "zz"]],
    ["approvals that are not a number", ["x", ANA, BRUNO]],
  ])("rejects %s", (_, employer) => {
    const id = [payroll.seedUtxo.txHash, 1, employer.join("-"), 60_000].join(".");
    expect(() => decodePayrollId(id)).toThrow(/id is malformed/);
  });

  it("is a payroll of the team of each member", () => {
    const demo = { ...payroll, seedUtxo: { ...payroll.seedUtxo, outputIndex: 9 } };
    const tagFor = (keyHash: string) => tagPayrolls([payroll], demo, keyHash)[0].tag;
    expect([ANA, BRUNO, CARLA].map(tagFor)).toEqual(["Your team", "Your team", "Your team"]);
    expect(tagFor(STRANGER)).toBe("Shared with you");
  });
});

describe("the code of an approval", () => {
  it("decodes what it encodes, also after a chat breaks it into lines", () => {
    const code = encodeApproval(payroll, "84a300ff");
    expect(decodeApproval(code)).toEqual({ deployment: payroll, tx: "84a300ff" });
    expect(decodeApproval(` ${code.slice(0, 90)}\n${code.slice(90)}\n`)).toEqual({ deployment: payroll, tx: "84a300ff" });
  });

  it.each([
    ["nothing", ""],
    ["a payroll id", encodePayrollId(payroll)],
    ["another prefix", encodeApproval(payroll, "84").replace("accrued-", "other-")],
    ["a transaction that is not hex", encodeApproval(payroll, "84zz")],
    ["no transaction", encodeApproval(payroll, "")],
    ["an extra part", `${encodeApproval(payroll, "84")}:00`],
  ])("rejects %s", (_, code) => {
    expect(() => decodeApproval(code)).toThrow(/cannot be read because its code/);
  });
});

describe("readTeam", () => {
  it("puts the wallet in the team and skips blank rows", () => {
    expect(readTeam(address(ANA), [address(BRUNO), " ", ` ${address(CARLA)} `], 2, "preprod")).toEqual(team);
  });

  it.each([
    ["an address of another network", ["addr1vabc"], /field "address" of teammate 1/],
    ["an address cut short", [address(BRUNO), address(CARLA).slice(0, -4)], /field "address" of teammate 2/],
    ["the address of a script", [serializeAddressObj(scriptAddress(BRUNO), 0)], /field "address" of teammate 1/],
    ["the wallet itself", [address(ANA)], /must not repeat a member/],
    ["nobody else", [""], /between 2 and/],
  ])("rejects %s", (_, rows, message) => {
    expect(() => readTeam(address(ANA), rows, 1, "preprod")).toThrow(message);
  });
});

describe("approversWith", () => {
  it("completes the approvals with the wallet first", () => {
    expect(approversWith(team, BRUNO, [])).toEqual([BRUNO, ANA]);
    expect(approversWith(team, BRUNO, [CARLA])).toEqual([BRUNO, CARLA]);
    expect(approversWith(teamOf(1, [ANA, BRUNO]), BRUNO, [ANA])).toEqual([BRUNO]);
    expect(approversWith(teamOf(3, [ANA, BRUNO, CARLA]), CARLA, [ANA])).toEqual([CARLA, ANA, BRUNO]);
  });

  it("ignores a stranger that was chosen and gives a stranger no approvals", () => {
    expect(approversWith(team, ANA, [STRANGER])).toEqual([ANA, BRUNO]);
    expect(approversWith(team, STRANGER, [])).toEqual([]);
  });
});

describe("describeApproval", () => {
  const params = {
    paused: false,
    maxPerPayslip: 1_000_000_000n,
    minClaimWindow: 7 * 86_400_000,
    payAsset: { policyId: "", assetName: "" },
  };
  const salary = { ...params.payAsset, total: 100_000_000n };
  const datum = {
    beneficiary: { kind: "script", hash: key(9) },
    locker: { kind: "script", hash: key(8) },
    vesting: [salary],
    startTime: 0,
    endTime: 1,
    recoveryTime: 2,
  } as const;
  const text = (approval: Approval) => {
    const { title, lines } = describeApproval(approval);
    return [title, ...lines].join("\n");
  };

  it("names every address in full, with its amount", () => {
    const pay = text({
      kind: "pay",
      salaries: [BRUNO, CARLA].map((hash) => ({ address: address(hash), datum: { ...datum, vesting: [salary] } })),
    });
    expect(pay).toContain("Pay 2 salaries");
    expect(pay).toContain(`100 ADA to ${address(BRUNO)}`);
    expect(pay).toContain(`100 ADA to ${address(CARLA)}`);
    const recover = text({ kind: "recover", amount: 5_000_000n, asset: params.payAsset, to: address(ANA) });
    expect(recover).toContain(`5 ADA goes to ${address(ANA)}.`);
  });

  const paused = { ...params, paused: true };
  const running = { params, pending: null };
  const stopped = { params: paused, pending: null };

  it("names every rule of a new payroll", () => {
    expect(text({ kind: "launch", params })).toBe(
      [
        "Create this payroll",
        "Payments: running.",
        "Salaries in: ADA.",
        "Most per payslip: 1000 ADA.",
        "Time to claim after a period ends: 7 days.",
      ].join("\n"),
    );
  });

  it("tells a pause, a resume and other changes apart, with each rule before and after", () => {
    const pause = text({ kind: "propose", params: paused, applyAfter: 0, before: running });
    expect(pause).toMatch(/^Propose to pause this payroll\nPayments: from running to paused\.\nThe other rules stay/);
    const resume = text({ kind: "propose", params, applyAfter: 0, before: stopped });
    expect(resume).toMatch(/^Propose to resume this payroll\nPayments: from paused to running\./);
    const raise = text({ kind: "propose", params: { ...params, maxPerPayslip: 9_000_000_000n }, applyAfter: 0, before: running });
    expect(raise).toMatch(/^Propose to change the rules of this payroll\nMost per payslip: from 1000 ADA to 9000 ADA\./);
    expect(text({ kind: "apply", params: paused, before: running })).toMatch(/^Pause this payroll\nPayments: from running/);
    expect(text({ kind: "apply", params, before: stopped })).toMatch(/^Resume this payroll\n/);
  });

  it("shows what a pause changes besides, and the change that it replaces", () => {
    const more = text({
      kind: "propose",
      params: { ...paused, maxPerPayslip: 9_000_000_000n },
      applyAfter: 0,
      before: { params, pending: { params: { ...params, minClaimWindow: 86_400_000 }, applyAfter: 0 } },
    });
    expect(more).toContain("Most per payslip: from 1000 ADA to 9000 ADA.");
    expect(more).toContain("It replaces a change that waits to be applied. Time to claim after a period ends: from 7 days to 1 day.");
    expect(text({ kind: "propose", params: paused, applyAfter: 0, before: running })).not.toContain("replaces");
  });

  it("names a token that the app does not know by its whole policy and name", () => {
    const fake = { policyId: "ab".repeat(28), assetName: "0014df10745553444d" };
    const whole = `an unknown token, ${fake.policyId}.${fake.assetName}`;
    expect(text({ kind: "launch", params: { ...params, payAsset: fake } })).toContain(`Salaries in: ${whole}.`);
    expect(
      text({ kind: "pay", salaries: [{ address: address(BRUNO), datum: { ...datum, vesting: [{ ...fake, total: 5n }] } }] }),
    ).toContain(`5 units of ${whole} to ${address(BRUNO)}`);
  });
});

describe("describePayroll", () => {
  it("says which payroll it is, who runs it and how long its changes wait", () => {
    expect(describePayroll(payroll, BRUNO, true)).toEqual({
      lines: [
        `Payroll ${"ab".repeat(32)}#1.`,
        "Run by a team where 2 of 3 approve: Member 1 (key 01010101…), this wallet, Member 3 (key 03030303…).",
        "Its changes wait at least 1 minute.",
      ],
      warning: null,
    });
  });

  it("warns about a payroll that this browser does not know", () => {
    expect(describePayroll(payroll, BRUNO, false).warning).toMatch(/does not know this payroll/);
  });
});

it("memberLabel names a member by its place in the team", () => {
  expect(memberLabel(team, CARLA)).toBe("Member 3 (key 03030303…)");
});
