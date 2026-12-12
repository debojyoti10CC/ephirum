# Ephirum — Zama confidential visibility

> Stage-specific evidence. Current complete local engine coverage (48 tests), combat defaults, settlement and remaining gates are recorded in [engine-evidence.md](engine-evidence.md).

Ephirum is built on Zama FHE. This document describes verified local initial-view behavior, not completed gameplay or Sepolia operation.

## Snapshot contract

Each participant receives exactly three own-state ciphertexts and five fixed opponent slots. Every opponent slot contains `enemyVisible`, `enemyXOr255` and `enemyYOr255`, in ascending public seat order excluding the viewer. Enemy HP is absent. Manhattan distance at most 2 reveals masked coordinates; hidden coordinates decrypt to 255.

`EncryptedVisibility` uses encrypted comparisons, high/low selection before subtraction, safe 0–7 coordinate differences and encrypted selection. The maximum distance is 14, fitting uint8. Snapshot handles are derived outputs, not raw enemy handles. World x/y/HP handles persist for contract use only; snapshot handles receive contract and viewer grants. No hidden predicate changes the number of slots, grants or events.

## Bounded start preparation

`startArena` verifies six deposits and generates encrypted spawns once, entering `PreparingViews`. Anyone calls `prepareView(id, seat)` exactly once for each of six seats. Every call computes five masked opponents, with fixed work independent of visibility. There is no action submission or position change during preparation.

Only the sixth preparation opens `Planning`, sets its 90-second deadline and updates the successful phase-transition timestamp. Partial preparation does not extend the 24-hour inactivity deadline. Partial or completed preparation can be cancelled as a whole by inactivity recovery, enabling actual-receipt refunds. Public getters reject incomplete snapshots. ACL grants are observable; recipients may learn prepared outputs before the final planning transition, but cannot submit actions during preparation.

## Verification

Antigravity implemented the visibility helper, proof-bound test harness and focused tests in an isolated worktree. The primary agent reviewed and merged those files, integrated staged snapshots, and reran the merged suite: **24 tests pass**, compilation/typecheck/ABI export pass.

- Deterministic encrypted tests cover distances 0, 1, 2 and 3, far corners, all coordinate ordering directions and swapped endpoints.
- Hidden snapshots consistently decrypt to 255; authorized owners decrypt outputs; unrelated wallets cannot decrypt them.
- Raw enemy input handles are distinct from snapshot outputs and are not persistently granted by the helper harness.
- Wrong-signer and malformed input proofs fail.
- Six-player integration decrypts own positions, reconstructs expected distances only in the test, and checks every masked opponent slot against the encrypted result.
- Opponent wallets cannot decrypt another viewer's masked coordinate handles.
- Early view reads, invalid indices and repeated preparation fail. The deadline opens after all six preparations, not before.
- Partial preparation recovery is tested; its deadline is unchanged and remaining preparation cannot proceed after cancellation.
- Start and each view-preparation transaction have local gas assertions below 16 million. Real Sepolia FHE resource feasibility remains unverified.

## Open gates

No round action, movement, combat, elimination, outcome proof, winner payout or postgame transcript implementation yet. Round-version output is currently 1 because only initial snapshots exist. Views must be refreshed after future verified resolutions. Browser wallet/game integration and live-network/submission evidence remain incomplete. Attack-target policy still needs a complete six-player specification.

See [implementation plan](../implementation-plan.md), [spawn evidence](spawn-evidence.md), [dependency status](dependency-security.md) and [toolchain evidence](zama-phase0.md).
