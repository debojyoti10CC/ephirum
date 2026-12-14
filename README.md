# Ephirum

A six-player, simultaneous-turn fog-of-war game built on Zama FHE and an ERC-7984 test-token pool. The [Sepolia test frontend](https://ephirum.vercel.app) targets the contracts in the [deployment manifest](zama/deployments/sepolia.json). Full live match and settlement acceptance is in progress.

## Why encryption?

Public coordinates defeat fog of war. Ephirum is designed to execute movement, attacks and visibility on encrypted state, then grant each player access only to an authorized snapshot. Actions, positions and health stay encrypted during play. Participants, timing, fixed entry price, funding success and terminal outcome are public. Postgame gameplay transcripts become publicly revealable after termination; token balances do not. Bounded reveal and proof-bound replay verification are implemented and tested locally.

## Current implementation

- Solidity/FHE toolchain and encrypted-input/decryption smoke test.
- Six-decimal ERC-7984 test token with a bounded, repeatable self-service faucet.
- Local tests for confidential transfers, insufficient balance and operator authorization.
- Six-seat lobby escrow with proof/replay/refund tests; not deployment-ready.
- Verified six-seat start, protocol-encrypted spawns, masked initial views and whole-arena inactivity recovery (local mocks only).
- Proof-bound encrypted actions, staged simultaneous movement/combat, verified outcome proofs and winner/draw token settlement (local mocks).
- Terminal-only bounded replay reveal, contract-checked decryption proofs and deterministic replay verification.
- Wallet connect/switch, authorized voxel viewer and guarded test-token and gameplay transactions tied to the independently reviewed Sepolia deployment.
- Sepolia deployments with exact Sourcify creation and runtime matches for both contracts. See the [review record](docs/deployment-review.md).
- **Offline Practice** mode: 24×24 voxel arenas (*Moonlit Woods*, *Frostpeak Ruins*, *Ember Keep*), fog-of-war line of sight, remembered terrain, directional footstep hearing, weapons, bow, loot powers, shrinking border, and vision-isolated bots. Offline Practice runs locally in the browser and does not execute or prove live Zama FHE.

## Credits & License

Voxel character rigs, procedural block textures, synthesized audio, 24×24 arena layouts (`shared/map.json`, `scripts/gen-map.py`), and Offline Practice match rules are ported from [codeswithroh/nightfall](https://github.com/codeswithroh/nightfall) (`197957e935a3d89bf1b1428987a1e725dfc73462`) under the [MIT License](LICENSE) (`Copyright (c) 2026 codeswithroh`).

## Run the frontend locally

From the repository root, install the frontend dependencies with `npm --prefix app ci`, then run:

```sh
export VITE_SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
export VITE_ARENA_ADDRESS="$(jq -er '.contracts.EphirumArena.address' zama/deployments/sepolia.json)"
export VITE_TOKEN_ADDRESS="$(jq -er '.contracts.EphirumTestToken.address' zama/deployments/sepolia.json)"
npm --prefix app run dev -- --host 127.0.0.1 --port 5173
```

Open [localhost:5173](http://127.0.0.1:5173). The local browser uses the deployed Sepolia contracts. To set up a match, connect six funded Sepolia wallets, mint test tokens, authorize entry, create an arena, and share its Arena ID. Each player requests a seat and submits a funding proof. Once all six seats are funded, start the arena and prepare each seat's view to enter planning.

## Development

Use Node.js 22 or later.

```sh
cd zama
npm ci
npm run compile
npm test
npm run typecheck

cd ../app
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run dev
```

Compiler: Solidity 0.8.28, Cancun target, optimizer 200 runs. Dependencies and local compiler are lockfile-pinned. Review `zama/.env.example`; never commit keys or populated environment files. Deployment tooling is documented in [deployment-tooling.md](docs/deployment-tooling.md); do not execute it without owner-approved spending and a dedicated funded test signer. Exported environment variables are required; scripts do not load `.env` automatically.

## Planned game

Six distinct wallets, 8×8 open grid, 3 HP, encrypted wait/move/melee actions, simultaneous movement then damage. Manhattan visibility radius 2; melee radius 1. Missing actions become wait at the 90-second deadline. Sudden death starts at round 8. Entry is 10 test tokens per player; no fee. Tokens have **no monetary value**.

A verified winner receives deposited tokens; draws and cancellations refund actual receipts. Lobbies expire after 15 minutes. A 24-hour inactivity escape hatch cancels the entire unfinished match; this can refund an unresolved losing position during an outage and is not production economic security. Local tests cover complete rounds, ten-round draws, verified winner payout and inactivity refunds. Replay is verified locally; wallet/voxel game integration and Sepolia operation are not complete.

## Status and limitations

See the [interim acceptance map](docs/acceptance-status.md), [frontend evidence](docs/frontend-evidence.md), [renderer evidence](docs/renderer-evidence.md), [browser SDK limits](docs/browser-sdk-evidence.md), [implementation plan](implementation-plan.md), [toolchain evidence](docs/zama-phase0.md), [escrow evidence](docs/escrow-evidence.md), [visibility evidence](docs/visibility-evidence.md), [action evidence](docs/action-evidence.md), [engine evidence](docs/engine-evidence.md), [replay evidence](docs/replay-evidence.md) and [decisions](implement-stage/ASSUMPTIONS.md). Runtime dependency audit is clean after a targeted patch; 11 low-severity development-tool findings remain open. See [dependency security](docs/dependency-security.md). Funded test signers, live network validation, frontend hosting and publication approval are needed for launch. Do not send production assets.
