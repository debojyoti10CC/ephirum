# Ephirum — six-player encrypted engine

Ephirum is built on Zama. This evidence concerns **local FHEVM mocks**, not a deployed Sepolia game or an independent security audit.

## Fixed rules and execution

Melee hits every adjacent living opponent after all moves. Each eligible hit deals 1 HP, with simultaneous saturating damage. Attacker and target liveness come from frozen pre-damage HP; an attacker killed in the same resolution still attacks. Sudden death applies an additional saturating 1 HP starting at round 8. Dead players neither move nor attack; both dead viewers and dead targets are masked in opponent slots. Every seat retains the same public submission interface to avoid disclosing elimination via interface shape.

These defaults are recorded in assumptions A12/A13 and the [implementation plan](../implementation-plan.md). Outcome is 0 for multiple survivors, 1–6 for sole winner index+1, and 7 for no survivors/draw.

Permissionless fixed-work stages:

1. `resolveRound(id, round)` requires all six submissions before deadline, or defaults missing actions to encrypted wait at/after deadline. It locks actions and freezes HP.
2. Six `resolveMove` calls update independent player positions; dead players remain fixed.
3. Six `resolveDamage` calls use all post-movement positions and immutable pre-damage HP. Only after all damage does the contract derive a publicly decryptable outcome, without publishing HP.
4. `finalizeRound` verifies the exact outcome handle and ABI-encoded result against the proof. Ongoing results increment the round and enter bounded view preparation; only all six fresh views open the next deadline. Terminal results enable winner payout or independent draw refunds.

Intermediate stages accept no action changes. Repeated/stale stages fail. Individual stage work does not reset inactivity; successful phase transitions do. Recovery globally cancels any unfinished phase; finished/draw states cannot become cancellation.

Winner claims transfer the encrypted sum of actual receipts once. There is no host-selected result, prize minting or fee. Draw/cancellation returns each actual receipt independently. Gameplay pre/post/action/outcome handles are retained by round, including initial spawn handles, and terminal-only bounded reveal/proof-bound reconstruction are covered in [replay-evidence.md](replay-evidence.md).

## Verification surface

`cd zama && npm run compile && npm test && npm run typecheck && npm run export-abi`: **86 passing local tests**, successful compile/typecheck/export. `npm run benchmark:mock` separately passes its eight-round benchmark case.

- `test/engine.test.ts`: complete production-contract ten-round all-wait draw, exact six refunds, sole-winner proof/payout, post-move multi-target hits, simultaneous lethal draw, old/forged proof rejection, duplicate stages/claims, invalid seats/rounds, dead-player movement suppression and fresh masked views.
- Winner payout leaves another arena's actual receipt intact and refundable.
- Global timeout recovery is tested during partial moves, partial damage and awaiting a valid outcome proof. Cancelling before finalization invalidates the pending result and enables refunds; finalizing first prevents later cancellation.
- Raw world handles exposed only by a **test-only** harness remain undecryptable by participants/outsiders after view grants; authorized snapshots succeed. The production ABI has no test state injector or raw-world getter.
- Deterministic encrypted fixture injection exists only on `ArenaEngineHarness`; it is not an authoritative plaintext release path or an export/deployment target.
- Antigravity independently implemented/tested combat circuits covering range, dead attackers/targets, all six winner codes, multi-target attacks, simultaneous kills, saturation, ACL and round-7/8 boundaries. Primary integration uses the same library and was independently rerun.

## Resource checkpoint

The [mock benchmark](mock-benchmark.json) records actual receipt gas and FHE/ACL event counts for eight deadline-wait rounds, including sudden death. Run `cd zama && npm run benchmark:mock`. This task is restricted to disposable chain 31337 and runs through the FHEVM-initialized Hardhat test task.

| Stage | Maximum observed local gas |
|---|---:|
| Spawn | 1,784,262 |
| One viewer snapshot | 2,722,113 |
| Lock deadline waits | 911,820 |
| One movement stage | 479,866 |
| One damage stage, before sudden death | 2,501,134 |
| One damage stage, sudden death | 2,526,564 |
| Verify ongoing outcome | 116,589 |
| Terminal reveal request (up to 12 slots) | 433,148 |
| Replay batch proof verification | 162,691 |

Compiled deployed arena bytecode: **20,543 bytes**, below the 24,576-byte EIP-170 limit. Each full round uses separate transactions for six views, action collection/deadline lock, six moves, six damage stages and proof finalization. This is tactical pacing, not a real-time server or a three-minute match guarantee.

In the measured deadline-wait scenario, one pre-sudden-death resolution records **980 FHE events**, plus **648** for six refreshed views (1,628 combined); round-8 damage adds 24 events. Actual encrypted submissions are a separate input-verification cost, not included in this deadline-default scenario. FHE event totals include trivial encryption and verification/cast events; persistent ACL grants are counted separately. Transient grants are not inferred from those event counts. The benchmark publishes no player views, signatures or private keys. The failed initial `hardhat run` probe lacked mock coprocessor initialization; the supported `benchmark:mock` test-task command succeeds.

Local protocol HCU limits are exercised by mocks; a monolithic 30-pair combat circuit exceeded the mock transaction HCU limit during delegated development, motivating bounded per-target work. **Real Sepolia gas/FHE limits and encryption/inclusion/decryption latency remain unverified.**

## Remaining gates

Frontend wallet/relayer/game integration and voxel controls, live protocol/source verification, funded dedicated signers, deployed addresses, real six-wallet privacy/lifecycle evidence, hosting, video and publication. The full objective remains incomplete. A broad engine review timed out without substantive output. A focused read-only Gemini review completed without concrete critical/high/medium findings in its supplied scope; limitations and evidence are in [engine-review.md](engine-review.md). This is not an independent security audit or security approval.
