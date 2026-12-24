import { describe, expect, it } from "vitest";
import {
  mConStr0,
  mConStr1,
  pubKeyAddress,
  serializeAddressObj,
  serializeData,
  serializeRewardAddress,
  TxBuilder,
} from "@meshsdk/core";
import { type VestingDatum, vestingDatumToData } from "@contracts-library/meshjs";

import { type ReadableTx, readApproval } from "./approval.js";
import { employerCredential, teamOf } from "./employer.js";
import { ADA } from "./pay-asset.js";
import { lockAddress, payslipPolicy, payslipScript } from "./payslip.js";
import {
  DEFAULT_PAYROLL_PARAMS,
  type PayrollParams,
  protocolSettingsData,
  type SettingsDeployment,
  settingsRefFor,
} from "./settings.js";

const key = (i: number) => i.toString(16).padStart(2, "0").repeat(28);
const keyAddress = (hash: string) => serializeAddressObj(pubKeyAddress(hash), 0);
const [ANA, BRUNO, CARLA, EMPLOYEE] = [key(1), key(2), key(3), key(4)];
const team = teamOf(2, [ANA, BRUNO, CARLA]);
const TEAM = employerCredential(team);
const deployment: SettingsDeployment = {
  seedUtxo: { txHash: "c0".repeat(32), outputIndex: 0 },
  employer: team,
  applyDelay: 60_000,
};
const NETWORK = "preprod";
const settings = settingsRefFor(deployment, 0);
const policy = payslipPolicy(payslipScript(settings, team));
const NAME = "ab".repeat(28);
const lock = lockAddress(new TxBuilder({ network: NETWORK }), NAME);
const PARAMS = DEFAULT_PAYROLL_PARAMS;

type Utxo = ReadableTx["outputs"][number];
let index = 0;
const utxo = (address: string, value: Record<string, bigint>, datum?: string): Utxo =>
  ({
    txHash: "aa".repeat(32),
    outputIndex: index++,
    address,
    value,
    ...(datum && { datum: { type: "inline", data: { type: "CBOR", content: datum } } }),
  }) as Utxo;

const datum: VestingDatum = {
  beneficiary: { kind: "script", hash: policy },
  locker: TEAM,
  vesting: [{ policyId: ADA.policyId, assetName: ADA.assetName, total: 5_000_000n }],
  startTime: 1_700_000_000_000,
  endTime: 1_700_000_120_000,
  recoveryTime: 1_700_000_240_000,
};
const vestingCbor = (d = datum) => serializeData(vestingDatumToData(d));
const none = mConStr1([]);
const settingsCbor = (current: PayrollParams, next?: { params: PayrollParams; applyAfter: number }) =>
  serializeData(
    mConStr0([
      protocolSettingsData(current),
      next ? mConStr0([protocolSettingsData(next.params)]) : none,
      next ? mConStr0([next.applyAfter]) : none,
    ]),
  );
const settingsUtxo = (cbor: string) =>
  utxo(settings.address, { lovelace: 2_000_000n, [settings.policyId + settings.tokenName]: 1n }, cbor);

const wallet = () => utxo(keyAddress(ANA), { lovelace: 50_000_000n });
const account = serializeRewardAddress(TEAM.hash, true, 0);

type Body = ReadableTx["prototype"]["body"];
type Shape = {
  runs: string[];
  inputs?: Utxo[];
  outputs?: Utxo[];
  body?: Partial<Body>;
  keys?: ReadableTx["signers"]["keys"];
  scripts?: number;
};
const asked: ReadableTx["signers"]["keys"] = [
  { keyHash: ANA, roles: ["input", "collateral", "guard"] },
  { keyHash: BRUNO, roles: ["guard"] },
];
const tx = ({ runs, inputs = [], outputs = [], body = {}, keys = asked, scripts = 1 }: Shape) =>
  ({
    prototype: { body: { withdrawals: { [account]: "0" }, ...body } },
    inputs: [wallet(), ...inputs],
    outputs: [...outputs, wallet()],
    redeemers: runs.map((tag) => ({ tag })),
    signers: {
      keyHashes: keys.map(({ keyHash }) => keyHash),
      keys,
      byronAddresses: [],
      nativeScripts: Array.from({ length: scripts }, () => ({})),
    },
  }) as unknown as ReadableTx;

const slip = () => utxo(keyAddress(EMPLOYEE), { lovelace: 1_200_000n, [policy + NAME]: 1n });
const salary = () => utxo(lock, { lovelace: 5_000_000n }, vestingCbor());
const payment = (change: Partial<Shape> = {}): Shape => ({
  runs: ["MINT"],
  outputs: [slip(), salary()],
  ...change,
  body: { mint: { [policy]: { [NAME]: "1" } }, ...change.body },
});
const recovery = (change: Partial<Shape> = {}): Shape => ({ runs: ["SPEND"], inputs: [salary()], ...change });
const read = (shape: Shape, keyHash = BRUNO, of = deployment) =>
  readApproval(tx(shape), of, keyHash, NETWORK);

describe("readApproval", () => {
  it("reads a payment with who gets each salary", () => {
    expect(read(payment())).toEqual({
      kind: "pay",
      salaries: [{ address: keyAddress(EMPLOYEE), datum }],
    });
  });

  it("reads a recovery with the wallet that gets it", () => {
    expect(read(recovery())).toEqual({
      kind: "recover",
      amount: 5_000_000n,
      asset: datum.vesting[0],
      to: keyAddress(ANA),
    });
  });

  it("reads a proposal and an apply with their parameters", () => {
    const paused = { ...PARAMS, paused: true };
    const pending = { params: paused, applyAfter: 1_700_000_300_000 };
    const [before, proposed, applied] = [
      settingsCbor(PARAMS),
      settingsCbor(PARAMS, pending),
      settingsCbor(paused),
    ];
    expect(
      read({ runs: ["SPEND"], inputs: [settingsUtxo(before)], outputs: [settingsUtxo(proposed)] }),
    ).toEqual({ kind: "propose", ...pending });
    expect(
      read({ runs: ["SPEND"], inputs: [settingsUtxo(proposed)], outputs: [settingsUtxo(applied)] }),
    ).toEqual({ kind: "apply", params: paused });
  });

  const launch = (registered: string): Shape => ({
    runs: ["MINT", "CERT"],
    outputs: [settingsUtxo(settingsCbor(PARAMS))],
    body: {
      mint: { [settings.policyId]: { [settings.tokenName]: "1" } },
      certs: [{ StakeRegistration: { stake_credential: { type: "SCRIPT", value: registered } } }] as never,
    },
  });

  it("reads the launch of the payroll", () => {
    expect(read(launch(policy))).toEqual({ kind: "launch", params: PARAMS });
  });

  it.each<[string, Shape, RegExp]>([
    ["registers another credential", launch("dd".repeat(28)), /more than one action/],
    [
      "recovers a salary to two wallets",
      recovery({ outputs: [utxo(keyAddress(CARLA), { lovelace: 5_000_000n })] }),
      /more than one address/,
    ],
    ["recovers two salaries", recovery({ runs: ["SPEND", "SPEND"], inputs: [salary(), salary()] }), /more than one action/],
    ["pays and recovers", payment({ runs: ["MINT", "SPEND"], inputs: [salary()] }), /more than one action/],
    [
      "pays with funds locked by a script",
      payment({ inputs: [utxo(lock, { lovelace: 9_000_000n })] }),
      /more than one action/,
    ],
    [
      "mints under another policy",
      payment({ body: { mint: { [policy]: { [NAME]: "1" }, ["ee".repeat(28)]: { "": "1" } } } }),
      /more than one action/,
    ],
    ["mints a payslip without its salary", payment({ outputs: [slip()] }), /has no salary/],
    ["mints a payslip nobody gets", payment({ outputs: [salary()] }), /has no salary/],
    ["carries a certificate", payment({ body: { certs: [{}] as never } }), /more than one action/],
    ["votes", payment({ body: { voting_procedures: [{}] as never } }), /more than one action/],
    ["proposes to the chain", payment({ body: { voting_proposals: [{}] as never } }), /more than one action/],
    ["donates to the treasury", payment({ body: { donation: "1" } }), /more than one action/],
    ["runs another native script", payment({ scripts: 2 }), /more than one action/],
    ["lacks the withdrawal of the team", payment({ body: { withdrawals: {} } }), /more than one action/],
    [
      "withdraws from another account too",
      payment({ body: { withdrawals: { [account]: "0", [serializeRewardAddress(BRUNO, false, 0)]: "7" } } }),
      /more than one action/,
    ],
    ["takes rewards of the team", payment({ body: { withdrawals: { [account]: "5" } } }), /more than one action/],
    [
      "spends the wallet of who approves",
      payment({ keys: [asked[0], { keyHash: BRUNO, roles: ["input", "guard"] }] }),
      /spends funds of this wallet/,
    ],
    [
      "puts up the wallet of who approves as collateral",
      payment({ keys: [asked[0], { keyHash: BRUNO, roles: ["collateral", "guard"] }] }),
      /spends funds of this wallet/,
    ],
  ])("refuses a transaction that %s", (_, shape, message) => {
    expect(() => read(shape)).toThrow(message);
  });

  it("refuses a member that the transaction does not ask", () => {
    expect(() => read(payment(), CARLA)).toThrow(/does not ask for the signature/);
  });

  it("refuses the transactions of another payroll", () => {
    const other = { ...deployment, seedUtxo: { txHash: "c1".repeat(32), outputIndex: 0 } };
    expect(() => read(payment(), BRUNO, other)).toThrow(/more than one action/);
    expect(() => read(recovery(), BRUNO, other)).toThrow(/more than one action/);
  });

  it("refuses a payroll that one key runs", () => {
    const own = { ...deployment, employer: { kind: "key", hash: BRUNO } } as const;
    expect(() => read(payment(), BRUNO, own)).toThrow(/needs no approvals/);
  });
});
