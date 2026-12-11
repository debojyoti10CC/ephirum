# Lobby escrow evidence

## Implemented scope

`EphirumArena` currently supports creation, four distinct reserved seats, actual encrypted receipt accounting, proof-verified funding booleans, permissionless lobby expiry cancellation and one refund per occupied seat. It has no game start, active match, winner payout, inactivity recovery or replay implementation. These tests do not clear the full migration Phase 1 gate because starting a funded game is not implemented.

Funding confirmations are single-use even when a valid proof reports failure. Previously only successful confirmations were guarded; a valid false result could be confirmed repeatedly. This did not create funds or extend deadlines, but produced repeatable state/event processing. The separate `confirmed` flag now rejects both forms of replay.

## Verification

`cd zama && npm run compile && npm test && npm run typecheck`: all pass, **9 local mock tests**.

`test/escrow.test.ts` checks:
- Four distinct wallets reserve and fully fund seats.
- A nonparticipant submits valid funding proofs.
- Duplicate wallet/fifth-seat attempts fail.
- Cancellation at the expiry boundary allows four independent exact refunds.
- Double refunds and outsider refunds fail.

`test/escrow-security.test.ts` checks:
- Forged cleartext, empty proof and proof replay against a different seat or arena fail.
- Successful and failed confirmation proofs are both single-use.
- Insufficient funding cannot be confirmed as success.
- Failed zero receipts and unconfirmed full receipts remain recoverable.
- Concurrent arenas do not subsidize refunds; the final balances match actual deposits.
- Missing operator authorization rolls back reserved-seat state.
- Early cancellation fails; funding confirmation and joins at/after expiry fail.
- Cancellation is terminal for lobby operations.
- Invalid arena/seat identifiers and zero/EOA token constructor addresses fail.

The token and FHE tests additionally cover operator expiry/revocation, encrypted balance access and signer-bound encrypted inputs. Production Zama services, four-player gameplay, malicious token callbacks, nonzero partial-receipt behavior and real Sepolia execution are **not** established by this evidence. The selected token transfers zero rather than a partial amount when insufficient; refund accounting still uses the actual returned receipt, not the fixed request.

## Review and remaining decisions

A new read-only Gemini escrow review was invoked using `agy --dangerously-skip-permissions --model gemini-4-neon-high --print-timeout 180s -p ...`. Review results are pending, not an approval. An earlier invocation failed because its timeout lacked the required `s` unit; it did not perform a review.

Owner confirmation is still needed on whether four-player melee hits all adjacent opponents or one target. Complete the four-player spawn/view/elimination/outcome specification before engine implementation. No plaintext gameplay shortcut is allowed.

## Graph state

Installed the optional local `tree-sitter-solidity` parser into the existing Graphify tool environment. Solidity definitions now index: `graphify def confirmJoin` resolves to `zama/contracts/EphirumArena.sol`. Graphify reports missing source-file metadata for external Solidity type nodes, but project definitions and refresh commands succeed. This graph is navigation evidence, not a security audit.
