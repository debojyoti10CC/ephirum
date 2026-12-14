# Graph Report - ephirum-voxel-playability  (2026-12-14)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 964 nodes · 1786 edges · 69 communities (59 shown, 10 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 23 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `030d80f9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- EphirumArena
- character.ts
- EphirumArena.sol
- zama/package.json
- ActionsHarness
- app/package.json
- Arena
- CombatHarness
- ArenaView
- hardhat
- view-reader.ts
- createArenaActions
- compilerOptions
- combat.test.ts
- EncryptedCombat
- RoundState
- overrides
- Phase
- compilerOptions
- textures.ts
- Transcript
- createReplayReader
- actions.test.ts
- Seat
- View
- escrow-operators.test.ts
- ref_node_assert
- replay-checker.test.ts
- vercel.json
- TransactionTracker
- replay.ts
- devDependencies
- authorized-viewer.ts
- WalletSession
- main.ts
- replay-reader.ts
- createFheClient
- _arena
- hit
- capture-arenas.mjs
- wallet-session.ts
- arena-actions.ts
- Character
- verifyReplay
- .constructor
- PairCombatResult
- MockReplayReader
- _stage
- outcome
- game-lifecycle.test.mjs
- EncryptedActions
- deploy.ts
- scripts
- vite
- ZamaEthereumConfig
- devDependencies
- hardhat.config.ts
- PairMoveResult
- VisibilityHarness
- scripts
- EncryptedVisibility
- visibility.test.ts
- ActionResult
- fixture
- main
- directories
- confirmJoin
- Deadline

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 95 edges
2. `ArenaView` - 32 edges
3. `CombatHarness` - 30 edges
4. `createArenaActions()` - 27 edges
5. `WalletSession` - 25 edges
6. `_arena()` - 25 edges
7. `verifyReplay()` - 23 edges
8. `Arena` - 23 edges
9. `Character` - 19 edges
10. `write()` - 19 edges

## Surprising Connections (you probably didn't know these)
- `openGameClient()` --calls--> `createReplayReader()`  [EXTRACTED]
  app/src/lib/zama/game-client.ts → zama/lib/replay-reader.ts
- `openGameClient()` --calls--> `readVerifiedReplay()`  [EXTRACTED]
  app/src/lib/zama/game-client.ts → zama/lib/replay-reader.ts
- `ArenaView` --references--> `Character`  [EXTRACTED]
  app/src/game/arena-view.ts → app/src/game/character.ts
- `createArenaRenderer()` --calls--> `ArenaView`  [EXTRACTED]
  app/src/game/fallback-board.ts → app/src/game/arena-view.ts
- `openAuthorizedViewer()` --calls--> `ArenaView`  [EXTRACTED]
  app/src/lib/zama/authorized-viewer.ts → app/src/game/arena-view.ts

## Import Cycles
- None detected.

## Communities (69 total, 10 thin omitted)

### Community 0 - "EphirumArena"
Cohesion: 0.09
Nodes (39): EphirumArena, constructor(), AlreadyPrepared, AlreadyRevealed, InvalidCleartext, InvalidToken, NoTranscript, NotRevealed (+31 more)

### Community 1 - "character.ts"
Cohesion: 0.13
Nodes (17): AXE_ROWS, CAPES, Face, FACES, faceSize(), HAMMER_ROWS, HATS, materialsFor() (+9 more)

### Community 3 - "zama/package.json"
Cohesion: 0.15
Nodes (16): @fhevm/solidity, @openzeppelin/confidential-contracts, @openzeppelin/contracts, author, dependencies, ethers@6.17.0, @fhevm/solidity@0.11.1, @openzeppelin/confidential-contracts@0.5.3 (+8 more)

### Community 4 - "ActionsHarness"
Cohesion: 0.27
Nodes (9): move(), normalize(), _stepAxis(), ActionsHarness, evaluateAction(), evaluatePairMove(), _grantDerived(), pairResults (+1 more)

### Community 5 - "app/package.json"
Cohesion: 0.18
Nodes (13): dependencies, ethers@6.17.0, three@0.186.1, @zama-fhe/sdk@3.9.2, ethers, name, overrides, ws (+5 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (23): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+15 more)

### Community 7 - "CombatHarness"
Cohesion: 0.14
Nodes (14): CombatHarness, AlreadyResolved, InvalidSeat, NotAllResolved, NotInitialized, finalizeRound(), initRound(), resolveSeat() (+6 more)

### Community 8 - "ArenaView"
Cohesion: 0.06
Nodes (30): ArenaRendererHandle, ArenaRenderHints, ArenaView, getMaterial(), tick(), ArenaViewOptions, createCharacter(), disposeCharacter() (+22 more)

### Community 9 - "hardhat"
Cohesion: 0.14
Nodes (7): chai, @fhevm/hardhat-plugin, hardhat, fixture(), fixture(), fixture(), fixture()

### Community 10 - "view-reader.ts"
Cohesion: 0.32
Nodes (4): decodeAuthorizedView(), OpponentView, Handle, SnapshotHandles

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

### Community 19 - "textures.ts"
Cohesion: 0.18
Nodes (16): bricks(), cache, iconCache, ICONS, LOOT_ICONS, makeTexture(), noise(), Paint (+8 more)

### Community 20 - "Transcript"
Cohesion: 0.13
Nodes (15): Transcript, abortedPhase, actions, complete, exists, finalized, outcome, postHP (+7 more)

### Community 21 - "createReplayReader"
Cohesion: 0.17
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

### Community 26 - "ref_node_assert"
Cohesion: 0.15
Nodes (3): memoryStorage(), scope, fixture()

### Community 27 - "replay-checker.test.ts"
Cohesion: 0.16
Nodes (17): REPLAY_PHASE, ReplayBatch, ReplayRecord, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches(), flattenTriples(), fullMask() (+9 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "TransactionTracker"
Cohesion: 0.11
Nodes (6): PendingStorage, PendingTransaction, SubmittedTransaction, TransactionScope, TransactionTracker, fixture()

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (20): abiCoder, ABORTED_HANDLE_COUNT, ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT, INITIAL_HANDLE_COUNT, INITIAL_HP, MAX_COORD (+12 more)

### Community 31 - "devDependencies"
Cohesion: 0.17
Nodes (12): ts-node, @types/chai, @types/mocha, devDependencies, chai@4.5.0, @fhevm/hardhat-plugin@0.4.2, hardhat@2.30.0, ts-node@10.9.2 (+4 more)

### Community 32 - "authorized-viewer.ts"
Cohesion: 0.16
Nodes (11): Ethereum, openAuthorizedViewer(), checkDeploymentPresence(), readPublicConfig(), describePublicResult(), loadPublicArena(), PHASE_NAMES, PublicArena (+3 more)

### Community 34 - "main.ts"
Cohesion: 0.05
Nodes (56): createArenaRenderer(), addStack(), ARENA_MAPS, buildEmberQuarryVoxels(), buildFrostShaftVoxels(), DEFAULT_MAP_ID, EMBER_QUARRY_MAP, FROST_SHAFT_MAP (+48 more)

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.52
Nodes (3): createFheClient(), active(), checkHandles()

### Community 37 - "_arena"
Cohesion: 0.15
Nodes (20): AlreadySubmitted, InvalidArena, InvalidPhase, NotEntitled, ActionSubmitted, PrizeClaimed, RefundClaimed, _arena() (+12 more)

### Community 38 - "hit"
Cohesion: 0.29
Nodes (8): _canAttack(), hit(), _decodeFour(), evaluateApplyDamage(), evaluateHit(), evaluatePairCombat(), _grantDerived(), _incomingForTarget()

### Community 39 - "capture-arenas.mjs"
Cohesion: 0.18
Nodes (8): APP_DIR, main(), MAP_IDS, OUT_DIR, Metrics, contracts, exportAbis(), names

### Community 40 - "wallet-session.ts"
Cohesion: 0.18
Nodes (4): Address, Ethereum, WalletProvider, WalletState

### Community 41 - "arena-actions.ts"
Cohesion: 0.22
Nodes (11): Hex, PublicProof, PublicConfig, openGameClient(), checkReviewedDeployment(), ReviewedDeployment, reviewedDeployment, Client (+3 more)

### Community 43 - "verifyReplay"
Cohesion: 0.24
Nodes (17): assert(), assertValidReader(), assertWorldStatesEqual(), computeMovedCoords(), computeOutcome(), computePostHP(), fullMask(), indexDocumentRecords() (+9 more)

### Community 44 - ".constructor"
Cohesion: 0.27
Nodes (10): box(), limb(), makeAxe(), makeBow(), makeHammer(), makeSpear(), makeSword(), nameTag() (+2 more)

### Community 45 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 46 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 47 - "_stage"
Cohesion: 0.24
Nodes (12): AlreadyResolved, InvalidOutcome, NotReady, WrongRound, OutcomeFinalized, ResolutionStage, finalizeRound(), resolveDamage() (+4 more)

### Community 48 - "outcome"
Cohesion: 0.67
Nodes (3): outcome(), _decodeSix(), evaluateOutcome()

### Community 50 - "EncryptedActions"
Cohesion: 0.20
Nodes (10): EncryptedActions, ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH, ACTION_WAIT, ACTION_WEST, MAX_COORD (+2 more)

### Community 51 - "deploy.ts"
Cohesion: 0.38
Nodes (5): Artifact, deployArenaPair(), DeploymentRecord, readDeploymentEnvironment(), main()

### Community 52 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, benchmark:mock, compile, deploy:sepolia, export-abi, test, typecheck

### Community 53 - "vite"
Cohesion: 0.25
Nodes (3): playwright@1.65.2, playwright, vite

### Community 54 - "ZamaEthereumConfig"
Cohesion: 0.22
Nodes (4): EphirumTestToken, FAUCET_AMOUNT, FHESmoke, results

### Community 55 - "devDependencies"
Cohesion: 0.25
Nodes (8): devDependencies, @types/node@26.6.5, @types/three@0.186.0, typescript@5.9.3, vite@8.3.4, typescript, @types/node, @types/three

### Community 56 - "hardhat.config.ts"
Cohesion: 0.25
Nodes (7): @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, config, @nomicfoundation/hardhat-chai-matchers@2.1.2, @nomicfoundation/hardhat-ethers@3.1.4, solc@0.8.28

### Community 57 - "PairMoveResult"
Cohesion: 0.29
Nodes (7): PairMoveResult, normalizedActionA, normalizedActionB, nxA, nxB, nyA, nyB

### Community 58 - "VisibilityHarness"
Cohesion: 0.29
Nodes (6): VisibilityHarness, snapshots, Snapshot, visible, xOr255, yOr255

### Community 59 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, preview, test, test:browser

### Community 60 - "EncryptedVisibility"
Cohesion: 0.40
Nodes (6): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, evaluateSnapshot()

### Community 62 - "ActionResult"
Cohesion: 0.50
Nodes (4): ActionResult, normalizedAction, nx, ny

### Community 67 - "confirmJoin"
Cohesion: 0.25
Nodes (8): AlreadyConfirmed, AlreadyJoined, InvalidSeat, JoinConfirmed, JoinRequested, confirmJoin(), getFundingHandle(), requestJoin()

### Community 68 - "Deadline"
Cohesion: 0.29
Nodes (8): Deadline, NotFunded, ArenaCancelled, SpawnsGenerated, cancelExpiredLobby(), _captureCancellation(), recoverInactiveArena(), startArena()

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 415 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `confirmJoin`, `Deadline`, `_arena`, `Arena`, `_stage`, `Phase`, `Transcript`, `ZamaEthereumConfig`, `Seat`, `View`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.0858974358974359 - nodes in this community are weakly interconnected._
- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `capture-arenas.mjs`, `combat.test.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `hardhat.config.ts`, `visibility.test.ts`, `devDependencies`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1286549707602339 - nodes in this community are weakly interconnected._
- **Why does `chai` connect `hardhat` to `zama/package.json`, `capture-arenas.mjs`, `combat.test.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `replay-checker.test.ts`, `visibility.test.ts`, `devDependencies`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Should `EphirumArena.sol` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._