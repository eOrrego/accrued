import { existsSync } from "node:fs";
import { config as loadDotenv } from "dotenv";
import { type BuiltTx, MeshWallet, TxBuilder, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./contract.js";
import { mintDevnetToken } from "./devnet-token.js";
import { resolveNetwork, waitForTx } from "./node.js";
import { launchPayroll, MAX_EMPLOYEES_PER_PAYMENT, Payroll } from "./payroll.js";
import { ADA, type PayAsset, TUSDM } from "./pay-asset.js";

// Measures, against a local Yaci devnet, how many employees one payment of a
// period can pay: it pays 1, 2, 4, up to 64 employees, then narrows down
// between the last count that went through and the first that did not. It
// measures salaries in ADA and in a token, at the same time. It runs only when a devnet is up (INDEXER_URL) and the blueprint is bundled,
// like the payroll's end-to-end test.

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

const LIMITS = { paused: false, maxPerPayslip: 1_000_000_000n, minClaimWindow: 5_000 };
const SALARY = 3_000_000n;
const COUNTS = [1, 2, 4, 8, 16, 32, 64];

type Attempt = { employees: number; fee?: bigint; bytes?: number; mem?: bigint; steps?: bigint; error?: string };

(canRun ? describe : describe.skip)("Payment limits on a Yaci devnet", () => {
  it.concurrent.each(["ADA", "a token"])("pays at least MAX_EMPLOYEES_PER_PAYMENT employees in %s in one transaction", async (paidIn) => {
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
    for (let i = 0; i < 3; i++) await retry(() => provider.addressTopup(address, "1000"));
    for (let i = 0; i < 60 && (await provider.fetchAddressUTxOs(address)).length < 4; i++) await wait(1000);

    const submit = async (built: BuiltTx) => {
      await built.sign();
      await built.submit();
      await waitForTx(provider, built.txHash, address);
    };
    let payAsset: PayAsset = { policyId: ADA.policyId, assetName: ADA.assetName };
    if (paidIn !== "ADA") {
      const builder = new TxBuilder({ network, provider });
      const minted = await mintDevnetToken(builder, wallet, 10_000_000_000n, TUSDM.assetName);
      await submit(minted.built);
      payAsset = minted.asset;
    }
    const params = { ...LIMITS, payAsset };
    const launch = await launchPayroll({ provider, wallet, network, params, applyDelay: 5_000 });
    await submit(launch.built);
    const payroll = new Payroll({ provider, wallet, network, deployment: launch.deployment });

    const attempts: Attempt[] = [];
    const pay = async (employees: number): Promise<boolean> => {
      try {
        const { built } = await payroll.pay(Array.from({ length: employees }, () => ({ address, amount: SALARY })));
        await submit(built);
        attempts.push({
          employees,
          fee: built.fee,
          bytes: built.tx.length / 2,
          mem: built.exUnits.mem,
          steps: built.exUnits.steps,
        });
        return true;
      } catch (error) {
        attempts.push({ employees, error: String(error).slice(0, 300) });
        return false;
      }
    };

    let max = 0;
    let fail: number | null = null;
    for (const employees of COUNTS) {
      if (!(await pay(employees))) {
        fail = employees;
        break;
      }
      max = employees;
    }
    while (fail !== null && fail - max > 1) {
      const mid = Math.floor((max + fail) / 2);
      if (await pay(mid)) max = mid;
      else fail = mid;
    }

    console.log(
      `payment limits in ${paidIn}: max ${max}${fail === null ? "+" : ""} employees\n` +
        attempts
          .map((a) =>
            a.error === undefined
              ? `  ${a.employees}: fee ${a.fee} lovelace, ${a.bytes} bytes, mem ${a.mem}, steps ${a.steps}`
              : `  ${a.employees}: failed, ${a.error}`,
          )
          .join("\n"),
    );
    expect(max).toBeGreaterThanOrEqual(MAX_EMPLOYEES_PER_PAYMENT);
  }, 900_000);
});
