import { existsSync } from "node:fs";
import { config as loadDotenv } from "dotenv";
import {
  type BuiltTx,
  deserializeAddress,
  MeshWallet,
  mOutputReference,
  output,
  serializeData,
  TxBuilder,
  type UTxO,
  YaciProvider,
} from "@meshsdk/core";
import {
  claimParts,
  deregisterWithdrawalScript,
  vestingDatumToData,
} from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./contract.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { launchPayroll, Payroll } from "./payroll.js";
import {
  buyParts,
  feeOf,
  findInstance,
  listingScript,
  listings,
  listParts,
  withdrawListingParts,
} from "./listing.js";
import { payslipPolicy } from "./payslip.js";
import type { ListingProtocol } from "./protocol.js";
import { chainTime, type PayrollParams } from "./settings.js";
import { readVestingDatum } from "./vesting-datum.js";

// End-to-end run of a payroll against a local Yaci devnet: launch it, pay a
// period to two employees, claim with and without the payslip, pause it, sell
// a payslip to an investor through the market, recover what is left, and try
// to deregister the payslip credential. It runs only when a devnet is up
// (INDEXER_URL) and the blueprint is bundled, like the template's integration
// test.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}
const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry `fn` a few times: the devnet faucet can answer 500 right after the devnet starts. */
async function retry<T>(fn: () => Promise<T>, tries = 5, ms = 3000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i >= tries) throw error;
      await wait(ms);
    }
  }
}

async function poll<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 60): Promise<T> {
  for (let i = 0; i < tries; i++) {
    const last = await fn();
    if (ok(last)) return last;
    await wait(1000);
  }
  throw new Error("timed out waiting for the devnet to reach the expected state");
}

const PARAMS: PayrollParams = { paused: false, maxPerPayslip: 1_000_000_000n, minClaimWindow: 5_000 };
const PERIOD_MS = 120_000;

(canRun ? describe : describe.skip)("Payroll on a Yaci devnet", () => {
  it("pays a period, claims with the payslip, pauses, sells a payslip and recovers", async () => {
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
      // Yaci's topup amount is in ADA. The small UTxO serves as collateral.
      await retry(() => provider.addressTopup(address, "10"));
      await retry(() => provider.addressTopup(address, "1000"));
      await poll(() => provider.fetchAddressUTxOs(address), (u) => u.length >= 2);
      return { wallet, address };
    };
    const employer = await newWallet();
    const employee1 = await newWallet();
    const employee2 = await newWallet();
    const investor = await newWallet();
    const third = await newWallet();

    const submit = async (built: BuiltTx, address?: string) => {
      await built.sign();
      await built.submit();
      await waitForTx(provider, built.txHash, address);
      return built.txHash;
    };
    const lovelaceAt = async (address: string) =>
      (await provider.fetchAddressUTxOs(address))
        .flatMap((u) => u.output.amount)
        .filter((a) => a.unit === "lovelace")
        .reduce((sum, a) => sum + BigInt(a.quantity), 0n);

    // 1. Launch the payroll: Settings plus the payslip stake registration [R1].
    const launch = await launchPayroll({
      provider,
      wallet: employer.wallet,
      network,
      params: PARAMS,
      applyDelay: 5_000,
    });
    await submit(launch.built, employer.address);
    const payroll = (wallet: MeshWallet) =>
      new Payroll({ provider, wallet, network, deployment: launch.deployment });
    const asEmployer = payroll(employer.wallet);
    expect(await asEmployer.settings.read()).toEqual({ params: PARAMS, pending: null });
    const policy = payslipPolicy(asEmployer.payslip);

    // 2. Pay a period to the two employees [P1-P10].
    const startTime = await chainTime(provider);
    const pay = await asEmployer.pay(
      [
        { address: employee1.address, lovelace: 5_000_000n },
        { address: employee2.address, lovelace: 10_000_000n },
      ],
      { startTime, periodMs: PERIOD_MS },
    );
    await submit(pay.built, employer.address);
    const [slip1, slip2] = pay.slips;
    expect(await lovelaceAt(slip1.address)).toBe(5_000_000n);
    expect(await lovelaceAt(slip2.address)).toBe(10_000_000n);
    const [found1] = await poll(
      () => payroll(employee1.wallet).payslips(),
      (found) => found.length === 1,
    );
    expect(found1.unit).toBe(slip1.unit);
    expect((await payroll(employee2.wallet).payslips()).map((p) => p.unit)).toEqual([slip2.unit]);

    // 3. A third party sends a UTxO without a vesting datum and a forged
    // instance to the first lock address: payslips keeps only the genuine one.
    const forged = vestingDatumToData({
      ...slip1.datum,
      beneficiary: { kind: "key", hash: deserializeAddress(third.address).pubKeyHash },
    });
    await submit(
      await builder.build(
        [
          output({ address: slip1.address, value: { lovelace: 2_000_000n }, datum: { type: "inline", data: serializeData(42) } }),
          output({ address: slip1.address, value: { lovelace: 5_000_000n }, datum: { type: "inline", data: forged } }),
        ],
        { payer: third.wallet },
      ),
      third.address,
    );
    expect(await lovelaceAt(slip1.address)).toBe(12_000_000n);
    const afterJunk = await payroll(employee1.wallet).payslips();
    expect(afterJunk.map((p) => p.instance.input)).toEqual([found1.instance.input]);

    // 4. Claiming without the payslip fails in the payslip withdrawal [W2].
    const validFrom = () => chainTime(provider);
    await expect(
      builder.build(
        claimParts({
          vestingUtxo: found1.instance,
          datum: found1.datum,
          validFrom: await validFrom(),
          authorizer: { scriptCbor: asEmployer.payslip.code },
        }),
        { payer: investor.wallet },
      ),
    ).rejects.toThrow(/withdrawal: script evaluation failed: Reward\[0\] failed/);

    // 5. A partial claim by employee 1: the rest stays at the same address,
    // and the employee keeps the payslip.
    await waitUntil(provider, startTime + 10_000);
    const claim1 = await payroll(employee1.wallet).claim(found1);
    await submit(claim1, employee1.address);
    const rest1 = await poll(
      () => provider.fetchAddressUTxOs(slip1.address),
      (u) => u.some((x) => x.input.txHash === claim1.txHash),
    );
    const remainder = rest1.find((u) => u.input.txHash === claim1.txHash)!;
    const left = BigInt(remainder.output.amount.find((a) => a.unit === "lovelace")!.quantity);
    expect(left).toBeGreaterThan(0n);
    expect(left).toBeLessThan(5_000_000n);
    const employee1Units = (await provider.fetchAddressUTxOs(employee1.address)).flatMap((u) =>
      u.output.amount.map((a) => a.unit),
    );
    expect(employee1Units).toContain(slip1.unit);

    // 6. Pause the payroll: a new payment fails in the mint [P2], and claims
    // keep working.
    const proposal = await asEmployer.settings.proposeParams({ ...PARAMS, paused: true }, undefined, 30_000);
    await submit(proposal.built, employer.address);
    await waitUntil(provider, proposal.applyAfter);
    await submit(await asEmployer.settings.apply(), employer.address);
    expect((await asEmployer.settings.read()).params.paused).toBe(true);
    await expect(
      asEmployer.pay([{ address: employee1.address, lovelace: 5_000_000n }], {
        startTime: await chainTime(provider),
        periodMs: PERIOD_MS,
      }),
    ).rejects.toThrow(/mint "payslips": script evaluation failed: Mint\[0\] failed/);
    const [again1] = await payroll(employee1.wallet).payslips();
    expect(again1.instance.input.txHash).toBe(claim1.txHash);
    await submit(await payroll(employee1.wallet).claim(again1), employee1.address);

    // 7. Employee 2 lists the payslip, withdraws the listing [L1] and lists it
    // again. Before the end of the period, the investor buys it: employee 2
    // gets the price minus the fee and the treasury gets the fee, both tagged
    // with the listing [M1-M5]. A payment tagged with another listing [M1] and
    // a buy that reads the third party's forged instance [M4] fail first.
    // The investor then claims it all after the end of the period.
    const market: ListingProtocol = {
      feeBps: 100,
      buyerWindowMs: PARAMS.minClaimWindow,
      treasury: third.address,
    };
    const listing = listingScript(policy, market);
    const price = 4_000_000n;
    const openListings = () =>
      listings(builder, listing, policy, (address) => provider.fetchAddressUTxOs(address));
    const list = async () => {
      const parts = listParts({
        txBuilder: builder,
        script: listing,
        unit: slip2.unit,
        payslipPolicy: policy,
        seller: employee2.address,
        price,
        deadline: slip2.datum.endTime,
      });
      await submit(await builder.build(parts, { payer: employee2.wallet }), employee2.address);
      const [listed] = await poll(openListings, (found) => found.length === 1);
      return listed;
    };
    const withdrawn = await list();
    expect(withdrawn.listing).toEqual({
      seller: employee2.address,
      payslipName: slip2.unit.slice(policy.length),
      price,
      deadline: slip2.datum.endTime,
    });
    await submit(
      await builder.build(withdrawListingParts({ script: listing, open: withdrawn }), {
        payer: employee2.wallet,
      }),
      employee2.address,
    );
    await poll(openListings, (found) => found.length === 0);
    const open = await list();
    const instance = await findInstance(builder, policy, open, (address) =>
      provider.fetchAddressUTxOs(address),
    );
    expect(instance?.utxo.output.address).toBe(slip2.address);
    const now = await chainTime(provider);
    const buy = (listed = instance!) =>
      buyParts({ script: listing, open, instance: listed, now, protocol: market });
    const otherTag = { type: "inline" as const, data: mOutputReference(withdrawn.utxo.input.txHash, 0) };
    const mistagged = buy().map((part) =>
      part && !Array.isArray(part) && (part as { label?: string }).label === "seller"
        ? output({ address: employee2.address, value: { lovelace: 10_000_000n }, datum: otherTag, label: "seller" })
        : part,
    );
    await expect(builder.build(mistagged, { payer: investor.wallet })).rejects.toThrow(
      /spend "listing": script evaluation failed: Spend\[\d+\] failed/,
    );
    const forgedUtxo = (await provider.fetchAddressUTxOs(slip1.address)).find(
      (u) => readVestingDatum(u)?.beneficiary.kind === "key",
    )!;
    await expect(
      builder.build(buy({ utxo: forgedUtxo, datum: readVestingDatum(forgedUtxo)! }), {
        payer: investor.wallet,
      }),
    ).rejects.toThrow(/spend "listing": script evaluation failed: Spend\[\d+\] failed/);
    const sale = await submit(await builder.build(buy(), { payer: investor.wallet }), investor.address);
    const tag = serializeData(mOutputReference(open.utxo.input.txHash, open.utxo.input.outputIndex));
    const taggedAt = async (address: string) =>
      (await provider.fetchAddressUTxOs(address)).filter(
        (u) => u.input.txHash === sale && u.output.plutusData === tag,
      );
    const lovelaceOf = (u: UTxO) =>
      BigInt(u.output.amount.find((a) => a.unit === "lovelace")!.quantity);
    const [paid] = await taggedAt(employee2.address);
    expect(lovelaceOf(paid)).toBeGreaterThanOrEqual(price - feeOf(price, market.feeBps));
    const [fee] = await taggedAt(third.address);
    expect(lovelaceOf(fee)).toBeGreaterThanOrEqual(feeOf(price, market.feeBps));
    expect(await openListings()).toEqual([]);
    await waitUntil(provider, slip2.datum.endTime + 1_000);
    const [bought] = await payroll(investor.wallet).payslips();
    expect(bought.unit).toBe(slip2.unit);
    const before = await lovelaceAt(investor.address);
    await submit(await payroll(investor.wallet).claim(bought), investor.address);
    expect(await lovelaceAt(slip2.address)).toBe(0n);
    expect(await lovelaceAt(investor.address)).toBeGreaterThan(before + 9_000_000n);

    // 8. After the recovery time, the employer recovers what is left of the
    // first instance.
    await waitUntil(provider, slip1.datum.recoveryTime + 1_000);
    const recoverable = await asEmployer.recoverable(pay.built.txHash);
    expect(recoverable.map((r) => r.instance.output.address)).toEqual([slip1.address]);
    await submit(await asEmployer.recover(recoverable[0]), employer.address);
    expect(await lovelaceAt(slip1.address)).toBe(7_000_000n);

    // 9. Deregistering the payslip credential fails in its certificate [R2].
    await expect(
      builder.build([deregisterWithdrawalScript(asEmployer.payslip)], { payer: employer.wallet }),
    ).rejects.toThrow(/certificate: script evaluation failed: Cert\[0\] failed/);
    expect(policy).toMatch(/^[0-9a-f]{56}$/);
  }, 900_000);
});
