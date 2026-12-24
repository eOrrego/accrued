// The assets a payroll can pay salaries in. A payroll names one asset in its
// Settings, by policy and name. The tickers here only label the assets this
// module knows: a token with the same ticker under another policy is another
// asset, and it is shown as unknown.

/** An asset by policy id and hex name, both empty for ADA. */
export type PayAsset = { policyId: string; assetName: string };

/** An asset with the ticker and the decimals that its amounts are shown with. */
export type KnownAsset = PayAsset & { ticker: string; decimals: number };

/** ADA, whose amounts are in lovelace. */
export const ADA: KnownAsset = { policyId: "", assetName: "", ticker: "ADA", decimals: 6 };

/** The test version of USDM on preprod, which https://tusdm.moneta.global hands out. */
export const TUSDM: KnownAsset = {
  policyId: "e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9",
  assetName: "0014df10745553444d",
  ticker: "tUSDM",
  decimals: 6,
};

/** The test version of USDCx on preprod, which Circle's xReserve mints. */
export const USDCX: KnownAsset = {
  policyId: "31dde3db98ad05feb688d4dbb146b3b6054e1246cbcef98c79b0bf66",
  assetName: "5553444378",
  ticker: "USDCx",
  decimals: 6,
};

/** The assets a payroll on preprod can be created with. */
export const PREPROD_ASSETS: KnownAsset[] = [ADA, TUSDM, USDCX];

/** isAda reports whether `asset` is ADA. */
export function isAda(asset: PayAsset): boolean {
  return asset.policyId === "" && asset.assetName === "";
}

/** sameAsset reports whether `a` and `b` have the same policy and name. */
export function sameAsset(a: PayAsset, b: PayAsset): boolean {
  return a.policyId === b.policyId && a.assetName === b.assetName;
}

/** unitOf returns the unit of `asset` in a Mesh value, "lovelace" for ADA. */
export function unitOf(asset: PayAsset): string {
  return isAda(asset) ? "lovelace" : asset.policyId + asset.assetName;
}

/**
 * describeAsset returns the ticker and decimals of `asset`. An asset this
 * module does not know has no decimals and a label with its policy, so it
 * never reads as a stablecoin.
 */
export function describeAsset(asset: PayAsset): KnownAsset {
  const known = PREPROD_ASSETS.find((a) => sameAsset(a, asset));
  return known ?? { ...asset, ticker: `unknown token ${asset.policyId.slice(0, 8)}…`, decimals: 0 };
}

/** fixedAmount writes `amount` base units of `asset` with all its decimals and no ticker. */
export function fixedAmount(amount: bigint, asset: PayAsset): string {
  const { decimals } = describeAsset(asset);
  const digits = (amount < 0n ? -amount : amount).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  return `${amount < 0n ? "-" : ""}${whole}${decimals === 0 ? "" : `.${digits.slice(-decimals)}`}`;
}

/** formatAmount writes `amount` base units of `asset` without trailing zeros, with its ticker. */
export function formatAmount(amount: bigint, asset: PayAsset): string {
  const text = fixedAmount(amount, asset);
  const short = text.includes(".") ? text.replace(/\.?0+$/, "") : text;
  return `${short} ${describeAsset(asset).ticker}`;
}

/**
 * parseAmount reads an amount of `asset` as typed in a form, with at most its
 * decimals, and returns it in base units. It returns null for text that is not
 * such an amount, such as a negative number or a comma as the decimal
 * separator.
 */
export function parseAmount(text: string, asset: PayAsset): bigint | null {
  const { decimals } = describeAsset(asset);
  const match = /^([0-9]+)(?:\.([0-9]+))?$/.exec(text.trim());
  if (!match) return null;
  const [, whole = "0", fraction = ""] = match;
  if (fraction.length > decimals) return null;
  return BigInt(whole + fraction.padEnd(decimals, "0"));
}

/** The lowest lovelace an output holds, unless it locks a salary in a token. */
export const MIN_OUTPUT_LOVELACE = 1_500_000n;

/**
 * The lovelace that locks a salary in a token. The datum of the lock and the
 * token make its output too large for `MIN_OUTPUT_LOVELACE`. A token with the
 * longest name, 32 bytes, and the largest amount needs 2,103,280.
 */
export const TOKEN_LOCK_LOVELACE = 2_150_000n;

/** lockFloor returns the lowest lovelace that the lock of a salary in `asset` holds. */
export function lockFloor(asset: PayAsset): bigint {
  return isAda(asset) ? MIN_OUTPUT_LOVELACE : TOKEN_LOCK_LOVELACE;
}

/**
 * valueOf returns the value of an output that holds `amount` of `asset` and
 * `lovelace` besides, with the lovelace raised to `floor`.
 */
export function valueOf(
  asset: PayAsset,
  amount: bigint,
  { lovelace = 0n, floor = MIN_OUTPUT_LOVELACE }: { lovelace?: bigint; floor?: bigint } = {},
): Record<string, bigint> {
  const ada = isAda(asset) ? amount + lovelace : lovelace;
  const value: Record<string, bigint> = { lovelace: ada > floor ? ada : floor };
  if (!isAda(asset)) value[unitOf(asset)] = amount;
  return value;
}

/** quantityIn returns how much of `asset` a Mesh value holds. */
export function quantityIn(
  value: { unit: string; quantity: string }[],
  asset: PayAsset,
): bigint {
  const unit = unitOf(asset);
  return value.filter((a) => a.unit === unit).reduce((sum, a) => sum + BigInt(a.quantity), 0n);
}
