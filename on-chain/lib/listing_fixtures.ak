//// Valid `listing` scenarios for the tests. Each test changes one point of a
//// scenario, so a rejection pins down the rule that catches that change.

use aiken/interval
use cardano/address.{Address, Script}
use cardano/assets
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use helpers.{usd_name, usd_policy}
use listing_types.{Listing, fee}
use payslip_fixtures.{
  employee, end_time, input, key_address, lock_output, name_of, own_policy, ref,
  start_time, usd_lock_output, usd_vesting_datum, vesting_datum,
}

/// The `listing` hash in the tests, which gives the listing address.
pub const listing_hash =
  #"90909090909090909090909090909090909090909090909090909090"

pub const buyer = #"80808080808080808080808080808080808080808080808080808080"

pub const treasury_key =
  #"70707070707070707070707070707070707070707070707070707070"

/// The seller's stake key: the seller's address carries it.
pub const seller_stake =
  #"60606060606060606060606060606060606060606060606060606060"

pub const fee_bps = 100

pub const buyer_window = 60_000

/// The price of the listed payslip, below the 50 ADA its instance holds.
pub const price = 40_000_000

/// The lovelace that the listing holds next to the payslip.
pub const listing_lovelace = 2_000_000

/// The deadline of the listing: the end of the payslip's period, so the
/// instance's recovery time leaves the buyer the full window.
pub const deadline = end_time

pub fn treasury() -> Address {
  key_address(treasury_key)
}

/// The seller's full address: the employee's payment key and stake key.
pub fn seller() -> Address {
  key_address(employee) |> address.with_delegation_key(seller_stake)
}

pub fn listing_address() -> Address {
  address.from_script(listing_hash)
}

/// The output reference of the listing in the scenarios.
pub fn listing_ref() -> OutputReference {
  ref(0)
}

pub fn listing_datum() -> Listing {
  Listing {
    seller: seller(),
    payslip_name: name_of(0),
    price,
    deadline,
    price_policy: "",
    price_name: "",
  }
}

/// The listing UTxO: the payslip of employee 0 plus ADA, with `datum`.
pub fn listing_output(datum: Listing) -> Output {
  Output {
    address: listing_address(),
    value: assets.from_lovelace(listing_lovelace)
      |> assets.add(own_policy, datum.payslip_name, 1),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

/// The instance of employee 0's payslip, read as a reference input.
pub fn instance_ref_input() -> Input {
  input(ref(2), lock_output(name_of(0), vesting_datum()))
}

/// An output that pays `lovelace` to `to`, tagged with the listing `tag`.
pub fn payment(to: Address, lovelace: Int, tag: OutputReference) -> Output {
  Output {
    address: to,
    value: assets.from_lovelace(lovelace),
    datum: InlineDatum(tag),
    reference_script: None,
  }
}

/// The output that pays `amount` of the price to the seller and gives back
/// the lovelace of the listing.
pub fn seller_payment(amount: Int) -> Output {
  payment(seller(), amount + listing_lovelace, listing_ref())
}

/// The output that takes the bought payslip to the buyer.
pub fn bought_output() -> Output {
  Output {
    address: key_address(buyer),
    value: assets.from_lovelace(2_000_000)
      |> assets.add(own_policy, name_of(0), 1),
    datum: NoDatum,
    reference_script: None,
  }
}

/// A valid transaction that buys the listing with the fee of `bps` basis
/// points: the seller output first, then the treasury output when the fee is
/// positive, then the payslip to the buyer.
pub fn buy_scenario_with(bps: Int) -> Transaction {
  let fee = fee(price, bps)
  let treasury_outputs = if fee > 0 {
    [payment(treasury(), fee, listing_ref())]
  } else {
    []
  }
  Transaction {
    ..placeholder,
    inputs: [
      input(listing_ref(), listing_output(listing_datum())),
      input(
        ref(1),
        Output {
          address: key_address(buyer),
          value: assets.from_lovelace(100_000_000),
          datum: NoDatum,
          reference_script: None,
        },
      ),
    ],
    reference_inputs: [instance_ref_input()],
    outputs: [seller_payment(price - fee), ..treasury_outputs] |> append_bought,
    validity_range: interval.between(start_time, deadline),
    extra_signatories: [buyer],
  }
}

fn append_bought(outputs: List<Output>) -> List<Output> {
  when outputs is {
    [] -> [bought_output()]
    [o, ..rest] -> [o, ..append_bought(rest)]
  }
}

/// A valid transaction that buys the listing with the test fee.
pub fn buy_scenario() -> Transaction {
  buy_scenario_with(fee_bps)
}

/// The listing datum with its price in the stablecoin.
pub fn usd_listing_datum() -> Listing {
  Listing { ..listing_datum(), price_policy: usd_policy, price_name: usd_name }
}

/// An output that pays `amount` of the stablecoin and `lovelace` to `to`,
/// tagged with the listing.
pub fn usd_payment(to: Address, amount: Int, lovelace: Int) -> Output {
  Output {
    ..payment(to, lovelace, listing_ref()),
    value: assets.from_lovelace(lovelace)
      |> assets.add(usd_policy, usd_name, amount),
  }
}

/// The stablecoin instance of employee 0's payslip as a reference input.
pub fn usd_instance_ref_input() -> Input {
  input(ref(2), usd_lock_output(name_of(0), usd_vesting_datum()))
}

/// A valid transaction that buys a listing priced in the stablecoin, with the
/// test fee. The treasury output holds the lovelace the ledger asks for.
pub fn usd_buy_scenario() -> Transaction {
  let fee = fee(price, fee_bps)
  let tx = buy_scenario()
  expect [_, ..rest] = tx.inputs
  Transaction {
    ..tx,
    inputs: [input(listing_ref(), listing_output(usd_listing_datum())), ..rest],
    reference_inputs: [usd_instance_ref_input()],
    outputs: [
      usd_payment(seller(), price - fee, listing_lovelace),
      usd_payment(treasury(), fee, 1_200_000),
      bought_output(),
    ],
  }
}

/// A valid transaction where the seller withdraws the listing.
pub fn withdraw_scenario() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [input(listing_ref(), listing_output(listing_datum()))],
    outputs: [
      Output {
        address: seller(),
        value: assets.from_lovelace(2_000_000)
          |> assets.add(own_policy, name_of(0), 1),
        datum: NoDatum,
        reference_script: None,
      },
    ],
    extra_signatories: [employee],
  }
}

/// The beneficiary of an instance paid to another script.
pub fn other_script_credential() -> address.Credential {
  Script(#"b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1")
}
