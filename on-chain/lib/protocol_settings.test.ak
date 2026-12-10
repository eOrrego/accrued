use aiken/cbor
use cardano/transaction.{Transaction, placeholder}
use helpers.{
  mock_settings_input_with, test_settings_policy, test_settings_token_name,
}
use protocol_settings.{PayrollParams, ProtocolSettings}

// The CBOR that the off-chain `protocolSettingsData` produces for
// `{ paused: false, maxPerPayslip: 1_000_000_000n, minClaimWindow: 120_000 }`.
const off_chain_params = #"d8799fd8799fd879801a3b9aca001a0001d4c0ffff"

// The same three fields without the `ProtocolSettings` wrapper.
const unwrapped_params = #"d8799fd879801a3b9aca001a0001d4c0ff"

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
  }
}

test rejects_unwrapped_params() fail {
  let ProtocolSettings { params } = read_current(unwrapped_params)
  !params.paused
}
