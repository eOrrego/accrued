const MAX_DECIMALS = 6;

/**
 * decimalsFor returns how many decimals of ADA a meter shows for a salary
 * that accrues `lovelacePerSecond`. The last wheel then advances at most ten
 * digits a second, which keeps it readable. A salary that does not move shows
 * all six decimals.
 */
export const decimalsFor = (lovelacePerSecond: number): number => {
  if (!(lovelacePerSecond > 0)) return MAX_DECIMALS;
  const decimals = Math.floor(Math.log10(10_000_000 / lovelacePerSecond));
  return Math.min(MAX_DECIMALS, Math.max(0, decimals));
};

/** wholeDigitsFor returns how many wheels the whole part of a meter needs to show up to `maxLovelace`. */
export const wholeDigitsFor = (maxLovelace: number): number =>
  Math.max(1, Math.floor(maxLovelace / 1_000_000).toString().length);

/**
 * wheelPositions returns the position of each wheel of a meter that shows
 * `lovelace` with `wholeDigits` wheels for the whole part and `decimals` for
 * the fraction, from the most significant wheel to the least. A position is
 * the digit the wheel shows plus how far it has turned towards the next one,
 * so it goes from 0 to 10.
 *
 * The last wheel turns continuously. Every other wheel turns only while the
 * wheel to its right passes from 9 to 0, as in a mechanical counter. With
 * `rolling` false, every wheel rests on its digit.
 */
export const wheelPositions = (
  lovelace: number,
  wholeDigits: number,
  decimals: number,
  rolling = true,
): number[] => {
  const scaled = Math.max(0, lovelace) / 10 ** (MAX_DECIMALS - decimals);
  const positions: number[] = [];
  let right = 0;
  for (let place = 0; place < wholeDigits + decimals; place++) {
    const digit = Math.floor(scaled / 10 ** place) % 10;
    const turn = !rolling ? 0 : place === 0 ? scaled % 1 : Math.max(0, right - 9);
    right = digit + turn;
    positions.unshift(right);
  }
  return positions;
};
