import { readFileSync } from "node:fs";
import { TxBuilder } from "@meshsdk/core";
import { describe, expect, it } from "vitest";
import { listingAddress, listingScript } from "./listing.js";
import { payslipPolicy, payslipScript } from "./payslip.js";
import { type SettingsDeployment, settingsRefFor } from "./settings.js";
import { vestingHash } from "./vesting-datum.js";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const deployment = JSON.parse(read("../settings.json")) as SettingsDeployment;
const builder = new TxBuilder({ network: "preprod" });

// The values come from the contracts of the blueprint and the demo's
// deployment, so a contract that changes without a new deployment fails here.
describe("the deployment on preprod", () => {
  const settings = settingsRefFor(deployment, 0);
  const payslip = payslipScript(settings, deployment.authKeyHash);
  const listing = listingScript(payslipPolicy(payslip));
  const values: [string, string][] = [
    ["Settings policy", settings.policyId],
    ["Settings address", settings.address],
    ["payslip policy", payslipPolicy(payslip)],
    ["payslip reward address", builder.rewardAddress(payslip)],
    ["vesting script hash", vestingHash()],
    ["listing script hash", payslipPolicy(listing)],
    ["listing address", listingAddress(builder, listing)],
  ];

  it.each(values)("is the one the README names: %s", (_, value) => {
    expect(read("../../README.md")).toContain(value);
  });
});
