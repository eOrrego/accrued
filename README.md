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

An employer locks a pay period's salary in a ContractsLibrary vesting contract, and the employee withdraws what they have earned at any moment, second by second. The right to collect is a payslip token: whoever holds it collects, so an employee can sell the rest of a period to an investor at a discount and get the money today. The protocol earns a fee on every payslip sale.

The payslip above is real: the demo payroll paid 500 test ADA over 30 days on preprod, and the [live demo](https://accrued.plslab.dev) reads it from the chain without a wallet.

Early pay is a proven need. In 2022 about 10 million workers in the US used earned wage access to get over USD 31.9 billion before payday, from apps that front the money and wait for payday to get it back ([CFPB, July 2024](https://www.consumerfinance.gov/data-research/research-reports/data-spotlight-developments-in-the-paycheck-advance-market/)). With accrued nobody fronts the money: the salary is already locked when the payslip exists, so the worker sells the rest of the period instead of borrowing against it.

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

The employee sees each payslip accrue second by second, claims what has accrued and can sell the rest.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/payslips-dark.webp">
  <img src="docs/img/payslips-light.webp" alt="Your payslips: a payslip accruing 500 ADA over 30 days, on day 3 with 35.82 ADA to claim, with a Claim button and the option to sell the remainder." width="500">
</picture>
</p>

The employer creates a payroll, pays a period to a list of addresses and recovers what nobody claimed.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/payroll-dark.webp">
  <img src="docs/img/payroll-light.webp" alt="A payroll seen by its employer: its parameters and the link for employees, the form to pay 5 ADA to one employee over 2 minutes, and a paid period whose unclaimed 5 ADA the employer can recover." width="620">
</picture>
</p>

## Try it

You need the Lace wallet with preprod selected in its network settings and a few test ADA from the Cardano testnet faucet. One wallet plays both the employer and the employee, and the whole cycle takes about ten minutes.

Open the hosted demo at **[accrued.plslab.dev](https://accrued.plslab.dev)**, or run the app locally with [just](https://just.systems), Aiken v1.1.24 and Node.js 22 or later:

```bash
git clone https://github.com/eOrrego/accrued && cd accrued
just build
just -f app/Justfile dev    # http://localhost:5180
```

1. Click **Connect Lace**.
2. Open **Your payrolls**, keep the defaults and click **Create your payroll**, then sign in Lace. One transaction launches the payroll's Settings and registers its `payslip` credential, and the payroll opens.
3. In **Pay a period**, click **Add my address** twice, enter 5 and 3 ADA, keep **2 minutes**, click **Pay** and sign.
4. Click **Watch it accrue in Your payslips** and see both salaries accrue second by second. Claim the 5 ADA one with **Claim** and sign. Lace lists a new transaction about two minutes after it confirms, so click **Refresh** if a payslip is not there yet.
5. When the period's claim window closes, two minutes after it ends, open your payroll in **Your payrolls** and click **Recover** on the 3 ADA left. The salary nobody claimed comes back to the employer.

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
| Technical execution | `just test` runs 379 checks on the validators, 48 off-chain tests with an end-to-end cycle on a local devnet, and 112 app tests. The [CI](https://github.com/eOrrego/accrued/actions/workflows/ci.yml) runs the same on every push. |
| Innovation and real-world use | A salary is a token that can be claimed or sold: [How it works](#how-it-works), the [pitch](pitch.pdf), and the three ContractsLibrary explorations the [Roadmap](#roadmap) answers. |
| Completion | Every step ran on preprod from the CLI and from the web app: [`docs/preprod.md`](docs/preprod.md) lists a transaction for each one, and the [live demo](https://accrued.plslab.dev) runs them. |
| Security | A review against 33 eUTxO vulnerability classes, seven invariants with their tests, a threat model and the known limits: [Security](#security). |
| Tools | `cardano-init` scaffold, Aiken, MeshJS, Yaci DevKit, and the Settings and vesting contracts of ContractsLibrary: [Status](#status) and [DevEx feedback](#devex-feedback). |

## Team

- Esteban Orrego ([@eOrrego](https://github.com/eOrrego))

## Status

Built for the Cardano DevX Hackathon 2026, from 10 to 13 December, on the `cardano-init` scaffold with Aiken, MeshJS and a Yaci DevKit devnet, and on the Settings and vesting contracts of ContractsLibrary.

- Runs on preprod: payrolls, payments, claims, pause, recovery and the payslip market, from the CLI and from the web app at [accrued.plslab.dev](https://accrued.plslab.dev). [`docs/preprod.md`](docs/preprod.md) lists a transaction for each step.
- Tested: `just test` builds every component and runs the validators' tests, written rule by rule against [`spec/payslip.md`](spec/payslip.md) and [`spec/listing.md`](spec/listing.md), the off-chain and app tests, and an end-to-end test on a local devnet that pays, claims, pauses, sells a payslip and recovers. The CI runs the same on every push.
- Providers: Koios, which needs no key, or Demeter's Blockfrost-compatible API with a key. Both are tested on preprod from the CLI and from the app, except a submission from the app through Demeter. The hosted demo uses Koios.
- Not audited, and neither is ContractsLibrary, which is pre-release. *Security* lists the known limits.

## Deployed on preprod

The validators run on preprod with the scripts, addresses and policies below. [`off-chain/settings.json`](off-chain/settings.json) holds this deployment, so the CLI and the web app read it: any wallet that holds one of its payslips can `list` and `claim` it, and only the employer's key can pay a period, pause the payroll or recover.

| Item | Value |
|---|---|
| Settings policy | [`659f6051631d35291c18fbbf72809b2fc0659391277402a96d22eab6`](https://preprod.cardanoscan.io/tokenPolicy/659f6051631d35291c18fbbf72809b2fc0659391277402a96d22eab6) |
| Settings address | [`addr_test1wpje7cz3vvwn22gurram7u5qnvhuqevnjynhgq4fd53w4dsdqhd08`](https://preprod.cardanoscan.io/address/addr_test1wpje7cz3vvwn22gurram7u5qnvhuqevnjynhgq4fd53w4dsdqhd08) |
| `payslip` policy | [`0438d5dc18612cce2e7feb1c4679739707c70066a1b27a0381051089`](https://preprod.cardanoscan.io/tokenPolicy/0438d5dc18612cce2e7feb1c4679739707c70066a1b27a0381051089) |
| `payslip` reward address | [`stake_test17qzr34wurpsjen3w0l43c3newwts03cqv6smy7srsyz3pzg05t9w8`](https://preprod.cardanoscan.io/stakekey/stake_test17qzr34wurpsjen3w0l43c3newwts03cqv6smy7srsyz3pzg05t9w8) |
| ContractsLibrary vesting script hash | `22de5b9b3db7c2e9f7cef943d5c8a6e667193114328c9676276a8bb1` |
| `listing` script hash, the payslip market of this payroll | `302710135be18c71f9ebd9ecb021dd94b51eaf156f6bb684762efae4` |
| `listing` address | [`addr_test1wqczwyqnt0sccu0ea0v7evppmk2t2840z4hkhd5ywch04eqxxyk7v`](https://preprod.cardanoscan.io/address/addr_test1wqczwyqnt0sccu0ea0v7evppmk2t2840z4hkhd5ywch04eqxxyk7v) |
| Market fee and treasury | 1% of each sale, to [`addr_test1qqrjrunlhxv8xmvl8tswqdp8v2cqsjmpprcs9rz3r6sa9ald0pvq9g780gn37wezryg4vj5csd775c0tp46dhvdh9nrqj66h95`](https://preprod.cardanoscan.io/address/addr_test1qqrjrunlhxv8xmvl8tswqdp8v2cqsjmpprcs9rz3r6sa9ald0pvq9g780gn37wezryg4vj5csd775c0tp46dhvdh9nrqj66h95) |

Every step of the cycle ran on preprod, from the CLI and from the web app signed with Lace: launch, payments, claims, recovery, and a payslip listed, bought and claimed by a second account. [`docs/preprod.md`](docs/preprod.md) lists a transaction for each step.

## Security

The `payslip` and `listing` validators were reviewed against the 33 eUTxO vulnerability classes of the `review-contract` skill of [cardano-dev-skills](https://github.com/cardano-foundation/cardano-dev-skills). No critical, high or medium finding is open, and the low and informational ones are listed under *Known limits*. Every rule of [`spec/payslip.md`](spec/payslip.md) and [`spec/listing.md`](spec/listing.md) has its own Aiken test, and the devnet end-to-end test runs the whole cycle against the compiled scripts.

<details>
<summary>The seven invariants, with the rules and tests that enforce each one</summary>

| Invariant | Rules | Tests |
|---|---|---|
| Only the employer mints payslips, while the payroll is not paused, each name once and each with its instance | P1 to P10 | `rejects_without_employer_signature`, `rejects_when_paused`, `rejects_unspent_seed`, `rejects_extra_mint`, `rejects_repeated_lock_ix` |
| Every instance born with a payslip can be collected: an inline datum naming the payslip, only ADA, at least its total and a claim window | P4 to P7 | `rejects_lock_with_other_stake`, `rejects_key_beneficiary`, `rejects_underfunded_lock`, `rejects_lock_with_other_tokens`, `rejects_short_recovery_window` |
| Only the holder of a payslip claims its instance, and a payslip claims no other instance | W1, W2 | `rejects_claim_without_payslip`, `rejects_payslip_as_reference_input`, `rejects_payslip_of_other_instance`, `prop_claim_authorized_iff_every_instance_has_its_payslip` |
| The credential that authorizes claims is never deregistered or delegated | R1, R2 | `rejects_deregistration`, `rejects_delegation`, step 9 of the end-to-end test |
| A buy pays the seller at their exact address and the treasury its fee, once per listing | M1, M5 | `rejects_one_payment_for_two_listings`, `rejects_seller_paid_at_other_stake`, `rejects_seller_paid_without_tag`, `rejects_unpaid_fee`, `prop_fee_split_is_exact` |
| A buyer pays only for a payslip that collects at least the price, with time left to collect it | M3, M4 | `rejects_price_over_instance`, `rejects_recovery_inside_buyer_window`, `rejects_buy_after_deadline`, `rejects_unbounded_validity`, `rejects_instance_of_other_payslip` |
| Only the seller takes back a listed payslip without paying | L1 | `rejects_withdraw_without_seller`, `rejects_withdraw_signed_by_stake_key` |

</details>

Threat model:

- Anyone can create UTxOs at an instance address or at the market address, with any datum. The web app, the CLI and the off-chain library read an instance only when it passes P4 to P7, and a listing only when it holds its payslip. The end-to-end test sends a forged instance and a UTxO without a datum to an instance address.
- Whoever builds a transaction chooses its outputs and its validity interval. A claim accrues up to the lower bound of the interval, a buy must end before the listing's deadline, and the payments of a buy carry the listing's output reference as their datum, so one payment never pays two listings.
- The employer is trusted with the payroll: one key pays, pauses and recovers what is left after `recovery_time`. A claim never reads Settings, so pausing never stops a claim.

Known limits:

- A buy only has to pay the seller the price minus the fee. A buyer who builds the transaction by hand keeps the ADA the listing holds next to the payslip, about 1.7 ADA. The web app and the CLI pay it back to the seller.
- A payment checks how long its claim window lasts, not that it lies ahead. An employer can pay a period that is already recoverable and recover it at once. A buyer is covered by M4 at the moment of the buy.
- The `payslip` withdrawal also approves a transaction without instances of its payroll. It only matters to a contract that names this credential as its authorizer, which accrued never does.
- `listing` accepts a price of zero or below. Only the seller who locks the payslip there loses, and the web app does not show such a listing.
- `buyer_window` is one minute on preprod, and it is the buyer's only protection against an instance the seller created. A market for real salaries needs days.
- A payslip is a native token that moves between wallets without the market, so the 1% fee applies only to sales through it. Each payroll has its own market, because `listing` takes the payslip policy as a parameter.
- ContractsLibrary is pre-release and not audited, and neither is accrued.

## Costs

Fees of the transactions above on preprod, read from Koios. Every transaction carries the scripts it runs.

| Transaction | Fee | Size |
|---|---|---|
| Create a payroll: Settings and the `payslip` credential registration | 0.490705 ADA, plus a 2 ADA credential deposit that is never refunded | 7,342 bytes |
| Pay a period to one employee | 0.391712 ADA | 4,781 bytes |
| Pay a period to two employees | 0.427898 ADA | 5,201 bytes |
| Claim a salary with its payslip | 0.452133 to 0.472248 ADA | 6,325 to 6,575 bytes |
| Recover what was not claimed | 0.262239 ADA | 2,325 bytes |
| List a payslip | 0.177337 ADA | 498 bytes |
| Withdraw a listing | 0.277022 ADA | 2,699 bytes |
| Buy a payslip | 0.306186 ADA, plus the 1% market fee, which sends the treasury at least 1.5 ADA | 2,975 bytes |

One payment pays at most 28 employees: on a local devnet, 28 use 15.5 of the 16.5 million memory units a transaction may use, for a 2.04 ADA fee and 14,218 bytes, and 29 do not fit. The web app pays up to 24 per period, and 16 cost 1.12 ADA. `off-chain/src/limits.integration.test.ts` measures it.

## Roadmap

accrued answers three open explorations of ContractsLibrary with code that runs on preprod:

- [#39 Streaming Payments / Payroll](https://github.com/input-output-hk/contracts-library/issues/39) asks whether streaming is a distinct contract or a configuration of Linear Vesting. accrued pays salaries with the library's vesting contract unchanged: the beneficiary is a script credential, and the claim withdraws zero from it. Partial claims keep the rest at the same address with the same datum.
- [#41 Token Wrapper / Receipt](https://github.com/input-output-hk/contracts-library/issues/41): the payslip is a receipt for one vesting instance. Its name is derived from the consumed seed and the instance's output index, so each payslip claims exactly one instance and can be sold on its own.
- [#42 Emergency Pause / Circuit-Breaker](https://github.com/input-output-hk/contracts-library/issues/42): `paused` lives in the payroll's Settings instance and the payment reads it as a reference input. Pausing stops new payments and never blocks a claim.

Next:

- Close the known limits on-chain: pay the listing's ADA back to the seller in M1, and anchor the claim window to the transaction's validity range in P6.
- A buyer window of days and a multi-signature employer, for real salaries.
- Payments larger than one transaction, split into batches of the measured maximum.
- Salaries in stablecoins, so a worker is not exposed to the price of ADA.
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

Before the event there were practice projects with cardano-init and throwaway experiments against ContractsLibrary, all kept private, plus a design document written on 6 December. One experiment prototyped the core mechanism: a vesting lock whose beneficiary is a script that requires a token. No code was copied from that preparation. The first commit is the untouched cardano-init scaffold, and every later commit was written during the hackathon.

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
- `listing` is the payslip market. A seller lists a payslip with a price and a deadline. A buyer pays the price, of which the seller gets all but the 1% fee and the treasury gets the fee, and takes the payslip. Each buy checks that the payslip's vesting instance holds at least the price and leaves the buyer time to claim it: [`spec/listing.md`](spec/listing.md).

```bash
just build-on-chain
just test-on-chain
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
- **Your payrolls** creates a payroll owned by the wallet and opens any payroll the browser knows. A payroll's view shows its parameters, whether its `payslip` credential is registered, and the link to share with employees. Its employer pays a period to a list of addresses, and recovers each salary left once the period's claim window closes. **Pay** is disabled while the payroll is paused.
- **Sell the remainder**, on a payslip in **Your payslips**, lists what is left of it for sale at a price, fee included, open for 10 minutes, an hour or a day. A buy has to be valid one minute before the payslip's recovery time at the latest, so a listing closes then, and the button is gone after that moment.
- **Market** lists the payslips for sale in every payroll the browser knows, with what is left in each one, when its period ends, the price, the 1% market fee and what the buyer pays. Below about 150 ADA the fee is under the lowest lovelace an output holds, so the treasury output carries that minimum and the buyer pays more than the price. **Buy** pays the seller and the treasury and moves the payslip to the wallet, where **Your payslips** claims it. The seller withdraws an open listing from the same tab.

```bash
just -f app/Justfile dev    # http://localhost:5180
```

The app reads chain data and submits through a proxy of the dev server: Koios by default, or Demeter when `app/.env` sets `DEMETER_API_KEY` (see [`app/.env.example`](app/.env.example)). The proxy adds the key to each request, so it never reaches the browser. A production build always reads through Koios: the hosted demo serves it from Netlify, where the rule in `app/public/_redirects` proxies `/koios-preprod/*` to Koios preprod without a key.

</details>

<details>
<summary>contracts-library (beta) and the CLI</summary>

The payroll is a **Settings** instance from IOG's [contracts-library](https://github.com/input-output-hk/contracts-library) that holds its parameters: whether it is paused, the maximum salary per payslip and the minimum time the employee has to claim. Each salary is locked in a ContractsLibrary **vesting** instance. The Settings and vesting validators ship precompiled in `@contracts-library/meshjs`, so they aren't in `blueprint/plutus.json`. Run the payroll from the off-chain component:

```bash
just -f off-chain/Justfile settings-init 60000       # launch the payroll; this wallet is the employer
just -f off-chain/Justfile pay <addr>:<lovelace>,... # pay a period; each employee gets a payslip
just -f off-chain/Justfile list                      # the payslips this wallet holds
just -f off-chain/Justfile claim                     # claim what they have accrued
just -f off-chain/Justfile pause                     # new payments fail, claims keep working
just -f off-chain/Justfile unpause
just -f off-chain/Justfile recover <pay-tx-hash>     # after the claim window, recover the rest
```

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
