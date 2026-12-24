use aiken/collection/dict.{Dict}
use aiken/collection/list
use aiken/crypto.{ScriptHash}
use aiken/interval.{Finite}
use aiken/math
use cardano/address.{Credential, Inline, Script, VerificationKey}
use cardano/assets.{AssetName, Assets, PolicyId, ada_policy_id}
use cardano/certificate.{Certificate}
use cardano/transaction.{Datum, InlineDatum, Output, Transaction}
use contracts_library/authorization.{is_authorized}
use contracts_library/vesting/types.{VestedAsset, VestingDatum}
use contracts_library/withdraw_zero.{accept_registration}
use payslip_types.{Burn, Pay, PayslipRedeemer, Slip, payslip_name}
use protocol_settings.{PayrollParams, ProtocolSettings}

// The payroll validator. Its hash is the policy id of the payslips and the
// beneficiary credential of every vesting instance a payroll pays.
//
// `mint` pays a period: one contracts-library vesting lock per employee, with
// the payslip that collects it. `withdraw` authorizes a vesting `Claim` only
// for the holder of each claimed instance's payslip. `publish` lets the
// credential be registered once and never deregistered.
//
// `employer` is a key or a script. A key approves with its signature and a
// script with a zero withdrawal, so a native script makes a team the employer.
//
// The rules are numbered as in spec/payslip.md.

validator payslip(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  vesting_hash: ScriptHash,
  employer: Credential,
) {
  mint(redeemer: PayslipRedeemer, own_policy: PolicyId, tx: Transaction) {
    when redeemer is {
      Pay { seed, slips } -> {
        // P1: Settings is a reference input with a ProtocolSettings value.
        let ProtocolSettings { params } = protocol_settings.read(
          tx,
          settings_policy,
          settings_token_name,
        )
        // P2
        expect !params.paused
        // P3
        expect is_authorized(employer, tx.extra_signatories, tx.withdrawals)
        // P10
        expect list.any(tx.inputs, fn(input) { input.output_reference == seed })
        // P6: the payment has a last valid moment.
        expect Finite(upper) = tx.validity_range.upper_bound.bound_type
        // P9: no output index is used twice.
        expect
          all_distinct(
            list.flat_map(slips, fn(slip) { [slip.lock_ix, slip.slip_ix] }),
          )
        let expected = list.foldl(
          slips,
          dict.empty,
          fn(slip, minted: Dict<AssetName, Int>) {
            let Slip { lock_ix, slip_ix } = slip
            let name = payslip_name(seed, lock_ix)
            expect Some(lock) = list.at(tx.outputs, lock_ix)
            expect
              valid_lock(
                lock,
                name,
                params,
                upper,
                vesting_hash,
                employer,
                own_policy,
              )
            expect Some(slip_output) = list.at(tx.outputs, slip_ix)
            expect valid_slip(slip_output, own_policy, name)
            dict.insert(minted, name, 1)
          },
        )
        // P9: exactly one payslip per slip, and nothing else.
        dict.to_pairs(assets.tokens(tx.mint, own_policy)) == dict.to_pairs(
          expected,
        )
      }
      Burn ->
        dict.foldl(
          assets.tokens(tx.mint, own_policy),
          True,
          fn(_name, quantity, ok) { ok && quantity < 0 },
        )
    }
  }

  withdraw(_redeemer: Data, account: Credential, tx: Transaction) {
    expect Script(own_hash) = account
    list.all(
      tx.inputs,
      fn(input) {
        let Output { address, datum, .. } = input.output
        if address.payment_credential == Script(vesting_hash) && pays_to(
          datum,
          own_hash,
        ) {
          // W1
          expect Some(Inline(Script(name))) = address.stake_credential
          // W2
          list.any(
            tx.inputs,
            fn(other) {
              other.output.address.payment_credential != Script(vesting_hash) && assets.quantity_of(
                other.output.value,
                own_hash,
                name,
              ) > 0
            },
          )
        } else {
          True
        }
      },
    )
  }

  publish(_redeemer: Data, certificate: Certificate, _tx: Transaction) {
    // R1 and R2
    accept_registration(certificate)
  }

  else(_) {
    fail
  }
}

/// valid_lock checks the output that locks one payslip's salary, in a payment
/// valid until `upper`: rules P4 to P7.
fn valid_lock(
  output: Output,
  name: AssetName,
  params: PayrollParams,
  upper: Int,
  vesting_hash: ScriptHash,
  employer: Credential,
  own_policy: PolicyId,
) -> Bool {
  let Output { address, value, datum, reference_script } = output
  // P4
  expect address.payment_credential == Script(vesting_hash)
  expect address.stake_credential == Some(Inline(Script(name)))
  expect InlineDatum(raw) = datum
  expect vesting: VestingDatum = raw
  expect reference_script == None
  let  
      VestingDatum {
        beneficiary,
        locker,
        vesting: bundle,
        start_time,
        end_time,
        recovery_time,
      }
    = vesting
  // P5
  expect locker == employer
  expect beneficiary == Script(own_policy)
  // P6
  expect start_time < end_time && params.min_claim_window > 0
  expect recovery_time >= math.max(end_time, upper) + params.min_claim_window
  // P7
  expect [VestedAsset { policy, name: asset_name, total }] = bundle
  expect policy == params.pay_policy && asset_name == params.pay_name
  expect total > 0 && total <= params.max_per_payslip
  let locked = assets.quantity_of(value, policy, asset_name)
  expect holds_only(value, policy, asset_name, locked)
  locked >= total
}

/// holds_only reports whether `value` holds `quantity` of one asset and no
/// other token. The lovelace of `value` is not checked, since every output
/// holds some.
fn holds_only(
  value: Assets,
  policy: PolicyId,
  name: AssetName,
  quantity: Int,
) -> Bool {
  let tokens = assets.without_lovelace(value)
  if policy == ada_policy_id {
    tokens == assets.zero
  } else {
    tokens == assets.from_asset(policy, name, quantity)
  }
}

/// valid_slip checks the output that receives a payslip: rule P8.
fn valid_slip(output: Output, own_policy: PolicyId, name: AssetName) -> Bool {
  expect VerificationKey(_) = output.address.payment_credential
  assets.quantity_of(output.value, own_policy, name) == 1
}

/// pays_to reports whether `datum` is an inline vesting datum whose
/// beneficiary is the script `own_hash`. A datum that does not decode as a
/// `VestingDatum` reports `False`.
fn pays_to(datum: Datum, own_hash: ScriptHash) -> Bool {
  when datum is {
    InlineDatum(raw) ->
      if raw is VestingDatum {
        raw.beneficiary == Script(own_hash)
      } else {
        False
      }
    _ -> False
  }
}

fn all_distinct(xs: List<Int>) -> Bool {
  when xs is {
    [] -> True
    [x, ..rest] -> !list.has(rest, x) && all_distinct(rest)
  }
}
