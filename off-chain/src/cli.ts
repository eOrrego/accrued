import type { UTxO } from "@meshsdk/core";
import type { VestingDatum } from "@contracts-library/meshjs";

import { bundledBlueprint, findValidator, hasBundledBlueprint } from "./contract.js";
import {
  createPayrollFromEnv,
  createWalletFromEnv,
  DEPLOYMENT_FILE,
  type ChainEnv,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  topupOnDevnet,
  waitForTx,
  waitUntil,
} from "./node.js";
import { ADA, formatAmount, PREPROD_ASSETS, quantityIn } from "./pay-asset.js";
import { launchPayroll } from "./payroll.js";
import type { Employee } from "./payslip.js";
import { chainTime, DEFAULT_PAYROLL_PARAMS, type PayrollParams } from "./settings.js";
import { accruedAmount } from "./vesting-datum.js";

// Runnable entry point for `just dev` / `npm start` and the payroll commands.
// It submits real transactions when the blueprint is bundled and the required
// environment variables are present, and degrades to guidance otherwise. The
// blueprint is bundled from ../blueprint/plutus.json before this runs (the npm
// "pre" hooks call scripts/bundle-blueprint.mjs).
//
//   npm start                                   # status: blueprint + env + payroll
//   npx tsx src/cli.ts settings-init [delayMs] [ticker]  # launch the payroll (employer)
//   npx tsx src/cli.ts pause | unpause          # propose + apply the pause flag
//   npx tsx src/cli.ts pay <addr>:<amount>,... [periodMs]  # base units of the pay asset
//   npx tsx src/cli.ts list                     # the payslips this wallet holds
//   npx tsx src/cli.ts claim [unit]             # claim what they have accrued
//   npx tsx src/cli.ts recover <payTxHash>      # recover what was not claimed

/** The payroll parameters as one line of CLI output. */
const describeParams = (params: PayrollParams): string =>
  `paused = ${params.paused}, max per payslip = ${formatAmount(params.maxPerPayslip, params.payAsset)}, ` +
  `min claim window = ${params.minClaimWindow} ms`;

const iso = (ms: number) => new Date(ms).toISOString();

/** What an instance still holds of the asset it pays, with its ticker. */
const heldBy = (instance: UTxO, datum: VestingDatum) => quantityIn(instance.output.amount, datum.vesting[0]);
const heldIn = (instance: UTxO, datum: VestingDatum) => formatAmount(heldBy(instance, datum), datum.vesting[0]);

async function printStatus(): Promise<void> {
  if (bundledBlueprint === null) {
    console.log("No blueprint bundled.");
    console.log("Build the on-chain component first:  just -f ../on-chain/Justfile build");
    return;
  }
  const payslip = findValidator(bundledBlueprint, "payslip.mint");
  console.log("Bundled on-chain blueprint:");
  console.log(`  payslip (mint, withdraw, publish): ${payslip.length} hex chars`);
  console.log("");

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }
  const deployment = loadDeployment();
  if (deployment === null) {
    console.log("Environment ready. No payroll yet; launch one with:");
    console.log("  npx tsx src/cli.ts settings-init");
    return;
  }
  const { payroll } = await createPayrollFromEnv({ env: env.env, deployment });
  try {
    const state = await payroll.settings.read();
    console.log(`Payroll: ${describeParams(state.params)}`);
    console.log(`  payslip policy: ${payroll.policy}`);
    if (state.pending) {
      console.log(
        `  pending: ${describeParams(state.pending.params)} (apply after ${iso(state.pending.applyAfter)})`,
      );
    }
  } catch (err) {
    console.log(err instanceof Error ? err.message : String(err));
  }
}

function requireEnv(): ChainEnv {
  if (!hasBundledBlueprint()) {
    throw new Error("No blueprint bundled. Build on-chain first: just -f ../on-chain/Justfile build");
  }
  const env = loadEnv();
  if (!env.ok) {
    throw new Error(`Missing required configuration: ${env.missing.join(", ")}. See .env.example.`);
  }
  return env.env;
}

async function connect() {
  const env = requireEnv();
  const deployment = loadDeployment();
  if (deployment === null) {
    throw new Error(
      `No payroll (${DEPLOYMENT_FILE} missing). Launch one first: npx tsx src/cli.ts settings-init`,
    );
  }
  const connected = await createPayrollFromEnv({ env, deployment });
  return { ...connected, address: await connected.wallet.getChangeAddress() };
}

async function settingsInit(applyDelay: number, ticker: string): Promise<void> {
  const asset = PREPROD_ASSETS.find((a) => a.ticker === ticker);
  if (asset === undefined) {
    const known = PREPROD_ASSETS.map((a) => a.ticker).join(", ");
    throw new Error(`the payroll cannot pay in "${ticker}" because it is not one of ${known}`);
  }
  const payAsset = { policyId: asset.policyId, assetName: asset.assetName };
  const params = { ...DEFAULT_PAYROLL_PARAMS, payAsset };
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);
  // On a local devnet, top the wallet up from the faucet so a fresh wallet has
  // funds + collateral. Amount is in ADA. No-op (and not needed) elsewhere.
  const address = await wallet.getChangeAddress();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);
  }
  const { built, deployment } = await launchPayroll({
    provider,
    wallet,
    network: await resolveNetwork(env, provider),
    applyDelay,
    params,
  });
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, address);
  saveDeployment(deployment);
  console.log(`Payroll launched with ${describeParams(params)}.`);
  console.log(`  tx: ${built.txHash}`);
  console.log(`  saved to ${DEPLOYMENT_FILE}; this wallet is the employer.`);
}

async function setPaused(paused: boolean): Promise<void> {
  const { payroll, provider, address } = await connect();
  const { settings } = payroll;
  // The settings validator rejects a proposal that doesn't change the value.
  const state = await settings.read();
  if (state.params.paused === paused) {
    console.log(`Already paused = ${paused}; nothing to do.`);
    if (state.pending !== null) {
      console.log("A change is proposed, and it takes no effect until it is applied.");
    }
    return;
  }
  let applyAfter: number;
  if (state.pending?.params.paused === paused) {
    applyAfter = state.pending.applyAfter;
    console.log(`paused = ${paused} is already proposed; applying it.`);
  } else {
    const proposal = await settings.proposeParams({ ...state.params, paused });
    await proposal.built.sign();
    await proposal.built.submit();
    console.log(`Proposed paused = ${paused}.`);
    console.log(`  tx: ${proposal.built.txHash}`);
    await waitForTx(provider, proposal.built.txHash, address);
    applyAfter = proposal.applyAfter;
  }
  console.log(`Waiting until ${iso(applyAfter)} to apply it…`);
  await waitUntil(provider, applyAfter);
  const apply = await settings.apply();
  await apply.sign();
  await apply.submit();
  await waitForTx(provider, apply.txHash, address);
  console.log(`Applied: paused = ${paused}.`);
  console.log(`  tx: ${apply.txHash}`);
}

/** parseEmployees reads `<address>:<amount>,...` into employees. */
export function parseEmployees(list: string): Employee[] {
  return list
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "")
    .map((entry) => {
      const at = entry.lastIndexOf(":");
      const amount = at > 0 ? entry.slice(at + 1) : "";
      if (!/^[0-9]+$/.test(amount)) {
        throw new Error(`the employee "${entry}" must be written as <address>:<amount>`);
      }
      return { address: entry.slice(0, at), amount: BigInt(amount) };
    });
}

async function pay(list: string, periodMs?: number): Promise<void> {
  const { payroll, provider, address } = await connect();
  const { built, slips } = await payroll.pay(parseEmployees(list), { periodMs });
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, address);
  console.log(`Period paid to ${slips.length} employee(s).`);
  console.log(`  tx: ${built.txHash}`);
  for (const slip of slips) {
    console.log(`  payslip ${slip.unit}`);
    console.log(`    lock ${slip.address}`);
  }
  const [first] = slips;
  if (first) {
    console.log(`  accrues from ${iso(first.datum.startTime)} to ${iso(first.datum.endTime)}`);
    console.log(`  recoverable from ${iso(first.datum.recoveryTime)} with:`);
    console.log(`    npx tsx src/cli.ts recover ${built.txHash}`);
  }
}

async function list(): Promise<void> {
  const { payroll } = await connect();
  const found = await payroll.payslips();
  if (found.length === 0) {
    console.log("This wallet holds no payslips of this payroll.");
    return;
  }
  for (const { unit, instance, datum } of found) {
    const [asset] = datum.vesting;
    console.log(`payslip ${unit}`);
    console.log(`  locked ${heldIn(instance, datum)} of ${formatAmount(asset.total, asset)}`);
    console.log(`  accrues from ${iso(datum.startTime)} to ${iso(datum.endTime)}`);
  }
}

async function claim(unit?: string): Promise<void> {
  const { payroll, provider, address } = await connect();
  const found = (await payroll.payslips()).filter((p) => unit === undefined || p.unit === unit);
  if (found.length === 0) {
    throw new Error(
      unit === undefined
        ? "nothing can be claimed because this wallet holds no payslips of this payroll"
        : `payslip ${unit} cannot be claimed because this wallet does not hold it`,
    );
  }
  for (const { instance } of found) {
    // Each claim moves every payslip of the wallet UTxO it spends.
    const { txHash, outputIndex } = instance.input;
    const payslip = (await payroll.payslips()).find(
      (p) => p.instance.input.txHash === txHash && p.instance.input.outputIndex === outputIndex,
    );
    if (payslip === undefined) continue;
    const now = await chainTime(provider);
    if (now < payslip.datum.startTime) {
      console.log(
        `payslip ${payslip.unit} cannot be claimed yet because its period starts at ${iso(payslip.datum.startTime)}`,
      );
      continue;
    }
    if (accruedAmount(payslip.datum, heldBy(payslip.instance, payslip.datum), now) === 0n) {
      console.log(`payslip ${payslip.unit} cannot be claimed yet because nothing more has accrued`);
      continue;
    }
    const built = await payroll.claim(payslip);
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, address);
    console.log(`Claimed payslip ${payslip.unit}.`);
    console.log(`  tx: ${built.txHash}`);
  }
}

async function recover(payTxHash: string): Promise<void> {
  const { payroll, provider, address } = await connect();
  const found = await payroll.recoverable(payTxHash);
  if (found.length === 0) {
    console.log(`Nothing left to recover from payment ${payTxHash}.`);
    return;
  }
  for (const item of found) {
    const built = await payroll.recover(item);
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, address);
    console.log(`Recovered ${heldIn(item.instance, item.datum)}.`);
    console.log(`  tx: ${built.txHash}`);
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case undefined:
    case "status":
      await printStatus();
      break;
    case "settings-init": {
      const delay = Number(args[0] ?? "0");
      if (!Number.isSafeInteger(delay) || delay < 0) {
        throw new Error("usage: settings-init [applyDelayMs] [ticker]");
      }
      await settingsInit(delay, args[1] ?? ADA.ticker);
      break;
    }
    case "pause":
      await setPaused(true);
      break;
    case "unpause":
      await setPaused(false);
      break;
    case "pay": {
      const periodMs = args[1] === undefined ? undefined : Number(args[1]);
      if (args[0] === undefined || (periodMs !== undefined && !(periodMs > 0))) {
        throw new Error("usage: pay <address>:<amount>,... [periodMs]");
      }
      await pay(args[0], periodMs);
      break;
    }
    case "list":
      await list();
      break;
    case "claim":
      await claim(args[0]);
      break;
    case "recover":
      if (args[0] === undefined) throw new Error("usage: recover <payTxHash>");
      await recover(args[0]);
      break;
    default:
      throw new Error(
        `Unknown command "${command}". ` +
          "Use: status | settings-init | pause | unpause | pay | list | claim | recover",
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
