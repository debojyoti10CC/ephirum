# Ephirum Zama toolchain evidence

> Stage-specific evidence. Current complete local engine coverage (48 tests), combat defaults, settlement and remaining gates are recorded in [engine-evidence.md](engine-evidence.md).

Ephirum is a six-player confidential fog-of-war game built on Zama. This document records local development evidence, not a deployment or completed-game claim.

## Verified toolchain

- Node.js 22, Hardhat 2.30.0, FHEVM plugin 0.4.2, FHE Solidity 0.11.1, OpenZeppelin confidential-contracts 0.5.3 and contracts 5.6.1, ethers 6.17.0.
- Solidity 0.8.28, Cancun EVM, optimizer 200 runs. The compiler is installed and locked locally because the remote compiler downloader returned HH502.
- `FHESmoke.sol` tests encrypted input, encrypted addition, authorized user decryption, unauthorized decryption rejection, wrong submitting signer and empty-proof rejection.
- `EphirumTestToken.sol` provides six-decimal test tokens with a bounded, repeatable self-service faucet. Token tests exercise exact transfer, insufficient-balance zero transfer and operator expiry/revocation.
- `npm run compile`, `npm test`, `npm run typecheck`, `npm run export-abi` in `zama/` and `npm run build` in `app/` pass on the committed start/recovery spine: 19 local mock tests.

## Sources

The installed `@fhevm/hardhat-plugin/README.md` documents encrypted input, user decryption, persistent ACL requirements and Cancun configuration. Official setup reference: https://docs.zama.ai/protocol/solidity-guides/getting-started/setup. Package settings have not been independently verified against live deployed Sepolia infrastructure.

## Delegated verification

Gemini through Antigravity (`agy --dangerously-skip-permissions --model ...`) reviewed toolchain constraints and escrow risks. Antigravity also implemented operator/authorization integration tests and scoped dependency remediation in isolated worktrees. The primary agent reviewed changes and reran tests after integration. Findings and remaining limits appear in `escrow-review.md`, `dependency-security.md` and `dependency-agent-findings.md`.

## Evidence map

| Requirement | Evidence / status |
|---|---|
| Follow implementation order | `../implementation-plan.md`; engine, frontend and launch gates remain open |
| Build app | Minimal development landing production build passes |
| FHE proof-bound input and authorized decryption | `FHESmoke.sol`, `smoke.test.ts` |
| Confidential token and six-seat escrow | Token, escrow and operator test suites |
| Protocol-random spawns and inactivity refunds | `spawn-evidence.md` |
| Dependency audit | Runtime clean; 11 low development-tool findings documented |
| Full encrypted match and verified winner payout | Not implemented |
| Browser wallet, authorized tactical renderer, Sepolia and launch artifacts | Not complete |

Local mocks are not real-network evidence. Do not publish addresses, payouts, audits or launch links without verification. The implementation goal remains incomplete.
