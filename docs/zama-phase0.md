# Zama migration — Phase 0 evidence

## Verified locally

- Baseline build captured before owner-directed runtime removal; prior source is backed up privately outside the repository. Initial `npm --prefix app run build` failed because dependencies were absent (`tsc: not found`). After `npm --prefix app ci`, the same production build passed.
- Installed direct dependency versions are exact-pinned in `zama/package.json` and lockfile.
- Hardhat 2.30.0, plugin 0.4.2, FHE Solidity 0.11.1, confidential-contracts 0.5.3, OpenZeppelin 5.6.1, ethers 6.17.0.
- Solidity 0.8.28, Cancun, optimizer 200. Compiler download failed with HH502; exact-pinned npm `solc@0.8.28` now supplies the local compiler through Hardhat's compiler subtask.
- `cd zama && npm run compile && npm test && npm run typecheck` pass. One smoke test covers encrypted uint8 input, encrypted addition, authorized user decryption to 42, unauthorized decryption rejection, wrong submitting signer rejection, and empty-proof rejection.
- This is **local FHEVM mock evidence only**, not a game, security audit, ERC-7984 transfer test, or Sepolia evidence.

## Sources and compatibility boundaries

Installed `@fhevm/hardhat-plugin/README.md` provides the encrypted-input/user-decryption pattern and Cancun requirement. Official setup reference: https://docs.zama.ai/protocol/solidity-guides/getting-started/setup (retrieved successfully). Exact installed packages are the implementation reference; live Sepolia addresses/configuration have **not** been validated. Confidential-contract/token compatibility remains to be exercised in Phase 1.

Gemini review was launched via `agy --dangerously-skip-permissions --model gemini-4-neon-high -p ...`, read-only, to independently check Phase 0 compatibility. Its findings were reviewed locally; the raw report is excluded from publication because it references removed source. It confirmed the local peer/compiler constraints and identified ERC-7984 transfer and ACL tests as the next prerequisite. Package-address consistency in that report is not independent live-network verification. CLI reported ignored invalid `unsandboxed` rules in the user's settings; no user settings were modified.

## Dependency security checkpoint (not cleared)

`cd zama && npm audit --json`: 24 findings (12 low, 3 moderate, 9 high, 0 critical). No force-upgrade applied. Direct packages implicated include ethers (runtime), FHE plugin/Hardhat matchers/ethers plugin (development), Hardhat and solc. Relayer SDK is currently transitive tooling but would become browser-runtime exposure if adopted by the frontend. Other implicated packages include ws, tmp, serialize-javascript, elliptic, minimatch and mocha. Development-only does not imply harmless: tooling processes untrusted inputs and may handle deployment signers. Detailed advisory/exploitability and upgrade compatibility triage remains open; do not clear the deployment security gate from these tests.

## Prompt-to-artifact audit / remaining work

| Requirement | Evidence / status |
|---|---|
| Follow migration.md in order | Phase 0 smoke gate passed; Phase 0 documentation/security tasks still open |
| Preserve baseline and build baseline | Private source backup retained outside repository; cleaned development landing build passes |
| FHE encrypted input + user decrypt | FHESmoke.sol and smoke.test.ts, compile/test/typecheck pass |
| Use Gemini subagent from terminal | Completed Gemini review examined locally; raw report not published |
| ERC-7984 receipt semantics, rules, privacy, escrow | Token and transfer tests implemented (see below); escrow/game gates remain open |
| Wallet/browser/voxel onboarding | Not implemented; Phase 4–5 remain open |
| Sepolia, verified source, hosting, video and X | Not performed; Phase 6 requires external credentials/funding/publication approval |

## Phase 1 token prerequisite

`EphirumTestToken.sol` now inherits ERC7984 and ZamaEthereumConfig. Its repeatable faucet mints exactly 100 test tokens per call to the caller; six decimals and no monetary value. `token.test.ts` verifies authorized encrypted balances, unauthorized balance decryption rejection, exact 10-token operator transfer, insufficient-balance zero transfer (including decrypting the actual transfer-event receipt), missing/expired/revoked operators. `npm run compile`, `npm test` (4 tests), and `npm run typecheck` pass. Contract-to-contract transient/persistent receipt ACLs and the escrow state machine remain untested/unimplemented; this is not the Phase 1 gate.

Next: implement create/requestJoin/confirmJoin and cancellation refunds using actual receipt handles, then exercise persistent receipt ACL and proof verification. Dependency triage and live official Sepolia validation remain open. Do not mark the overall goal complete.

## Owner-directed publication and four-player update

Published project branding is Ephirum only. Removed the prior runtime, screenshots and raw historical review; a private local backup is outside the repository. The cleaned app is a development landing, not playable gameplay. App build and contract compile/typecheck pass. Five local tests now include a four-seat lobby lifecycle: valid public funding proofs submitted by an outsider, fifth-seat and duplicate-wallet rejection, expiry cancellation, four independent exact refunds and repeated/outsider refund rejection. Remaining escrow adversarial cases and engine gates are open. Four-player combat/view/spawn rules require specification updates before engine work.
