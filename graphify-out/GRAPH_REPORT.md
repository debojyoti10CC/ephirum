# Graph Report - ephirum  (2026-12-13)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 776 nodes · 1286 edges · 49 communities (44 shown, 5 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 17 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `830e4c5d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- EphirumArena
- character.ts
- EphirumArena.sol
- zama/package.json
- EncryptedActions
- app/package.json
- Arena
- CombatHarness
- Character
- hardhat
- _arena
- createArenaActions
- compilerOptions
- combat.test.ts
- EncryptedCombat
- RoundState
- overrides
- Phase
- compilerOptions
- sfx.ts
- Transcript
- _replayRange
- actions.test.ts
- Seat
- View
- escrow-operators.test.ts
- createReplayReader
- replay-checker.test.ts
- vercel.json
- hit
- replay.ts
- PairCombatResult
- verifyReplay
- WalletSession
- _stage
- replay-reader.ts
- createFheClient
- confirmJoin
- view-reader.ts
- outcome
- wallet-session.ts
- TransactionTracker
- Deadline
- MockReplayReader
- fixture
- escrow-security.test.ts
- config.test.ts
- visibility.test.ts
- fixture

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 95 edges
2. `CombatHarness` - 30 edges
3. `_arena()` - 25 edges
4. `createArenaActions()` - 24 edges
5. `verifyReplay()` - 23 edges
6. `Arena` - 23 edges
7. `WalletSession` - 21 edges
8. `Character` - 19 edges
9. `write()` - 17 edges
10. `InvalidPhase` - 17 edges

## Surprising Connections (you probably didn't know these)
- `MockReplayReader` --implements--> `ReplayReader`  [EXTRACTED]
  zama/test/replay-checker.test.ts → zama/lib/replay.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/wallet-session.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/wallet-session.test.ts → app/src/lib/zama/wallet-session.ts
- `ArenaEngineHarness` --inherits--> `EphirumArena`  [EXTRACTED]
  zama/contracts/test/ArenaEngineHarness.sol → zama/contracts/EphirumArena.sol
- `prepareView()` --calls--> `maskEnemy()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedVisibility.sol

## Import Cycles
- None detected.

## Communities (49 total, 5 thin omitted)

### Community 0 - "EphirumArena"
Cohesion: 0.12
Nodes (20): EphirumArena, constructor(), AlreadyPrepared, InvalidToken, ArenaCreated, PlanningOpened, ViewPrepared, createArena() (+12 more)

### Community 1 - "character.ts"
Cohesion: 0.07
Nodes (43): AXE_ROWS, CAPES, box(), limb(), Face, FACES, faceSize(), HAMMER_ROWS (+35 more)

### Community 2 - "EphirumArena.sol"
Cohesion: 0.06
Nodes (17): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, EphirumTestToken, FAUCET_AMOUNT, FHESmoke (+9 more)

### Community 3 - "zama/package.json"
Cohesion: 0.06
Nodes (42): @fhevm/solidity, @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, @openzeppelin/confidential-contracts, @openzeppelin/contracts, solc, ts-node, @types/chai (+34 more)

### Community 4 - "EncryptedActions"
Cohesion: 0.08
Nodes (30): EncryptedActions, move(), normalize(), _stepAxis(), ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH (+22 more)

### Community 5 - "app/package.json"
Cohesion: 0.05
Nodes (35): dependencies, ethers@6.17.0, three@0.186.1, @zama-fhe/sdk@3.9.2, devDependencies, playwright@1.65.2, @types/node@26.6.5, @types/three@0.186.0 (+27 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (23): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+15 more)

### Community 7 - "CombatHarness"
Cohesion: 0.14
Nodes (14): CombatHarness, AlreadyResolved, InvalidSeat, NotAllResolved, NotInitialized, finalizeRound(), initRound(), resolveSeat() (+6 more)

### Community 8 - "Character"
Cohesion: 0.08
Nodes (13): ArenaView, createCharacter(), disposeCharacter(), getCappedPixelRatio(), isGridCoord(), isSeat(), TILE_EVEN, TILE_ODD (+5 more)

### Community 9 - "hardhat"
Cohesion: 0.18
Nodes (7): chai, @fhevm/hardhat-plugin, hardhat, @fhevm/hardhat-plugin@0.4.2, fixture(), fixture(), fixture()

### Community 10 - "_arena"
Cohesion: 0.15
Nodes (20): AlreadySubmitted, InvalidArena, InvalidPhase, NotEntitled, ActionSubmitted, PrizeClaimed, RefundClaimed, _arena() (+12 more)

### Community 11 - "createArenaActions"
Cohesion: 0.27
Nodes (6): createArenaActions(), hexCheck(), idCheck(), roundCheck(), seatCheck(), write()

### Community 12 - "compilerOptions"
Cohesion: 0.14
Nodes (13): compilerOptions, allowImportingTsExtensions, esModuleInterop, lib, module, moduleResolution, noEmit, resolveJsonModule (+5 more)

### Community 13 - "combat.test.ts"
Cohesion: 0.15
Nodes (5): Coords, DamageCase, HitCase, OutcomeCase, SixNumbers

### Community 14 - "EncryptedCombat"
Cohesion: 0.18
Nodes (14): EncryptedCombat, _absDiff(), applyDamage(), _capIncoming(), _inAttackRange(), _saturatingSub(), ACTION_ATTACK, ATTACK_RANGE (+6 more)

### Community 15 - "RoundState"
Cohesion: 0.17
Nodes (12): RoundState, actions, incoming, initialized, outcome, postHP, preHP, resolved (+4 more)

### Community 16 - "overrides"
Cohesion: 0.17
Nodes (12): ws, diff, glob, minimatch, serialize-javascript, overrides, ethers, mocha (+4 more)

### Community 17 - "Phase"
Cohesion: 0.20
Nodes (10): Phase, AwaitingOutcome, Cancelled, Draw, Finished, Lobby, Planning, PreparingViews (+2 more)

### Community 18 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, esModuleInterop, module, outDir, resolveJsonModule, strict, target, types (+1 more)

### Community 19 - "sfx.ts"
Cohesion: 0.53
Nodes (7): ac(), noise(), noiseBuffer(), out(), sfx, startAmbience(), tone()

### Community 20 - "Transcript"
Cohesion: 0.13
Nodes (15): Transcript, abortedPhase, actions, complete, exists, finalized, outcome, postHP (+7 more)

### Community 21 - "_replayRange"
Cohesion: 0.13
Nodes (19): AlreadyRevealed, InvalidCleartext, NoTranscript, NotRevealed, ReplayBounds, ReplayRequested, ReplayVerified, _batchMask() (+11 more)

### Community 22 - "actions.test.ts"
Cohesion: 0.25
Nodes (3): ActionCase, Coords, PairMoveCase

### Community 23 - "Seat"
Cohesion: 0.29
Nodes (7): Seat, confirmed, funded, fundingSuccess, player, receipt, refunded

### Community 24 - "View"
Cohesion: 0.29
Nodes (7): View, enemyVisible, enemyXOr255, enemyYOr255, ownHP, ownX, ownY

### Community 26 - "createReplayReader"
Cohesion: 0.17
Nodes (3): createReplayReader(), fixture(), revealAndVerify()

### Community 27 - "replay-checker.test.ts"
Cohesion: 0.16
Nodes (17): REPLAY_PHASE, ReplayBatch, ReplayRecord, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches(), flattenTriples(), fullMask() (+9 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "hit"
Cohesion: 0.29
Nodes (8): _canAttack(), hit(), _decodeFour(), evaluateApplyDamage(), evaluateHit(), evaluatePairCombat(), _grantDerived(), _incomingForTarget()

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (20): abiCoder, ABORTED_HANDLE_COUNT, ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT, INITIAL_HANDLE_COUNT, INITIAL_HP, MAX_COORD (+12 more)

### Community 31 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 32 - "verifyReplay"
Cohesion: 0.24
Nodes (17): assert(), assertValidReader(), assertWorldStatesEqual(), computeMovedCoords(), computeOutcome(), computePostHP(), fullMask(), indexDocumentRecords() (+9 more)

### Community 33 - "WalletSession"
Cohesion: 0.25
Nodes (3): WalletProvider, WalletSession, fixture()

### Community 34 - "_stage"
Cohesion: 0.24
Nodes (12): AlreadyResolved, InvalidOutcome, NotReady, WrongRound, OutcomeFinalized, ResolutionStage, finalizeRound(), resolveDamage() (+4 more)

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.23
Nodes (5): Address, createFheClient(), active(), checkHandles(), Ethereum

### Community 37 - "confirmJoin"
Cohesion: 0.25
Nodes (8): AlreadyConfirmed, AlreadyJoined, InvalidSeat, JoinConfirmed, JoinRequested, confirmJoin(), getFundingHandle(), requestJoin()

### Community 38 - "view-reader.ts"
Cohesion: 0.23
Nodes (5): decodeAuthorizedView(), OpponentView, Handle, readAuthorizedView(), SnapshotHandles

### Community 39 - "outcome"
Cohesion: 0.67
Nodes (3): outcome(), _decodeSix(), evaluateOutcome()

### Community 40 - "wallet-session.ts"
Cohesion: 0.38
Nodes (3): SEPOLIA_CHAIN_ID, WalletState, root

### Community 41 - "TransactionTracker"
Cohesion: 0.14
Nodes (6): Hex, PublicProof, PendingTransaction, SubmittedTransaction, TransactionTracker, fixture()

### Community 42 - "Deadline"
Cohesion: 0.29
Nodes (8): Deadline, NotFunded, ArenaCancelled, SpawnsGenerated, cancelExpiredLobby(), _captureCancellation(), recoverInactiveArena(), startArena()

### Community 43 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 46 - "config.test.ts"
Cohesion: 0.38
Nodes (4): checkDeploymentPresence(), PublicConfig, readPublicConfig(), env

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 355 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `_stage`, `confirmJoin`, `Arena`, `_arena`, `Deadline`, `Phase`, `Transcript`, `_replayRange`, `Seat`, `View`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `verifyReplay()` (e.g. with `.getReplayStatus()` and `.getTranscriptInfo()`) actually correct?**
  _`verifyReplay()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.12380952380952381 - nodes in this community are weakly interconnected._
- **Why does `chai` connect `hardhat` to `zama/package.json`, `app/package.json`, `combat.test.ts`, `escrow-security.test.ts`, `visibility.test.ts`, `actions.test.ts`, `escrow-operators.test.ts`, `createReplayReader`, `replay-checker.test.ts`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06972789115646258 - nodes in this community are weakly interconnected._
- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `app/package.json`, `combat.test.ts`, `escrow-security.test.ts`, `visibility.test.ts`, `actions.test.ts`, `escrow-operators.test.ts`, `createReplayReader`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._