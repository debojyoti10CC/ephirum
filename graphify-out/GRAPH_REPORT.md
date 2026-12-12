# Graph Report - ephirum  (2026-12-13)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 844 nodes · 1459 edges · 55 communities (49 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 19 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2018858c`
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
- ref_ethers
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
- createReplayReader
- actions.test.ts
- Seat
- View
- escrow-operators.test.ts
- _arena
- replay-checker.test.ts
- vercel.json
- TransactionTracker
- replay.ts
- devDependencies
- fixture
- WalletSession
- mountEscrowPanel
- replay-reader.ts
- createFheClient
- memoryStorage
- view-reader.ts
- _replayRange
- wallet-session.ts
- arena-actions.ts
- hit
- verifyReplay
- _stage
- PairCombatResult
- MockReplayReader
- PendingStorage
- outcome
- confirmJoin
- Deadline
- deploy.ts
- scripts
- fixture
- fixture

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 95 edges
2. `CombatHarness` - 30 edges
3. `createArenaActions()` - 27 edges
4. `_arena()` - 25 edges
5. `WalletSession` - 24 edges
6. `verifyReplay()` - 23 edges
7. `Arena` - 23 edges
8. `Character` - 19 edges
9. `write()` - 19 edges
10. `hardhat` - 18 edges

## Surprising Connections (you probably didn't know these)
- `openAuthorizedViewer()` --calls--> `ArenaView`  [EXTRACTED]
  app/src/lib/zama/authorized-viewer.ts → app/src/game/arena-view.ts
- `MockReplayReader` --implements--> `ReplayReader`  [EXTRACTED]
  zama/test/replay-checker.test.ts → zama/lib/replay.ts
- `openGameClient()` --calls--> `TransactionTracker`  [EXTRACTED]
  app/src/lib/zama/game-client.ts → app/src/lib/zama/transactions.ts
- `fixture()` --calls--> `TransactionTracker`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/transactions.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/wallet-session.ts

## Import Cycles
- None detected.

## Communities (55 total, 6 thin omitted)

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
Cohesion: 0.11
Nodes (19): @fhevm/solidity, @openzeppelin/confidential-contracts, @openzeppelin/contracts, author, dependencies, ethers@6.17.0, @fhevm/solidity@0.11.1, @openzeppelin/confidential-contracts@0.5.3 (+11 more)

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
Cohesion: 0.10
Nodes (10): chai, @fhevm/hardhat-plugin, hardhat, hardhat@2.30.0, fixture(), fixture(), fixture(), fixture() (+2 more)

### Community 10 - "ref_ethers"
Cohesion: 0.17
Nodes (6): decodeAuthorizedView(), OpponentView, Handle, readAuthorizedView(), SnapshotHandles, scope

### Community 11 - "createArenaActions"
Cohesion: 0.25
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

### Community 21 - "createReplayReader"
Cohesion: 0.18
Nodes (3): createReplayReader(), fixture(), revealAndVerify()

### Community 22 - "actions.test.ts"
Cohesion: 0.25
Nodes (3): ActionCase, Coords, PairMoveCase

### Community 23 - "Seat"
Cohesion: 0.29
Nodes (7): Seat, confirmed, funded, fundingSuccess, player, receipt, refunded

### Community 24 - "View"
Cohesion: 0.29
Nodes (7): View, enemyVisible, enemyXOr255, enemyYOr255, ownHP, ownX, ownY

### Community 26 - "_arena"
Cohesion: 0.15
Nodes (20): AlreadySubmitted, InvalidArena, InvalidPhase, NotEntitled, ActionSubmitted, PrizeClaimed, RefundClaimed, _arena() (+12 more)

### Community 27 - "replay-checker.test.ts"
Cohesion: 0.16
Nodes (17): REPLAY_PHASE, ReplayBatch, ReplayRecord, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches(), flattenTriples(), fullMask() (+9 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "TransactionTracker"
Cohesion: 0.23
Nodes (4): PendingTransaction, SubmittedTransaction, TransactionScope, TransactionTracker

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (20): abiCoder, ABORTED_HANDLE_COUNT, ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT, INITIAL_HANDLE_COUNT, INITIAL_HP, MAX_COORD (+12 more)

### Community 31 - "devDependencies"
Cohesion: 0.12
Nodes (18): @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, ts-node, @types/chai, @types/mocha, config, devDependencies (+10 more)

### Community 33 - "WalletSession"
Cohesion: 0.25
Nodes (3): WalletProvider, WalletSession, fixture()

### Community 34 - "mountEscrowPanel"
Cohesion: 0.47
Nodes (3): mountEscrowPanel(), invalidate(), refreshState()

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.23
Nodes (5): Address, createFheClient(), active(), checkHandles(), Ethereum

### Community 38 - "view-reader.ts"
Cohesion: 0.25
Nodes (7): Ethereum, openAuthorizedViewer(), checkDeploymentPresence(), loadPublicArena(), PHASE_NAMES, PublicArena, readPublicArena()

### Community 39 - "_replayRange"
Cohesion: 0.13
Nodes (19): AlreadyRevealed, InvalidCleartext, NoTranscript, NotRevealed, ReplayBounds, ReplayRequested, ReplayVerified, _batchMask() (+11 more)

### Community 40 - "wallet-session.ts"
Cohesion: 0.18
Nodes (5): readPublicConfig(), SEPOLIA_CHAIN_ID, WalletState, root, env

### Community 41 - "arena-actions.ts"
Cohesion: 0.22
Nodes (11): Hex, PublicProof, PublicConfig, openGameClient(), checkReviewedDeployment(), ReviewedDeployment, reviewedDeployment, Client (+3 more)

### Community 42 - "hit"
Cohesion: 0.29
Nodes (8): _canAttack(), hit(), _decodeFour(), evaluateApplyDamage(), evaluateHit(), evaluatePairCombat(), _grantDerived(), _incomingForTarget()

### Community 43 - "verifyReplay"
Cohesion: 0.24
Nodes (17): assert(), assertValidReader(), assertWorldStatesEqual(), computeMovedCoords(), computeOutcome(), computePostHP(), fullMask(), indexDocumentRecords() (+9 more)

### Community 44 - "_stage"
Cohesion: 0.24
Nodes (12): AlreadyResolved, InvalidOutcome, NotReady, WrongRound, OutcomeFinalized, ResolutionStage, finalizeRound(), resolveDamage() (+4 more)

### Community 45 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 46 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 48 - "outcome"
Cohesion: 0.67
Nodes (3): outcome(), _decodeSix(), evaluateOutcome()

### Community 49 - "confirmJoin"
Cohesion: 0.25
Nodes (8): AlreadyConfirmed, AlreadyJoined, InvalidSeat, JoinConfirmed, JoinRequested, confirmJoin(), getFundingHandle(), requestJoin()

### Community 50 - "Deadline"
Cohesion: 0.29
Nodes (8): Deadline, NotFunded, ArenaCancelled, SpawnsGenerated, cancelExpiredLobby(), _captureCancellation(), recoverInactiveArena(), startArena()

### Community 51 - "deploy.ts"
Cohesion: 0.38
Nodes (5): Artifact, deployArenaPair(), DeploymentRecord, readDeploymentEnvironment(), main()

### Community 52 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, benchmark:mock, compile, deploy:sepolia, export-abi, test, typecheck

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 390 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `Arena`, `_replayRange`, `_stage`, `Phase`, `confirmJoin`, `Deadline`, `Transcript`, `Seat`, `View`, `_arena`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.12380952380952381 - nodes in this community are weakly interconnected._
- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `app/package.json`, `combat.test.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `fixture`, `devDependencies`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06972789115646258 - nodes in this community are weakly interconnected._
- **Why does `chai` connect `hardhat` to `zama/package.json`, `app/package.json`, `combat.test.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `replay-checker.test.ts`, `fixture`, `devDependencies`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `EphirumArena.sol` be split into smaller, more focused modules?**
  _Cohesion score 0.06025369978858351 - nodes in this community are weakly interconnected._