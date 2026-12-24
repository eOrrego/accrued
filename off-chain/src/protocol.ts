// The values the payslip market applies to the `listing` validator. They are
// fixed for a deployed market: a market with other values has another
// address.

/** The values a payslip market is deployed with. */
export type ListingProtocol = {
  /** The fee on each sale, in basis points: 100 is 1%. */
  feeBps: number;
  /**
   * The least time, in milliseconds, between the later of a payslip's end
   * and the last moment a buy is valid, and the payslip's recovery time.
   */
  buyerWindowMs: number;
  /** The address that receives the fee. */
  treasury: string;
};

/** The fee of the market on preprod: 1%. */
export const FEE_BPS = 100;

/** The buyer window of the market on preprod: seven days. */
export const BUYER_WINDOW_MS = 7 * 24 * 60 * 60_000;

/** The address that receives the fee of the market on preprod. */
export const TREASURY_ADDRESS =
  "addr_test1qqrjrunlhxv8xmvl8tswqdp8v2cqsjmpprcs9rz3r6sa9ald0pvq9g780gn37wezryg4vj5csd775c0tp46dhvdh9nrqj66h95";

/** The market on preprod. */
export const PROTOCOL: ListingProtocol = {
  feeBps: FEE_BPS,
  buyerWindowMs: BUYER_WINDOW_MS,
  treasury: TREASURY_ADDRESS,
};
