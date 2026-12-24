import { mConStr0, serializeData } from "@meshsdk/core";
import { settingsDatumToData } from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import { TUSDM } from "./pay-asset.js";
import {
  decodeSettings,
  type PayrollParams,
  protocolSettingsData,
  type SettingsDeployment,
  settingsRefFor,
} from "./settings.js";

// Offline: Settings script derivation and datum encoding are pure.
const DEPLOYMENT: SettingsDeployment = {
  seedUtxo: {
    txHash: "0000000000000000000000000000000000000000000000000000000000000000",
    outputIndex: 0,
  },
  authKeyHash: "00000000000000000000000000000000000000000000000000000000",
  applyDelay: 0,
};

const PARAMS: PayrollParams = {
  paused: false,
  maxPerPayslip: 1_000_000_000n,
  minClaimWindow: 120_000,
  payAsset: { policyId: "", assetName: "" },
};
const USD = { policyId: TUSDM.policyId, assetName: TUSDM.assetName };

describe("ProtocolSettings off-chain", () => {
  it("derives the settings NFT and address from a deployment", () => {
    const ref = settingsRefFor(DEPLOYMENT, 0);
    expect(ref.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(ref.tokenName).toBe("73657474696e6773"); // "settings"
    expect(ref.address.startsWith("addr_test")).toBe(true);
  });

  it("binds the instance to its seed UTxO", () => {
    const other = { ...DEPLOYMENT, seedUtxo: { ...DEPLOYMENT.seedUtxo, outputIndex: 1 } };
    expect(settingsRefFor(other, 0).policyId).not.toBe(
      settingsRefFor(DEPLOYMENT, 0).policyId,
    );
  });

  it.each([true, false])("round-trips payroll params with paused = %s [P2]", (paused) => {
    const params = { ...PARAMS, paused };
    const proposed = { ...PARAMS, paused: !paused, minClaimWindow: 600_000, payAsset: USD };
    const cbor = serializeData(
      settingsDatumToData({
        current: protocolSettingsData(params),
        next: protocolSettingsData(proposed),
        nextApply: 1_700_000_000_000,
      }),
      "Mesh",
    );
    expect(decodeSettings(cbor).state).toEqual({
      params,
      pending: { params: proposed, applyAfter: 1_700_000_000_000 },
    });
  });

  it("decodes a datum with no pending proposal", () => {
    const cbor = serializeData(
      settingsDatumToData({
        current: protocolSettingsData(PARAMS),
        next: null,
        nextApply: null,
      }),
      "Mesh",
    );
    expect(decodeSettings(cbor).state).toEqual({ params: PARAMS, pending: null });
  });

  it("encodes the params as the on-chain test reads them [P1]", () => {
    // on-chain/lib/protocol_settings.test.ak checks the same bytes.
    expect(serializeData(protocolSettingsData(PARAMS), "Mesh")).toBe(
      "d8799fd8799fd879801a3b9aca001a0001d4c04040ffff",
    );
    expect(serializeData(protocolSettingsData({ ...PARAMS, payAsset: USD }), "Mesh")).toBe(
      "d8799fd8799fd879801a3b9aca001a0001d4c0581ce675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9490014df10745553444dffff",
    );
  });

  it("rejects a value that is not a ProtocolSettings record", () => {
    const cbor = serializeData(
      settingsDatumToData({ current: mConStr0([5]), next: null, nextApply: null }),
      "Mesh",
    );
    expect(() => decodeSettings(cbor)).toThrow(/not a ProtocolSettings record/);
  });

  it("rejects params that are not wrapped in a ProtocolSettings record", () => {
    const unwrapped = mConStr0([mConStr0([]), 1_000_000_000n, 120_000, "", ""]);
    const cbor = serializeData(
      settingsDatumToData({ current: unwrapped, next: null, nextApply: null }),
      "Mesh",
    );
    expect(() => decodeSettings(cbor)).toThrow(/not a ProtocolSettings record/);
  });

  it("rejects params without a pay asset", () => {
    const withoutAsset = mConStr0([mConStr0([mConStr0([]), 1_000_000_000n, 120_000])]);
    const cbor = serializeData(
      settingsDatumToData({ current: withoutAsset, next: null, nextApply: null }),
      "Mesh",
    );
    expect(() => decodeSettings(cbor)).toThrow(/cannot be opened because its Settings names no pay asset/);
  });
});
