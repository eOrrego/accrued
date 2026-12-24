use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{Transaction}
use contracts_library/settings/utils.{get_settings_datum}

// This module only *reads* the Settings UTxO. The Settings validator itself is
// not compiled here and is not in blueprint/plutus.json: it ships precompiled in
// the `@contracts-library/meshjs` npm package, which the off-chain component
// uses to deploy and update it (from the project root):
//
//   just -f off-chain/Justfile settings-init   # launch it (paused = false)
//   just -f off-chain/Justfile pause           # set paused = true
//   just -f off-chain/Justfile unpause         # set paused = false
//
// The payroll is bound to that deployment's settings NFT through the
// `payslip` validator's parameters.

/// The protocol-wide settings stored in the contracts-library Settings UTxO
/// (its datum's `current` field). A single-field record encodes as
/// `Constr(0, [_])`, the shape the library's `settings_typed` validator
/// requires (the variant this project deploys). To hold more settings, wrap
/// them in that single field (e.g. `ProtocolSettings { params: Params }`), or
/// build your own Settings validator with contracts-library-aiken.
pub type ProtocolSettings {
  params: PayrollParams,
}

/// The parameters an employer sets for a payroll. While `paused` is `True`,
/// no new pay period can be paid. `max_per_payslip` caps the salary locked for
/// one payslip, in the smallest unit of the pay asset. `min_claim_window` is
/// the minimum number of milliseconds between the later of a period's
/// `end_time` and its payment, and the period's `recovery_time`. `pay_policy`
/// and `pay_name` are the asset that salaries are paid in, both empty for ADA.
pub type PayrollParams {
  paused: Bool,
  max_per_payslip: Int,
  min_claim_window: Int,
  pay_policy: PolicyId,
  pay_name: AssetName,
}

/// Read the settings from the transaction's reference input that holds the
/// settings NFT. Fails if that reference input is missing or malformed.
/// `settings_policy` and `settings_token_name` must come from validator
/// parameters, never from a datum or redeemer.
pub fn read(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> ProtocolSettings {
  let datum = get_settings_datum(tx, settings_policy, settings_token_name)
  expect settings: ProtocolSettings = datum.current
  settings
}
