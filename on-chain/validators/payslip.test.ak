use aiken/collection/list
use aiken/fuzz
use cardano/address.{Address, Inline, Script, VerificationKey}
use cardano/assets
use cardano/certificate.{
  DelegateBlockProduction, DelegateCredential, RegisterCredential,
  UnregisterCredential,
}
use cardano/transaction.{NoDatum, Output, Transaction, placeholder}
use contracts_library/vesting/types.{VestedAsset, VestingDatum}
use helpers.{mock_settings_input, test_max_per_payslip, test_params}
use payslip
use payslip_fixtures.{
  claim_scenario, employer, end_time, holder_input, input, instance_input,
  lock_output, name_of, own_credential, own_policy, pay_redeemer, pay_scenario,
  pay_scenario_n, recovery_time, ref, salary, seed, slip_output, vesting_datum,
  vesting_hash,
}
use payslip_types.{Burn, Pay, PayslipRedeemer, Slip, payslip_name}
use protocol_settings.{PayrollParams}

// --- Runners -----------------------------------------------------------------

fn run_mint(redeemer: PayslipRedeemer, tx: Transaction) -> Bool {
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

fn run_pay(tx: Transaction) -> Bool {
  run_mint(pay_redeemer(1), tx)
}

fn run_claim(tx: Transaction) -> Bool {
  payslip.payslip.withdraw(
    helpers.test_settings_policy,
    helpers.test_settings_token_name,
    vesting_hash,
    employer,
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
    employer,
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

test rejects_recovery_equal_to_end() fail {
  let params = PayrollParams { ..test_params(False), min_claim_window: 0 }
  run_pay(
    pay_with_datum(VestingDatum { ..vesting_datum(), recovery_time: end_time })
      |> with_params(params),
  )
}

test rejects_short_recovery_window() fail {
  run_pay(
    pay_with_datum(
      VestingDatum { ..vesting_datum(), recovery_time: recovery_time - 1 },
    ),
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
