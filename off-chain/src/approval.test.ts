import { describe, expect, it } from "vitest";
import {
  type BuiltTx,
  certificate,
  cst,
  DEFAULT_PROTOCOL_PARAMETERS,
  DEFAULT_V1_COST_MODEL_LIST,
  DEFAULT_V2_COST_MODEL_LIST,
  DEFAULT_V3_COST_MODEL_LIST,
  donation,
  guard,
  keySigner,
  mConStr0,
  mConStr1,
  message,
  mint,
  mOutputReference,
  output,
  type PartEntry,
  pubKeyAddress,
  referenceInput,
  serializeAddressObj,
  serializeData,
  serializeRewardAddress,
  spend,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
  withdrawal,
} from "@meshsdk/core";
import { cancelParts, type VestingDatum, vestingDatumToData } from "@contracts-library/meshjs";

import { MAX_FEE_LOVELACE, type ReadableTx, readApproval } from "./approval.js";
import type { PayrollProvider } from "./contract.js";
import { approvalParts, employerCredential, teamOf, teamScript } from "./employer.js";
import { mergeParts } from "./parts.js";
import { ADA, TUSDM, unitOf } from "./pay-asset.js";
import { launchPayroll, Payroll } from "./payroll.js";
import { lockAddress, payslipName, payslipPolicy, payslipScript } from "./payslip.js";
import {
  DEFAULT_PAYROLL_PARAMS,
  type PayrollParams,
  protocolSettingsData,
  type SettingsDeployment,
  settingsRefFor,
  TEAM_APPROVAL_MS,
  TEAM_PROPOSAL_MS,
} from "./settings.js";

// Every transaction here is built with Mesh, signed by Ana, and read back from
// its CBOR as Bruno's browser gets it. The transactions of the payroll run its
// contracts in the local evaluator. The chain is a list of UTxOs.

const NETWORK = "preprod";
const NOW = 1_790_000_000_000;
const privateKey = (i: number) => i.toString(16).padStart(2, "0").repeat(32);
const keyHash = async (i: number) =>
  (await cst.Ed25519PrivateKey.fromNormalHex(cst.Ed25519PrivateNormalKeyHex(privateKey(i))).toPublic().hash()).hex() as string;
const [ANA, BRUNO, CARLA, EMPLOYEE, BRUNO_SECOND, BRUNO_STAKE, STRANGER] = await Promise.all(
  [1, 2, 3, 4, 5, 6, 7].map(keyHash),
);
const anaSigns = keySigner(privateKey(1));
const addressOf = (hash: string, stake?: string) => serializeAddressObj(pubKeyAddress(hash, stake), 0);

const team = teamOf(2, [ANA, BRUNO, CARLA]);
const approvers = [ANA, BRUNO];
const deployment: SettingsDeployment = {
  seedUtxo: { txHash: "c0".repeat(32), outputIndex: 0 },
  employer: team,
  applyDelay: 60_000,
};
const settings = settingsRefFor(deployment, 0);
const payslip = payslipScript(settings, team);
const policy = payslipPolicy(payslip);
const offline = new TxBuilder({ network: NETWORK });
const PARAMS: PayrollParams = { ...DEFAULT_PAYROLL_PARAMS, minClaimWindow: 60_000 };

let count = 0;
const utxo = (address: string, value: Record<string, bigint>, plutusData?: string): UTxO => ({
  input: { txHash: (0x10 + count++).toString(16).padStart(4, "0").repeat(16), outputIndex: 0 },
  output: {
    address,
    amount: Object.entries(value).map(([unit, quantity]) => ({ unit, quantity: quantity.toString() })),
    ...(plutusData && { plutusData }),
  },
});
const none = mConStr1([]);
const settingsUtxo = (current: PayrollParams, next?: { params: PayrollParams; applyAfter: number }) =>
  utxo(
    settings.address,
    { lovelace: 2_000_000n, [settings.policyId + settings.tokenName]: 1n },
    serializeData(
      mConStr0([
        protocolSettingsData(current),
        next ? mConStr0([protocolSettingsData(next.params)]) : none,
        next ? mConStr0([next.applyAfter]) : none,
      ]),
    ),
  );
const datumOf = (total: bigint, change: Partial<VestingDatum> = {}): VestingDatum => ({
  beneficiary: { kind: "script", hash: policy },
  locker: employerCredential(team),
  vesting: [{ policyId: "", assetName: "", total }],
  startTime: NOW,
  endTime: NOW + 3_600_000,
  recoveryTime: NOW + 3_600_000 + 7 * 86_400_000,
  ...change,
});
/** A salary of 5 ADA that the team can recover. */
const unclaimed = (name = "ab") => {
  const datum = datumOf(5_000_000n, { startTime: NOW - 9e6, endTime: NOW - 8e6, recoveryTime: NOW - 7e6 });
  const instance = utxo(
    lockAddress(offline, name.repeat(28)),
    { lovelace: 5_000_000n },
    serializeData(vestingDatumToData(datum)),
  );
  return { instance, datum };
};

/** A chain that holds `utxos`, and Ana's wallet in it. */
const chainOf = (...utxos: UTxO[]) => {
  const funds = [
    utxo(addressOf(ANA), { lovelace: 5_000_000_000n, [unitOf(TUSDM)]: 5_000_000_000n }),
    utxo(addressOf(ANA), { lovelace: 1_500_000_000n }),
    utxo(addressOf(ANA), { lovelace: 10_000_000n }),
  ];
  const all = [...utxos, ...funds];
  const provider = {
    fetchProtocolParameters: async () => DEFAULT_PROTOCOL_PARAMETERS,
    fetchCostModels: async () => [DEFAULT_V1_COST_MODEL_LIST, DEFAULT_V2_COST_MODEL_LIST, DEFAULT_V3_COST_MODEL_LIST],
    fetchUTxOs: async (hash: string, index?: number) =>
      all.filter(({ input }) => input.txHash === hash && (index === undefined || input.outputIndex === index)),
    fetchAddressUTxOs: async (address: string, asset?: string) =>
      all.filter(({ output: { address: at, amount } }) => at === address && (!asset || amount.some((a) => a.unit === asset))),
    get: async () => ({ time: NOW / 1000 }),
  } as unknown as PayrollProvider;
  const wallet = { changeAddress: addressOf(ANA), utxos: funds } as unknown as TxWallet;
  return { provider, wallet, seed: funds[0] };
};
type Chain = ReturnType<typeof chainOf>;

const inputOf = ({ provider, wallet }: Chain) => ({ provider, wallet, network: NETWORK, approvers }) as const;
const payrollIn = (chain: Chain) => new Payroll({ ...inputOf(chain), deployment });

/** Units for the scripts of a transaction that a contract could refuse, which is built without running them. */
const BUDGET = { mem: 1_000_000, steps: 500_000_000 };

const TAGS = ["SPEND", "MINT", "CERT", "REWARD"] as const;

/** Builds `parts` without running their contracts. */
const build = ({ provider, wallet }: Chain, parts: PartEntry[], fee?: bigint) => {
  const evaluator = {
    evaluateTx: async (tx: string) =>
      [...(cst.Transaction.fromCbor(cst.TxCBOR(tx)).witnessSet().redeemers()?.values() ?? [])].map((redeemer) => ({
        tag: TAGS[redeemer.tag()],
        index: Number(redeemer.index()),
        budget: BUDGET,
      })),
  };
  return new TxBuilder({ network: NETWORK, provider, evaluator }).build(parts, { payer: wallet, fee });
};

/** What Bruno's browser reads of `built` once Ana signed it. */
const received = async ({ provider }: Chain, built: BuiltTx) => {
  await built.sign({ signers: anaSigns });
  return new TxBuilder({ network: NETWORK, provider }).fromCbor(built.partialTx);
};
const read = async (chain: Chain, built: BuiltTx, who = BRUNO, of = deployment) =>
  readApproval(await received(chain, built), of, who, NETWORK);

describe("readApproval of what the library builds", () => {
  it("reads the launch of the payroll", async () => {
    const chain = chainOf();
    const { built, deployment: launched } = await launchPayroll({ ...inputOf(chain), employer: team, params: PARAMS });
    expect(await read(chain, built, BRUNO, launched)).toEqual({ kind: "launch", params: PARAMS });
    expect(built.validity?.until).toBe(NOW + TEAM_APPROVAL_MS);
  });

  it.each([ADA, TUSDM])("reads a payment in $ticker with who gets each salary", async ({ policyId, assetName }) => {
    const chain = chainOf(settingsUtxo({ ...PARAMS, payAsset: { policyId, assetName } }));
    const employees = [
      { address: addressOf(EMPLOYEE), amount: 5_000_000n },
      { address: addressOf(EMPLOYEE), amount: 1n },
      { address: addressOf(CARLA), amount: 700_000_000n },
    ];
    const { built, slips } = await payrollIn(chain).pay(employees);
    const approval = await read(chain, built);
    expect(approval).toEqual({
      kind: "pay",
      salaries: expect.arrayContaining(slips.map(({ datum }, i) => ({ address: employees[i].address, datum }))),
    });
    expect(approval.kind === "pay" && approval.salaries).toHaveLength(3);
  });

  it("reads a recovery with the wallet that gets it", async () => {
    const salary = unclaimed();
    const chain = chainOf(salary.instance);
    const built = await payrollIn(chain).recover(salary);
    expect(await read(chain, built)).toEqual({
      kind: "recover",
      amount: 5_000_000n,
      asset: salary.datum.vesting[0],
      to: addressOf(ANA),
    });
  });

  it("reads a proposal with the payroll it changes and the change it replaces", async () => {
    const paused = { ...PARAMS, paused: true };
    const waiting = { params: { ...PARAMS, maxPerPayslip: 7n }, applyAfter: NOW + 5_000 };
    const chain = chainOf(settingsUtxo(PARAMS, waiting));
    const { built, applyAfter } = await payrollIn(chain).settings.proposeParams(paused);
    expect(await read(chain, built)).toEqual({
      kind: "propose",
      params: paused,
      applyAfter,
      before: { params: PARAMS, pending: waiting },
    });
    expect(built.validity?.until).toBe(NOW + TEAM_PROPOSAL_MS);
  });

  it("reads an apply with the payroll it changes", async () => {
    const paused = { ...PARAMS, paused: true };
    const pending = { params: paused, applyAfter: NOW - 5_000 };
    const chain = chainOf(settingsUtxo(PARAMS, pending));
    const built = await payrollIn(chain).settings.apply();
    expect(await read(chain, built)).toEqual({ kind: "apply", params: paused, before: { params: PARAMS, pending } });
  });
});

/** The parts of a payment of `total`, whose lock is output `lockIx`, with other locks or parts besides. */
type Payment = {
  total?: bigint;
  value?: Record<string, bigint>;
  datum?: Partial<VestingDatum>;
  /** Locks of the same payslip that come before the one the redeemer points to. */
  decoys?: bigint[];
  quantity?: bigint;
  slips?: number;
  extra?: PartEntry[];
  until?: number | null;
  approval?: PartEntry[];
};
const payment = (chain: Chain, settingsOf: UTxO, change: Payment = {}): PartEntry[] => {
  const { total = 5_000_000n, value, datum, decoys = [], quantity = 1n, slips = 1, extra = [], until = NOW + 600_000 } = change;
  const lockIx = slips + decoys.length;
  const name = payslipName(chain.seed, lockIx);
  const lock = (salary: bigint, holds: Record<string, bigint>) =>
    output({
      address: lockAddress(offline, name),
      value: holds,
      datum: { type: "inline", data: vestingDatumToData(datumOf(salary, datum)) },
    });
  const redeemer = mConStr0([
    mOutputReference(chain.seed.input.txHash, chain.seed.input.outputIndex),
    [mConStr0([lockIx, 0])],
  ]);
  return [
    referenceInput({ utxo: settingsOf }),
    change.approval ?? approvalParts(team, approvers),
    spend.pubKey({ utxo: chain.seed }),
    mint.plutus({ script: payslip, redeemer: { data: redeemer }, assets: { [name]: quantity } }),
    Array.from({ length: slips }, () => output({ address: addressOf(EMPLOYEE), value: { [policy + name]: 1n } })),
    decoys.map((shown) => lock(shown, { lovelace: 1_600_000n })),
    lock(total, value ?? { lovelace: total }),
    extra,
    until === null ? [] : validity({ until }),
  ];
};

describe("readApproval of a transaction that hides something", () => {
  const paying = async (change: Payment, others: UTxO[] = [], fee?: bigint) => {
    const current = settingsUtxo(PARAMS);
    const chain = chainOf(current, ...others);
    return read(chain, await build(chain, payment(chain, current, change), fee));
  };

  it("reads the payment that the cases below change", async () => {
    expect(await paying({})).toMatchObject({ kind: "pay", salaries: [{ address: addressOf(EMPLOYEE) }] });
  });

  const second = () => utxo(addressOf(BRUNO_SECOND, BRUNO_STAKE), { lovelace: 700_000_000n });
  const own = () => utxo(addressOf(BRUNO), { lovelace: 700_000_000n });
  const otherPolicy = teamScript(teamOf(1, [ANA, CARLA]));

  it.each<[string, () => Promise<unknown>, RegExp]>([
    [
      "spends another address of the wallet that approves",
      () => {
        const victim = second();
        return paying({ extra: [spend.pubKey({ utxo: victim })] }, [victim]);
      },
      /signature that spends funds/,
    ],
    [
      "spends the address that approves",
      () => {
        const victim = own();
        return paying({ extra: [spend.pubKey({ utxo: victim })] }, [victim]);
      },
      /signature that spends funds/,
    ],
    [
      "withdraws the rewards of the wallet that approves",
      () => paying({ extra: [withdrawal.pubKey({ rewardAddress: serializeRewardAddress(BRUNO_STAKE, false, 0), amount: 7n })] }),
      /signature that spends funds/,
    ],
    [
      "asks for the signature of a stranger",
      () => paying({ extra: [guard.pubKey({ keyHash: STRANGER })] }),
      /signature that spends funds/,
    ],
    ["shows a salary that the contract does not check", () => paying({ total: 1n, value: { lovelace: 1_600_000n }, decoys: [1_000_000_000n] }), /no single salary/],
    ["gives the payslip twice", () => paying({ quantity: 2n, slips: 2 }), /more than one action/],
    ["locks more than the payslip says", () => paying({ total: 1_000_000n, value: { lovelace: 900_000_000n } }), /another amount/],
    ["locks less than the payslip says", () => paying({ total: 9_000_000n, value: { lovelace: 5_000_000n } }), /another amount/],
    [
      "locks another token with the salary",
      () => paying({ value: { lovelace: 5_000_000n, [unitOf(TUSDM)]: 1n } }),
      /not one that this payroll pays/,
    ],
    [
      "locks a salary that a stranger can recover",
      () => paying({ datum: { locker: { kind: "key", hash: STRANGER } } }),
      /not one that this payroll pays/,
    ],
    ["burns funds as its fee", () => paying({}, [], MAX_FEE_LOVELACE + 1n), /network fee is over 5 ADA/],
    ["never expires", () => paying({ until: null }), /no last moment/],
    ["donates to the treasury", () => paying({ extra: [donation({ amount: 1_000_000n })] }), /more than one action/],
    ["carries a message", () => paying({ extra: [message({ text: "agreed" })] }), /more than one action/],
    [
      "registers a credential",
      () => paying({ extra: [certificate.legacyStakeRegistration({ stake: { type: "KEY", value: STRANGER } })] }),
      /more than one action/,
    ],
    [
      "mints under another policy",
      () => paying({ extra: [mint.native({ script: otherPolicy, assets: { "00": 1n } })] }),
      /more than one action/,
    ],
    [
      "lacks the approval of the team",
      () => paying({ approval: approvers.map((hash) => guard.pubKey({ keyHash: hash })) }),
      /more than one action/,
    ],
  ])("refuses a payment that %s", async (_, attempt, message) => {
    await expect(attempt()).rejects.toThrow(message);
  });

  it("refuses a payment that also recovers a salary", async () => {
    const salary = unclaimed();
    const recovery = cancelParts({ vestingUtxo: salary.instance, datum: salary.datum, validFrom: NOW, authorizer: { manual: true } });
    await expect(paying({ until: null, extra: recovery }, [salary.instance])).rejects.toThrow(/no last moment/);
    const limited = recovery.filter((part) => part && !Array.isArray(part) && part.kind !== "validity");
    await expect(paying({ extra: limited }, [salary.instance])).rejects.toThrow(/more than one action/);
  });

  const recovering = async (salaries: ReturnType<typeof unclaimed>[], extra: PartEntry[] = []) => {
    const chain = chainOf(...salaries.map(({ instance }) => instance));
    const parts = salaries.map(({ instance, datum }) =>
      cancelParts({ vestingUtxo: instance, datum, validFrom: NOW, authorizer: { manual: true } }),
    );
    const all = mergeParts([validity({ from: NOW, until: NOW + 600_000 })], ...parts, approvalParts(team, approvers), extra);
    return read(chain, await build(chain, all));
  };

  it("refuses a recovery of two salaries, and one that pays two addresses", async () => {
    expect(await recovering([unclaimed()])).toMatchObject({ kind: "recover" });
    await expect(recovering([unclaimed("ab"), unclaimed("cd")])).rejects.toThrow(/more than one action/);
    await expect(
      recovering([unclaimed()], [output({ address: addressOf(CARLA), value: { lovelace: 2_000_000n } })]),
    ).rejects.toThrow(/more than one address/);
  });

  it("refuses a recovery of a salary that another payroll locked", async () => {
    const { datum } = unclaimed();
    const foreign = { ...datum, beneficiary: { kind: "script", hash: "dd".repeat(28) } } as const;
    const instance = utxo(
      lockAddress(offline, "ab".repeat(28)),
      { lovelace: 5_000_000n },
      serializeData(vestingDatumToData(foreign)),
    );
    await expect(recovering([{ instance, datum: foreign }])).rejects.toThrow(/more than one action/);
  });

  it("refuses a signature of another address that is not of the transaction", async () => {
    const current = settingsUtxo(PARAMS);
    const victim = second();
    const chain = chainOf(current, victim);
    const built = await build(chain, payment(chain, current, { extra: [spend.pubKey({ utxo: victim })] }));
    await built.sign({ signers: [anaSigns, keySigner(privateKey(5))] });
    const vkey = cst.Ed25519PrivateKey.fromNormalHex(cst.Ed25519PrivateNormalKeyHex(privateKey(5))).toPublic().hex();
    const signature = built.partialTx.indexOf(`${vkey}5840`) + vkey.length + 4;
    const forged = built.partialTx.slice(0, signature) + "00".repeat(64) + built.partialTx.slice(signature + 128);
    const parse = async (tx: string) =>
      readApproval(await new TxBuilder({ network: NETWORK, provider: chain.provider }).fromCbor(tx), deployment, BRUNO, NETWORK);
    await expect(parse(built.partialTx)).resolves.toMatchObject({ kind: "pay" });
    await expect(parse(forged)).rejects.toThrow(/holds a signature of key/);
  });
});

type Body = ReadableTx["prototype"]["body"];
type Output = ReadableTx["outputs"][number];

/** `tx` with some of its fields changed, for what the builder does not build. */
const altered = (tx: ReadableTx, body: Partial<Body>, change: Partial<ReadableTx> = {}): ReadableTx => ({
  inputs: tx.inputs,
  outputs: tx.outputs,
  signers: tx.signers,
  missing: tx.missing,
  fee: tx.fee,
  validity: tx.validity,
  ...change,
  prototype: { ...tx.prototype, body: { ...tx.prototype.body, ...body } },
});

describe("readApproval of a transaction with one field changed", async () => {
  const paid = chainOf(settingsUtxo(PARAMS));
  const pay = await received(
    paid,
    (await payrollIn(paid).pay([{ address: addressOf(EMPLOYEE), amount: 5_000_000n }])).built,
  );
  const proposed = chainOf(settingsUtxo(PARAMS));
  const proposal = await received(
    proposed,
    (await payrollIn(proposed).settings.proposeParams({ ...PARAMS, paused: true })).built,
  );
  const fresh = chainOf();
  const launched = await launchPayroll({ ...inputOf(fresh), employer: team, params: PARAMS });
  const launch = await received(fresh, launched.built);
  const ref = settingsRefFor(launched.deployment, 0);
  const slips = payslipPolicy(payslipScript(ref, team));

  const of = (tx: ReadableTx, inDeployment = deployment) => () => readApproval(tx, inDeployment, BRUNO, NETWORK);
  const settingsToken = settings.policyId + settings.tokenName;
  const isSettingsOutput = ({ value }: Output) => value[settingsToken] !== undefined;
  const [settingsInput] = proposal.inputs.filter(isSettingsOutput);
  const outputsWith = (change: (settingsOutput: Output) => Partial<Output>) =>
    proposal.outputs.map((u) => (isSettingsOutput(u) ? ({ ...u, ...change(u) } as Output) : u));
  const account = Object.keys(pay.prototype.body.withdrawals!)[0];
  const [registration] = launch.prototype.body.certs!;
  const registrationOf = (stake_credential: { type: string; value: string }, type: string = registration.type) =>
    ({ type, value: { stake_credential, coin: "2000000" } }) as unknown as typeof registration;
  const slipOutputs = pay.outputs.filter(({ value }) => Object.keys(value).some((unit) => unit.startsWith(policy)));

  it("reads each of them unchanged", () => {
    expect(of(altered(pay, {}))()).toMatchObject({ kind: "pay" });
    expect(of(altered(proposal, {}))()).toMatchObject({ kind: "propose" });
    expect(of(altered(launch, {}), launched.deployment)()).toMatchObject({ kind: "launch" });
  });

  it.each<[string, () => unknown]>([
    ["withdraws from another account", of(altered(pay, { withdrawals: { [serializeRewardAddress(STRANGER, true, 0)]: "0" } }))],
    ["takes rewards of the team", of(altered(pay, { withdrawals: { [account]: "5" } }))],
    ["runs another native script", of(altered(pay, {}, { signers: { ...pay.signers, nativeScripts: [{}, {}] as never } }))],
    ["votes", of(altered(pay, { voting_procedures: [{}] as never }))],
    ["proposes to the chain", of(altered(pay, { voting_proposals: [{}] as never }))],
    ["mints under a policy after its own", of(altered(pay, { mint: { ...pay.prototype.body.mint, zz: { "00": "1" } } }))],
    ["launches with a script's funds", of(altered(launch, {}, { inputs: [...launch.inputs, settingsInput] }), launched.deployment)],
    ["launches and mints a payslip", of(altered(launch, { mint: { ...launch.prototype.body.mint, [slips]: { "00": "1" } } }), launched.deployment)],
    ["registers the payslips and mints none of the Settings", of(altered(launch, { mint: { [slips]: { "00": "1" } } }), launched.deployment)],
    ["registers two credentials", of(altered(launch, { certs: [registration, registration] }), launched.deployment)],
    [
      "registers another script",
      of(altered(launch, { certs: [registrationOf({ type: "SCRIPT", value: "dd".repeat(28) })] }), launched.deployment),
    ],
    [
      "registers a key with the hash of the payslips",
      of(altered(launch, { certs: [registrationOf({ type: "KEY", value: slips })] }), launched.deployment),
    ],
    [
      "delegates the stake of who approves, with the payslips as its representative",
      of(
        altered(launch, {
          certs: [
            {
              type: "STAKE_VOTE_DELEG",
              value: {
                stake_credential: { type: "KEY", value: BRUNO_STAKE },
                pool_keyhash: "ff".repeat(28),
                drep: { type: "SCRIPT", value: slips },
              },
            } as never,
          ],
        }),
        launched.deployment,
      ),
    ],
    [
      "deregisters the payslips",
      of(altered(launch, { certs: [registrationOf({ type: "SCRIPT", value: slips }, "STAKE_DEREGISTRATION")] }), launched.deployment),
    ],
    [
      "launches with a change that waits",
      of(
        altered(launch, {}, {
          outputs: launch.outputs.map((u) =>
            u.value[ref.policyId + ref.tokenName] === undefined
              ? u
              : { ...u, datum: proposal.outputs.find(isSettingsOutput)!.datum },
          ),
        }),
        launched.deployment,
      ),
    ],
    ["moves the Settings to another address", of(altered(proposal, {}, { outputs: outputsWith(() => ({ address: addressOf(ANA) })) }))],
    [
      "leaves the Settings without its token",
      of(altered(proposal, {}, { outputs: outputsWith(({ value }) => ({ value: { lovelace: value.lovelace } })) })),
    ],
    [
      "leaves another token in the Settings",
      of(altered(proposal, {}, { outputs: outputsWith(({ value }) => ({ value: { lovelace: value.lovelace, [unitOf(TUSDM)]: 1n } })) })),
    ],
    [
      "leaves two tokens in the Settings",
      of(altered(proposal, {}, { outputs: outputsWith(({ value }) => ({ value: { ...value, [settingsToken]: 2n } })) })),
    ],
    [
      "spends what is not the Settings",
      of(altered(proposal, {}, { inputs: [{ ...settingsInput, value: { lovelace: settingsInput.value.lovelace } }] })),
    ],
  ])("refuses one that %s", (_, attempt) => {
    expect(attempt).toThrow(/more than one action/);
  });

  it("refuses one that asks a Byron address to sign", () => {
    const signers = { ...pay.signers, byronAddresses: ["Ae2"] };
    expect(of(altered(pay, {}, { signers }))).toThrow(/signature that spends funds/);
  });

  it("refuses one that gives a payslip to two addresses", () => {
    expect(of(altered(pay, {}, { outputs: [...pay.outputs, ...slipOutputs] }))).toThrow(/no single salary/);
  });
});

describe("readApproval for someone else", () => {
  it("refuses a member that the transaction does not ask, and who built it", async () => {
    const chain = chainOf(settingsUtxo(PARAMS));
    const { built } = await payrollIn(chain).pay([{ address: addressOf(EMPLOYEE), amount: 5_000_000n }]);
    await expect(read(chain, built, CARLA)).rejects.toThrow(/does not ask for the signature/);
    await expect(read(chain, built, ANA)).rejects.toThrow(/signature that spends funds/);
  });

  it("refuses the transactions of another payroll, and a payroll that one key runs", async () => {
    const other = { ...deployment, seedUtxo: { txHash: "c1".repeat(32), outputIndex: 0 } };
    const salary = unclaimed();
    const chain = chainOf(settingsUtxo(PARAMS), salary.instance);
    const { built } = await payrollIn(chain).pay([{ address: addressOf(EMPLOYEE), amount: 5_000_000n }]);
    await expect(read(chain, built, BRUNO, other)).rejects.toThrow(/more than one action/);
    await expect(read(chain, await payrollIn(chain).recover(salary), BRUNO, other)).rejects.toThrow(/more than one action/);
    const { built: proposal } = await payrollIn(chain).settings.proposeParams({ ...PARAMS, paused: true });
    await expect(read(chain, proposal, BRUNO, other)).rejects.toThrow(/more than one action/);
    await expect(read(chain, built, BRUNO, { ...deployment, employer: { kind: "key", hash: BRUNO } })).rejects.toThrow(
      /needs no approvals/,
    );
  });
});
