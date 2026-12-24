<h1 align="center">accrued</h1>

<p align="center"><b>Get paid every second.</b> Earned wages on Cardano, claimed as they accrue or sold to get the rest today.</p>

<p align="center">
  <a href="https://accrued.plslab.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.gif">
      <img src="docs/img/hero-light.gif" alt="accrued. Get paid every second. A payslip of the demo payroll on preprod, with its salary accruing second by second." width="840">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://accrued.plslab.dev"><b>Live demo</b></a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#try-to-break-it">Try to break it</a> ·
  <a href="#deployed-on-preprod">Deployed on preprod</a> ·
  <a href="#security">Security</a> ·
  <a href="pitch.pdf">Pitch</a>
</p>

<p align="center">
  <a href="https://github.com/eOrrego/accrued/actions/workflows/ci.yml"><img src="https://github.com/eOrrego/accrued/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
</p>

An employer locks a pay period's salary, in a stablecoin or in ADA, in a ContractsLibrary vesting contract, and the employee withdraws what they have earned at any moment, second by second. The right to collect is a payslip token: whoever holds it collects, so an employee can sell the rest of a period to an investor at a discount and get the money today. The protocol earns a fee on every payslip sale.

The payslip above is real: the demo payroll paid 100 test ADA over 30 days on preprod, and the [live demo](https://accrued.plslab.dev) reads it from the chain without a wallet.

Early pay is a proven need. In 2022 about 10 million workers in the US used earned wage access to get over USD 31.9 billion before payday, from apps that front the money and wait for payday to get it back ([CFPB, July 2024](https://www.consumerfinance.gov/data-research/research-reports/data-spotlight-developments-in-the-paycheck-advance-market/)). With accrued nobody fronts the money: the salary is already locked when the payslip exists, so the worker sells the rest of the period instead of borrowing against it.

## Ana sells the rest of her month

An example with round numbers: Ana designs for a client abroad who pays her 1,000 tUSDM over 30 days through accrued. On day 10 she has claimed 333, and her rent is due.

1. She lists her payslip, with 667 tUSDM still to accrue, for 640.
2. An investor buys it. Ana gets 633.60 tUSDM today, and the market keeps 6.40.
3. The investor claims the 667 tUSDM as they accrue and earns 27 over the 20 days left.

Nobody lent anything and nobody checked Ana's credit: the salary was locked before the sale, and the contract pays whoever holds the payslip. The buy reads that salary from the chain and fails if it holds less than the price, or if the investor would have less than seven days to claim it after the period.

Selling a salary has rules in each country. In some, an employee cannot assign wages, so accrued starts with contractors.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/how-dark.webp">
  <img src="docs/img/how-light.webp" alt="A payment flows from the employer to the vesting contract, the payslip and the market. 1. The employer pays a period: one transaction locks every salary in a vesting contract and mints a payslip for each employee. 2. The salary accrues every second: the contract releases it in proportion to the time that has passed, and what nobody claims goes back to the employer after the period. 3. The employee claims it, or sells it: whoever holds the payslip claims what has accrued, and selling it on the market pays the rest today, with 1% for the market." width="840">
</picture>

On-chain, a payroll is a Settings instance and each salary is a vesting instance, both from ContractsLibrary. accrued adds two validators: `payslip`, which pays a period and authorizes each claim, and `listing`, the market. After a period's claim window, the employer recovers what nobody claimed.

```mermaid
flowchart TB
    employer([Employer])
    settings[("Settings · ContractsLibrary")]
    payslip{{"payslip · mint and withdraw"}}
    vesting[("Vesting instance · ContractsLibrary")]
    employee([Employee])
    listing{{"listing · the payslip market"}}
    investor([Investor])

    employer -- "pays a period" --> payslip
    settings -. "paused, limits" .-> payslip
    payslip -- "locks each salary" --> vesting
    payslip -- "mints a payslip" --> employee
    employee -- "claims what has accrued" --> vesting
    employee -- "lists the payslip" --> listing
    investor -- "buys it, 1% to the treasury" --> listing
```

## The app

The market shows what each side of a sale gets before anyone signs: what the seller receives today, what the buyer pays, and what the buyer earns by claiming the rest.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/market-dark.webp">
  <img src="docs/img/market-light.webp" alt="Market: a payslip with 30 ADA left, for sale at 27 ADA. The seller gets 26.73 ADA, the buyer pays 28.23 ADA and earns 1.77 ADA by claiming the rest until 23 January, with a Buy button." width="500">
</picture>
</p>

The employee sees each payslip accrue second by second, claims what has accrued and can sell the rest.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/payslips-dark.webp">
  <img src="docs/img/payslips-light.webp" alt="Your payslips: a payslip accruing 100 ADA over 30 days, on its first day, with what has accrued so far to claim, a Claim button and the option to sell the remainder." width="500">
</picture>
</p>

The employer creates a payroll, pays a period to a list of addresses and recovers what nobody claimed. A payroll belongs to one wallet or to a team, where each of those actions needs the signatures of, for example, two of three members.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/payroll-dark.webp">
  <img src="docs/img/payroll-light.webp" alt="A payroll seen by its employer: its parameters with the option to pause payments, the link for employees, the form to pay a period, and a paid period of 135 ADA to three employees with what is left to recover from each salary." width="620">
</picture>
</p>

## Try it

You need the Lace wallet with preprod selected in its network settings, a few test ADA from the Cardano testnet faucet and, to pay in a stablecoin, tUSDM from [tusdm.moneta.global](https://tusdm.moneta.global), which can take hours to arrive. With ADA you can start now. One wallet plays both the employer and the employee.

Open the hosted demo at **[accrued.plslab.dev](https://accrued.plslab.dev)**, or run the app locally with [just](https://just.systems), Aiken v1.1.24 and Node.js 22 or later:

```bash
git clone https://github.com/eOrrego/accrued && cd accrued
just build
just -f app/Justfile dev    # http://localhost:5180
```

1. Click **Connect Lace**.
2. Open **Your payrolls**, choose tUSDM or ADA, keep the other defaults and click **Create your payroll**, then sign in Lace. One transaction launches the payroll's Settings and registers its `payslip` credential, and the payroll opens.
3. In **Pay a period**, click **Add my address** twice, enter 50 and 5, choose **1 hour**, click **Pay** and sign.
4. Click **Watch it accrue in Your payslips** and see both salaries accrue second by second. Claim part of the 5 with **Claim** and sign. Lace lists a new transaction about two minutes after it confirms, so click **Refresh** if a payslip is not there yet.
5. On the payslip of 50, click **Sell the remainder**, ask for 48 and sign. **Market** shows the listing with what the buyer pays and earns. Open the app with a second account that holds tUSDM and buy it: the first account gets the price minus 1%, and the second one claims the salary from **Your payslips**.
6. To see the recovery, create another payroll with **2 minutes, to try the recovery**, pay a 2-minute period and leave it unclaimed. Two minutes after it ends, open that payroll and click **Recover**. The salary nobody claimed comes back to the employer.
7. To pay with several signatures, create a payroll with **A team, with several signatures** and the addresses of your teammates. After you sign, the app gives you a code. A teammate pastes it in **Your payrolls**, under **Approve for a team**, reads what the transaction does and signs, and the last one to approve sends it.

## Try to break it

[Try to break it](https://accrued.plslab.dev/#break-it) attacks the demo payroll on preprod from the browser, with no wallet. For each attack the page builds the forbidden transaction, runs the on-chain scripts on it, and shows the rule that rejects it. Nothing is signed or sent.

| Attack | Rejected by | Aiken test |
|---|---|---|
| Claim a salary without holding its payslip | W2 | `rejects_claim_without_payslip` |
| Show the payslip as a reference input instead of spending it | W2 | `rejects_payslip_as_reference_input` |
| Claim a salary with the payslip of another salary | W2 | `rejects_payslip_of_other_instance` |
| Deregister the payslip credential to take its 2 ADA deposit | R2 | `rejects_deregistration` |

Each attack has a control: the honest claim, with the payslip, evaluates through the same path, so a rejection comes from the script and not from the page.

## Where to look

A five-minute path, with no wallet:

1. Open the [live demo](https://accrued.plslab.dev): the demo payslip accrues second by second, read from preprod.
2. Open [Try to break it](https://accrued.plslab.dev/#break-it) and run the four attacks against that payroll.
3. Read the [pitch](pitch.pdf): the market, the fee and the path to a first payroll, in twelve slides.
4. Check [`docs/preprod.md`](docs/preprod.md): one preprod transaction for each step of the cycle.
5. Read [Security](#security): the invariants, the tests that enforce them and the known limits.

| Judging criterion | In this repository |
|---|---|
| Technical execution | `just test` runs 730 checks on the validators, 148 off-chain tests with an end-to-end cycle on a local devnet, and 160 app tests. The [CI](https://github.com/eOrrego/accrued/actions/workflows/ci.yml) runs the same on every push. |
| Innovation and real-world use | A salary is a token that can be claimed or sold: [How it works](#how-it-works), the [pitch](pitch.pdf), and the three ContractsLibrary explorations the [Roadmap](#roadmap) answers. |
| Completion | Every step ran on preprod, in ADA, in a token and with the approvals of a team: [`docs/preprod.md`](docs/preprod.md) lists a transaction for each one and the forbidden ones that the node rejected. The [live demo](https://accrued.plslab.dev) runs the cycle in a browser. |
| Security | Seven invariants with their tests, mutation testing of every rule, three reviews, a threat model and the known limits: [Security](#security). |
| Tools | `cardano-init` scaffold, Aiken, MeshJS, Yaci DevKit, and the Settings and vesting contracts of ContractsLibrary: [Status](#status) and [DevEx feedback](#devex-feedback). |

## Team

- Esteban Orrego ([@eOrrego](https://github.com/eOrrego))

## Status

Built for the Cardano DevX Hackathon 2026, from 10 to 13 December, and developed since, on the `cardano-init` scaffold with Aiken, MeshJS and a Yaci DevKit devnet, and on the Settings and vesting contracts of ContractsLibrary.

- Runs on preprod: payrolls, payments, claims, pause, recovery and the payslip market, in ADA and in a token, and a payroll that two of three members approve. [`docs/preprod.md`](docs/preprod.md) lists a transaction for each step.
- Tested: `just test` builds every component and runs the validators' tests, written rule by rule against [`spec/payslip.md`](spec/payslip.md) and [`spec/listing.md`](spec/listing.md), the off-chain and app tests, and end-to-end tests on a local devnet that pay, claim, pause, sell a payslip and recover, in ADA, in a token and with the signatures of a team. The CI runs the same on every push.
- Not run yet: a payroll in tUSDM on preprod, because its faucet has not delivered, and a transaction of these contracts signed with Lace. The runs in a token use a test token of our own, and the ones from the app sign with test wallets.
- Providers: Koios, which needs no key, or Demeter's Blockfrost-compatible API with a key. Both are tested on preprod from the CLI and from the app, except a submission from the app through Demeter. The hosted demo uses Koios.
- Not audited, and neither is ContractsLibrary, which is pre-release. *Security* lists the known limits.

## Deployed on preprod

The validators run on preprod with the scripts, addresses and policies below. [`off-chain/settings.json`](off-chain/settings.json) holds this deployment, so the CLI and the web app read it: any wallet that holds one of its payslips can `list` and `claim` it, and only the employer can pay a period, pause the payroll or recover. One key runs this payroll.

| Item | Value |
|---|---|
| Settings policy | [`ce864ce79471937d98932cb479d11700034dea722bb24b24da54a85e`](https://preprod.cardanoscan.io/tokenPolicy/ce864ce79471937d98932cb479d11700034dea722bb24b24da54a85e) |
| Settings address | [`addr_test1wr8gvn88j3cexlvcjvktg7w3zuqqxn02wg4myjeymf22shsgppj23`](https://preprod.cardanoscan.io/address/addr_test1wr8gvn88j3cexlvcjvktg7w3zuqqxn02wg4myjeymf22shsgppj23) |
| `payslip` policy | [`5af0f69ca3a279c53cc5e5d4da337026a751d47b3495563626de3958`](https://preprod.cardanoscan.io/tokenPolicy/5af0f69ca3a279c53cc5e5d4da337026a751d47b3495563626de3958) |
| `payslip` reward address | [`stake_test17pd0pa5u5w38n3fuchjafk3nwqn2w5w50v6f243kym0rjkql30zpn`](https://preprod.cardanoscan.io/stakekey/stake_test17pd0pa5u5w38n3fuchjafk3nwqn2w5w50v6f243kym0rjkql30zpn) |
| ContractsLibrary vesting script hash | `22de5b9b3db7c2e9f7cef943d5c8a6e667193114328c9676276a8bb1` |
| `listing` script hash, the payslip market of this payroll | `f1ef2c99b5b3ae93eeec557e968b0ce3564f3b7f5838e37ac28ee45a` |
| `listing` address | [`addr_test1wrc77tyekke6aylwa32ha95tpn34vnem0avr3cm6c28wgksnj0x9u`](https://preprod.cardanoscan.io/address/addr_test1wrc77tyekke6aylwa32ha95tpn34vnem0avr3cm6c28wgksnj0x9u) |
| Market fee and treasury | 1% of each sale, to [`addr_test1qqrjrunlhxv8xmvl8tswqdp8v2cqsjmpprcs9rz3r6sa9ald0pvq9g780gn37wezryg4vj5csd775c0tp46dhvdh9nrqj66h95`](https://preprod.cardanoscan.io/address/addr_test1qqrjrunlhxv8xmvl8tswqdp8v2cqsjmpprcs9rz3r6sa9ald0pvq9g780gn37wezryg4vj5csd775c0tp46dhvdh9nrqj66h95) |

Every step of the cycle ran on preprod with these contracts, in ADA and in a token: launch, payments, claims, pause, recovery, and a payslip listed, bought and claimed by a second account. A team of three, two of them approving, launched a payroll, paid from it, recovered and paused it. Sixteen transactions that the contracts forbid were also signed and sent to a node, which rejected all of them. [`docs/preprod.md`](docs/preprod.md) lists both. The first version of the contracts also ran from the web app, signed with Lace.

## Security

The `payslip` and `listing` validators were first reviewed against the 33 eUTxO vulnerability classes of the `review-contract` skill of [cardano-dev-skills](https://github.com/cardano-foundation/cardano-dev-skills). That review covered the first version, which paid only in ADA. An AI agent that did not write the code reviewed the current one. It found no transaction the validators accept that takes funds from someone else, and two ways the off-chain library could make its own user lose them, both fixed and tested. A third review, by another AI agent, covered the approval of a team. It found nothing in the validators, and two ways a member could sign something that the app did not show, both fixed and tested. None of the reviews is an audit.

Every rule of [`spec/payslip.md`](spec/payslip.md) and [`spec/listing.md`](spec/listing.md) has its own Aiken test. `on-chain/scripts/mutate.mjs` checks that those tests are enough: it changes one rule of the validators at a time and expects a test to fail. The two mutants that no test catches cannot change what the validators accept, and `equivalent-mutants.txt` says why. The devnet end-to-end test runs the whole cycle against the compiled scripts, in ADA and in a token.

<details>
<summary>The seven invariants, with the rules and tests that enforce each one</summary>

| Invariant | Rules | Tests |
|---|---|---|
| Only the employer mints payslips, while the payroll is not paused, each name once and each with its instance | P1 to P10 | `rejects_without_employer_signature`, `rejects_team_without_its_withdrawal`, `rejects_team_lock_owned_by_one_member`, `rejects_when_paused`, `rejects_unspent_seed`, `rejects_extra_mint`, `rejects_repeated_lock_ix` |
| Every instance born with a payslip can be collected: an inline datum naming the payslip, only the pay asset, at least its total and a claim window that lies ahead | P4 to P7 | `rejects_lock_with_other_stake`, `rejects_key_beneficiary`, `rejects_underfunded_lock`, `rejects_lock_in_other_asset`, `rejects_already_recoverable_period` |
| Only the holder of a payslip claims its instance, and a payslip claims no other instance | W1, W2 | `rejects_claim_without_payslip`, `rejects_payslip_as_reference_input`, `rejects_payslip_of_other_instance`, `prop_claim_authorized_iff_every_instance_has_its_payslip` |
| The credential that authorizes claims is never deregistered or delegated | R1, R2 | `rejects_deregistration`, `rejects_delegation`, step 9 of the end-to-end test |
| A buy pays the seller at their exact address, with the ADA of the listing, and the treasury its fee, once per listing and in the asset of the price | M1, M5 | `rejects_one_payment_for_two_listings`, `rejects_seller_paid_at_other_stake`, `rejects_seller_without_listing_ada`, `rejects_price_paid_with_fake_token`, `rejects_unpaid_fee`, `prop_fee_split_is_exact` |
| A buyer pays only for a payslip that collects at least the price, in the asset of the price and with time left to collect it | M3, M4 | `rejects_price_over_instance`, `rejects_instance_in_other_asset`, `rejects_recovery_inside_buyer_window`, `rejects_buy_after_deadline`, `rejects_unbounded_validity`, `rejects_instance_of_other_payslip` |
| Only the seller takes back a listed payslip without paying | L1 | `rejects_withdraw_without_seller`, `rejects_withdraw_signed_by_stake_key` |

</details>

Threat model:

- Anyone can create UTxOs at an instance address or at the market address, with any datum. The web app, the CLI and the off-chain library read an instance only when its address, parties, schedule and tokens are the ones a payment creates and it holds what its salary is still to accrue. The market shows a listing with the same check, so a buyer never pays for an instance the app would not let them claim. No reader compares an instance with the Settings values, which can change after a payment. The end-to-end test sends a forged instance and a UTxO without a datum to an instance address.
- Whoever builds a transaction chooses its outputs and its validity interval. A claim accrues up to the lower bound of the interval, a buy must end before the listing's deadline, and the payments of a buy carry the listing's output reference as their datum, so one payment never pays two listings.
- The employer is trusted with the payroll: it pays, pauses and recovers what is left after `recovery_time`. The employer is one key or a team of up to ten, a native script that approves with the signatures of a fixed number of its members. A claim never reads Settings, so pausing never stops a claim.
- A member of a team signs a transaction that someone else built. The app says what it does, with every address in full, and warns when this browser does not know the payroll. It refuses one that does anything besides a single action of the payroll, that spends from any address of the member's wallet, or that locks another amount than it shows. The transactions of a team pass between its members as text, with no server in between.

Known limits:

- A salary in a token also locks 2.15 ADA, because the ledger asks for a minimum of ADA in every output. The employer puts it, and whoever takes the last of the salary gets it.
- A sale priced in a token sends the treasury 1.5 ADA besides the 1% fee, for the same reason. On a small sale it costs the buyer more than the fee.
- Each payroll pays in one asset, and the app knows ADA, tUSDM and USDCx by their full policy and name. It shows any other token as unknown. The issuer of the asset is trusted.
- The `payslip` withdrawal also approves a transaction without instances of its payroll. It only matters to a contract that names this credential as its authorizer, which accrued never does.
- The members of a team, and how many of them approve, never change: a team that changes launches another payroll. A team has an hour to approve a payment and 15 minutes to approve a pause, which can be applied a minute after that. The CLI runs payrolls of one key only.
- The ledger accepts a withdrawal only for the whole balance of its account, and accrued always withdraws zero. Someone who gives up the 500 ADA deposit of a stake pool can send it to the account of a payroll or of a team, and its claims or approvals stop until a transaction withdraws it. The contracts accept that transaction, but the app does not build it.
- `listing` accepts a price of zero or below. Only the seller who locks the payslip there loses, and the web app does not show such a listing.
- `buyer_window` is seven days, and on-chain it is the buyer's only protection against an instance the seller created: the contract does not know the employer, so it accepts an instance whose locker is the seller. The off-chain library rejects it. The payslips of a payroll with a shorter claim window cannot be sold.
- A payslip is a native token that moves between wallets without the market, so the 1% fee applies only to sales through it. Each payroll has its own market, because `listing` takes the payslip policy as a parameter.
- ContractsLibrary is pre-release and not audited, and neither is accrued.

## Costs

Fees and sizes of the transactions in [`docs/preprod.md`](docs/preprod.md), read from Koios. Every transaction carries the scripts it runs.

| Transaction | In ADA | In a token | In ADA, by a team |
|---|---|---|---|
| Create a payroll: Settings and the `payslip` credential registration, plus a 2 ADA deposit that is never refunded | 0.501247 to 0.501658 ADA, 7,591 bytes | 0.506029 to 0.511015 ADA, 7,681 to 7,813 bytes | 0.513780 ADA, 7,775 bytes |
| Pay a period to one employee | 0.419812 ADA, 5,382 bytes | 0.417824 ADA, 5,322 bytes | 0.423221 ADA, 5,358 bytes |
| Pay a period to two employees | 0.453895 ADA, 5,740 bytes | 0.456254 ADA, 5,764 bytes |  |
| Claim a salary with its payslip | 0.471229 to 0.488203 ADA, 6,752 to 6,938 bytes | 0.474160 to 0.504587 ADA, 6,820 to 7,174 bytes |  |
| Recover what was not claimed | 0.262239 ADA, 2,325 bytes | 0.267255 ADA, 2,439 bytes | 0.278555 ADA, 2,595 bytes |
| Pause: propose and then apply, each | 0.310673 to 0.314340 ADA, 3,292 to 3,338 bytes | 0.320361 to 0.325796 ADA, 3,518 to 3,598 bytes | 0.326989 to 0.330656 ADA, 3,568 to 3,599 bytes |
| List a payslip | 0.177425 to 0.185081 ADA, 500 to 674 bytes | 0.179185 to 0.186841 ADA, 540 to 714 bytes |  |
| Withdraw a listing | 0.289510 ADA, 2,972 bytes | 0.289510 ADA, 2,978 bytes |  |
| Buy a payslip, plus the 1% market fee, which sends the treasury at least 1.5 ADA | 0.319616 ADA, 3,238 bytes | 0.331259 ADA, 3,428 bytes |  |

A team registers its credential once, before its first payroll, for 0.166997 ADA plus another 2 ADA deposit.

One payment pays at most 28 employees in ADA and 26 in tUSDM: on a local devnet, 28 in ADA use 15.8 of the 16.5 million memory units a transaction may use, and 27 in tUSDM go over the 16,384 bytes. The web app pays up to 24 per period, or 20 when a team approves. `off-chain/src/limits.integration.test.ts` measures it.

## Roadmap

accrued answers three open explorations of ContractsLibrary with code that runs on preprod:

- [#39 Streaming Payments / Payroll](https://github.com/input-output-hk/contracts-library/issues/39) asks whether streaming is a distinct contract or a configuration of Linear Vesting. accrued pays salaries with the library's vesting contract unchanged: the beneficiary is a script credential, and the claim withdraws zero from it. Partial claims keep the rest at the same address with the same datum.
- [#41 Token Wrapper / Receipt](https://github.com/input-output-hk/contracts-library/issues/41): the payslip is a receipt for one vesting instance. Its name is derived from the consumed seed and the instance's output index, so each payslip claims exactly one instance and can be sold on its own.
- [#42 Emergency Pause / Circuit-Breaker](https://github.com/input-output-hk/contracts-library/issues/42): `paused` lives in the payroll's Settings instance and the payment reads it as a reference input. Pausing stops new payments and never blocks a claim.

Next:

- Payments larger than one transaction, split into batches of the measured maximum.
- An audit before mainnet, together with the audit of ContractsLibrary.

## DevEx feedback

What worked:

- `cardano-init` went from scaffold to green tests, with an ephemeral Yaci devnet, in about 4 minutes.
- The vesting contract of ContractsLibrary composed with a custom mint, a custom withdrawal and a custom spend without changes.
- Mesh v2 takes Lace's CIP-30 API directly as the payer of `TxBuilder.build`, and every claim from the browser confirmed on the first try.
- The public Koios tier answered every request of the preprod deploy, with no rate limit.
- A free Demeter port for preprod took two minutes, and the template's `DEMETER_API_KEY` moved the CLI and the app to it with no code change.

What cost time:

- `cardano-init` 0.6.1, run inside another git repository, skips `git init` and the first commit without a message.
- ContractsLibrary asks for `customSlotConfig` outside the public networks but does not say where it comes from. Yaci reports `system_start` and `slot_length` in seconds, Mesh takes milliseconds, and `system_start` changes on every devnet start.
- `buildLockTx` calls `complete()`, so it locks one instance per transaction. Locking several in one payment needs `assertLockValue`, `vestingScriptAddress` and `vestingDatumToData`, which no document mentions.
- Blockfrost closed sign-ups and shuts down its testnet APIs this month, while the template's CLI asks for `BLOCKFROST_PROJECT_ID` outside the devnet. A Koios key can only be registered from a mainnet wallet.
- Mesh's `KoiosProvider.fetchAddressUTxOs` returns an empty list on any error, so a rate limit looks like an empty wallet. Its `submitTx` reports every HTTP 400 as a ledger rejection, including `TxCmdTxSubmitConnectionError`, when Koios cannot reach its node and the transaction never reached the chain.
- CIP-30 returns network id 0 for both preview and preprod, and Lace submits through its own backend. An app on preprod waited for a transaction Lace had sent to preview. Lace also lists new UTxOs about 2.5 minutes after Koios.
- The production build of the app rendered a blank page: Rollup ordered the circular CommonJS requires of `@harmoniclabs/cbor` differently from Node. `build.commonjsOptions.strictRequires` fixes it, and the dev server never shows the problem.
- Yaci's faucet answers 500 for a few seconds after the devnet starts, which failed one CI run. When a port is taken, the test only says it timed out, and the cause is in `devnet/.yaci-devnet.log`.
- The Demeter console shows the endpoint on `dmtr.host` with the key apart, while the template puts the key in a `demeter.run` host. The template's form works on preprod, and the console does not show it.
- `aiken check` prints JSON instead of the PASS and FAIL table without a terminal, and `aiken fmt --check` does not name the files it would change.

## Preparation before the hackathon

Before the event there were practice projects with cardano-init and throwaway experiments against ContractsLibrary, all kept private, plus a design document written on 6 December. One experiment prototyped the core mechanism: a vesting lock whose beneficiary is a script that requires a token. No code was copied from that preparation. The first commit is the untouched cardano-init scaffold, and every commit up to 13 December was written during the hackathon.

## Development

```bash
just build    # Build all components (on-chain first, so the blueprint exists)
just test     # Build the blueprint, then run every component's tests in order
just clean    # Remove build artifacts
just -f app/Justfile dev    # the web app on preprod, at http://localhost:5180
```

`build`, `test`, and `clean` run from the top level. Some components also expose a long-running `dev` — a watch mode, a local devnet, or a REPL. Not every component has one (it's optional), so check with `just -f <dir>/Justfile --list` and run it directly, e.g. `just -f <dir>/Justfile dev`.

When a component provisions a local devnet, its `dev` writes the connection details into `.env` and the off-chain component connects to it automatically; with no local devnet it uses Demeter's Blockfrost-compatible API when `DEMETER_API_KEY` is set, and Koios otherwise. You never wire this by hand — it follows the presence of `INDEXER_URL` in `.env`.

<details>
<summary>Project layout</summary>

```
accrued/
├── Justfile                    # Task orchestration
├── AGENTS.md                   # Guidance for AI coding agents (CLAUDE.md imports it)
├── on-chain/                   # Aiken
├── off-chain/                  # MeshJS (TypeScript)
├── devnet/                     # Yaci DevKit (TypeScript)
├── app/                        # Web app (Vite + React)
├── blueprint/                  # CIP-57 Plutus blueprint (drop or build plutus.json here)
├── spec/                       # Protocol specification (plain Markdown)
└── README.md
```

</details>

<details>
<summary>On-chain: Aiken</summary>

The `on-chain/` directory contains the smart contract logic written in Aiken.

- `payslip` pays a period and authorizes each claim for the holder of the payslip: [`spec/payslip.md`](spec/payslip.md).
- `listing` is the payslip market. A seller lists a payslip with a price and a deadline. A buyer pays the price, in the asset the payslip collects, and takes the payslip: the seller gets all but the 1% fee, plus the ADA the listing held, and the treasury gets the fee. Each buy checks that the payslip's vesting instance holds at least the price and leaves the buyer seven days to claim it: [`spec/listing.md`](spec/listing.md).

```bash
just build-on-chain
just test-on-chain
just -f on-chain/Justfile mutate   # change one rule at a time and expect a test to fail
```

</details>

<details>
<summary>Off-chain: MeshJS</summary>

The `off-chain/` directory contains the transaction building and submission logic written in TypeScript.

```bash
just build-off-chain
just test-off-chain
```

</details>

<details>
<summary>App: Vite + React</summary>

The `app/` directory is the web app, with a tab for each side. Connect a CIP-30 wallet such as Lace, with preprod selected in its network settings.

- **Your payslips** lists the payslips the wallet holds in every payroll the browser knows: the one in `off-chain/settings.json`, the ones created here, and any payroll opened from a link with `?payroll=<id>`. Each payslip shows its salary accruing second by second, and **Claim** takes what has accrued: the wallet signs, and the salary and the payslip come back to it.
- **Your payrolls** creates a payroll run by the wallet or by its team, which pays in tUSDM or ADA, and opens any payroll the browser knows. A payroll's view shows its parameters, whether its `payslip` credential is registered, and the link to share with employees. Its employer pays a period to a list of addresses, and recovers each salary left once the period's claim window closes. **Pay** is disabled while the payroll is paused. When a team runs the payroll, the app gives a code for the members who still have to sign, and **Approve for a team** reads it.
- **Sell the remainder**, on a payslip in **Your payslips**, lists what is left of it for sale at a price, fee included, open for 10 minutes, an hour or a day. A buyer needs seven days to claim after the buy, so a listing closes seven days before the payslip's recovery time. A payslip that cannot be sold says why.
- **Market** lists the payslips for sale in every payroll the browser knows, with what is left in each one, when its period ends, the price, the 1% market fee, what the buyer pays and what the buyer earns. The treasury output needs 1.5 ADA, so a sale in a token adds that to the cost, and a sale in ADA below about 150 ADA costs the buyer more than the price. **Buy** pays the seller and the treasury and moves the payslip to the wallet, where **Your payslips** claims it. The seller withdraws an open listing from the same tab.

```bash
just -f app/Justfile dev    # http://localhost:5180
```

The app reads chain data and submits through a proxy of the dev server: Koios by default, or Demeter when `app/.env` sets `DEMETER_API_KEY` (see [`app/.env.example`](app/.env.example)). The proxy adds the key to each request, so it never reaches the browser. A production build always reads through Koios: the hosted demo serves it from Netlify, where the rule in `app/public/_redirects` proxies `/koios-preprod/*` to Koios preprod without a key.

</details>

<details>
<summary>contracts-library (beta) and the CLI</summary>

The payroll is a **Settings** instance from IOG's [contracts-library](https://github.com/input-output-hk/contracts-library) that holds its parameters: whether it is paused, the asset it pays in, the maximum salary per payslip and the minimum time the employee has to claim. Each salary is locked in a ContractsLibrary **vesting** instance. The Settings and vesting validators ship precompiled in `@contracts-library/meshjs`, so they aren't in `blueprint/plutus.json`. Run the payroll from the off-chain component:

```bash
just -f off-chain/Justfile settings-init 60000 tUSDM # launch the payroll; this wallet is the employer
just -f off-chain/Justfile pay <addr>:<amount>,...   # pay a period, in millionths of a tUSDM or ADA
just -f off-chain/Justfile list                      # the payslips this wallet holds
just -f off-chain/Justfile claim                     # claim what they have accrued
just -f off-chain/Justfile pause                     # new payments fail, claims keep working
just -f off-chain/Justfile unpause
just -f off-chain/Justfile recover <pay-tx-hash>     # after the claim window, recover the rest
```

A payroll launched from the CLI has a claim window of two minutes, to try `recover`, so its payslips cannot be sold.

The library is pre-release and not audited: its behavior and script hashes may change between v0.x versions.

</details>

<details>
<summary>Devnet: Yaci DevKit</summary>

The `devnet/` directory runs a local throwaway chain via Yaci DevKit. `just test-integration` spins it up, runs an integration smoke test, and tears it down; `just -f devnet/Justfile dev` starts a persistent devnet that off-chain components connect to automatically (via `.env`).

The integration tests need the Yaci DevKit CLI, installed with `npm install -g @bloxbean/yaci-devkit@0.12.0`. Without it, `just test` skips them.

```bash
just test-integration
```

</details>

<details>
<summary>Network</summary>

The active network is controlled by a single variable — `CARDANO_NETWORK` in [`.env`](.env) — which every component reads at runtime. This project runs on **preprod**:

```bash
CARDANO_NETWORK=preprod
```
To target a different network, edit that one line to `preview`, `preprod`, or `mainnet` and re-run your component's `just` task. On a public network the off-chain component uses [Koios](https://koios.rest) with no key, or a [Demeter](https://demeter.run) API key for that network when `DEMETER_API_KEY` is set. Put the key in `off-chain/.env.local`, which git ignores, never in the committed `.env`.

</details>

## License

accrued is under the [Apache License 2.0](LICENSE).
