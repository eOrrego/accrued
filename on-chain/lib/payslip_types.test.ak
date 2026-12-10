use aiken/cbor
use cardano/transaction.{OutputReference}
use payslip_types.{Pay, Slip, payslip_name}

// The off-chain test in off-chain/src/payslip.test.ts checks the same vectors.
// The names were computed independently with blake2b-224 over the CBOR of the
// seed and the lock index.
const seed =
  OutputReference {
    transaction_id: #"c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0",
    output_index: 0,
  }

test payslip_name_matches_off_chain_vector() {
  payslip_name(seed, 3) == #"b499554b8fa85627e08d2024041f75ccf5864fe75c80447cf4eafb62"
}

test payslip_name_matches_off_chain_vector_with_two_byte_index() {
  payslip_name(seed, 25) == #"b0a36248add8ff6f7b9ad0d6487b4d404a7c8154e8894935744d03b3"
}

test pay_redeemer_matches_off_chain_vector() {
  let redeemer = Pay {
    seed,
    slips: [Slip { lock_ix: 1, slip_ix: 0 }, Slip { lock_ix: 3, slip_ix: 2 }],
  }
  cbor.serialise(redeemer) == #"d8799fd8799f5820c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c000ff9fd8799f0100ffd8799f0302ffffff"
}
