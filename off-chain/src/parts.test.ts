import { describe, expect, it } from "vitest";
import { guard, mConStr0, output, pubKeyAddress, serializeAddressObj, validity, withdrawal } from "@meshsdk/core";
import { vestingScript } from "@contracts-library/meshjs";

import { mergeParts } from "./parts.js";

const address = serializeAddressObj(pubKeyAddress("d0".repeat(28)), 0);
const zeroWithdrawal = () =>
  withdrawal.plutus({ script: vestingScript(), redeemer: { data: mConStr0([]) }, amount: 0n });

describe("mergeParts", () => {
  it("mergeParts keeps one validity and one withdrawal per reward address", () => {
    const first = [output({ address, value: { lovelace: 2_000_000n } }), [zeroWithdrawal()], validity({ from: 1_000 })];
    const second = [false, output({ address, value: { lovelace: 3_000_000n } }), zeroWithdrawal(), validity({ from: 1_000 })];
    const merged = mergeParts(first, second) as { kind: string }[];
    expect(merged.map((p) => p.kind)).toEqual(["output", "withdrawal", "validity", "output"]);
  });

  it("mergeParts keeps one guard per key", () => {
    const [ana, bruno] = ["a1", "b2"].map((byte) => guard.pubKey({ keyHash: byte.repeat(28) }));
    expect(mergeParts([ana], [bruno, ana])).toEqual([ana, bruno]);
  });
});
