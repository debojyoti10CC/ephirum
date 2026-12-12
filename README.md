# Ephirum

A six-player, simultaneous-turn fog-of-war game built on Zama FHE and an ERC-7984 test-token pool. **In development — not deployed or playable on Sepolia yet.**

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
- Experimental wallet connect/switch, read-only authorized voxel viewer, guarded transaction controllers and local browser checks. No financial/game-write UI is enabled.
- Explicitly gated deployment tooling with a partial-failure journal; no Sepolia deployment has been performed.

No Sepolia deployment addresses, verified source links, hosted game, live completed match, video or published introduction are available yet. Local mocks are not Sepolia evidence or a security audit.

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
