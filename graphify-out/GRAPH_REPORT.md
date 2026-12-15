# Graph Report - ephirum  (2026-12-16)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 2045 nodes · 4759 edges · 107 communities (87 shown, 20 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 173 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `96a0b597`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- prepareView
- character.ts
- zama/package.json
- ActionsHarness
- createApiHandler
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
- session.ts
- Transcript
- createReplayReader
- createAppwriteRestStore
- Seat
- View
- escrow-operators.test.ts
- deploy.ts
- replay-checker.test.ts
- vercel.json
- EphirumMatchEscrow
- replay.ts
- appwrite-match.test.ts
- makeDummyReader
- createMatchService
- main.ts
- replay-reader.ts
- createFheClient
- vite
- verifyReplay
- app/package.json
- OfflineSession
- arena-actions.ts
- appearance.ts
- game-lifecycle.test.mjs
- deploy
- PairCombatResult
- practice-rules.ts
- _replayRange
- MockReplayReader
- _arena
- AuthorityTxBackend
- OfflineArenaEngine
- scripts
- TransactionTracker
- ZamaEthereumConfig
- appwrite/index.ts
- store.ts
- PairMoveResult
- mountMatchLobby
- service.ts
- VisibilityHarness
- _stage
- ActionResult
- build.mjs
- settle
- map.ts
- LandingPreview
- ArenaEngineHarness
- fixture
- FallbackPracticeScene
- PracticeSceneHandle
- ArenaScene
- worker.ts
- refundFailedTopUp
- Entry
- EntryAlreadySettled
- TopUp
- fixture
- fund-match-treasury.mjs
- confirmEntry
- ref_node_assert
- _entry
- textures.ts
- MockEscrowAdapter
- mountEscrowPanel
- Character
- RemoteMatchEngine
- LeaseHeartbeat
- appwrite-locks.test.ts
- Deadline
- match-hosting.test.ts
- wallet.ts
- createHarness
- scripts
- sfx.ts
- buildTerrain
- schema.json
- createWorkerHandler
- escrow-security.test.ts
- replay.test.ts
- authorized-viewer.ts
- .renderNow
- ref_node_fs
- createManualClock
- manifest.json

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 95 edges
2. `EphirumMatchEscrow` - 70 edges
3. `OfflineSession` - 57 edges
4. `createMatchService()` - 55 edges
5. `createApiHandler()` - 53 edges
6. `ArenaScene` - 43 edges
7. `sanitizeErrorMessage()` - 33 edges
8. `createWorkerHandler()` - 32 edges
9. `runRoom()` - 32 edges
10. `ArenaView` - 30 edges

## Surprising Connections (you probably didn't know these)
- `openGameClient()` --calls--> `createReplayReader()`  [EXTRACTED]
  app/src/lib/zama/game-client.ts → zama/lib/replay-reader.ts
- `openGameClient()` --calls--> `readVerifiedReplay()`  [EXTRACTED]
  app/src/lib/zama/game-client.ts → zama/lib/replay-reader.ts
- `StartMatchHttpServerOptions` --references--> `EscrowAdapter`  [EXTRACTED]
  app/server/index.ts → app/server/escrow.ts
- `OfflineSession` --references--> `Character`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/character.ts
- `OfflineSession` --references--> `Arena`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/practice-rules.ts

## Import Cycles
- None detected.

## Communities (107 total, 20 thin omitted)

### Community 0 - "prepareView"
Cohesion: 0.20
Nodes (10): AlreadyConfirmed, AlreadyPrepared, InvalidSeat, JoinConfirmed, PlanningOpened, ViewPrepared, confirmJoin(), getFundingHandle() (+2 more)

### Community 1 - "character.ts"
Cohesion: 0.12
Nodes (23): AXE_ROWS, box(), limb(), Face, FACES, faceSize(), HAMMER_ROWS, HATS (+15 more)

### Community 3 - "zama/package.json"
Cohesion: 0.06
Nodes (38): @fhevm/solidity, @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, @openzeppelin/confidential-contracts, @openzeppelin/contracts, solc, ts-node, @types/chai (+30 more)

### Community 4 - "ActionsHarness"
Cohesion: 0.13
Nodes (19): EncryptedActions, move(), normalize(), _stepAxis(), ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH (+11 more)

### Community 5 - "createApiHandler"
Cohesion: 0.11
Nodes (37): ALLOWED_ACTIONS, ApiHandlerOptions, buildCorsHeaders(), clientIp(), createApiHandler(), ensureVerifiedIdentity(), ensureWalletAndEntryAvailable(), handleGetConfig() (+29 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (23): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+15 more)

### Community 7 - "CombatHarness"
Cohesion: 0.12
Nodes (21): CombatHarness, AlreadyResolved, InvalidSeat, NotAllResolved, NotInitialized, _decodeFour(), _decodeSix(), evaluateApplyDamage() (+13 more)

### Community 8 - "maps.ts"
Cohesion: 0.05
Nodes (45): ArenaRendererHandle, ArenaRenderHints, ArenaView, getMaterial(), tick(), ArenaViewOptions, createCharacter(), disposeCharacter() (+37 more)

### Community 9 - "hardhat"
Cohesion: 0.09
Nodes (11): chai, @fhevm/hardhat-plugin, hardhat, ActionCase, Coords, PairMoveCase, fixture(), fixture() (+3 more)

### Community 10 - "WalletSession"
Cohesion: 0.18
Nodes (3): MatchWallet, WalletSession, fixture()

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
Cohesion: 0.15
Nodes (19): EncryptedCombat, _absDiff(), applyDamage(), _canAttack(), _capIncoming(), hit(), _inAttackRange(), outcome() (+11 more)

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

### Community 19 - "session.ts"
Cohesion: 0.08
Nodes (31): Arena, Broadcast, CAUSE_BORDER, CAUSE_BOW, CHEST_LOOT_NAMES, DAY_FLARE_R2, DAY_R2, FLARE_R2 (+23 more)

### Community 20 - "Transcript"
Cohesion: 0.13
Nodes (15): Transcript, abortedPhase, actions, complete, exists, finalized, outcome, postHP (+7 more)

### Community 21 - "createReplayReader"
Cohesion: 0.18
Nodes (3): createReplayReader(), fixture(), revealAndVerify()

### Community 22 - "createAppwriteRestStore"
Cohesion: 0.28
Nodes (6): appwriteFetch(), createAppwriteRestStore(), collectionUrl(), documentUrl(), transactionUrl(), serializeQuery()

### Community 23 - "Seat"
Cohesion: 0.29
Nodes (7): Seat, confirmed, funded, fundingSuccess, player, receipt, refunded

### Community 24 - "View"
Cohesion: 0.29
Nodes (7): View, enemyVisible, enemyXOr255, enemyYOr255, ownHP, ownX, ownY

### Community 26 - "deploy.ts"
Cohesion: 0.30
Nodes (8): Artifact, deployArenaPair(), DeploymentRecord, readDeploymentEnvironment(), main(), main(), resolveAuthorityAddress(), resolveTokenAddress()

### Community 27 - "replay-checker.test.ts"
Cohesion: 0.16
Nodes (17): REPLAY_PHASE, ReplayBatch, ReplayRecord, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches(), flattenTriples(), fullMask() (+9 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "EphirumMatchEscrow"
Cohesion: 0.10
Nodes (24): EphirumMatchEscrow, constructor(), ActiveEntryExists, InsufficientReserve, InvalidAuthority, InvalidToken, EntryRequested, TopUpRequested (+16 more)

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (20): abiCoder, ABORTED_HANDLE_COUNT, ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT, INITIAL_HANDLE_COUNT, INITIAL_HP, MAX_COORD (+12 more)

### Community 31 - "appwrite-match.test.ts"
Cohesion: 0.05
Nodes (47): AppwriteRestClientOptions, AppwriteWorkerDispatcherOptions, createAppwriteWorkerDispatcher(), DEFAULT_AUTHORITY_ADDRESS, DEFAULT_ESCROW_ADDRESS, DEFAULT_TOKEN_ADDRESS, TX_LOCK_TTL_MS, TX_LOCK_WAIT_TIMEOUT_MS (+39 more)

### Community 33 - "createMatchService"
Cohesion: 0.09
Nodes (52): createMatchService(), applyCorsHeaders(), authenticateRequest(), buildStateForWallet(), cancelOrRecoverSingleEntry(), checkRoomEnded(), clientIp(), detachRoomFromWaiting() (+44 more)

### Community 34 - "main.ts"
Cohesion: 0.11
Nodes (31): isArenaMapId(), mapIdForArenaId(), mapIdFromSearch(), createPracticeScene(), DEFAULT_PRACTICE_MAP_ID, getPracticeMap(), PracticeMapSlug, arenaIdFromInvite() (+23 more)

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.52
Nodes (3): createFheClient(), active(), checkHandles()

### Community 37 - "vite"
Cohesion: 0.14
Nodes (7): appRoot, captures, output, OUTFITS, PRACTICE_MAPS, playwright, vite

### Community 38 - "verifyReplay"
Cohesion: 0.24
Nodes (17): assert(), assertValidReader(), assertWorldStatesEqual(), computeMovedCoords(), computeOutcome(), computePostHP(), fullMask(), indexDocumentRecords() (+9 more)

### Community 39 - "app/package.json"
Cohesion: 0.11
Nodes (21): dependencies, ethers@6.17.0, three@0.186.1, @zama-fhe/sdk@3.9.2, devDependencies, playwright@1.65.2, @types/node@26.6.5, @types/three@0.186.0 (+13 more)

### Community 40 - "OfflineSession"
Cohesion: 0.09
Nodes (12): schedule(), coachMark(), coachSeen(), esc(), h(), key(), OfflineSession, syncAll() (+4 more)

### Community 41 - "arena-actions.ts"
Cohesion: 0.15
Nodes (17): Hex, PublicProof, checkDeploymentPresence(), PublicConfig, openGameClient(), describePublicResult(), loadPublicArena(), PHASE_NAMES (+9 more)

### Community 42 - "appearance.ts"
Cohesion: 0.13
Nodes (17): APPEARANCE_KEY, DEFAULT_HAT_INDEX, HAT_STYLES, PlayerAppearance, readAppearance(), SANTA_HAT_INDEX, saveAppearance(), SKIN_TONES (+9 more)

### Community 44 - "deploy"
Cohesion: 0.18
Nodes (10): build, builder, dockerfilePath, deploy, healthcheckPath, healthcheckTimeout, numReplicas, restartPolicyMaxRetries (+2 more)

### Community 45 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 46 - "practice-rules.ts"
Cohesion: 0.05
Nodes (71): act(), ActError, aliveCount(), APPLE_HEAL, BLINK_RANGE, blocksSight(), BOW_COOLDOWN_SLOTS, BOW_DMG (+63 more)

### Community 47 - "_replayRange"
Cohesion: 0.10
Nodes (34): EphirumArena, constructor(), AlreadyRevealed, InvalidCleartext, InvalidToken, NoTranscript, NotRevealed, ReplayBounds (+26 more)

### Community 48 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 49 - "_arena"
Cohesion: 0.15
Nodes (20): AlreadySubmitted, InvalidArena, InvalidPhase, NotEntitled, ActionSubmitted, PrizeClaimed, RefundClaimed, _arena() (+12 more)

### Community 51 - "OfflineArenaEngine"
Cohesion: 0.18
Nodes (8): broadcast(), cloneArena(), cloneBroadcast(), cloneVision(), createSeededRng(), OfflineArenaEngine, seedBytes32(), runBotMatch()

### Community 52 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, benchmark:mock, compile, deploy:sepolia, export-abi, test, typecheck

### Community 53 - "TransactionTracker"
Cohesion: 0.08
Nodes (8): PendingStorage, PendingTransaction, SubmittedTransaction, TransactionScope, TransactionTracker, fixture(), memoryStorage(), scope

### Community 54 - "ZamaEthereumConfig"
Cohesion: 0.22
Nodes (4): EphirumTestToken, FAUCET_AMOUNT, FHESmoke, results

### Community 55 - "appwrite/index.ts"
Cohesion: 0.20
Nodes (17): authenticateBearerHeader(), authenticateChallenge(), AuthOptions, buildChallengeMessage(), extractNonceFromMessage(), issueChallenge(), issueSessionToken(), signSessionPayload() (+9 more)

### Community 56 - "store.ts"
Cohesion: 0.29
Nodes (6): ACTIVE_STATUSES, EntryLifecycleStatus, PersistedEntryRecord, PersistedSettlementResult, PersistedStateFile, SettlementStatus

### Community 57 - "PairMoveResult"
Cohesion: 0.29
Nodes (7): PairMoveResult, normalizedActionA, normalizedActionB, nxA, nxB, nyA, nyB

### Community 58 - "mountMatchLobby"
Cohesion: 0.41
Nodes (11): mountMatchLobby(), api(), button(), el(), fundedEntry(), hide(), join(), message() (+3 more)

### Community 59 - "service.ts"
Cohesion: 0.08
Nodes (30): ALLOWED_ACTIONS, AuthSession, createBotPrng(), cryptoShuffle(), IssuedChallenge, MatchConfigResponse, MatchRoom, MatchServiceOptions (+22 more)

### Community 60 - "VisibilityHarness"
Cohesion: 0.17
Nodes (12): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, VisibilityHarness, evaluateSnapshot(), snapshots (+4 more)

### Community 61 - "_stage"
Cohesion: 0.24
Nodes (11): AlreadyResolved, InvalidOutcome, NotReady, WrongRound, OutcomeFinalized, ResolutionStage, finalizeRound(), resolveMove() (+3 more)

### Community 62 - "ActionResult"
Cohesion: 0.50
Nodes (4): ActionResult, normalizedAction, nx, ny

### Community 63 - "build.mjs"
Cohesion: 0.25
Nodes (7): appRoot, buildAppwriteFunctions(), __dirname, entries, isExternal(), nodeExternals, outDir

### Community 64 - "settle"
Cohesion: 0.25
Nodes (9): EntryAlreadyStarted, EntryNotFunded, EntryNotStarted, Unauthorized, EntryStarted, MatchSettled, settle(), startEntry() (+1 more)

### Community 65 - "map.ts"
Cohesion: 0.07
Nodes (29): Particle, TEX, ALL_PRACTICE_MAPS, CHEST_SPOTS, CHRISTMAS_VILLAGE_ROWS, CHRISTMAS_VILLAGE_TOP, encodeChar(), isPickerPracticeMapSlug() (+21 more)

### Community 73 - "worker.ts"
Cohesion: 0.07
Nodes (40): api(), defaultApiHandler, extractAppwriteApiKey(), loadAppwriteEnvConfig(), MAX_MATCH_DURATION_MS, requireEnv(), WORKER_LEASE_TTL_MS, createAppwriteEthersEscrowAdapter() (+32 more)

### Community 74 - "refundFailedTopUp"
Cohesion: 0.25
Nodes (8): AlreadyRefunded, InvalidTopUp, TopUpNotFailed, FailedTopUpRefunded, getTopUp(), getTopUpHandle(), refundFailedTopUp(), _topUp()

### Community 75 - "Entry"
Cohesion: 0.22
Nodes (9): Entry, confirmed, deadline, funded, fundingSuccess, player, receipt, settled (+1 more)

### Community 76 - "EntryAlreadySettled"
Cohesion: 0.25
Nodes (11): EntryAlreadySettled, EntryNotExpired, EntryNotFailed, EntryCancelled, ExpiredEntryRefunded, FailedEntryRefunded, cancelEntry(), _clearActiveEntry() (+3 more)

### Community 77 - "TopUp"
Cohesion: 0.29
Nodes (7): TopUp, confirmed, funded, fundingSuccess, receipt, refunded, sponsor

### Community 79 - "fixture"
Cohesion: 0.38
Nodes (4): fixture(), approve(), faucet(), topUp()

### Community 80 - "fund-match-treasury.mjs"
Cohesion: 0.15
Nodes (22): ABI_CODER, createErrorSanitizer(), createInitialJournal(), DEFAULT_JOURNAL_PATH, ESCROW_ABI, ESCROW_INTERFACE, extractTopUpConfirmedFromReceipt(), extractTopUpIdFromReceipt() (+14 more)

### Community 81 - "confirmEntry"
Cohesion: 0.33
Nodes (6): AlreadyConfirmed, EntryExpired, EntryConfirmed, TopUpConfirmed, confirmEntry(), confirmTopUp()

### Community 82 - "ref_node_assert"
Cohesion: 0.15
Nodes (3): readPublicConfig(), env, event

### Community 83 - "_entry"
Cohesion: 0.29
Nodes (7): InvalidEntry, InvalidRank, calculatePayout(), _entry(), getEntry(), getFundingHandle(), getSettlement()

### Community 84 - "textures.ts"
Cohesion: 0.18
Nodes (17): paintFace(), fill(), vary(), bricks(), cache, iconCache, ICONS, LOOT_ICONS (+9 more)

### Community 85 - "MockEscrowAdapter"
Cohesion: 0.13
Nodes (3): createHarness(), FakeClock, MockEscrowAdapter

### Community 86 - "mountEscrowPanel"
Cohesion: 0.24
Nodes (7): mountEscrowPanel(), invalidate(), refreshState(), bindPlanningShortcuts(), listener(), planningShortcut(), shortcuts

### Community 88 - "RemoteMatchEngine"
Cohesion: 0.13
Nodes (3): createBroadcast(), MatchEngine, RemoteMatchEngine

### Community 90 - "appwrite-locks.test.ts"
Cohesion: 0.09
Nodes (18): hashId(), commitLeaseWithNonceRecord(), computeHeartbeatIntervalMs(), createFencedAuthorityEscrowAdapter(), sendFencedTx(), createLeaseHeartbeat(), runExclusive(), scheduleNext() (+10 more)

### Community 91 - "Deadline"
Cohesion: 0.20
Nodes (11): AlreadyJoined, Deadline, NotFunded, ArenaCancelled, JoinRequested, SpawnsGenerated, cancelExpiredLobby(), _captureCancellation() (+3 more)

### Community 92 - "match-hosting.test.ts"
Cohesion: 0.06
Nodes (18): createEthersEscrowAdapter(), sendAndWait(), serializeWrite(), createMatchHttpHandler(), loadMatchServerEnv(), main(), MatchHttpHandlerOptions, MatchServerEnvConfig (+10 more)

### Community 93 - "wallet.ts"
Cohesion: 0.12
Nodes (11): EntryState, ESCROW_ABI, MatchConfig, readMatchConfig(), TOKEN_ABI, Address, Ethereum, SEPOLIA_CHAIN_ID (+3 more)

### Community 94 - "createHarness"
Cohesion: 0.10
Nodes (9): createDeterministicRng(), createHarness(), authenticateWallet(), callApi(), runWorker(), createManualClock(), createMockAppwriteStore(), createMockEscrow() (+1 more)

### Community 95 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, build, build:appwrite, dev, match:server, preview, screenshots, test (+1 more)

### Community 96 - "sfx.ts"
Cohesion: 0.53
Nodes (7): ac(), noise(), noiseBuffer(), out(), sfx, startAmbience(), tone()

### Community 98 - "schema.json"
Cohesion: 0.13
Nodes (14): collections, functions, project, databaseId, databaseName, endpoint, name, $schema (+6 more)

### Community 99 - "createWorkerHandler"
Cohesion: 0.24
Nodes (36): handlePostFriendsJoin(), handlePostFriendsStart(), handlePostLeave(), handlePostQueue(), makeEntryDocId(), makeRetryDebounceLockId(), makeRoomLockId(), makeSnapshotDocId() (+28 more)

### Community 102 - "authorized-viewer.ts"
Cohesion: 0.25
Nodes (6): Ethereum, openAuthorizedViewer(), decodeAuthorizedView(), Handle, readAuthorizedView(), SnapshotHandles

### Community 104 - "ref_node_fs"
Cohesion: 0.13
Nodes (10): APP_DIR, main(), OUT_DIR, PRACTICE_MAPS, fixture(), identities, Metrics, contracts (+2 more)

### Community 106 - "manifest.json"
Cohesion: 0.40
Nodes (4): capturedAt, captures, source, viewport

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 738 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **20 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `escrow-security.test.ts`, `replay.test.ts`, `ref_node_fs`, `combat.test.ts`, `createReplayReader`, `deploy.ts`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `createApiHandler()` (e.g. with `.allow()` and `.json()`) actually correct?**
  _`createApiHandler()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1168091168091168 - nodes in this community are weakly interconnected._
- **Why does `OfflineSession` connect `OfflineSession` to `main.ts`, `session.ts`, `Character`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Should `zama/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.0627177700348432 - nodes in this community are weakly interconnected._
- **Why does `FallbackPracticeScene` connect `FallbackPracticeScene` to `map.ts`, `main.ts`, `PracticeSceneHandle`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._