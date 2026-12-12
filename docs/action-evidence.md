# Ephirum — encrypted actions built on Zama

> Stage-specific evidence. Current complete local engine coverage (48 tests), combat defaults, settlement and remaining gates are recorded in [engine-evidence.md](engine-evidence.md).

## Implemented

`submitAction(arenaId, expectedRound, encryptedAction, inputProof)` accepts one action per seated wallet in the current planning round. It checks phase, strict deadline, membership and expected round; verifies the Zama input proof against contract/sender; normalizes codes above 5 to encrypted wait; and persists the derived action for contract use only. Events expose only arena, round and seat. Submission and failed calls do not refresh inactivity timing.

`getPlanningState` returns public round, deadline and six submission flags. Actions remain encrypted; there is no plaintext action getter or action-validity event. Reusing a proof-bound ciphertext to choose the same secret action in another otherwise-valid context is not forbidden: the proof itself binds contract/sender, while arena/round checks bind the submitted operation.

Antigravity implemented `EncryptedActions`, its test-only harness and deterministic tests in an isolated worktree. The primary agent integrated the shared normalization helper into submission and independently reran the full suite. Movement uses encrypted bounded zero-delta arithmetic on coordinates 0–7; invalid codes, wait, attack and blocked moves preserve position. Private axis helpers avoid compiler stack-depth problems without changing the compiler settings.

**The movement helper is tested but not yet connected to a live round resolver.** Damage, elimination, sudden death, outcome proofs, payout and replay remain unimplemented. The current contract opens planning round 1 only.

## Verification

`cd zama && npm run compile && npm test && npm run typecheck && npm run export-abi` passes: **34 local mock tests**.

- Every action code 0–5 and invalid 6/42/255; all four edges/corners, axes and inverse directions.
- Pair movement from a common pre-state: swaps, tile sharing and opposing directions. This helper test is not a six-player round-resolution claim.
- Derived-output owner decryption succeeds; unrelated-wallet and raw-input-handle decryptions fail.
- Wrong signer, wrong contract and malformed proofs are rejected.
- Current planning accepts each of six wallets once; duplicate submission fails.
- Invalid encrypted codes use the same function and public event shape, with no cleartext validity disclosure.
- Wrong/zero round, invalid arena and outsider submissions fail without changing flags or recovery deadline.
- Submission during snapshot preparation, at planning-deadline equality and after cancellation fails.

## Remaining gates

Six-player attack target policy and combat/outcome specification, actual deadline-defaulted resolution, masked-view refresh after resolution, terminal proofs and token payouts, replay and browser integration, live Sepolia lifecycle and launch deliverables. No complete confidential match or deployment is claimed.

A separate [read-only protocol probe](sepolia-readonly.md) confirmed chain ID and nonempty bytecode at pinned Zama configuration addresses. It did not deploy Ephirum or verify proxy implementations, decryption, gas limits or gameplay.
