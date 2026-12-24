import {
  type BuiltTx,
  guard,
  MeshWallet,
  output,
  TxBuilder,
  withdrawal,
  YaciProvider,
} from "@meshsdk/core";
import { cancelParts } from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import { readApproval } from "./approval.js";
import { hasBundledBlueprint } from "./contract.js";
import { teamOf, teamScript } from "./employer.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { ADA } from "./pay-asset.js";
import { mergeParts } from "./parts.js";
import { launchPayroll, Payroll, registerTeam } from "./payroll.js";
import { chainTime, paymentKeyHash, type PayrollParams } from "./settings.js";

// A payroll run by a team of three where two approve, on a local devnet. Ana
// builds each transaction, and Bruno reads it from its CBOR, as another
// browser does, before he signs and sends it. The node refuses one member
// alone, and one member with a stranger. It runs only when INDEXER_URL names a
// devnet.

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PARAMS: PayrollParams = {
  paused: false,
  maxPerPayslip: 1_000_000_000n,
  minClaimWindow: 1_000,
  payAsset: { policyId: ADA.policyId, assetName: ADA.assetName },
};

(canRun ? describe : describe.skip)("A payroll run by a team on a Yaci devnet", () => {
  it("launches, pays, recovers and pauses with two of three signatures", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: [],
      },
      provider,
    );
    const builder = new TxBuilder({ network, provider });

    const newWallet = async () => {
      const brewed = MeshWallet.brew();
      const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
      const wallet = new MeshWallet({
        networkId: 0,
        fetcher: provider,
        submitter: provider,
        key: { type: "mnemonic", words },
      });
      await wallet.init();
      const address = await wallet.getChangeAddress();
      return { wallet, address, key: paymentKeyHash(address) };
    };
    const ana = await newWallet();
    const bruno = await newWallet();
    const carla = await newWallet();
    const stranger = await newWallet();
    const employee = await newWallet();

    const send = async (built: BuiltTx) => {
      await built.submit();
      await waitForTx(provider, built.txHash, ana.address);
    };
    for (let i = 0; ; i++) {
      try {
        await provider.addressTopup(ana.address, "5000");
        break;
      } catch (error) {
        if (i >= 5) throw error;
        await wait(3000);
      }
    }
    while ((await provider.fetchAddressUTxOs(ana.address)).length < 1) await wait(1000);
    const funds = [10_000_000n, 500_000_000n, 500_000_000n].map((lovelace) =>
      output({ address: ana.address, value: { lovelace } }),
    );
    await send(await (await builder.build(funds, { payer: ana.wallet })).sign());

    const team = teamOf(2, [ana.key, bruno.key, carla.key]);
    const input = { provider, wallet: ana.wallet, network, approvers: [ana.key, bruno.key], approvalMs: 40_000 };

    // 1. The team registers once, with a transaction that needs no approval,
    // and then launches the payroll.
    await send(await (await registerTeam({ ...input, team })).sign());
    const launch = await launchPayroll({ ...input, employer: team, params: PARAMS, applyDelay: 1_000 });
    const { deployment } = launch;

    /** Ana signs, and Bruno reads the transaction from its CBOR, signs it and sends it. */
    const approve = async (built: BuiltTx) => {
      await built.sign();
      expect(built.missing.map(({ keyHash }) => keyHash)).toEqual([bruno.key]);
      await expect(built.submit()).rejects.toMatchObject({ code: "MISSING_SIGNATURES" });
      const received = await builder.fromCbor(built.partialTx);
      const read = (key: string) => readApproval(received, deployment, key, network);
      const approval = read(bruno.key);
      expect(() => read(carla.key)).toThrow(/does not ask for the signature/);
      expect(() => read(ana.key)).toThrow(/signature that spends funds/);
      await received.sign({ signers: bruno.wallet });
      expect(received.missing).toEqual([]);
      await send(received);
      return approval;
    };
    expect(await approve(launch.built)).toEqual({ kind: "launch", params: PARAMS });
    const payroll = new Payroll({ ...input, deployment });
    expect(await payroll.settings.read()).toEqual({ params: PARAMS, pending: null });

    // 2. A payment that two members approve.
    const startTime = await chainTime(provider);
    const pay = await payroll.pay([{ address: employee.address, amount: 20_000_000n }], {
      startTime,
      periodMs: 5_000,
    });
    expect(await approve(pay.built)).toEqual({
      kind: "pay",
      salaries: [{ address: employee.address, datum: pay.slips[0].datum }],
    });
    const [locked] = await payroll.recoverable(pay.built.txHash);
    expect(locked.datum.locker.kind).toBe("script");

    // 3. The node refuses the withdrawal of the team with one signature of a
    // member, and with the signatures of a member and a stranger.
    const withdrawAs = async (signers: (typeof ana)[]) => {
      const built = await builder.build(
        [
          withdrawal.native({ script: teamScript(team), amount: 0n }),
          ...signers.map(({ key }) => guard.pubKey({ keyHash: key })),
        ],
        { payer: ana.wallet },
      );
      await built.sign({ signers: signers.map(({ wallet }) => wallet) });
      return built.submit();
    };
    await expect(withdrawAs([ana])).rejects.toMatchObject({ code: "REJECTED" });
    await expect(withdrawAs([ana, stranger])).rejects.toMatchObject({ code: "REJECTED" });

    // 4. Two members recover the salary after its claim window. Their
    // signatures without the withdrawal of the team do not.
    await waitUntil(provider, locked.datum.recoveryTime + 1_000);
    const { instance: vestingUtxo, datum } = locked;
    const signaturesOnly = mergeParts(
      cancelParts({ vestingUtxo, datum, validFrom: datum.recoveryTime, authorizer: { manual: true } }),
      [ana, bruno].map(({ key }) => guard.pubKey({ keyHash: key })),
    );
    await expect(builder.build(signaturesOnly, { payer: ana.wallet })).rejects.toThrow(
      /script evaluation failed/,
    );
    expect(await approve(await payroll.recover(locked))).toEqual({
      kind: "recover",
      amount: 20_000_000n,
      asset: datum.vesting[0],
      to: ana.address,
    });
    expect(await payroll.recoverable(pay.built.txHash)).toEqual([]);

    // 5. Two members pause the payroll, and a payment fails.
    const paused = { ...PARAMS, paused: true };
    const pause = await payroll.settings.proposeParams(paused, undefined, 20_000);
    expect(await approve(pause.built)).toEqual({
      kind: "propose",
      params: paused,
      applyAfter: pause.applyAfter,
      before: { params: PARAMS, pending: null },
    });
    await waitUntil(provider, pause.applyAfter);
    expect(await approve(await payroll.settings.apply())).toEqual({
      kind: "apply",
      params: paused,
      before: { params: PARAMS, pending: { params: paused, applyAfter: pause.applyAfter } },
    });
    await expect(
      payroll.pay([{ address: employee.address, amount: 5_000_000n }]),
    ).rejects.toThrow(/mint "payslips": script evaluation failed/);
  }, 600_000);
});
