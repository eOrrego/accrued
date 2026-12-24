import {
  type BuiltTx,
  deserializeAddress,
  type MeshWallet,
  mint,
  type NativeScript,
  resolveNativeScriptHash,
  type TxBuilder,
} from "@meshsdk/core";

import type { PayAsset } from "./pay-asset.js";

/**
 * mintDevnetToken builds the mint of `quantity` of a test token named
 * `assetName`, in hex, under a policy that the wallet's key signs. The devnet
 * tests pay salaries with it. The tokens go to the wallet with the change.
 */
export async function mintDevnetToken(
  builder: TxBuilder,
  wallet: MeshWallet,
  quantity: bigint,
  assetName: string,
): Promise<{ built: BuiltTx; asset: PayAsset }> {
  const { pubKeyHash } = deserializeAddress(await wallet.getChangeAddress());
  const script: NativeScript = { type: "sig", keyHash: pubKeyHash };
  const asset = { policyId: resolveNativeScriptHash(script), assetName };
  const built = await builder.build([mint.native({ script, assets: { [assetName]: quantity } })], {
    payer: wallet,
  });
  return { built, asset };
}
