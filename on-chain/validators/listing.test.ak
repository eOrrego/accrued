use aiken/cbor
use aiken/collection/list
use aiken/fuzz
use aiken/interval
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets
use cardano/transaction.{DatumHash, InlineDatum, Input, Output, Transaction}
use contracts_library/vesting/types.{VestedAsset, VestingDatum}
use helpers.{usd_name, usd_policy}
use listing
use listing_fixtures.{
  buy_scenario, buy_scenario_with, buyer_window, deadline, fee_bps,
  listing_datum, listing_lovelace, listing_output, listing_ref,
  other_script_credential, payment, price, seller, seller_payment, seller_stake,
  treasury, usd_buy_scenario, usd_listing_datum, usd_payment, withdraw_scenario,
}
use listing_types.{Buy, Listing, ListingRedeemer, Withdraw, fee}
use payslip_fixtures.{
  employee, end_time, input, instance_address, key_address, lock_output, name_of,
  own_policy, ref, start_time, usd_lock_output, usd_vesting_datum, vesting_datum,
  vesting_hash,
}

// --- Runners -----------------------------------------------------------------

fn run(
  treasury: Address,
  bps: Int,
  redeemer: ListingRedeemer,
  tx: Transaction,
) -> Bool {
  listing.listing.spend(
    own_policy,
    vesting_hash,
    treasury,
    bps,
    buyer_window,
    Some(listing_datum()),
    redeemer,
    listing_ref(),
    tx,
  )
}

fn run_buy(tx: Transaction) -> Bool {
  run(treasury(), fee_bps, Buy, tx)
}

/// Runs `Buy` on a listing with `datum` in place of the scenario's datum.
fn run_buy_listing(datum: Listing, tx: Transaction) -> Bool {
  listing.listing.spend(
    own_policy,
    vesting_hash,
    treasury(),
    fee_bps,
    buyer_window,
    Some(datum),
    Buy,
    listing_ref(),
    tx,
  )
}

fn run_withdraw(tx: Transaction) -> Bool {
  run(treasury(), fee_bps, Withdraw, tx)
}

/// Replaces output `ix` of `tx`.
fn with_output(tx: Transaction, ix: Int, output: Output) -> Transaction {
  let outputs = list.indexed_map(
    tx.outputs,
    fn(i, o) {
      if i == ix {
        output
      } else {
        o
      }
    },
  )
  Transaction { ..tx, outputs }
}

/// Removes output `ix` of `tx`.
fn without_output(tx: Transaction, ix: Int) -> Transaction {
  let outputs = list.indexed_foldr(
    tx.outputs,
    [],
    fn(i, o, acc) {
      if i == ix {
        acc
      } else {
        [o, ..acc]
      }
    },
  )
  Transaction { ..tx, outputs }
}

/// The buy scenario with the instance reference input replaced.
fn with_instance(output: Output) -> Transaction {
  Transaction { ..buy_scenario(), reference_inputs: [input(ref(2), output)] }
}

/// The instance of employee 0's payslip with `datum` as its vesting datum.
fn instance_with_datum(datum: VestingDatum) -> Output {
  lock_output(name_of(0), datum)
}

// --- Buy: accepted -----------------------------------------------------------

test buy_accepts_valid_scenario() {
  run_buy(buy_scenario())
}

test buy_accepts_zero_fee() {
  run(treasury(), 0, Buy, buy_scenario_with(0))
}

test buy_accepts_full_fee() {
  run(treasury(), 10_000, Buy, buy_scenario_with(10_000))
}

// --- Buy: rejected, one rule each --------------------------------------------

test rejects_underpaid_seller() fail {
  run_buy(
    buy_scenario()
      |> with_output(0, seller_payment(price - fee(price, fee_bps) - 1)),
  )
}

// The seller gets the price and one lovelace less than the listing holds.
test rejects_seller_without_listing_ada() fail {
  run_buy(
    buy_scenario()
      |> with_output(
          0,
          payment(
            seller(),
            price - fee(price, fee_bps) + listing_lovelace - 1,
            listing_ref(),
          ),
        ),
  )
}

// Two listings of the same seller are spent, and the seller is paid once,
// tagged with the first listing. The second listing finds no payment.
test rejects_one_payment_for_two_listings() fail {
  let tx = buy_scenario()
  let second_ref = ref(3)
  let second = input(
    second_ref,
    listing_output(Listing { ..listing_datum(), price }),
  )
  listing.listing.spend(
    own_policy,
    vesting_hash,
    treasury(),
    fee_bps,
    buyer_window,
    Some(listing_datum()),
    Buy,
    second_ref,
    Transaction { ..tx, inputs: [second, ..tx.inputs] },
  )
}

test rejects_seller_paid_at_other_stake() fail {
  let elsewhere = key_address(employee)
    |> address.with_delegation_key(
        #"61616161616161616161616161616161616161616161616161616161",
      )
  run_buy(
    buy_scenario()
      |> with_output(
          0,
          Output {
            ..seller_payment(price - fee(price, fee_bps)),
            address: elsewhere,
          },
        ),
  )
}

test rejects_seller_paid_without_tag() fail {
  run_buy(
    buy_scenario()
      |> with_output(
          0,
          Output {
            ..seller_payment(price - fee(price, fee_bps)),
            datum: InlineDatum(ref(5)),
          },
        ),
  )
}

test rejects_listing_without_payslip() fail {
  let tx = buy_scenario()
  let empty = Output {
    ..listing_output(listing_datum()),
    value: assets.from_lovelace(2_000_000),
  }
  run_buy(
    Transaction {
      ..tx,
      inputs: list.map(
        tx.inputs,
        fn(i) {
          if i.output_reference == listing_ref() {
            Input { ..i, output: empty }
          } else {
            i
          }
        },
      ),
    },
  )
}

test rejects_unbounded_validity() fail {
  run_buy(
    Transaction { ..buy_scenario(), validity_range: interval.after(start_time) },
  )
}

test rejects_buy_after_deadline() fail {
  run_buy(
    Transaction {
      ..buy_scenario(),
      validity_range: interval.between(start_time, deadline + 1),
    },
  )
}

test rejects_without_instance() fail {
  run_buy(Transaction { ..buy_scenario(), reference_inputs: [] })
}

test rejects_instance_of_other_payslip() fail {
  run_buy(with_instance(lock_output(name_of(1), vesting_datum())))
}

test rejects_instance_at_other_script() fail {
  let o = lock_output(name_of(0), vesting_datum())
  run_buy(
    with_instance(
      Output {
        ..o,
        address: Address {
          ..instance_address(name_of(0)),
          payment_credential: Script(
            #"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
          ),
        },
      },
    ),
  )
}

test rejects_instance_with_key_beneficiary() fail {
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum {
          ..vesting_datum(),
          beneficiary: VerificationKey(employee),
        },
      ),
    ),
  )
}

test rejects_instance_with_other_beneficiary_script() fail {
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum {
          ..vesting_datum(),
          beneficiary: other_script_credential(),
        },
      ),
    ),
  )
}

test rejects_instance_without_inline_datum() fail {
  let o = lock_output(name_of(0), vesting_datum())
  run_buy(
    with_instance(
      Output {
        ..o,
        datum: DatumHash(
          #"0000000000000000000000000000000000000000000000000000000000000000",
        ),
      },
    ),
  )
}

test rejects_instance_with_token_bundle() fail {
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum {
          ..vesting_datum(),
          vesting: [
            VestedAsset {
              policy: #"c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1",
              name: "",
              total: 50_000_000,
            },
          ],
        },
      ),
    ),
  )
}

test rejects_instance_with_named_ada_bundle() fail {
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum {
          ..vesting_datum(),
          vesting: [
            VestedAsset { policy: "", name: "token", total: 50_000_000 },
          ],
        },
      ),
    ),
  )
}

test rejects_instance_with_other_datum() fail {
  let o = lock_output(name_of(0), vesting_datum())
  run_buy(with_instance(Output { ..o, datum: InlineDatum(42) }))
}

test rejects_instance_with_two_entry_bundle() fail {
  let datum = vesting_datum()
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum {
          ..datum,
          vesting: list.concat(datum.vesting, datum.vesting),
        },
      ),
    ),
  )
}

test rejects_instance_with_zero_total() fail {
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum {
          ..vesting_datum(),
          vesting: [VestedAsset { policy: "", name: "", total: 0 }],
        },
      ),
    ),
  )
}

// The smallest price that a total of one unit can back.
test buy_accepts_lowest_total() {
  let datum = VestingDatum {
    ..vesting_datum(),
    vesting: [VestedAsset { policy: "", name: "", total: 1 }],
  }
  run_buy_listing(
    Listing { ..listing_datum(), price: 1 },
    with_instance(instance_with_datum(datum)),
  )
}

test rejects_instance_with_start_after_end() fail {
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum { ..vesting_datum(), start_time: end_time },
      ),
    ),
  )
}

test rejects_recovery_inside_buyer_window() fail {
  run_buy(
    with_instance(
      instance_with_datum(
        VestingDatum {
          ..vesting_datum(),
          recovery_time: end_time + buyer_window - 1,
        },
      ),
    ),
  )
}

// A buy valid after the end of the period leaves the window from its upper
// bound, not from the end.
test buy_accepts_after_end_with_full_window() {
  let upper = end_time + buyer_window
  run_buy_listing(
    Listing { ..listing_datum(), deadline: upper },
    Transaction {
      ..buy_scenario(),
      validity_range: interval.between(start_time, upper),
    },
  )
}

test rejects_recovery_inside_window_after_end() fail {
  let upper = end_time + buyer_window + 1
  run_buy_listing(
    Listing { ..listing_datum(), deadline: upper },
    Transaction {
      ..buy_scenario(),
      validity_range: interval.between(start_time, upper),
    },
  )
}

test buy_accepts_price_equal_to_instance() {
  let o = lock_output(name_of(0), vesting_datum())
  run_buy(with_instance(Output { ..o, value: assets.from_lovelace(price) }))
}

test rejects_price_over_instance() fail {
  let o = lock_output(name_of(0), vesting_datum())
  run_buy(with_instance(Output { ..o, value: assets.from_lovelace(price - 1) }))
}

// --- Buy with a price in a token ----------------------------------------------

test buy_accepts_token_price() {
  run_buy_listing(usd_listing_datum(), usd_buy_scenario())
}

test rejects_underpaid_token_price() fail {
  run_buy_listing(
    usd_listing_datum(),
    usd_buy_scenario()
      |> with_output(
          0,
          usd_payment(
            seller(),
            price - fee(price, fee_bps) - 1,
            listing_lovelace,
          ),
        ),
  )
}

test rejects_token_price_without_listing_ada() fail {
  run_buy_listing(
    usd_listing_datum(),
    usd_buy_scenario()
      |> with_output(
          0,
          usd_payment(
            seller(),
            price - fee(price, fee_bps),
            listing_lovelace - 1,
          ),
        ),
  )
}

// The seller asks for the stablecoin and gets the same number of lovelace.
test rejects_price_paid_in_other_asset() fail {
  run_buy_listing(
    usd_listing_datum(),
    usd_buy_scenario()
      |> with_output(0, seller_payment(price - fee(price, fee_bps))),
  )
}

test rejects_price_paid_with_fake_token() fail {
  let paid = seller_payment(0)
  run_buy_listing(
    usd_listing_datum(),
    usd_buy_scenario()
      |> with_output(
          0,
          Output {
            ..paid,
            value: paid.value
              |> assets.add(
                  #"51515151515151515151515151515151515151515151515151515151",
                  usd_name,
                  price - fee(price, fee_bps),
                ),
          },
        ),
  )
}

test rejects_token_fee_paid_in_other_asset() fail {
  run_buy_listing(
    usd_listing_datum(),
    usd_buy_scenario()
      |> with_output(
          1,
          payment(treasury(), fee(price, fee_bps) + 1_200_000, listing_ref()),
        ),
  )
}

test rejects_underpaid_token_fee() fail {
  run_buy_listing(
    usd_listing_datum(),
    usd_buy_scenario()
      |> with_output(
          1,
          usd_payment(treasury(), fee(price, fee_bps) - 1, 1_200_000),
        ),
  )
}

// The price is in ADA and the instance pays in a token that anybody can mint
// under a name of their choice.
test rejects_instance_in_other_asset() fail {
  run_buy(
    Transaction {
      ..buy_scenario(),
      reference_inputs: [
        input(ref(2), usd_lock_output(name_of(0), usd_vesting_datum())),
      ],
    },
  )
}

/// Buys the listing priced in the stablecoin with an instance that pays in the
/// token of `policy` and `name`.
fn buy_with_instance_in(policy: ByteArray, name: ByteArray) -> Bool {
  let datum = VestingDatum {
    ..usd_vesting_datum(),
    vesting: [VestedAsset { policy, name, total: price }],
  }
  let output = Output {
    ..usd_lock_output(name_of(0), datum),
    value: assets.from_lovelace(2_000_000) |> assets.add(policy, name, price),
  }
  run_buy_listing(
    usd_listing_datum(),
    Transaction {
      ..usd_buy_scenario(),
      reference_inputs: [input(ref(2), output)],
    },
  )
}

test buy_accepts_instance_in_price_asset() {
  buy_with_instance_in(usd_policy, usd_name)
}

test rejects_instance_with_same_name_other_policy() fail {
  buy_with_instance_in(own_policy, usd_name)
}

test rejects_instance_with_same_policy_other_name() fail {
  buy_with_instance_in(usd_policy, "other")
}

// The price is in the stablecoin and the instance pays in ADA.
test rejects_ada_instance_for_token_price() fail {
  run_buy_listing(
    usd_listing_datum(),
    Transaction {
      ..usd_buy_scenario(),
      reference_inputs: buy_scenario().reference_inputs,
    },
  )
}

test rejects_token_instance_below_price() fail {
  run_buy_listing(
    usd_listing_datum(),
    Transaction {
      ..usd_buy_scenario(),
      reference_inputs: [
        input(
          ref(2),
          Output {
            ..usd_lock_output(name_of(0), usd_vesting_datum()),
            value: assets.from_lovelace(price)
              |> assets.add(usd_policy, usd_name, price - 1),
          },
        ),
      ],
    },
  )
}

// --- Buy: the fee ------------------------------------------------------------

test fee_is_one_percent_rounded_down() {
  and {
    fee(price, fee_bps) == 400_000,
    fee(199, fee_bps) == 1,
    fee(99, fee_bps) == 0,
  }
}

// A price of 100 leaves a fee of one unit, which the treasury still gets.
test rejects_unpaid_fee_of_one_unit() fail {
  run_buy_listing(
    Listing { ..listing_datum(), price: 100 },
    buy_scenario() |> without_output(1),
  )
}

test rejects_unpaid_fee() fail {
  run_buy(buy_scenario() |> without_output(1))
}

test rejects_underpaid_fee() fail {
  run_buy(
    buy_scenario()
      |> with_output(
          1,
          payment(treasury(), fee(price, fee_bps) - 1, listing_ref()),
        ),
  )
}

test rejects_fee_paid_to_other_address() fail {
  run_buy(
    buy_scenario()
      |> with_output(
          1,
          payment(key_address(seller_stake), fee(price, fee_bps), listing_ref()),
        ),
  )
}

test rejects_fee_without_tag() fail {
  run_buy(
    buy_scenario()
      |> with_output(1, payment(treasury(), fee(price, fee_bps), ref(5))),
  )
}

// The treasury is the seller's address, and one output pays both amounts.
test rejects_one_output_for_seller_and_treasury() fail {
  let tx = buy_scenario()
    |> without_output(1)
    |> with_output(0, seller_payment(price))
  run(seller(), fee_bps, Buy, tx)
}

// The same, with that output after one that pays nobody.
test rejects_one_later_output_for_seller_and_treasury() fail {
  let tx = buy_scenario()
  run(
    seller(),
    fee_bps,
    Buy,
    Transaction {
      ..tx,
      outputs: [listing_fixtures.bought_output(), seller_payment(price)],
    },
  )
}

test accepts_two_outputs_when_treasury_is_seller() {
  let fee = fee(price, fee_bps)
  let tx = buy_scenario()
    |> with_output(1, payment(seller(), fee, listing_ref()))
  run(seller(), fee_bps, Buy, tx)
}

test rejects_fee_bps_over_range() fail {
  run(treasury(), 10_001, Buy, buy_scenario_with(10_001))
}

test rejects_fee_bps_under_range() fail {
  let tx = buy_scenario_with(0)
    |> with_output(0, seller_payment(price - fee(price, -1)))
  run(treasury(), -1, Buy, tx)
}

// --- Withdraw ----------------------------------------------------------------

test withdraw_accepts_seller() {
  run_withdraw(withdraw_scenario())
}

test rejects_withdraw_without_seller() fail {
  run_withdraw(Transaction { ..withdraw_scenario(), extra_signatories: [] })
}

test rejects_withdraw_signed_by_stake_key() fail {
  run_withdraw(
    Transaction { ..withdraw_scenario(), extra_signatories: [seller_stake] },
  )
}

test rejects_without_datum() fail {
  listing.listing.spend(
    own_policy,
    vesting_hash,
    treasury(),
    fee_bps,
    buyer_window,
    None,
    Withdraw,
    listing_ref(),
    withdraw_scenario(),
  )
}

// --- Fee ---------------------------------------------------------------------

test prop_fee_split_is_exact(
  inputs via fuzz.both(
    fuzz.int_between(0, 1_000_000_000_000),
    fuzz.int_between(0, 10_000),
  ),
) {
  let (p, bps) = inputs
  let f = fee(p, bps)
  f >= 0 && f <= p
}

/// Buys a listing priced at `p` units of the stablecoin that pays the seller
/// `less` units under the exact split.
fn run_token_split(p: Int, less: Int) -> Bool {
  let fee = fee(p, fee_bps)
  run_buy_listing(
    Listing { ..usd_listing_datum(), price: p },
    usd_buy_scenario()
      |> with_output(0, usd_payment(seller(), p - fee - less, listing_lovelace))
      |> with_output(1, usd_payment(treasury(), fee, 1_200_000)),
  )
}

test prop_token_price_split_is_accepted(p via fuzz.int_between(1, 50_000_000)) {
  run_token_split(p, 0)
}

test prop_token_price_one_unit_short_is_rejected(
  p via fuzz.int_between(1, 50_000_000),
) fail {
  run_token_split(p, 1)
}

// --- Encoding shared with the off-chain --------------------------------------

// off-chain/src/listing.test.ts checks the same bytes for listingDatumToData,
// with a price in ADA and with a price in the stablecoin.
test listing_datum_cbor_matches_off_chain() {
  cbor.serialise(listing_datum()) == #"d8799fd8799fd8799f581cd0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0ffd8799fd8799fd8799f581c60606060606060606060606060606060606060606060606060606060ffffffff581c59597c349433a61ea3ee5605a863860564e6c7fa6b03e727b6b839e21a02625a001b0000018bcfe73cc04040ff"
}

test usd_listing_datum_cbor_matches_off_chain() {
  cbor.serialise(usd_listing_datum()) == #"d8799fd8799fd8799f581cd0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0ffd8799fd8799fd8799f581c60606060606060606060606060606060606060606060606060606060ffffffff581c59597c349433a61ea3ee5605a863860564e6c7fa6b03e727b6b839e21a02625a001b0000018bcfe73cc0581c5050505050505050505050505050505050505050505050505050505045745553444dff"
}

// off-chain/src/listing.test.ts checks the same bytes for the tag of a buy.
test listing_tag_cbor_matches_off_chain() {
  cbor.serialise(listing_ref()) == #"d8799f5820f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f000ff"
}
