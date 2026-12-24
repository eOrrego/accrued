//// Valid `payslip` scenarios for the tests. Each test changes one point of a
//// scenario, so a rejection pins down the rule that catches that change.

use aiken/interval
use cardano/address.{Address, Credential, Inline, Script, VerificationKey}
use cardano/assets.{AssetName, Assets, ada_asset_name, ada_policy_id}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/vesting/types.{VestedAsset, VestingDatum}
use helpers.{mock_settings_input, test_params, usd_name, usd_params, usd_policy}
use payslip_types.{Pay, PayslipRedeemer, Slip, payslip_name}

pub const employer = #"e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0"

/// The employer of a payroll that a team runs: the script of the team.
pub const team: Credential =
  Script(#"e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7e7")

pub const employee = #"d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0"

pub const vesting_hash =
  #"a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0"

/// The `payslip` hash in the tests: its policy id and its stake credential.
pub const own_policy =
  #"b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0"

/// The lower bound of a payment's validity interval, one minute before the
/// period starts.
pub const paid_from = 1_699_999_940_000

pub const start_time = 1_700_000_000_000

pub const end_time = 1_700_000_120_000

/// `end_time` plus the test `min_claim_window`.
pub const recovery_time = 1_700_000_240_000

pub const salary = 50_000_000

pub const seed =
  OutputReference {
    transaction_id: #"c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0",
    output_index: 0,
  }

/// The name of employee `i`'s payslip, whose lock is output `2 * i + 1`.
pub fn name_of(i: Int) -> AssetName {
  payslip_name(seed, 2 * i + 1)
}

pub fn key_address(key: ByteArray) -> Address {
  address.from_verification_key(key)
}

/// The address of the vesting instance tied to payslip `name`.
pub fn instance_address(name: AssetName) -> Address {
  Address {
    payment_credential: Script(vesting_hash),
    stake_credential: Some(Inline(Script(name))),
  }
}

pub fn vesting_datum() -> VestingDatum {
  VestingDatum {
    beneficiary: Script(own_policy),
    locker: VerificationKey(employer),
    vesting: [
      VestedAsset { policy: ada_policy_id, name: ada_asset_name, total: salary },
    ],
    start_time,
    end_time,
    recovery_time,
  }
}

pub fn lock_output(name: AssetName, datum: VestingDatum) -> Output {
  Output {
    address: instance_address(name),
    value: assets.from_lovelace(salary),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

/// The vesting datum of a salary of `salary` units of the stablecoin.
pub fn usd_vesting_datum() -> VestingDatum {
  VestingDatum {
    ..vesting_datum(),
    vesting: [VestedAsset { policy: usd_policy, name: usd_name, total: salary }],
  }
}

/// The lock of a stablecoin salary: the salary plus the ADA the output needs.
pub fn usd_lock_output(name: AssetName, datum: VestingDatum) -> Output {
  Output {
    ..lock_output(name, datum),
    value: assets.from_lovelace(2_000_000)
      |> assets.add(usd_policy, usd_name, salary),
  }
}

pub fn slip_output(name: AssetName) -> Output {
  Output {
    address: key_address(employee),
    value: assets.from_lovelace(1_500_000) |> assets.add(own_policy, name, 1),
    datum: NoDatum,
    reference_script: None,
  }
}

pub fn input(output_reference: OutputReference, output: Output) -> Input {
  Input { output_reference, output }
}

pub fn ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0",
    output_index: index,
  }
}

/// The redeemer that pays `n` employees, with the payslip of employee `i` at
/// output `2 * i` and its lock at output `2 * i + 1`.
pub fn pay_redeemer(n: Int) -> PayslipRedeemer {
  Pay { seed, slips: slips(0, n) }
}

fn slips(from: Int, n: Int) -> List<Slip> {
  if from >= n {
    []
  } else {
    [Slip { lock_ix: 2 * from + 1, slip_ix: 2 * from }, ..slips(from + 1, n)]
  }
}

fn pay_outputs(from: Int, n: Int) -> List<Output> {
  if from >= n {
    []
  } else {
    [
      slip_output(name_of(from)),
      lock_output(name_of(from), vesting_datum()),
      ..pay_outputs(from + 1, n)
    ]
  }
}

fn pay_mint(from: Int, n: Int) -> Assets {
  if from >= n {
    assets.zero
  } else {
    assets.add(pay_mint(from + 1, n), own_policy, name_of(from), 1)
  }
}

/// A valid transaction that pays one period to `n` employees.
pub fn pay_scenario_n(n: Int) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [
      input(
        seed,
        Output {
          address: key_address(employer),
          value: assets.from_lovelace(1_000_000_000),
          datum: NoDatum,
          reference_script: None,
        },
      ),
    ],
    reference_inputs: [mock_settings_input(test_params(False))],
    outputs: pay_outputs(0, n),
    mint: pay_mint(0, n),
    validity_range: interval.between(paid_from, start_time),
    extra_signatories: [employer],
  }
}

/// A valid transaction that pays one period to one employee.
pub fn pay_scenario() -> Transaction {
  pay_scenario_n(1)
}

/// A valid transaction that pays one period to one employee of the payroll of
/// `team`, which approves with a zero withdrawal.
pub fn team_pay_scenario() -> Transaction {
  let datum = VestingDatum { ..vesting_datum(), locker: team }
  Transaction {
    ..pay_scenario(),
    outputs: [slip_output(name_of(0)), lock_output(name_of(0), datum)],
    withdrawals: [Pair(team, 0)],
    extra_signatories: [],
  }
}

fn usd_pay_outputs(from: Int, n: Int) -> List<Output> {
  if from >= n {
    []
  } else {
    [
      slip_output(name_of(from)),
      usd_lock_output(name_of(from), usd_vesting_datum()),
      ..usd_pay_outputs(from + 1, n)
    ]
  }
}

/// A valid transaction that pays one period in the stablecoin to `n`
/// employees.
pub fn usd_pay_scenario_n(n: Int) -> Transaction {
  Transaction {
    ..pay_scenario_n(n),
    reference_inputs: [mock_settings_input(usd_params())],
    outputs: usd_pay_outputs(0, n),
  }
}

/// The vesting instance of payslip `name` as a spent input.
pub fn instance_input(index: Int, name: AssetName) -> Input {
  input(ref(index), lock_output(name, vesting_datum()))
}

/// The holder's wallet UTxO that carries payslip `name`.
pub fn holder_input(index: Int, name: AssetName) -> Input {
  input(ref(index), slip_output(name))
}

/// The zero withdrawal of the `payslip` credential.
pub fn own_credential() -> Credential {
  Script(own_policy)
}

/// A valid transaction where the holder of employee 0's payslip claims from
/// its instance. Settings is not in it, so a paused payroll cannot block it.
pub fn claim_scenario() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [instance_input(0, name_of(0)), holder_input(1, name_of(0))],
    withdrawals: [Pair(own_credential(), 0)],
  }
}
