use cardano/address.{Address}
use cardano/assets.{AssetName, PolicyId}

/// The datum of a listing: the payslip it sells, the seller's full address,
/// the price, the last moment a buy is valid, in POSIX milliseconds, and the
/// asset of the price, whose policy and name are both empty for ADA.
pub type Listing {
  seller: Address,
  payslip_name: AssetName,
  price: Int,
  deadline: Int,
  price_policy: PolicyId,
  price_name: AssetName,
}

/// The redeemer of the `listing` validator.
pub type ListingRedeemer {
  /// Takes the payslip by paying the seller and the treasury.
  Buy
  /// Gives the payslip back to the seller.
  Withdraw
}

/// fee returns the protocol fee on `price` for `fee_bps` basis points, with
/// integer division.
pub fn fee(price: Int, fee_bps: Int) -> Int {
  price * fee_bps / 10_000
}
