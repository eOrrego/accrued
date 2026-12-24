// A meter works in millionths, which are the base units of ADA and of the
// stablecoins that a payroll pays in.
const MAX_DECIMALS = 6;

/** millionthsPerUnit returns how many millionths a base unit of an asset with `decimals` is. */
export const millionthsPerUnit = (decimals: number): number => 10 ** (MAX_DECIMALS - decimals);

/**
 * decimalsFor returns how many decimals a meter shows for a salary that
 * accrues `millionthsPerSecond`. The last wheel then advances at most ten
 * digits a second, which keeps it readable. A salary that does not move shows
 * all six decimals.
 */
export const decimalsFor = (millionthsPerSecond: number): number => {
  if (!(millionthsPerSecond > 0)) return MAX_DECIMALS;
  const decimals = Math.floor(Math.log10(10_000_000 / millionthsPerSecond));
  return Math.min(MAX_DECIMALS, Math.max(0, decimals));
};

/** wholeDigitsFor returns how many wheels the whole part of a meter needs to show up to `maxMillionths`. */
export const wholeDigitsFor = (maxMillionths: number): number =>
  Math.max(1, Math.floor(maxMillionths / 1_000_000).toString().length);

/**
 * wheelPositions returns the position of each wheel of a meter that shows
 * `millionths` with `wholeDigits` wheels for the whole part and `decimals` for
 * the fraction, from the most significant wheel to the least. A position is
 * the digit the wheel shows plus how far it has turned towards the next one,
 * so it goes from 0 to 10.
 *
 * The last wheel turns continuously. Every other wheel turns only while the
 * wheel to its right passes from 9 to 0, as in a mechanical counter. With
 * `rolling` false, every wheel rests on its digit.
 */
export const wheelPositions = (
  millionths: number,
  wholeDigits: number,
  decimals: number,
  rolling = true,
): number[] => {
  const scaled = Math.max(0, millionths) / 10 ** (MAX_DECIMALS - decimals);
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
