use aiken/collection/list
use aiken/crypto.{ScriptHash}
use aiken/interval.{Finite}
use aiken/math
use cardano/address.{Address, Inline, Script}
use cardano/assets.{AssetName, PolicyId, ada_policy_id}
use cardano/transaction.{
  Datum, InlineDatum, Output, OutputReference, Transaction, find_input,
}
use contracts_library/authorization.{is_authorized}
use contracts_library/vesting/types.{VestedAsset, VestingDatum}
use listing_types.{Buy, Listing, ListingRedeemer, Withdraw, fee}

// The payslip market. A seller locks a payslip here with a price and a
// deadline. `Buy` pays the seller and the treasury and reads, as a reference
// input, the vesting instance the payslip collects. `Withdraw` gives the
// payslip back to the seller.
//
// The rules are numbered as in spec/listing.md.

validator listing(
  payslip_policy: PolicyId,
  vesting_hash: ScriptHash,
  treasury: Address,
  fee_bps: Int,
  buyer_window: Int,
) {
  spend(
    datum: Option<Listing>,
    redeemer: ListingRedeemer,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect  
        Some(Listing {
          seller,
          payslip_name,
          price,
          deadline,
          price_policy,
          price_name,
        })
      = datum
    when redeemer is {
      Buy -> {
        expect fee_bps >= 0 && fee_bps <= 10_000
        let fee = fee(price, fee_bps)
        let tag: Datum = InlineDatum(own_ref)
        // M2
        expect Some(own_input) = find_input(tx.inputs, own_ref)
        expect
          assets.quantity_of(
            own_input.output.value,
            payslip_policy,
            payslip_name,
          ) >= 1
        // M3
        expect Finite(upper) = tx.validity_range.upper_bound.bound_type
        expect upper <= deadline
        // M4
        expect
          list.any(
            tx.reference_inputs,
            fn(input) {
              collects(
                input.output,
                payslip_policy,
                vesting_hash,
                payslip_name,
                upper,
                buyer_window,
                price_policy,
                price_name,
                price,
              )
            },
          )
        // M1: the seller also gets back the lovelace of the listing.
        let listing_lovelace = assets.lovelace_of(own_input.output.value)
        expect Some(seller_ix) = first_index(
          tx.outputs,
          0,
          fn(o) {
            pays(
              o,
              seller,
              price_policy,
              price_name,
              price - fee,
              listing_lovelace,
              tag,
            )
          },
        )
        // M5
        fee <= 0 || any_other(
          tx.outputs,
          0,
          seller_ix,
          fn(o) { pays(o, treasury, price_policy, price_name, fee, 0, tag) },
        )
      }
      // L1
      Withdraw ->
        is_authorized(
          seller.payment_credential,
          tx.extra_signatories,
          tx.withdrawals,
        )
    }
  }

  else(_) {
    fail
  }
}

/// pays reports whether `output` pays at least `amount` of an asset plus
/// `lovelace` to the address `to`, compared in full, with `tag` as its datum.
/// When the asset is ADA, the output holds at least the sum of both.
fn pays(
  output: Output,
  to: Address,
  policy: PolicyId,
  name: AssetName,
  amount: Int,
  lovelace: Int,
  tag: Datum,
) -> Bool {
  let paid = assets.lovelace_of(output.value)
  and {
    output.address == to,
    output.datum == tag,
    if policy == ada_policy_id {
      paid >= amount + lovelace
    } else {
      paid >= lovelace && assets.quantity_of(output.value, policy, name) >= amount
    },
  }
}

/// collects reports whether `output` is a vesting instance that the holder of
/// the payslip `payslip_name` can collect, with at least `price` of the asset
/// that `price_policy` and `price_name` identify: rule M4. Its recovery time is
/// at least `buyer_window` after the later of its end and the buy's upper
/// bound. An output whose datum is not an inline `VestingDatum` reports
/// `False`.
fn collects(
  output: Output,
  payslip_policy: PolicyId,
  vesting_hash: ScriptHash,
  payslip_name: AssetName,
  upper: Int,
  buyer_window: Int,
  price_policy: PolicyId,
  price_name: AssetName,
  price: Int,
) -> Bool {
  let Output { address, value, datum, .. } = output
  if address.payment_credential == Script(vesting_hash) && address.stake_credential == Some(
    Inline(Script(payslip_name)),
  ) {
    when datum is {
      InlineDatum(raw) ->
        if raw is VestingDatum {
          let  
              VestingDatum {
                beneficiary,
                vesting: bundle,
                start_time,
                end_time,
                recovery_time,
                ..
              }
            = raw
          when bundle is {
            [VestedAsset { policy, name, total }] -> and {
                beneficiary == Script(payslip_policy),
                policy == price_policy,
                name == price_name,
                total > 0,
                start_time < end_time,
                recovery_time >= math.max(end_time, upper) + buyer_window,
                assets.quantity_of(value, policy, name) >= price,
              }
            _ -> False
          }
        } else {
          False
        }
      _ -> False
    }
  } else {
    False
  }
}

/// first_index returns the index of the first element of `xs` that satisfies
/// `p`, counting from `i`.
fn first_index(xs: List<a>, i: Int, p: fn(a) -> Bool) -> Option<Int> {
  when xs is {
    [] -> None
    [x, ..rest] ->
      if p(x) {
        Some(i)
      } else {
        first_index(rest, i + 1, p)
      }
  }
}

/// any_other reports whether an element of `xs` other than the one at index
/// `skip` satisfies `p`, counting from `i`.
fn any_other(xs: List<a>, i: Int, skip: Int, p: fn(a) -> Bool) -> Bool {
  when xs is {
    [] -> False
    [x, ..rest] -> i != skip && p(x) || any_other(rest, i + 1, skip, p)
  }
}
