# Graph Report - ephirum  (2026-12-13)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 859 nodes · 1493 edges · 55 communities (50 shown, 5 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 20 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d3c8e2e6`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- EphirumArena
- character.ts
- EphirumArena.sol
- zama/package.json
- ActionsHarness
- game-lifecycle.test.mjs
- Arena
- CombatHarness
- Character
- hardhat
- authorized-viewer.ts
- createArenaActions
- compilerOptions
- combat.test.ts
- _arena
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
- EncryptedActions
- replay-checker.test.ts
- vercel.json
- ZamaEthereumConfig
- replay.ts
- devDependencies
- confirmJoin
- WalletSession
- mountEscrowPanel
- replay-reader.ts
- createFheClient
- memoryStorage
- Deadline
- main.ts
- ref_node_assert
- arena-actions.ts
- PairMoveResult
- verifyReplay
- VisibilityHarness
- EncryptedVisibility
- MockReplayReader
- PendingStorage
- _stage
- ActionResult
- deploy.ts
- scripts
- wallet-session.ts
- ref_node_assert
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
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/wallet-session.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/wallet-session.test.ts → app/src/lib/zama/wallet-session.ts

## Import Cycles
- None detected.

## Communities (55 total, 5 thin omitted)

### Community 0 - "EphirumArena"
Cohesion: 0.09
Nodes (39): EphirumArena, constructor(), AlreadyPrepared, AlreadyRevealed, InvalidCleartext, InvalidToken, NoTranscript, NotRevealed (+31 more)

### Community 1 - "character.ts"
Cohesion: 0.07
Nodes (43): AXE_ROWS, CAPES, box(), limb(), Face, FACES, faceSize(), HAMMER_ROWS (+35 more)

### Community 3 - "zama/package.json"
Cohesion: 0.11
Nodes (19): @fhevm/solidity, @openzeppelin/confidential-contracts, @openzeppelin/contracts, author, dependencies, ethers@6.17.0, @fhevm/solidity@0.11.1, @openzeppelin/confidential-contracts@0.5.3 (+11 more)

### Community 4 - "ActionsHarness"
Cohesion: 0.27
Nodes (9): move(), normalize(), _stepAxis(), ActionsHarness, evaluateAction(), evaluatePairMove(), _grantDerived(), pairResults (+1 more)

### Community 5 - "game-lifecycle.test.mjs"
Cohesion: 0.05
Nodes (35): dependencies, ethers@6.17.0, three@0.186.1, @zama-fhe/sdk@3.9.2, devDependencies, playwright@1.65.2, @types/node@26.6.5, @types/three@0.186.0 (+27 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (23): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+15 more)

### Community 7 - "CombatHarness"
Cohesion: 0.06
Nodes (44): EncryptedCombat, _absDiff(), applyDamage(), _canAttack(), _capIncoming(), hit(), _inAttackRange(), outcome() (+36 more)

### Community 8 - "Character"
Cohesion: 0.08
Nodes (13): ArenaView, createCharacter(), disposeCharacter(), getCappedPixelRatio(), isGridCoord(), isSeat(), TILE_EVEN, TILE_ODD (+5 more)

### Community 9 - "hardhat"
Cohesion: 0.10
Nodes (10): chai, @fhevm/hardhat-plugin, hardhat, chai@4.5.0, fixture(), fixture(), fixture(), fixture() (+2 more)

### Community 10 - "authorized-viewer.ts"
Cohesion: 0.21
Nodes (8): Ethereum, openAuthorizedViewer(), checkDeploymentPresence(), decodeAuthorizedView(), OpponentView, Handle, readAuthorizedView(), SnapshotHandles

### Community 11 - "createArenaActions"
Cohesion: 0.25
Nodes (6): createArenaActions(), hexCheck(), idCheck(), roundCheck(), seatCheck(), write()

### Community 12 - "compilerOptions"
Cohesion: 0.14
Nodes (13): compilerOptions, allowImportingTsExtensions, esModuleInterop, lib, module, moduleResolution, noEmit, resolveJsonModule (+5 more)

### Community 13 - "combat.test.ts"
Cohesion: 0.15
Nodes (5): Coords, DamageCase, HitCase, OutcomeCase, SixNumbers

### Community 14 - "_arena"
Cohesion: 0.15
Nodes (20): AlreadySubmitted, InvalidArena, InvalidPhase, NotEntitled, ActionSubmitted, PrizeClaimed, RefundClaimed, _arena() (+12 more)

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

### Community 26 - "EncryptedActions"
Cohesion: 0.20
Nodes (10): EncryptedActions, ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH, ACTION_WAIT, ACTION_WEST, MAX_COORD (+2 more)

### Community 27 - "replay-checker.test.ts"
Cohesion: 0.16
Nodes (17): REPLAY_PHASE, ReplayBatch, ReplayRecord, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches(), flattenTriples(), fullMask() (+9 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "ZamaEthereumConfig"
Cohesion: 0.22
Nodes (4): EphirumTestToken, FAUCET_AMOUNT, FHESmoke, results

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (20): abiCoder, ABORTED_HANDLE_COUNT, ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT, INITIAL_HANDLE_COUNT, INITIAL_HP, MAX_COORD (+12 more)

### Community 31 - "devDependencies"
Cohesion: 0.12
Nodes (18): @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, ts-node, @types/chai, @types/mocha, config, devDependencies (+10 more)

### Community 32 - "confirmJoin"
Cohesion: 0.25
Nodes (8): AlreadyConfirmed, AlreadyJoined, InvalidSeat, JoinConfirmed, JoinRequested, confirmJoin(), getFundingHandle(), requestJoin()

### Community 33 - "WalletSession"
Cohesion: 0.24
Nodes (3): WalletProvider, WalletSession, fixture()

### Community 34 - "mountEscrowPanel"
Cohesion: 0.21
Nodes (8): mountEscrowPanel(), invalidate(), refreshState(), bindPlanningShortcuts(), listener(), planningShortcut(), shortcuts, event

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.23
Nodes (5): Address, createFheClient(), active(), checkHandles(), Ethereum

### Community 38 - "Deadline"
Cohesion: 0.29
Nodes (8): Deadline, NotFunded, ArenaCancelled, SpawnsGenerated, cancelExpiredLobby(), _captureCancellation(), recoverInactiveArena(), startArena()

### Community 39 - "main.ts"
Cohesion: 0.32
Nodes (6): arenaIdFromInvite(), createArenaInvite(), parseArenaId(), applyInvite(), clearPublic(), root

### Community 40 - "ref_node_assert"
Cohesion: 0.14
Nodes (5): PendingTransaction, SubmittedTransaction, TransactionScope, TransactionTracker, fixture()

### Community 41 - "arena-actions.ts"
Cohesion: 0.15
Nodes (16): Hex, PublicProof, PublicConfig, openGameClient(), describePublicResult(), loadPublicArena(), PHASE_NAMES, PublicArena (+8 more)

### Community 42 - "PairMoveResult"
Cohesion: 0.29
Nodes (7): PairMoveResult, normalizedActionA, normalizedActionB, nxA, nxB, nyA, nyB

### Community 43 - "verifyReplay"
Cohesion: 0.24
Nodes (17): assert(), assertValidReader(), assertWorldStatesEqual(), computeMovedCoords(), computeOutcome(), computePostHP(), fullMask(), indexDocumentRecords() (+9 more)

### Community 44 - "VisibilityHarness"
Cohesion: 0.29
Nodes (6): VisibilityHarness, snapshots, Snapshot, visible, xOr255, yOr255

### Community 45 - "EncryptedVisibility"
Cohesion: 0.40
Nodes (6): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, evaluateSnapshot()

### Community 46 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 48 - "_stage"
Cohesion: 0.24
Nodes (12): AlreadyResolved, InvalidOutcome, NotReady, WrongRound, OutcomeFinalized, ResolutionStage, finalizeRound(), resolveDamage() (+4 more)

### Community 49 - "ActionResult"
Cohesion: 0.50
Nodes (4): ActionResult, normalizedAction, nx, ny

### Community 51 - "deploy.ts"
Cohesion: 0.38
Nodes (5): Artifact, deployArenaPair(), DeploymentRecord, readDeploymentEnvironment(), main()

### Community 52 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, benchmark:mock, compile, deploy:sepolia, export-abi, test, typecheck

### Community 53 - "wallet-session.ts"
Cohesion: 0.25
Nodes (3): SEPOLIA_CHAIN_ID, WalletState, fixture()

### Community 61 - "ref_node_assert"
Cohesion: 0.24
Nodes (3): readPublicConfig(), env, scope

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 392 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `confirmJoin`, `EphirumArena.sol`, `Deadline`, `Arena`, `_arena`, `_stage`, `Phase`, `Transcript`, `Seat`, `View`, `ZamaEthereumConfig`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.0858974358974359 - nodes in this community are weakly interconnected._
- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `game-lifecycle.test.mjs`, `combat.test.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `fixture`, `devDependencies`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06972789115646258 - nodes in this community are weakly interconnected._
- **Why does `chai` connect `hardhat` to `zama/package.json`, `game-lifecycle.test.mjs`, `combat.test.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `replay-checker.test.ts`, `fixture`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `EphirumArena.sol` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._