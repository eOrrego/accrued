# Payslip protocol

## Overview

An **employer** runs a **payroll**: a Settings instance of the
[contracts-library](https://github.com/input-output-hk/contracts-library) that
holds the payroll parameters, plus the `payslip` validator applied to that
Settings instance and to the employer, who is the holder of one key or a team.

Paying a period takes one transaction. For each **employee** it creates a
linear vesting lock of the contracts-library, which holds that employee's
salary for the period, and mints a **payslip** token that goes to the employee.
The payslip is the right to collect: whoever holds it withdraws what has
vested, at any moment. After the period's `recovery_time`, the employer
recovers whatever was not withdrawn.

## Actors

| Actor    | Role                                                                          |
|----------|-------------------------------------------------------------------------------|
| Employer | Launches the payroll, pays each period, can pause new payments, and recovers what is left after `recovery_time`. |
| Holder   | Whoever holds a payslip: the employee who received it, or anyone it was sold or sent to. Withdraws what has vested. |

## Assets

- **Settings NFT**: identifies the payroll's Settings UTxO. Its datum's
  `current` value is `ProtocolSettings { params: PayrollParams }`.
- **Payslip**: one token under the `payslip` policy per employee and period.
  Its name is `payslip_name(seed, lock_ix) = blake2b_224(serialise(seed) ++
  serialise(lock_ix))`, where `seed` is an input spent by the paying
  transaction, so no name repeats across payments.
- **Instance**: the vesting UTxO that holds one payslip's salary. Its address
  has payment credential `Script(vesting_hash)` and stake credential
  `Script(payslip_name)`, which ties the instance to its payslip.

## Payroll parameters

| Field              | Meaning                                                               |
|--------------------|-----------------------------------------------------------------------|
| `paused`           | While `True`, no period can be paid. Locked salaries are unaffected.  |
| `max_per_payslip`  | The most one payslip may lock, in the smallest unit of the pay asset. |
| `min_claim_window` | The minimum milliseconds to claim a salary, from the later of the period's `end_time` and the payment, until its `recovery_time`. |
| `pay_policy`       | The policy id of the pay asset, empty for ADA.                        |
| `pay_name`         | The asset name of the pay asset, empty for ADA.                       |

A payroll pays every salary in one asset, the pay asset: ADA or one native
token, such as a stablecoin. `max_per_payslip` is an amount of that asset.

The parameters change through the Settings `Propose` and `Apply` actions, so a
change is visible for `apply_delay` before it takes effect.

## Validator `payslip`

Parameters, in order: `settings_policy: PolicyId`, `settings_token_name:
AssetName`, `vesting_hash: ScriptHash` and `employer: Credential`. Its
hash is both the payslip policy id and the beneficiary credential of every
instance it pays.

### `mint`

Redeemer: `Pay { seed: OutputReference, slips: List<Slip> }`, with `Slip {
lock_ix: Int, slip_ix: Int }`, or `Burn`.

`Pay` requires:

| Rule | Condition |
|------|-----------|
| P1  | The Settings UTxO is a reference input holding the Settings NFT, and its `current` value decodes as `ProtocolSettings`. |
| P2  | `params.paused` is `False`. |
| P3  | `employer` approves the transaction: a key signs it, and a script withdraws zero in it. |
| P4  | Each `lock_ix` is an output with payment credential `Script(vesting_hash)`, stake credential `Script(payslip_name)` of that slip's payslip, an inline `VestingDatum` and no reference script. |
| P5  | In that datum, `locker` is `employer` and `beneficiary` is `Script(own policy)`. |
| P6  | The upper bound of the validity interval is finite, `start_time < end_time`, `min_claim_window > 0`, and `recovery_time >= max(end_time, upper bound) + min_claim_window`. |
| P7  | The vesting bundle is a single entry of the pay asset with `0 < total <= max_per_payslip`. The output holds at least `total` of the pay asset and no other token. |
| P8  | Each `slip_ix` is an output that pays exactly one payslip with its name to an address whose payment credential is a verification key. |
| P9  | The transaction mints exactly one payslip per slip under the own policy, with no repeated `lock_ix` or `slip_ix`. |
| P10 | `seed` is an input spent by the transaction. |

P6 counts the window from the payment when the period has already ended, so a
payment never locks a salary that is recoverable, or about to be.

A lock in a token also holds the lovelace the ledger asks of every output. The
datum does not name it, so P7 does not bound it. The off-chain code puts 2.15 ADA
in each lock, and that lovelace goes to whoever takes the last of the salary:
the holder with the final claim, or the employer with the recovery.

`Burn` accepts any transaction where every quantity under the own policy is
negative. Burning a payslip whose instance still holds funds leaves them
uncollectable until `recovery_time`, when the employer recovers them.

### `withdraw`

Authorizes a vesting `Claim` through a zero withdrawal of the own credential.

| Rule | Condition |
|------|-----------|
| W1 | For every spent input with payment credential `Script(vesting_hash)` and an inline `VestingDatum` whose `beneficiary` is `Script(own hash)`, the stake credential of its address is `Script(payslip_name)` for some name. |
| W2 | For every such input, another spent input outside the `vesting_hash` addresses holds the payslip `(own policy, payslip_name)`. A reference input does not count. |

An input at the vesting address whose datum does not decode as `VestingDatum`
is ignored by W1 and W2: the vesting validator rejects it anyway.

### `publish`

| Rule | Condition |
|------|-----------|
| R1 | Registering the own stake credential is accepted. |
| R2 | Any other certificate on the own credential fails, deregistration included. |

The credential is registered once per payroll, in the transaction that
launches its Settings instance.

## Employer

`employer` is the same credential everywhere: P3 asks it to approve each
payment, P5 makes it the `locker` that recovers each instance, and the
launch of the payroll makes it the Settings credential that proposes and
applies changes.

A team is a native script, `atLeast required` of the keys of its members. It
approves with a zero withdrawal, which the ledger accepts only with that many
of their signatures, so paying, pausing and recovering all need them. The
ledger checks withdrawals before certificates, so the credential of a team is
registered in an earlier transaction than its first approval.

The off-chain code names the members who approve as required signers. A member
reads the transaction before signing it, and `readApproval` refuses one that:

- does anything besides a single action of the payroll;
- still misses a signature that does more than approve, such as one that spends
  from another address of the member's wallet;
- pays a payslip with two locks, or with a lock that holds another amount than
  its datum says;
- never expires, or has a fee over 5 ADA.

It reads the body of the transaction and not its redeemers, because a signature
covers only the body.

## Transactions

| Transaction       | Approved by | What it does |
|-------------------|-------------|--------------|
| Register a team   | Anyone    | Registers the stake credential of a team, once and before its first payroll. |
| Launch a payroll  | Employer  | Launches the Settings instance with the parameters and registers the `payslip` stake credential. |
| Pay a period      | Employer  | Spends `seed`, reads Settings as a reference input, and creates one instance and one payslip per employee. |
| Withdraw          | Holder    | Spends the instance with the vesting `Claim`, spends the input that holds the payslip, and withdraws zero from `payslip`. |
| Recover           | Employer  | Spends the instance with the vesting `Cancel` after `recovery_time`. |
| Pause or unpause  | Employer  | Proposes and then applies new parameters with `paused` changed. |

## Invariants

| Invariant | Rules |
|-----------|-------|
| An instance's funds leave only towards the holder of its payslip, or towards the employer after `recovery_time`. | W1, W2, vesting `Claim` and `Cancel` |
| Every instance born with a payslip can be collected: a well-formed datum, the full funds and a real window before recovery. | P4 to P7 |
| A payslip collects only its own instance. | W1, W2 |
| Pausing stops new payments and never locked salaries. | P2. `withdraw` does not read Settings. |
| The link between an instance and its payslip never changes. | The vesting validator requires the same address on every continuing output. |
| The credential that authorizes withdrawals is never deregistered. | R2 |

The stake credential of an instance is `Script(payslip_name)`, and no script
can have that hash: a script hash preimage starts with a version byte from
`0x00` to `0x03`, while the preimage of `payslip_name` starts with `0xd8`, the
CBOR tag of a constructor.

## Known limits

- One payslip per employee and period is not enforced. An employer that pays
  twice pays twice.
- Anyone can create UTxOs at an instance's address. Readers ignore an instance
  that breaks P4 to P7 in a way its UTxO shows: its address, its parties, its
  schedule, its tokens, or a balance below what its salary is still to accrue.
  They do not compare it with the Settings values, which can change after a
  payment.
- The locked ADA is not delegated.
- The members of a team, and how many of them approve, never change. A team that
  changes launches another payroll.
- The ledger accepts a withdrawal only for the whole balance of its account, and
  the off-chain code always withdraws zero. Someone who gives up the 500 ADA
  deposit of a stake pool can send it to the account of a payroll or of a team
  as its reward. Claims, or the actions of that team, then wait for a
  transaction that withdraws that balance. The contracts accept one.
- A holder who claims part of a salary in a token builds the output that
  returns the rest. The contract fixes the salary left in it and not its
  lovelace, so a holder can take the lovelace above the ledger's minimum
  before the end.
- The issuer of the pay asset is trusted. A token whose issuer can freeze or
  reissue it carries that risk into the salary.
- `withdraw` also accepts a transaction without inputs under W1. Only a
  contract that names `Script(own hash)` as its authorizer for something other
  than a vesting `Claim` relies on it, and the payroll has none.
