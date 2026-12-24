import { describe, expect, it } from "vitest";
import {
  mConStr0,
  scriptAddress,
  serializeAddressObj,
  serializeData,
  TxBuilder,
  type UTxO,
} from "@meshsdk/core";
import {
  settingsDatumToData,
  type VestingDatum,
  vestingDatumToData,
} from "@contracts-library/meshjs";

import { TUSDM, unitOf } from "./pay-asset.js";
import { lockAddress } from "./payslip.js";
import { protocolSettingsData, DEFAULT_PAYROLL_PARAMS } from "./settings.js";
import { decodeVestingDatum, isPayableInstance, vestingHash } from "./vesting-datum.js";

const EMPLOYER = { kind: "key", hash: "e0".repeat(28) } as const;
const POLICY = "b0".repeat(28);
const NAME = "a1".repeat(28);
const builder = new TxBuilder({ network: "preprod" });

const genuine: VestingDatum = {
  beneficiary: { kind: "script", hash: POLICY },
  locker: EMPLOYER,
  vesting: [{ policyId: "", assetName: "", total: 5_000_000n }],
  startTime: 1_700_000_000_000,
  endTime: 1_700_000_120_000,
  recoveryTime: 1_700_000_240_000,
};

const instance = (datum: VestingDatum, extra: UTxO["output"]["amount"] = []): UTxO => ({
  input: { txHash: "f0".repeat(32), outputIndex: 1 },
  output: {
    address: lockAddress(builder, NAME),
    amount: [{ unit: "lovelace", quantity: "5000000" }, ...extra],
    plutusData: serializeData(vestingDatumToData(datum)),
  },
});

describe("vesting datum", () => {
  it("vesting hash matches the analysed script", () => {
    expect(vestingHash()).toBe("22de5b9b3db7c2e9f7cef943d5c8a6e667193114328c9676276a8bb1");
  });

  it("decodeVestingDatum round-trips", () => {
    const datum: VestingDatum = {
      beneficiary: { kind: "key", hash: "d0".repeat(28) },
      locker: { kind: "script", hash: "c1".repeat(28) },
      vesting: [{ policyId: "", assetName: "", total: 2n ** 60n + 1n }],
      startTime: 1_700_000_000_000,
      endTime: 1_700_000_120_000,
      recoveryTime: 1_700_000_240_000,
    };
    expect(decodeVestingDatum(serializeData(vestingDatumToData(datum)))).toEqual(datum);
  });

  it("decodeVestingDatum rejects a Settings datum", () => {
    const settings = settingsDatumToData({
      current: protocolSettingsData(DEFAULT_PAYROLL_PARAMS),
      next: null,
      nextApply: null,
    });
    expect(() => decodeVestingDatum(serializeData(settings))).toThrow(
      "the datum is not a vesting datum",
    );
    expect(() => decodeVestingDatum(serializeData(mConStr0([])))).toThrow(
      "the datum is not a vesting datum",
    );
    const key = mConStr0(["d0".repeat(28)]);
    expect(() => decodeVestingDatum(serializeData(mConStr0([key, key, 5, 1, 2, 3])))).toThrow(
      "the datum is not a vesting datum",
    );
  });

  it("isPayableInstance accepts the instance a period payment creates", () => {
    expect(isPayableInstance(instance(genuine), genuine, POLICY, EMPLOYER)).toBe(true);
  });

  it("isPayableInstance rejects a foreign beneficiary, a foreign locker, a bundle, a token besides the salary and an empty schedule", () => {
    const cases: VestingDatum[] = [
      { ...genuine, beneficiary: { kind: "script", hash: "b1".repeat(28) } },
      { ...genuine, beneficiary: { kind: "key", hash: POLICY } },
      { ...genuine, locker: { kind: "key", hash: "e1".repeat(28) } },
      { ...genuine, vesting: [...genuine.vesting, { policyId: POLICY, assetName: NAME, total: 1n }] },
      { ...genuine, vesting: [{ policyId: "", assetName: "", total: 0n }] },
      { ...genuine, vesting: [] },
      { ...genuine, endTime: genuine.startTime },
      { ...genuine, recoveryTime: genuine.endTime },
    ];
    for (const datum of cases) {
      expect(isPayableInstance(instance(datum), datum, POLICY, EMPLOYER)).toBe(false);
    }
    const withToken = instance(genuine, [{ unit: POLICY + NAME, quantity: "1" }]);
    expect(isPayableInstance(withToken, genuine, POLICY, EMPLOYER)).toBe(false);
  });

  it("isPayableInstance accepts a salary in a token and rejects another token beside it", () => {
    const { policyId, assetName } = TUSDM;
    const datum = { ...genuine, vesting: [{ policyId, assetName, total: 9_000_000n }] };
    const salary = { unit: unitOf(TUSDM), quantity: "9000000" };
    const other = { unit: POLICY + NAME, quantity: "1" };
    expect(isPayableInstance(instance(datum, [salary]), datum, POLICY, EMPLOYER)).toBe(true);
    expect(isPayableInstance(instance(datum, [salary, other]), datum, POLICY, EMPLOYER)).toBe(false);
  });

  it("isPayableInstance accepts an instance that a partial claim left below its total", () => {
    const claimed = { ...genuine, vesting: [{ policyId: "", assetName: "", total: 6_000_000n }] };
    expect(isPayableInstance(instance(claimed), claimed, POLICY, EMPLOYER)).toBe(true);
  });

  it("isPayableInstance rejects an instance outside the vesting script", () => {
    const elsewhere = instance(genuine);
    elsewhere.output.address = serializeAddressObj(scriptAddress("99".repeat(28), NAME, true), 0);
    expect(isPayableInstance(elsewhere, genuine, POLICY, EMPLOYER)).toBe(false);
  });
});
