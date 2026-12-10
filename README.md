# accrued

Earned wages on Cardano, paid as they accrue.

An employer locks a pay period's salary in a ContractsLibrary vesting contract, and the employee withdraws what they have earned at any moment, second by second. The right to collect is a payslip token: whoever holds it collects, so an employee can sell the rest of a period to an investor at a discount and get the money today. The protocol earns a fee on every payslip sale.

## Team

- Esteban Orrego ([@eOrrego](https://github.com/eOrrego))

## Status

Built during the Cardano DevX Hackathon 2026, from 10 to 13 December. Work in progress. Done: the payroll parameters in Settings, the `payslip` validator, specified in [`spec/payslip.md`](spec/payslip.md) and tested rule by rule, the off-chain builders that pay a period and claim a salary with its payslip, and the payroll's CLI, with an end-to-end test that pays, claims, pauses, sells a payslip and recovers on a local devnet. The CI builds the project and runs every test, including that end-to-end test. The payroll is deployed on preprod through Koios; the Demeter path is not tested yet. The web app covers both sides, tested on preprod with Lace: the employer creates a payroll, pays a period and recovers what was not claimed, and the employee watches each salary accrue second by second and claims it. The payslip market is done on-chain and off-chain: the `listing` validator, specified in [`spec/listing.md`](spec/listing.md) and tested rule by rule, sells a payslip for a price with a 1% protocol fee, and the end-to-end test lists, withdraws and sells a payslip through it on the devnet. In the web app, an employee lists what is left of a payslip for sale and an investor buys it in the **Market** tab. The web app is published at [accrued-demo.netlify.app](https://accrued-demo.netlify.app), on preprod.

## Try it in 5 minutes

You need the Lace wallet with preprod selected in its network settings and a few test ADA from the Cardano testnet faucet. One wallet plays both the employer and the employee.

Open the hosted demo at **[accrued-demo.netlify.app](https://accrued-demo.netlify.app)**, or run the app locally with [just](https://just.systems), Aiken and Node.js:

```bash
git clone https://github.com/eOrrego/accrued && cd accrued
just build
just -f app/Justfile dev    # http://localhost:5180
```

1. Click **Connect Lace**.
2. In **Your payrolls**, keep the defaults and click **Create your payroll**, then sign in Lace. One transaction launches the payroll's Settings and registers its `payslip` credential, and the payroll opens.
3. In **Pay a period**, click **Add my address** twice, enter 5 and 3 ADA, keep **2 minutes**, click **Pay** and sign.
4. In **Your payslips**, watch both salaries accrue second by second. Claim the 5 ADA one with **Claim** and sign. Lace lists a new transaction about two minutes after it confirms, so click **Refresh** if a payslip is not there yet.
5. When the period's claim window closes, two minutes after it ends, open your payroll in **Your payrolls** and click **Recover** on the 3 ADA left. The salary nobody claimed comes back to the employer.

## Deployed on preprod

The employer launched the payroll, paid one period of 5 tADA to two addresses and claimed part of the first salary. [`off-chain/settings.json`](off-chain/settings.json) holds this deployment, so the CLI reads it: any wallet that holds one of its payslips can `list` and `claim` it, and only the employer's key can pay a period, pause the payroll or recover.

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
| Launch: Settings and the `payslip` credential registration | [`4762a53532c5d7e35087eec443f6ff6914e4ab83fac386f53f1cce5bd284766a`](https://preprod.cardanoscan.io/transaction/4762a53532c5d7e35087eec443f6ff6914e4ab83fac386f53f1cce5bd284766a) |
| Payment of a period to two employees | [`bc97f38563b7a8a9873cfe4745ba92d96cf3b9bc5cae037b11ecf0288f0ab56f`](https://preprod.cardanoscan.io/transaction/bc97f38563b7a8a9873cfe4745ba92d96cf3b9bc5cae037b11ecf0288f0ab56f) |
| Partial claim with a payslip | [`2c1fd1961389fc7350088b69e742fa6a9e6d2af55841a25074dff3a2ea66ba2d`](https://preprod.cardanoscan.io/transaction/2c1fd1961389fc7350088b69e742fa6a9e6d2af55841a25074dff3a2ea66ba2d) |
| Payment of a 10-minute period to a Lace wallet | [`37ba72a6bc2197b5127450cc021a1f4ba69781251b843805dfc7bf438e95eab6`](https://preprod.cardanoscan.io/transaction/37ba72a6bc2197b5127450cc021a1f4ba69781251b843805dfc7bf438e95eab6) |
| Partial claim from the web app, signed with Lace | [`8530c1c261670acf685ea2cd674b88643bd84546e9a725b7d24f234d8ab42b64`](https://preprod.cardanoscan.io/transaction/8530c1c261670acf685ea2cd674b88643bd84546e9a725b7d24f234d8ab42b64) |

A second payroll walked the *Try it in 5 minutes* path from the web app, with every transaction signed in Lace by a wallet other than the deployer's:

| Step | Transaction |
|---|---|
| Create the payroll: Settings and the `payslip` credential registration | [`58141251914bdb3075a75cdda6927ec70b3bd91b777237faa282e74910390a67`](https://preprod.cardanoscan.io/transaction/58141251914bdb3075a75cdda6927ec70b3bd91b777237faa282e74910390a67) |
| Pay a 2-minute period of 5 and 3 ADA | [`3bcc1c655ffda24ca01ce60034a364a6257429bf25b74dcaee2388f77c3e08cc`](https://preprod.cardanoscan.io/transaction/3bcc1c655ffda24ca01ce60034a364a6257429bf25b74dcaee2388f77c3e08cc) |
| Claim the 5 ADA salary with its payslip | [`41b51f582960956b88e164dec0b5c14ebdc11361525be2acbd13e4cb9ab08c4e`](https://preprod.cardanoscan.io/transaction/41b51f582960956b88e164dec0b5c14ebdc11361525be2acbd13e4cb9ab08c4e) |
| Recover the unclaimed 3 ADA after the claim window | [`c1794561ea5d41ecd07fd58b94a29fd6d96da5556b5b8113811a4b7b3884d3e9`](https://preprod.cardanoscan.io/transaction/c1794561ea5d41ecd07fd58b94a29fd6d96da5556b5b8113811a4b7b3884d3e9) |

The market ran on preprod from the web app too. An employee listed a payslip and a second Lace account bought it:

| Step | Transaction |
|---|---|
| Pay a 2-hour period of 10 ADA to the employee | [`6aebaf5d0e84a381c87fe13367c05307ac866b8cbf7aaeb62e0d827db60d03fc`](https://preprod.cardanoscan.io/transaction/6aebaf5d0e84a381c87fe13367c05307ac866b8cbf7aaeb62e0d827db60d03fc) |
| List a payslip for 9 ADA, and withdraw that listing | [`e3bb774dcd26db4f4153771f92e97724a25ec32fe0f66ae7910e5361a8a1a211`](https://preprod.cardanoscan.io/transaction/e3bb774dcd26db4f4153771f92e97724a25ec32fe0f66ae7910e5361a8a1a211), [`f18d6bdc8611bbd482b9c4337877bad9e79ab7c17d823f068d971215d90cc868`](https://preprod.cardanoscan.io/transaction/f18d6bdc8611bbd482b9c4337877bad9e79ab7c17d823f068d971215d90cc868) |
| List the 10 ADA payslip for 9 ADA | [`683bafbace5deb71dedb9567cbb5dfa42634e08e51f9276e5775c2f259d41066`](https://preprod.cardanoscan.io/transaction/683bafbace5deb71dedb9567cbb5dfa42634e08e51f9276e5775c2f259d41066) |
| Buy it from another account: the seller gets 8.91 ADA and the treasury 1.5 ADA, the lowest an output holds, for a 0.09 ADA fee | [`2f83d06927922a4fd33c66d4e5961598eb19528de2b4502062ab9ed9290e76f8`](https://preprod.cardanoscan.io/transaction/2f83d06927922a4fd33c66d4e5961598eb19528de2b4502062ab9ed9290e76f8) |

## Preparation before the hackathon

Before the event there were practice projects with cardano-init and throwaway experiments against ContractsLibrary, all kept private, plus a design document written on 6 December. One experiment prototyped the core mechanism: a vesting lock whose beneficiary is a script that requires a token. No code was copied from that preparation. The first commit is the untouched cardano-init scaffold, and every later commit was written during the hackathon.

## Architecture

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

## Quick Start

```bash
just build    # Build all components (on-chain first, so the blueprint exists)
just test     # Build the blueprint, then run every component's tests in order
just clean    # Remove build artifacts
```

## Development

`build`, `test`, and `clean` run from the top level. Some components also expose a long-running `dev` — a watch mode, a local devnet, or a REPL. Not every component has one (it's optional), so check with `just -f <dir>/Justfile --list` and run it directly, e.g. `just -f <dir>/Justfile dev`.

When a component provisions a local devnet, its `dev` writes the connection details into `.env` and the off-chain component connects to it automatically; with no local devnet it uses Demeter's Blockfrost-compatible API when `DEMETER_API_KEY` is set, and Koios otherwise. You never wire this by hand — it follows the presence of `INDEXER_URL` in `.env`.

## On-chain: Aiken

The `on-chain/` directory contains the smart contract logic written in Aiken.

- `payslip` pays a period and authorizes each claim for the holder of the payslip: [`spec/payslip.md`](spec/payslip.md).
- `listing` is the payslip market. A seller lists a payslip with a price and a deadline. A buyer pays the price, of which the seller gets all but the 1% fee and the treasury gets the fee, and takes the payslip. Each buy checks that the payslip's vesting instance holds at least the price and leaves the buyer time to claim it: [`spec/listing.md`](spec/listing.md).

```bash
just build-on-chain
just test-on-chain
```

## Off-chain: MeshJS

The `off-chain/` directory contains the transaction building and submission logic written in TypeScript.

```bash
just build-off-chain
just test-off-chain
```

## App: Vite + React

The `app/` directory is the web app, with a tab for each side. Connect a CIP-30 wallet such as Lace, with preprod selected in its network settings.

- **Your payslips** lists the payslips the wallet holds in every payroll the browser knows: the one in `off-chain/settings.json`, the ones created here, and any payroll opened from a link with `?payroll=<id>`. Each payslip shows its salary accruing second by second, and **Claim** takes what has accrued: the wallet signs, and the salary and the payslip come back to it.
- **Your payrolls** creates a payroll owned by the wallet and opens any payroll the browser knows. A payroll's view shows its parameters, whether its `payslip` credential is registered, and the link to share with employees. Its employer pays a period to a list of addresses, and recovers each salary left once the period's claim window closes. **Pay** is disabled while the payroll is paused.
- **Sell the remainder**, on a payslip in **Your payslips**, lists what is left of it for sale at a price, fee included, open for 10 minutes, an hour or a day. A buy has to be valid one minute before the payslip's recovery time at the latest, so a listing closes then, and the button is gone after that moment.
- **Market** lists the payslips for sale in every payroll the browser knows, with what is left in each one, when its period ends, the price, the 1% market fee and what the buyer pays. Below about 150 ADA the fee is under the lowest lovelace an output holds, so the treasury output carries that minimum and the buyer pays more than the price. **Buy** pays the seller and the treasury and moves the payslip to the wallet, where **Your payslips** claims it. The seller withdraws an open listing from the same tab.

```bash
just -f app/Justfile dev    # http://localhost:5180
```

The app reads chain data and submits through a proxy of the dev server: Koios by default, or Demeter when `app/.env` sets `DEMETER_API_KEY` (see [`app/.env.example`](app/.env.example)). The proxy adds the key to each request, so it never reaches the browser. The hosted demo serves the same build from Netlify, where the rule in `app/public/_redirects` proxies `/koios-preprod/*` to Koios preprod without a key.

## contracts-library (beta)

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

## Devnet: Yaci DevKit

The `devnet/` directory runs a local throwaway chain via Yaci DevKit. `just test-integration` spins it up, runs an integration smoke test, and tears it down; `just -f devnet/Justfile dev` starts a persistent devnet that off-chain components connect to automatically (via `.env`).

```bash
just test-integration
```

## Network

The active network is controlled by a single variable — `CARDANO_NETWORK` in [`.env`](.env) — which every component reads at runtime. This project runs on **preprod**:

```bash
CARDANO_NETWORK=preprod
```
To target a different network, edit that one line to `preview`, `preprod`, or `mainnet` and re-run your component's `just` task. On a public network the off-chain component uses [Koios](https://koios.rest) with no key, or a [Demeter](https://demeter.run) API key for that network when `DEMETER_API_KEY` is set. Put the key in `off-chain/.env.local`, which git ignores, never in the committed `.env`.
