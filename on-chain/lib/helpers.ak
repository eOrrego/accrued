use cardano/address
use cardano/assets.{add, from_lovelace, zero}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use contracts_library/settings/types.{SettingsDatum}
use protocol_settings.{PayrollParams, ProtocolSettings}

pub const test_token_name = "hello world"

pub const test_policy_id =
  #"00000000000000000000000000000000000000000000000000000000"

pub const test_settings_policy =
  #"11111111111111111111111111111111111111111111111111111111"

pub const test_settings_token_name = "settings"

pub fn mock_output_reference(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
    output_index: index,
  }
}

pub fn mock_input(output_reference: OutputReference) -> Input {
  Input {
    output_reference,
    output: Output {
      // A minimal payment address backed by a dummy verification-key hash.
      address: address.from_verification_key(
        #"00000000000000000000000000000000000000000000000000000000",
      ),
      value: zero,
      datum: NoDatum,
      reference_script: None,
    },
  }
}

pub const test_max_per_payslip = 1_000_000_000

pub const test_min_claim_window = 120_000

/// The stablecoin that the token scenarios pay in.
pub const usd_policy =
  #"50505050505050505050505050505050505050505050505050505050"

pub const usd_name = "tUSDM"

/// The payroll parameters the tests use, with the given `paused` flag. The
/// payroll pays in ADA.
pub fn test_params(paused: Bool) -> PayrollParams {
  PayrollParams {
    paused,
    max_per_payslip: test_max_per_payslip,
    min_claim_window: test_min_claim_window,
    pay_policy: "",
    pay_name: "",
  }
}

/// The payroll parameters of a payroll that pays in the stablecoin.
pub fn usd_params() -> PayrollParams {
  PayrollParams {
    ..test_params(False),
    pay_policy: usd_policy,
    pay_name: usd_name,
  }
}

/// The Settings UTxO as a reference input: the settings NFT plus ADA, with
/// `current` as the datum's current value.
pub fn mock_settings_input_with(current: Data) -> Input {
  Input {
    output_reference: mock_output_reference(9),
    output: Output {
      address: address.from_script(test_settings_policy),
      value: from_lovelace(2_000_000)
        |> add(test_settings_policy, test_settings_token_name, 1),
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
      reference_script: None,
    },
  }
}

/// The Settings UTxO as a reference input, holding `params`.
pub fn mock_settings_input(params: PayrollParams) -> Input {
  mock_settings_input_with(ProtocolSettings { params })
}

/// A transaction carrying the Settings UTxO as a reference input, with the
/// test parameters and the given `paused` flag.
pub fn with_settings(tx: Transaction, paused: Bool) -> Transaction {
  Transaction {
    ..tx,
    reference_inputs: [mock_settings_input(test_params(paused))],
  }
}
