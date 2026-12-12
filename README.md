# Ephirum

A six-player, simultaneous-turn fog-of-war game built on Zama FHE and an ERC-7984 test-token pool. **In development — not deployed or playable on Sepolia yet.**

## Why encryption?

Public coordinates defeat fog of war. Ephirum is designed to execute movement, attacks and visibility on encrypted state, then grant each player access only to an authorized snapshot. Actions, positions and health stay encrypted during play. Participants, timing, fixed entry price, funding success and terminal outcome are public. The planned postgame policy makes gameplay transcripts publicly revealable after termination; token balances do not. Batched reveal and the replay checker are not implemented yet.

## Current implementation

- Solidity/FHE toolchain and encrypted-input/decryption smoke test.
- Six-decimal ERC-7984 test token with a bounded, repeatable self-service faucet.
- Local tests for confidential transfers, insufficient balance and operator authorization.
- Six-seat lobby escrow with proof/replay/refund tests; not deployment-ready.
- Verified six-seat start, protocol-encrypted spawns, masked initial views and whole-arena inactivity recovery (local mocks only).
- Proof-bound encrypted actions, staged simultaneous movement/combat, verified outcome proofs and winner/draw token settlement (local mocks).
- Minimal development landing page and voxel art modules. Wallet/game integration is not implemented.

No deployment addresses, verified source links, hosted game, completed match, video or published introduction are available yet. Local mocks are not Sepolia evidence or a security audit.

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
npm run build
npm run dev
```

Compiler: Solidity 0.8.28, Cancun target, optimizer 200 runs. Dependencies and local compiler are lockfile-pinned. Review `zama/.env.example`; never commit keys or populated environment files. Deployment commands are not implemented yet.

## Planned game

Six distinct wallets, 8×8 open grid, 3 HP, encrypted wait/move/melee actions, simultaneous movement then damage. Manhattan visibility radius 2; melee radius 1. Missing actions become wait at the 90-second deadline. Sudden death starts at round 8. Entry is 10 test tokens per player; no fee. Tokens have **no monetary value**.

A verified winner receives deposited tokens; draws and cancellations refund actual receipts. Lobbies expire after 15 minutes. A 24-hour inactivity escape hatch cancels the entire unfinished match; this can refund an unresolved losing position during an outage and is not production economic security. Local tests cover complete rounds, ten-round draws, verified winner payout and inactivity refunds. Replay, wallet/voxel game integration and Sepolia operation are not complete.

## Status and limitations

See [implementation plan](implementation-plan.md), [toolchain evidence](docs/zama-phase0.md), [escrow evidence](docs/escrow-evidence.md), [visibility evidence](docs/visibility-evidence.md), [action evidence](docs/action-evidence.md), [engine evidence](docs/engine-evidence.md) and [decisions](implement-stage/ASSUMPTIONS.md). Runtime dependency audit is clean after a targeted patch; 11 low-severity development-tool findings remain open. See [dependency security](docs/dependency-security.md). Funded test signers, live network validation, frontend hosting and publication approval are needed for launch. Do not send production assets.
