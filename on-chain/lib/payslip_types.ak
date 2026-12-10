use aiken/cbor
use aiken/crypto.{blake2b_224}
use aiken/primitive/bytearray
use cardano/assets.{AssetName}
use cardano/transaction.{OutputReference}

/// One employee in a `Pay`: the index of the output that locks their salary
/// and the index of the output that receives their payslip.
pub type Slip {
  lock_ix: Int,
  slip_ix: Int,
}

/// The redeemer of the `payslip` minting policy.
pub type PayslipRedeemer {
  /// Pays a period: one vesting lock and one payslip per slip. `seed` is an
  /// input the transaction spends, which makes every payslip name unique.
  Pay { seed: OutputReference, slips: List<Slip> }
  /// Burns payslips.
  Burn
}

/// payslip_name derives the asset name of the payslip whose lock is output
/// `lock_ix` of the transaction that spends `seed`. The name is 28 bytes
/// because it is also the stake credential `Script(name)` of that lock's
/// address.
pub fn payslip_name(seed: OutputReference, lock_ix: Int) -> AssetName {
  bytearray.concat(cbor.serialise(seed), cbor.serialise(lock_ix))
    |> blake2b_224
}
