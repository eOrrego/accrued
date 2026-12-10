# accrued

Earned wages on Cardano, paid as they accrue.

An employer locks a pay period's salary in a ContractsLibrary vesting contract, and the employee withdraws what they have earned at any moment, second by second. The right to collect is a payslip token: whoever holds it collects, so an employee can sell the rest of a period to an investor at a discount and get the money today. The protocol earns a fee on every payslip sale.

## Team

- Esteban Orrego ([@eOrrego](https://github.com/eOrrego))

## Status

Built during the Cardano DevX Hackathon 2026, from 10 to 13 December. Work in progress. Done: the payroll parameters in Settings, the `payslip` validator, specified in [`spec/payslip.md`](spec/payslip.md) and tested rule by rule, the off-chain builders that pay a period and claim a salary with its payslip, and the payroll's CLI, with an end-to-end test that pays, claims, pauses, sells a payslip and recovers on a local devnet. The CI builds the project and runs every test, including that end-to-end test. Next: the deployment on preprod, which is the first run against Koios and Demeter, and the frontend. The gift card example from the scaffold stays until the payroll's end-to-end test replaces it.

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
