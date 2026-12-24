use aiken/collection/list
use aiken/fuzz
use aiken/interval
use cardano/address.{Address, Credential, Inline, Script, VerificationKey}
use cardano/assets
use cardano/certificate.{
  DelegateBlockProduction, DelegateCredential, RegisterCredential,
  UnregisterCredential,
}
use cardano/transaction.{InlineDatum, NoDatum, Output, Transaction, placeholder}
use contracts_library/vesting/types.{VestedAsset, VestingDatum}
use helpers.{
  mock_settings_input, test_max_per_payslip, test_min_claim_window, test_params,
  usd_name, usd_params, usd_policy,
}
use payslip
use payslip_fixtures.{
  claim_scenario, employer, end_time, holder_input, input, instance_input,
  lock_output, name_of, own_credential, own_policy, paid_from, pay_redeemer,
  pay_scenario, pay_scenario_n, recovery_time, ref, salary, seed, slip_output,
  team, team_pay_scenario, usd_lock_output, usd_pay_scenario_n,
  usd_vesting_datum, vesting_datum, vesting_hash,
}
use payslip_types.{Burn, Pay, PayslipRedeemer, Slip, payslip_name}
use protocol_settings.{PayrollParams}

// --- Runners -----------------------------------------------------------------

fn run_mint_of(
  employer: Credential,
  redeemer: PayslipRedeemer,
  tx: Transaction,
) -> Bool {
  payslip.payslip.mint(
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    vesting_hash,
    employer,
    redeemer,
    own_policy,
    tx,
  )
}

fn run_mint(redeemer: PayslipRedeemer, tx: Transaction) -> Bool {
  run_mint_of(VerificationKey(employer), redeemer, tx)
}

fn run_pay(tx: Transaction) -> Bool {
  run_mint(pay_redeemer(1), tx)
}

fn run_team_pay(tx: Transaction) -> Bool {
  run_mint_of(team, pay_redeemer(1), tx)
}

fn run_claim(tx: Transaction) -> Bool {
  payslip.payslip.withdraw(
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    vesting_hash,
    VerificationKey(employer),
    Void,
    own_credential(),
    tx,
  )
}

fn run_publish(certificate: certificate.Certificate) -> Bool {
  payslip.payslip.publish(
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    vesting_hash,
    VerificationKey(employer),
    Void,
    certificate,
    placeholder,
  )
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

/// The single-employee pay scenario with its lock datum replaced.
fn pay_with_datum(datum: VestingDatum) -> Transaction {
  pay_scenario() |> with_output(1, lock_output(name_of(0), datum))
}

/// The single-employee pay scenario with the lock output changed by `f`.
fn pay_with_lock(f: fn(Output) -> Output) -> Transaction {
  let lock = lock_output(name_of(0), vesting_datum())
  pay_scenario() |> with_output(1, f(lock))
}

/// The single-employee stablecoin scenario with the lock output `lock`.
fn usd_pay_with_lock(lock: Output) -> Transaction {
  usd_pay_scenario_n(1) |> with_output(1, lock)
}

fn with_params(tx: Transaction, params: PayrollParams) -> Transaction {
  Transaction { ..tx, reference_inputs: [mock_settings_input(params)] }
}

// --- Pay: accepted -----------------------------------------------------------

test pay_accepts_valid_scenario() {
  run_pay(pay_scenario())
}

test pay_accepts_two_employees() {
  run_mint(pay_redeemer(2), pay_scenario_n(2))
}

test prop_pay_accepts_n_employees(n via fuzz.int_between(1, 8)) {
  run_mint(pay_redeemer(n), pay_scenario_n(n))
}

test pay_accepts_token_salary() {
  run_pay(usd_pay_scenario_n(1))
}

test prop_pay_accepts_n_token_salaries(n via fuzz.int_between(1, 8)) {
  run_mint(pay_redeemer(n), usd_pay_scenario_n(n))
}

// --- Pay: rejected, one rule each --------------------------------------------

test rejects_without_settings() fail {
  run_pay(Transaction { ..pay_scenario(), reference_inputs: [] })
}

test rejects_when_paused() fail {
  run_pay(pay_scenario() |> with_params(test_params(True)))
}

test rejects_without_employer_signature() fail {
  run_pay(Transaction { ..pay_scenario(), extra_signatories: [] })
}

// A payroll whose employer is a script, as the native script of a team.

test team_pays_with_its_withdrawal() {
  run_team_pay(team_pay_scenario())
}

test rejects_team_without_its_withdrawal() fail {
  run_team_pay(Transaction { ..team_pay_scenario(), withdrawals: [] })
}

test rejects_team_with_the_withdrawal_of_another_script() fail {
  run_team_pay(
    Transaction {
      ..team_pay_scenario(),
      withdrawals: [Pair(own_credential(), 0)],
    },
  )
}

// The signature of a key whose hash equals the script's does not approve.
test rejects_team_with_a_signature_only() fail {
  expect Script(hash) = team
  run_team_pay(
    Transaction {
      ..team_pay_scenario(),
      withdrawals: [],
      extra_signatories: [hash],
    },
  )
}

// The withdrawal of a stake key whose hash equals the script's does not approve.
test rejects_team_with_the_withdrawal_of_a_key() fail {
  expect Script(hash) = team
  run_team_pay(
    Transaction {
      ..team_pay_scenario(),
      withdrawals: [Pair(VerificationKey(hash), 0)],
    },
  )
}

test rejects_team_lock_owned_by_one_member() fail {
  run_team_pay(
    Transaction {
      ..team_pay_scenario(),
      outputs: pay_scenario().outputs,
      extra_signatories: [employer],
    },
  )
}

test rejects_key_lock_owned_by_the_script_of_the_same_hash() fail {
  run_pay(
    pay_with_datum(VestingDatum { ..vesting_datum(), locker: Script(employer) }),
  )
}

test rejects_lock_at_other_script() fail {
  run_pay(
    pay_with_lock(
      fn(o) {
        Output {
          ..o,
          address: Address {
            ..o.address,
            payment_credential: Script(
              #"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
            ),
          },
        }
      },
    ),
  )
}

test rejects_lock_with_other_stake() fail {
  run_pay(
    pay_with_lock(
      fn(o) {
        Output {
          ..o,
          address: Address {
            ..o.address,
            stake_credential: Some(Inline(Script(payslip_name(seed, 7)))),
          },
        }
      },
    ),
  )
}

test rejects_lock_without_inline_datum() fail {
  run_pay(pay_with_lock(fn(o) { Output { ..o, datum: NoDatum } }))
}

test rejects_lock_with_reference_script() fail {
  run_pay(
    pay_with_lock(
      fn(o) {
        Output {
          ..o,
          reference_script: Some(
            #"a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2",
          ),
        }
      },
    ),
  )
}

test rejects_foreign_locker() fail {
  run_pay(
    pay_with_datum(
      VestingDatum {
        ..vesting_datum(),
        locker: VerificationKey(
          #"e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1e1",
        ),
      },
    ),
  )
}

test rejects_key_beneficiary() fail {
  run_pay(
    pay_with_datum(
      VestingDatum {
        ..vesting_datum(),
        beneficiary: VerificationKey(payslip_fixtures.employee),
      },
    ),
  )
}

test rejects_start_after_end() fail {
  run_pay(
    pay_with_datum(VestingDatum { ..vesting_datum(), start_time: end_time + 1 }),
  )
}

test rejects_period_without_length() fail {
  run_pay(
    pay_with_datum(VestingDatum { ..vesting_datum(), start_time: end_time }),
  )
}

test pay_accepts_shortest_window() {
  let params = PayrollParams { ..test_params(False), min_claim_window: 1 }
  run_pay(
    pay_with_datum(
      VestingDatum { ..vesting_datum(), recovery_time: end_time + 1 },
    )
      |> with_params(params),
  )
}

test rejects_payroll_without_claim_window() fail {
  let params = PayrollParams { ..test_params(False), min_claim_window: 0 }
  run_pay(pay_scenario() |> with_params(params))
}

test rejects_payroll_with_negative_claim_window() fail {
  let params = PayrollParams {
    ..test_params(False),
    min_claim_window: -1_000_000,
  }
  run_pay(pay_scenario() |> with_params(params))
}

test rejects_short_recovery_window() fail {
  run_pay(
    pay_with_datum(
      VestingDatum { ..vesting_datum(), recovery_time: recovery_time - 1 },
    ),
  )
}

// The window counts from the payment's upper bound when the period has already
// ended, so a payment cannot lock a salary that is about to be recoverable.
test pay_accepts_past_end_with_full_window() {
  let upper = end_time + 60_000
  run_pay(
    Transaction {
      ..pay_with_datum(
        VestingDatum {
          ..vesting_datum(),
          recovery_time: upper + test_min_claim_window,
        },
      ),
      validity_range: interval.between(end_time, upper),
    },
  )
}

test rejects_already_recoverable_period() fail {
  run_pay(
    Transaction {
      ..pay_scenario(),
      validity_range: interval.between(recovery_time, recovery_time + 60_000),
    },
  )
}

test rejects_short_window_after_end() fail {
  let upper = end_time + 60_000
  run_pay(
    Transaction {
      ..pay_with_datum(
        VestingDatum {
          ..vesting_datum(),
          recovery_time: upper + test_min_claim_window - 1,
        },
      ),
      validity_range: interval.between(end_time, upper),
    },
  )
}

test rejects_pay_without_upper_bound() fail {
  run_pay(
    Transaction { ..pay_scenario(), validity_range: interval.after(paid_from) },
  )
}

test rejects_token_bundle() fail {
  run_pay(
    pay_with_datum(
      VestingDatum {
        ..vesting_datum(),
        vesting: [
          VestedAsset {
            policy: #"a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3",
            name: "token",
            total: salary,
          },
        ],
      },
    ),
  )
}

/// A payment that locks `total` lovelace, with a value that covers it.
fn pay_with_total(total: Int) -> Transaction {
  let datum = VestingDatum {
    ..vesting_datum(),
    vesting: [
      VestedAsset {
        policy: assets.ada_policy_id,
        name: assets.ada_asset_name,
        total,
      },
    ],
  }
  let lock = Output {
    ..lock_output(name_of(0), datum),
    value: assets.from_lovelace(test_max_per_payslip),
  }
  pay_scenario() |> with_output(1, lock)
}

test pay_accepts_lowest_and_highest_total() {
  and {
    run_pay(pay_with_total(1)),
    run_pay(pay_with_total(test_max_per_payslip)),
  }
}

test rejects_zero_total() fail {
  run_pay(pay_with_total(0))
}

test rejects_total_over_max() fail {
  let total = test_max_per_payslip + 1
  let datum = VestingDatum {
    ..vesting_datum(),
    vesting: [
      VestedAsset {
        policy: assets.ada_policy_id,
        name: assets.ada_asset_name,
        total,
      },
    ],
  }
  let lock = Output {
    ..lock_output(name_of(0), datum),
    value: assets.from_lovelace(total),
  }
  run_pay(pay_scenario() |> with_output(1, lock))
}

test rejects_underfunded_lock() fail {
  run_pay(
    pay_with_lock(
      fn(o) { Output { ..o, value: assets.from_lovelace(salary - 1) } },
    ),
  )
}

test rejects_lock_with_other_tokens() fail {
  run_pay(
    pay_with_lock(
      fn(o) {
        Output {
          ..o,
          value: o.value
            |> assets.add(
                #"a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4",
                "extra",
                1,
              ),
        }
      },
    ),
  )
}

// The payroll pays in the stablecoin, and the lock holds and names ADA.
test rejects_lock_in_other_asset() fail {
  run_pay(pay_scenario() |> with_params(usd_params()))
}

// The lock holds and names a token with the stablecoin's name under another
// policy.
test rejects_lock_with_same_name_other_policy() fail {
  let policy = #"51515151515151515151515151515151515151515151515151515151"
  let datum = VestingDatum {
    ..vesting_datum(),
    vesting: [VestedAsset { policy, name: usd_name, total: salary }],
  }
  run_pay(
    usd_pay_with_lock(
      Output {
        ..lock_output(name_of(0), datum),
        value: assets.from_lovelace(2_000_000)
          |> assets.add(policy, usd_name, salary),
      },
    ),
  )
}

// The lock holds and names a token of the stablecoin's policy under another
// name.
test rejects_lock_with_same_policy_other_name() fail {
  let datum = VestingDatum {
    ..vesting_datum(),
    vesting: [VestedAsset { policy: usd_policy, name: "other", total: salary }],
  }
  run_pay(
    usd_pay_with_lock(
      Output {
        ..lock_output(name_of(0), datum),
        value: assets.from_lovelace(2_000_000)
          |> assets.add(usd_policy, "other", salary),
      },
    ),
  )
}

test rejects_underfunded_token_lock() fail {
  run_pay(
    usd_pay_with_lock(
      Output {
        ..usd_lock_output(name_of(0), usd_vesting_datum()),
        value: assets.from_lovelace(2_000_000)
          |> assets.add(usd_policy, usd_name, salary - 1),
      },
    ),
  )
}

// The lock holds the salary in lovelace and none of the stablecoin.
test rejects_token_lock_funded_with_ada() fail {
  run_pay(
    usd_pay_with_lock(
      Output {
        ..usd_lock_output(name_of(0), usd_vesting_datum()),
        value: assets.from_lovelace(salary),
      },
    ),
  )
}

test rejects_token_lock_with_extra_token() fail {
  let lock = usd_lock_output(name_of(0), usd_vesting_datum())
  run_pay(
    usd_pay_with_lock(
      Output { ..lock, value: lock.value |> assets.add(usd_policy, "extra", 1) },
    ),
  )
}

test rejects_token_total_over_max() fail {
  let total = test_max_per_payslip + 1
  let datum = VestingDatum {
    ..vesting_datum(),
    vesting: [VestedAsset { policy: usd_policy, name: usd_name, total }],
  }
  run_pay(
    usd_pay_with_lock(
      Output {
        ..lock_output(name_of(0), datum),
        value: assets.from_lovelace(2_000_000)
          |> assets.add(usd_policy, usd_name, total),
      },
    ),
  )
}

test rejects_wrong_payslip_name() fail {
  run_pay(pay_scenario() |> with_output(0, slip_output(payslip_name(seed, 7))))
}

test rejects_slip_to_script_address() fail {
  let slip = Output {
    ..slip_output(name_of(0)),
    address: address.from_script(
      #"a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5",
    ),
  }
  run_pay(pay_scenario() |> with_output(0, slip))
}

test rejects_extra_mint() fail {
  let tx = pay_scenario()
  run_pay(
    Transaction { ..tx, mint: tx.mint |> assets.add(own_policy, "extra", 1) },
  )
}

test rejects_repeated_lock_ix() fail {
  let slip = Slip { lock_ix: 1, slip_ix: 0 }
  run_mint(Pay { seed, slips: [slip, slip] }, pay_scenario())
}

test rejects_repeated_slip_ix() fail {
  // Both payslips go to output 0, which then carries both.
  let tx = pay_scenario_n(2)
  let shared = Output {
    ..slip_output(name_of(0)),
    value: slip_output(name_of(0)).value
      |> assets.add(own_policy, name_of(1), 1),
  }
  run_mint(
    Pay {
      seed,
      slips: [Slip { lock_ix: 1, slip_ix: 0 }, Slip { lock_ix: 3, slip_ix: 0 }],
    },
    tx |> with_output(0, shared),
  )
}

// The employer's wallet can add inputs after the seed.
test pay_accepts_inputs_besides_the_seed() {
  let tx = pay_scenario()
  expect [spent] = tx.inputs
  run_pay(Transaction { ..tx, inputs: [input(ref(5), spent.output), spent] })
}

test rejects_unspent_seed() fail {
  let tx = pay_scenario()
  expect [spent] = tx.inputs
  run_pay(Transaction { ..tx, inputs: [input(ref(5), spent.output)] })
}

// --- Burn --------------------------------------------------------------------

test burn_accepts_negative() {
  run_mint(
    Burn,
    Transaction {
      ..placeholder,
      mint: assets.from_asset(own_policy, name_of(0), -1),
    },
  )
}

test burn_rejects_positive_mint() fail {
  run_mint(
    Burn,
    Transaction {
      ..placeholder,
      mint: assets.from_asset(own_policy, name_of(0), -1)
        |> assets.add(own_policy, name_of(1), 1),
    },
  )
}

// --- Withdraw ----------------------------------------------------------------

test claim_accepts_with_payslip() {
  run_claim(claim_scenario())
}

/// The claim scenario with one more input, which no payslip covers.
fn claim_with_input(output: Output) -> Transaction {
  let tx = claim_scenario()
  Transaction { ..tx, inputs: [input(ref(7), output), ..tx.inputs] }
}

// The rule covers the instances of this payroll only. Another vesting UTxO in
// the same transaction answers to its own beneficiary.
test claim_ignores_instance_of_other_beneficiary() {
  let datum = VestingDatum {
    ..vesting_datum(),
    beneficiary: VerificationKey(payslip_fixtures.employee),
  }
  run_claim(claim_with_input(lock_output(name_of(3), datum)))
}

test claim_ignores_vesting_input_with_other_datum() {
  let output = lock_output(name_of(3), vesting_datum())
  run_claim(claim_with_input(Output { ..output, datum: InlineDatum(42) }))
}

test claim_ignores_vesting_input_without_datum() {
  let output = lock_output(name_of(3), vesting_datum())
  run_claim(claim_with_input(Output { ..output, datum: NoDatum }))
}

// The datum names this payroll, but the UTxO is not at the vesting script.
test claim_ignores_vesting_datum_at_other_address() {
  let output = lock_output(name_of(3), vesting_datum())
  run_claim(
    claim_with_input(
      Output {
        ..output,
        address: payslip_fixtures.key_address(payslip_fixtures.employee),
      },
    ),
  )
}

test rejects_instance_with_other_stake() fail {
  let instance = input(
    ref(0),
    Output {
      ..lock_output(name_of(0), vesting_datum()),
      address: Address {
        payment_credential: Script(vesting_hash),
        stake_credential: Some(Inline(VerificationKey(name_of(0)))),
      },
    },
  )
  run_claim(
    Transaction {
      ..claim_scenario(),
      inputs: [instance, holder_input(1, name_of(0))],
    },
  )
}

test rejects_claim_without_payslip() fail {
  run_claim(
    Transaction { ..claim_scenario(), inputs: [instance_input(0, name_of(0))] },
  )
}

test rejects_payslip_as_reference_input() fail {
  run_claim(
    Transaction {
      ..claim_scenario(),
      inputs: [instance_input(0, name_of(0))],
      reference_inputs: [holder_input(1, name_of(0))],
    },
  )
}

test rejects_payslip_of_other_instance() fail {
  run_claim(
    Transaction {
      ..claim_scenario(),
      inputs: [
        instance_input(0, name_of(0)),
        instance_input(1, name_of(1)),
        holder_input(2, name_of(0)),
      ],
    },
  )
}

/// A claim over one instance per entry of `present`, where entry `i` says
/// whether the payslip of instance `i` is spent too. The withdrawal is
/// authorized exactly when every instance has its payslip.
test prop_claim_authorized_iff_every_instance_has_its_payslip(
  present via fuzz.list_between(fuzz.bool(), 1, 4),
) {
  let instances = list.indexed_map(
    present,
    fn(i, _) { instance_input(i, name_of(i)) },
  )
  let payslips = list.indexed_map(
    present,
    fn(i, has) {
      if has {
        Some(holder_input(10 + i, name_of(i)))
      } else {
        None
      }
    },
  )
    |> list.filter_map(fn(x) { x })
  let tx = Transaction {
    ..claim_scenario(),
    inputs: list.concat(instances, payslips),
  }
  let authorized = if list.all(present, fn(has) { has }) {
    run_claim(tx)
  } else {
    !run_claim(tx)
  }
  authorized
}

// --- Publish -----------------------------------------------------------------

test publish_accepts_registration() {
  run_publish(
    RegisterCredential { credential: own_credential(), deposit: Never },
  )
}

test rejects_deregistration() fail {
  run_publish(
    UnregisterCredential { credential: own_credential(), refund: Never },
  )
}

test rejects_delegation() fail {
  run_publish(
    DelegateCredential {
      credential: own_credential(),
      delegate: DelegateBlockProduction {
        stake_pool: #"a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6",
      },
    },
  )
}
