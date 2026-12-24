use aiken/cbor
use cardano/transaction.{Transaction, placeholder}
use helpers.{
  mock_settings_input_with, test_settings_policy, test_settings_token_name,
}
use protocol_settings.{PayrollParams, ProtocolSettings}

// The CBOR that the off-chain `protocolSettingsData` produces for
// `{ paused: false, maxPerPayslip: 1_000_000_000n, minClaimWindow: 120_000 }`
// with ADA as the pay asset. off-chain/src/settings.test.ts checks the same
// bytes.
const off_chain_params = #"d8799fd8799fd879801a3b9aca001a0001d4c04040ffff"

// The same parameters with tUSDM on preprod as the pay asset.
const off_chain_usd_params =
  #"d8799fd8799fd879801a3b9aca001a0001d4c0581ce675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9490014df10745553444dffff"

// The same fields without the `ProtocolSettings` wrapper.
const unwrapped_params = #"d8799fd879801a3b9aca001a0001d4c04040ff"

// The parameters of a payroll that does not name its pay asset.
const params_without_asset = #"d8799fd8799fd879801a3b9aca001a0001d4c0ffff"

fn tx_with_current(current_cbor: ByteArray) -> Transaction {
  expect Some(current) = cbor.deserialise(current_cbor)
  Transaction {
    ..placeholder,
    reference_inputs: [mock_settings_input_with(current)],
  }
}

fn read_current(current_cbor: ByteArray) -> ProtocolSettings {
  protocol_settings.read(
    tx_with_current(current_cbor),
    test_settings_policy,
    test_settings_token_name,
  )
}

test reads_payroll_params() {
  let ProtocolSettings { params } = read_current(off_chain_params)
  params == PayrollParams {
    paused: False,
    max_per_payslip: 1_000_000_000,
    min_claim_window: 120_000,
    pay_policy: "",
    pay_name: "",
  }
}

test reads_payroll_params_with_token() {
  let ProtocolSettings { params } = read_current(off_chain_usd_params)
  params == PayrollParams {
    paused: False,
    max_per_payslip: 1_000_000_000,
    min_claim_window: 120_000,
    pay_policy: #"e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9",
    pay_name: #"0014df10745553444d",
  }
}

test rejects_params_without_asset() fail {
  let ProtocolSettings { params } = read_current(params_without_asset)
  !params.paused
}

test rejects_unwrapped_params() fail {
  let ProtocolSettings { params } = read_current(unwrapped_params)
  !params.paused
}
