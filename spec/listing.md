# Listing protocol

## Overview

A **seller** who holds a payslip can sell it before the salary has accrued.
The seller locks the payslip at the `listing` address with a price and a
deadline. A **buyer** takes it by paying the price: the seller receives the
price minus the protocol fee, the **treasury** receives the fee, and the
payslip goes wherever the buyer's transaction sends it. Until someone buys it,
the seller can take the payslip back.

The buyer needs to know that the payslip is worth what it costs. Every buy
reads, as a reference input, the vesting instance the payslip collects, and
`listing` checks that this instance pays at least the price to whoever holds
the payslip, with time left to collect it.

## Actors

| Actor    | Role |
|----------|------|
| Seller   | Holds a payslip, lists it with a price and a deadline, and can withdraw it while it is listed. |
| Buyer    | Pays the price and receives the payslip. Builds and signs the buying transaction. |
| Treasury | The address that receives the protocol fee. It signs nothing. |

## Assets

- **Payslip**: a token under the `payslip` policy of a payroll, as in
  [payslip.md](payslip.md).
- **Listing**: a UTxO at the `listing` address that holds a payslip, with an
  inline `Listing` datum.
- **Instance**: the vesting UTxO that the payslip collects. Its address has
  payment credential `Script(vesting_hash)` and stake credential
  `Script(payslip_name)`.

## Validator `listing`

Parameters, in order: `payslip_policy: PolicyId`, `vesting_hash: ScriptHash`,
`treasury: Address`, `fee_bps: Int` and `buyer_window: Int`. They are fixed
when the market is deployed, so nobody can change the fee of a deployed
market.

Datum: `Listing { seller: Address, payslip_name: AssetName, price: Int,
deadline: Int, price_policy: PolicyId, price_name: AssetName }`. Times are
POSIX milliseconds. `price_policy` and `price_name` identify the asset of the
price, both empty for ADA, and `price` is an amount in its smallest unit. The
price and the fee are paid in that asset.

The fee is `fee(price, fee_bps) = price * fee_bps / 10_000`, with integer
division. `Buy` fails when `fee_bps` is outside `0..=10_000`.

### `spend` with `Buy`

| Rule | Condition |
|------|-----------|
| M1 | An output pays at least `price - fee` of the price asset, plus all the lovelace the listing input holds, to the address `seller`, compared in full, payment and stake credentials. It holds as inline datum the output reference of the listing input. When the price is in ADA, the output holds at least the sum of both. |
| M2 | The listing input holds the payslip `(payslip_policy, payslip_name)`. |
| M3 | The upper bound of the validity interval is finite and not after `deadline`. |
| M4 | A reference input is an instance that the payslip can collect: payment credential `Script(vesting_hash)`, stake credential `Script(payslip_name)`, an inline `VestingDatum` with `beneficiary` equal to `Script(payslip_policy)`, a vesting bundle of a single entry of the price asset with `total > 0`, `start_time < end_time`, and `recovery_time >= max(end_time, upper bound) + buyer_window`. It holds at least `price` of the price asset. |
| M5 | If `fee > 0`, an output other than the one of M1 pays at least `fee` of the price asset to `treasury`, with the same inline datum as M1. |

The inline datum of M1 and M5 is the output reference of the listing input,
which no other listing has. So one payment never covers two listings spent in
the same transaction.

### `spend` with `Withdraw`

| Rule | Condition |
|------|-----------|
| L1 | The payment credential of `seller` authorizes the transaction, with the authorization check of the contracts-library: a signature for a key, or a withdrawal of the credential for a script. |

## What M4 guarantees

Every UTxO that passes M4 holds at least `price` of the price asset that the holder of
the payslip collects in full between `end_time` and `recovery_time`, a span of
at least `buyer_window`. This holds for an instance the employer created and
for one anybody else created, so no authenticity token is needed. If the
seller collects what has accrued before the buy, the reference input is
already spent and the buy fails.

M4 does not bound how long remains until `end_time`, nor whether the `total`
of the datum matches what the UTxO holds: in an instance that the employer did
not create, the datum can declare more than there is. The buyer reads the
value of the UTxO and its `end_time` before signing, and the buying
transaction fixes by reference the instance the buyer read.

`Buy` does not fix where the payslip goes. The buyer builds and signs the
transaction and chooses the destination. If a third party runs `Buy`, it pays
the full price and the seller is paid all the same.

M4 also ties the asset of the price to the asset of the salary. A seller who
creates an instance of a worthless token can only ask for that same token, so
the buyer reads the asset of the price before signing.

M1 returns to the seller the lovelace that the listing holds next to the
payslip, so a buyer pays the price and keeps nothing that belongs to the
seller. Nothing bounds `price` below: a listing with a price of zero or less
only costs its own seller, and the off-chain code neither creates nor lists
one.

The output of M5 meets the ledger's minimum ADA. The off-chain code sends at
least 1.5 ADA to the treasury. With a price in ADA below 150 ADA, 1% is below
that amount and the buyer adds the difference. With a price in a token, the
buyer adds the 1.5 ADA to the fee.

## Transactions

| Transaction | Signed by | What it does |
|-------------|-----------|--------------|
| List        | Seller    | Sends the payslip to the `listing` address with an inline `Listing` datum. |
| Buy         | Buyer     | Spends the listing with `Buy`, reads the instance as a reference input, pays the seller and the treasury, and takes the payslip. |
| Withdraw    | Seller    | Spends the listing with `Withdraw` and takes the payslip back. |

## Invariants

| Invariant | Rules |
|-----------|-------|
| The buyer receives funds that the payslip can collect, at least the price. | M4 |
| The seller is paid at their exact address, once per listing, and gets back the lovelace of the listing. | M1 |
| The fee does not change for a deployed market, and nobody administers it. | Parameters of `listing`, M5 |
| Only the seller takes back a listed payslip without paying. | M1 to M5 for `Buy`, L1 for `Withdraw` |
