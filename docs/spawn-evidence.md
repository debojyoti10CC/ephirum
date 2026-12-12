# Six-player encrypted start evidence

> Start-stage evidence. Current staged masked snapshots and planning timing are documented in [visibility-evidence.md](visibility-evidence.md); that document supersedes the initial own-only view interface described below.

## Start-stage scope


`startArena` is permissionless, requires six proof-verified full deposits before lobby expiry, and cannot run twice. It generates each player's x/y with Zama bounded encrypted RNG in the six disjoint regions declared before implementation in assumption A9. HP begins at 3 with a distinct per-seat ciphertext to avoid shared ACL-granted constant handles.

`getSpawnView` returns only the calling participant's encrypted initial x/y/HP. It is **not** the full gameplay `getView`: fixed-shape masked enemy snapshots, actions, resolution and outcome proofs are not implemented. The landing page is not a wallet/game client.

The successful start opens a 90-second planning deadline and resets the 24-hour inactivity deadline. Since actions/resolution are not yet implemented, this is a development spine only: deposits can be refunded after whole-arena inactivity cancellation, not immediately during planning. There is no administrative escape hatch or winner selection.

## Local verification

`cd zama && npm run compile && npm test && npm run typecheck && npm run export-abi` passes with **19 tests**. `test/spawn.test.ts` verifies:

- Empty or partially confirmed seats cannot start; an outsider can start after all six verified deposits.
- Every own-authorized decryption succeeds, HP is 3, all coordinates are within the declared region, and all six tiles are distinct.
- Each x/y/HP handle rejects another participant and unrelated-wallet decryption.
- Outsiders cannot request another participant's spawn view.
- Start cannot reroll spawns; lobby cancellation and refund are unavailable while active.
- Planning/recovery timestamps are 90 seconds / 24 hours from the successful start.
- Early recovery fails without changing its deadline; exact-boundary recovery cancels the whole arena.
- Every player independently recovers the actual deposit after cancellation.
- Start at lobby expiry fails; unfinished lobby long-stop recovery succeeds.
- Local start gas is asserted below 16 million; this is not a Sepolia gas/FHE resource measurement.

## Completion audit

| Requirement | Evidence / remaining work |
|---|---|
| Six-player target | PLAYER_COUNT=6; six-seat lifecycle and distinct-spawn tests |
| Protocol RNG, one spawn | FHE.randEuint8 bounds 2/4; phase-gated start; local tests |
| Authorized hidden state | Own spawn ACL tests pass; full masked opponent view still missing |
| Real encrypted rounds | Missing actions, movement, damage, visibility, proof-finalized outcome |
| Settlement | Expiry/inactivity refunds tested; win/draw payout missing |
| Browser game | Minimal development landing only; wallet/relayer/game screens missing |
| Performance | Local start gas bound only; round and live protocol feasibility missing |
| Sepolia/hosting/video/X | Not deployed/published; credentials, funding and approval required |
| Parallel delegated work | Antigravity dependency remediation reviewed and merged; clean main-tree rerun passes |

The overall implementation goal is **not complete**. Next complete six-player combat/view/outcome specification, then implement masked snapshots and encrypted rounds. Attack target policy remains unresolved.
