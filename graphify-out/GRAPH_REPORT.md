# Graph Report - ephirum  (2026-12-15)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1319 nodes · 2615 edges · 71 communities (62 shown, 9 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 46 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `286c3954`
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
- maps.ts
- hardhat
- WalletSession
- createArenaActions
- compilerOptions
- combat.test.ts
- EncryptedCombat
- RoundState
- overrides
- Phase
- compilerOptions
- act
- Transcript
- createReplayReader
- actions.test.ts
- Seat
- View
- escrow-operators.test.ts
- deploy.ts
- replay-checker.test.ts
- vercel.json
- maps-practice.test.ts
- replay.ts
- devDependencies
- Character
- verifyReplay
- main.ts
- replay-reader.ts
- createFheClient
- ref_node_fs
- hit
- MockReplayReader
- OfflineSession
- arena-actions.ts
- bot.ts
- mountEscrowPanel
- spawn
- PairCombatResult
- nightfall-rules.ts
- outcome
- _arena
- EncryptedActions
- OfflineArenaEngine
- scripts
- ref_node_assert
- ZamaEthereumConfig
- ref_node_assert
- PairMoveResult
- VisibilityHarness
- EncryptedVisibility
- _stage
- ActionResult
- fixture
- map.ts
- authorized-viewer.ts
- confirmJoin
- Deadline
- FallbackPracticeScene
- PracticeSceneHandle
- ArenaScene

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 95 edges
2. `OfflineSession` - 56 edges
3. `ArenaScene` - 43 edges
4. `ArenaView` - 30 edges
5. `CombatHarness` - 30 edges
6. `FallbackPracticeScene` - 29 edges
7. `PracticeSceneHandle` - 29 edges
8. `createArenaActions()` - 27 edges
9. `WalletSession` - 25 edges
10. `Character` - 25 edges

## Surprising Connections (you probably didn't know these)
- `openGameClient()` --calls--> `createReplayReader()`  [EXTRACTED]
  app/src/lib/zama/game-client.ts → zama/lib/replay-reader.ts
- `openGameClient()` --calls--> `readVerifiedReplay()`  [EXTRACTED]
  app/src/lib/zama/game-client.ts → zama/lib/replay-reader.ts
- `OfflineSession` --references--> `Character`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/character.ts
- `OfflineSession` --references--> `Broadcast`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/nightfall-rules.ts
- `OfflineSession` --references--> `Vision`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/nightfall-rules.ts

## Import Cycles
- None detected.

## Communities (71 total, 9 thin omitted)

### Community 0 - "EphirumArena"
Cohesion: 0.09
Nodes (39): EphirumArena, constructor(), AlreadyPrepared, AlreadyRevealed, InvalidCleartext, InvalidToken, NoTranscript, NotRevealed (+31 more)

### Community 1 - "character.ts"
Cohesion: 0.05
Nodes (56): APPEARANCE_KEY, DEFAULT_HAT_INDEX, HAT_STYLES, PlayerAppearance, readAppearance(), SANTA_HAT_INDEX, saveAppearance(), SKIN_TONES (+48 more)

### Community 3 - "zama/package.json"
Cohesion: 0.11
Nodes (19): @fhevm/solidity, @openzeppelin/confidential-contracts, @openzeppelin/contracts, author, dependencies, ethers@6.17.0, @fhevm/solidity@0.11.1, @openzeppelin/confidential-contracts@0.5.3 (+11 more)

### Community 4 - "ActionsHarness"
Cohesion: 0.27
Nodes (9): move(), normalize(), _stepAxis(), ActionsHarness, evaluateAction(), evaluatePairMove(), _grantDerived(), pairResults (+1 more)

### Community 5 - "app/package.json"
Cohesion: 0.09
Nodes (27): dependencies, ethers@6.17.0, three@0.186.1, @zama-fhe/sdk@3.9.2, devDependencies, @types/node@26.6.5, @types/three@0.186.0, typescript@5.9.3 (+19 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (23): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+15 more)

### Community 7 - "CombatHarness"
Cohesion: 0.14
Nodes (14): CombatHarness, AlreadyResolved, InvalidSeat, NotAllResolved, NotInitialized, finalizeRound(), initRound(), resolveSeat() (+6 more)

### Community 8 - "maps.ts"
Cohesion: 0.05
Nodes (44): ArenaRendererHandle, ArenaRenderHints, ArenaView, getMaterial(), tick(), ArenaViewOptions, createCharacter(), disposeCharacter() (+36 more)

### Community 9 - "hardhat"
Cohesion: 0.11
Nodes (9): chai, @fhevm/hardhat-plugin, hardhat, fixture(), fixture(), fixture(), fixture(), Coords (+1 more)

### Community 10 - "WalletSession"
Cohesion: 0.14
Nodes (6): SEPOLIA_CHAIN_ID, WalletProvider, WalletSession, WalletState, fixture(), fixture()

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

### Community 19 - "act"
Cohesion: 0.13
Nodes (21): act(), aliveCount(), blocksSight(), checkWinner(), computeVision(), sees(), damage(), dist2() (+13 more)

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

### Community 26 - "deploy.ts"
Cohesion: 0.38
Nodes (5): Artifact, deployArenaPair(), DeploymentRecord, readDeploymentEnvironment(), main()

### Community 27 - "replay-checker.test.ts"
Cohesion: 0.16
Nodes (17): REPLAY_PHASE, ReplayBatch, ReplayRecord, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches(), flattenTriples(), fullMask() (+9 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "maps-practice.test.ts"
Cohesion: 0.10
Nodes (19): BOW_COOLDOWN_SLOTS, BOW_DMG, CHEST_GOLDEN_APPLE, CHEST_HAMMER, CHEST_QUIVER, createArena(), createWorld(), HISTORY (+11 more)

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (20): abiCoder, ABORTED_HANDLE_COUNT, ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT, INITIAL_HANDLE_COUNT, INITIAL_HP, MAX_COORD (+12 more)

### Community 31 - "devDependencies"
Cohesion: 0.11
Nodes (19): @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, ts-node, @types/chai, @types/mocha, config, devDependencies (+11 more)

### Community 33 - "verifyReplay"
Cohesion: 0.24
Nodes (17): assert(), assertValidReader(), assertWorldStatesEqual(), computeMovedCoords(), computeOutcome(), computePostHP(), fullMask(), indexDocumentRecords() (+9 more)

### Community 34 - "main.ts"
Cohesion: 0.09
Nodes (36): isArenaMapId(), mapIdForArenaId(), mapIdFromSearch(), createPracticeScene(), ac(), noise(), noiseBuffer(), out() (+28 more)

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.23
Nodes (5): Address, createFheClient(), active(), checkHandles(), Ethereum

### Community 37 - "ref_node_fs"
Cohesion: 0.10
Nodes (12): playwright@1.65.2, APP_DIR, main(), OUT_DIR, PRACTICE_MAPS, reviewed, playwright, vite (+4 more)

### Community 38 - "hit"
Cohesion: 0.29
Nodes (8): _canAttack(), hit(), _decodeFour(), evaluateApplyDamage(), evaluateHit(), evaluatePairCombat(), _grantDerived(), _incomingForTarget()

### Community 39 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 40 - "OfflineSession"
Cohesion: 0.10
Nodes (10): Arena, coachMark(), coachSeen(), esc(), h(), key(), OfflineSession, syncAll() (+2 more)

### Community 41 - "arena-actions.ts"
Cohesion: 0.15
Nodes (16): Hex, PublicProof, PublicConfig, openGameClient(), describePublicResult(), loadPublicArena(), PHASE_NAMES, PublicArena (+8 more)

### Community 42 - "bot.ts"
Cohesion: 0.12
Nodes (18): BOT_NAMES, PracticeBot, schedule(), PracticeBotOptions, ACT_BOW, ACT_MOVE, ACT_POWER, ACT_SWORD (+10 more)

### Community 43 - "mountEscrowPanel"
Cohesion: 0.21
Nodes (8): mountEscrowPanel(), invalidate(), refreshState(), bindPlanningShortcuts(), listener(), planningShortcut(), shortcuts, event

### Community 44 - "spawn"
Cohesion: 0.50
Nodes (3): ByteStreamRng, spawn(), swap()

### Community 45 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 46 - "nightfall-rules.ts"
Cohesion: 0.05
Nodes (48): ActError, APPLE_HEAL, BLINK_RANGE, BOW_RANGE, Broadcast, CAUSE_BORDER, CAUSE_BOW, CAUSE_SWORD (+40 more)

### Community 48 - "outcome"
Cohesion: 0.67
Nodes (3): outcome(), _decodeSix(), evaluateOutcome()

### Community 49 - "_arena"
Cohesion: 0.15
Nodes (20): AlreadySubmitted, InvalidArena, InvalidPhase, NotEntitled, ActionSubmitted, PrizeClaimed, RefundClaimed, _arena() (+12 more)

### Community 50 - "EncryptedActions"
Cohesion: 0.20
Nodes (10): EncryptedActions, ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH, ACTION_WAIT, ACTION_WEST, MAX_COORD (+2 more)

### Community 51 - "OfflineArenaEngine"
Cohesion: 0.16
Nodes (10): broadcast(), cloneArena(), cloneBroadcast(), cloneVision(), createBroadcast(), createSeededRng(), createVision(), OfflineArenaEngine (+2 more)

### Community 52 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, benchmark:mock, compile, deploy:sepolia, export-abi, test, typecheck

### Community 53 - "ref_node_assert"
Cohesion: 0.12
Nodes (6): readPublicConfig(), OUTFITS, PRACTICE_MAPS, env, memoryStorage(), scope

### Community 54 - "ZamaEthereumConfig"
Cohesion: 0.22
Nodes (4): EphirumTestToken, FAUCET_AMOUNT, FHESmoke, results

### Community 56 - "ref_node_assert"
Cohesion: 0.11
Nodes (6): PendingStorage, PendingTransaction, SubmittedTransaction, TransactionScope, TransactionTracker, fixture()

### Community 57 - "PairMoveResult"
Cohesion: 0.29
Nodes (7): PairMoveResult, normalizedActionA, normalizedActionB, nxA, nxB, nyA, nyB

### Community 58 - "VisibilityHarness"
Cohesion: 0.29
Nodes (6): VisibilityHarness, snapshots, Snapshot, visible, xOr255, yOr255

### Community 60 - "EncryptedVisibility"
Cohesion: 0.40
Nodes (6): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, evaluateSnapshot()

### Community 61 - "_stage"
Cohesion: 0.24
Nodes (12): AlreadyResolved, InvalidOutcome, NotReady, WrongRound, OutcomeFinalized, ResolutionStage, finalizeRound(), resolveDamage() (+4 more)

### Community 62 - "ActionResult"
Cohesion: 0.50
Nodes (4): ActionResult, normalizedAction, nx, ny

### Community 65 - "map.ts"
Cohesion: 0.06
Nodes (31): Particle, TEX, ALL_PRACTICE_MAPS, CHEST_SPOTS, CHRISTMAS_VILLAGE_ROWS, CHRISTMAS_VILLAGE_TOP, DEFAULT_PRACTICE_MAP_ID, DX (+23 more)

### Community 67 - "authorized-viewer.ts"
Cohesion: 0.21
Nodes (8): Ethereum, openAuthorizedViewer(), checkDeploymentPresence(), decodeAuthorizedView(), OpponentView, Handle, readAuthorizedView(), SnapshotHandles

### Community 68 - "confirmJoin"
Cohesion: 0.25
Nodes (8): AlreadyConfirmed, AlreadyJoined, InvalidSeat, JoinConfirmed, JoinRequested, confirmJoin(), getFundingHandle(), requestJoin()

### Community 69 - "Deadline"
Cohesion: 0.29
Nodes (8): Deadline, NotFunded, ArenaCancelled, SpawnsGenerated, cancelExpiredLobby(), _captureCancellation(), recoverInactiveArena(), startArena()

### Community 72 - "ArenaScene"
Cohesion: 0.08
Nodes (5): ArenaScene, buildSky(), buildTerrain(), mat(), LandingPreview

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 523 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `OfflineSession` connect `OfflineSession` to `Character`, `bot.ts`, `main.ts`, `nightfall-rules.ts`?**
  _High betweenness centrality (0.063) - this node is a cross-community bridge._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.0858974358974359 - nodes in this community are weakly interconnected._
- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `ref_node_fs`, `combat.test.ts`, `createReplayReader`, `actions.test.ts`, `deploy.ts`, `fixture`, `devDependencies`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05336951605608322 - nodes in this community are weakly interconnected._
- **Why does `WalletSession` connect `WalletSession` to `main.ts`, `authorized-viewer.ts`, `createFheClient`, `arena-actions.ts`, `ref_node_assert`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `EphirumArena.sol` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._