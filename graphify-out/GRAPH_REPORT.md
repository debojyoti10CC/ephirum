# Graph Report - ephirum  (2026-12-16)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 2038 nodes · 4749 edges · 107 communities (90 shown, 17 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 173 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a08f9482`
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
- createEthersEscrowAdapter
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
- hit
- app/package.json
- OfflineSession
- arena-actions.ts
- appearance.ts
- game-lifecycle.test.mjs
- deploy
- PairCombatResult
- practice-rules.ts
- _replayRange
- outcome
- _arena
- EncryptedActions
- OfflineArenaEngine
- scripts
- TransactionTracker
- ZamaEthereumConfig
- api.ts
- store.ts
- PairMoveResult
- mountMatchLobby
- service.ts
- EncryptedVisibility
- _stage
- ActionResult
- build.mjs
- settle
- map.ts
- LandingPreview
- ArenaEngineHarness
- devDependencies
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
- ref_ethers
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
- actions.test.ts
- replay.test.ts
- authorized-viewer.ts
- .renderNow
- ref_node_fs
- createStubEscrow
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
- `OfflineSession` --references--> `Character`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/character.ts
- `OfflineSession` --references--> `Arena`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/practice-rules.ts
- `OfflineSession` --references--> `Broadcast`  [EXTRACTED]
  app/src/game/session.ts → app/src/game/practice-rules.ts

## Import Cycles
- None detected.

## Communities (107 total, 17 thin omitted)

### Community 0 - "prepareView"
Cohesion: 0.20
Nodes (10): AlreadyConfirmed, AlreadyPrepared, InvalidSeat, JoinConfirmed, PlanningOpened, ViewPrepared, confirmJoin(), getFundingHandle() (+2 more)

### Community 1 - "character.ts"
Cohesion: 0.12
Nodes (23): AXE_ROWS, box(), limb(), Face, FACES, faceSize(), HAMMER_ROWS, HATS (+15 more)

### Community 3 - "zama/package.json"
Cohesion: 0.11
Nodes (19): @fhevm/solidity, @openzeppelin/confidential-contracts, @openzeppelin/contracts, author, dependencies, ethers@6.17.0, @fhevm/solidity@0.11.1, @openzeppelin/confidential-contracts@0.5.3 (+11 more)

### Community 4 - "ActionsHarness"
Cohesion: 0.27
Nodes (9): move(), normalize(), _stepAxis(), ActionsHarness, evaluateAction(), evaluatePairMove(), _grantDerived(), pairResults (+1 more)

### Community 5 - "createApiHandler"
Cohesion: 0.15
Nodes (27): createApiHandler(), ensureVerifiedIdentity(), ensureWalletAndEntryAvailable(), handleGetConfig(), handlePostAction(), handlePostFriendsCreate(), handlePostFriendsJoin(), handlePostQueue() (+19 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (23): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+15 more)

### Community 7 - "CombatHarness"
Cohesion: 0.14
Nodes (14): CombatHarness, AlreadyResolved, InvalidSeat, NotAllResolved, NotInitialized, finalizeRound(), initRound(), resolveSeat() (+6 more)

### Community 8 - "maps.ts"
Cohesion: 0.05
Nodes (47): ArenaRendererHandle, ArenaRenderHints, ArenaView, getMaterial(), tick(), ArenaViewOptions, createCharacter(), disposeCharacter() (+39 more)

### Community 9 - "hardhat"
Cohesion: 0.10
Nodes (9): chai, @fhevm/hardhat-plugin, hardhat, fixture(), fixture(), fixture(), fixture(), Coords (+1 more)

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

### Community 19 - "createEthersEscrowAdapter"
Cohesion: 0.25
Nodes (3): createEthersEscrowAdapter(), sendAndWait(), serializeWrite()

### Community 20 - "Transcript"
Cohesion: 0.13
Nodes (15): Transcript, abortedPhase, actions, complete, exists, finalized, outcome, postHP (+7 more)

### Community 21 - "createReplayReader"
Cohesion: 0.18
Nodes (3): createReplayReader(), fixture(), revealAndVerify()

### Community 22 - "createAppwriteRestStore"
Cohesion: 0.14
Nodes (13): appwriteFetch(), AppwriteRestClientOptions, AppwriteWorkerDispatcherOptions, createAppwriteRestStore(), collectionUrl(), documentUrl(), transactionUrl(), serializeQuery() (+5 more)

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
Cohesion: 0.11
Nodes (21): REPLAY_PHASE, ReplayBatch, ReplayRecord, ReplayStatus, TranscriptInfo, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches() (+13 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "EphirumMatchEscrow"
Cohesion: 0.10
Nodes (24): EphirumMatchEscrow, constructor(), ActiveEntryExists, InsufficientReserve, InvalidAuthority, InvalidToken, EntryRequested, TopUpRequested (+16 more)

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (37): abiCoder, ABORTED_HANDLE_COUNT, assert(), assertValidReader(), assertWorldStatesEqual(), ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT (+29 more)

### Community 31 - "appwrite-match.test.ts"
Cohesion: 0.07
Nodes (26): TX_LOCK_TTL_MS, TX_LOCK_WAIT_TIMEOUT_MS, AUTHORITY_NONCE_DOC_ID, AUTHORITY_TX_LOCK_ID, AuthorityBroadcastTx, AuthorityTxBackend, AuthorityTxReceipt, AuthorityWriteAction (+18 more)

### Community 33 - "createMatchService"
Cohesion: 0.09
Nodes (52): createMatchService(), applyCorsHeaders(), authenticateRequest(), buildStateForWallet(), cancelOrRecoverSingleEntry(), checkRoomEnded(), clientIp(), detachRoomFromWaiting() (+44 more)

### Community 34 - "main.ts"
Cohesion: 0.11
Nodes (27): mapIdForArenaId(), DEFAULT_PRACTICE_MAP_ID, getPracticeMap(), PracticeMapSlug, arenaIdFromInvite(), createArenaInvite(), parseArenaId(), applyInvite() (+19 more)

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.23
Nodes (5): Address, createFheClient(), active(), checkHandles(), Ethereum

### Community 37 - "vite"
Cohesion: 0.14
Nodes (7): appRoot, captures, output, OUTFITS, PRACTICE_MAPS, playwright, vite

### Community 38 - "hit"
Cohesion: 0.29
Nodes (8): _canAttack(), hit(), _decodeFour(), evaluateApplyDamage(), evaluateHit(), evaluatePairCombat(), _grantDerived(), _incomingForTarget()

### Community 39 - "app/package.json"
Cohesion: 0.11
Nodes (22): dependencies, ethers@6.17.0, three@0.186.1, @zama-fhe/sdk@3.9.2, devDependencies, playwright@1.65.2, @types/node@26.6.5, @types/three@0.186.0 (+14 more)

### Community 40 - "OfflineSession"
Cohesion: 0.11
Nodes (9): coachMark(), coachSeen(), esc(), h(), key(), OfflineSession, syncAll(), inZone() (+1 more)

### Community 41 - "arena-actions.ts"
Cohesion: 0.13
Nodes (19): Hex, PublicProof, checkDeploymentPresence(), PublicConfig, readPublicConfig(), openGameClient(), describePublicResult(), loadPublicArena() (+11 more)

### Community 42 - "appearance.ts"
Cohesion: 0.14
Nodes (16): APPEARANCE_KEY, DEFAULT_HAT_INDEX, HAT_STYLES, PlayerAppearance, readAppearance(), SANTA_HAT_INDEX, saveAppearance(), SKIN_TONES (+8 more)

### Community 44 - "deploy"
Cohesion: 0.18
Nodes (10): build, builder, dockerfilePath, deploy, healthcheckPath, healthcheckTimeout, numReplicas, restartPolicyMaxRetries (+2 more)

### Community 45 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 46 - "practice-rules.ts"
Cohesion: 0.04
Nodes (92): act(), ActError, aliveCount(), APPLE_HEAL, BLINK_RANGE, blocksSight(), BOW_COOLDOWN_SLOTS, BOW_DMG (+84 more)

### Community 47 - "_replayRange"
Cohesion: 0.10
Nodes (34): EphirumArena, constructor(), AlreadyRevealed, InvalidCleartext, InvalidToken, NoTranscript, NotRevealed, ReplayBounds (+26 more)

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
Cohesion: 0.18
Nodes (9): broadcast(), cloneArena(), cloneBroadcast(), cloneVision(), createSeededRng(), OfflineArenaEngine, seedBytes32(), startPractice() (+1 more)

### Community 52 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, benchmark:mock, compile, deploy:sepolia, export-abi, test, typecheck

### Community 53 - "TransactionTracker"
Cohesion: 0.10
Nodes (6): PendingStorage, PendingTransaction, SubmittedTransaction, TransactionScope, TransactionTracker, fixture()

### Community 54 - "ZamaEthereumConfig"
Cohesion: 0.12
Nodes (10): EphirumTestToken, FAUCET_AMOUNT, FHESmoke, results, VisibilityHarness, snapshots, Snapshot, visible (+2 more)

### Community 55 - "api.ts"
Cohesion: 0.09
Nodes (45): ALLOWED_ACTIONS, api(), ApiHandlerOptions, buildCorsHeaders(), clientIp(), defaultApiHandler, authenticateBearerHeader(), authenticateChallenge() (+37 more)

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
Nodes (27): ALLOWED_ACTIONS, AuthSession, createBotPrng(), cryptoShuffle(), IssuedChallenge, MatchRoom, MatchServiceOptions, MatchServiceRateLimits (+19 more)

### Community 60 - "EncryptedVisibility"
Cohesion: 0.40
Nodes (6): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, evaluateSnapshot()

### Community 61 - "_stage"
Cohesion: 0.24
Nodes (12): AlreadyResolved, InvalidOutcome, NotReady, WrongRound, OutcomeFinalized, ResolutionStage, finalizeRound(), resolveDamage() (+4 more)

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
Nodes (29): createPracticeScene(), Particle, ALL_PRACTICE_MAPS, CHEST_SPOTS, CHRISTMAS_VILLAGE_ROWS, CHRISTMAS_VILLAGE_TOP, encodeChar(), isPickerPracticeMapSlug() (+21 more)

### Community 69 - "devDependencies"
Cohesion: 0.11
Nodes (19): @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, ts-node, @types/chai, @types/mocha, config, devDependencies (+11 more)

### Community 73 - "worker.ts"
Cohesion: 0.09
Nodes (34): LeaseHandle, ACTIVE_ENTRY_STATUSES, parseSeats(), ScheduledDependencies, scheduleMaintenance(), Scheduler, ActionDoc, AppwriteContext (+26 more)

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

### Community 82 - "ref_ethers"
Cohesion: 0.19
Nodes (3): event, memoryStorage(), scope

### Community 83 - "_entry"
Cohesion: 0.29
Nodes (7): InvalidEntry, InvalidRank, calculatePayout(), _entry(), getEntry(), getFundingHandle(), getSettlement()

### Community 84 - "textures.ts"
Cohesion: 0.17
Nodes (17): paintFace(), fill(), vary(), bricks(), cache, iconCache, ICONS, LOOT_ICONS (+9 more)

### Community 85 - "MockEscrowAdapter"
Cohesion: 0.15
Nodes (3): createHarness(), FakeClock, MockEscrowAdapter

### Community 86 - "mountEscrowPanel"
Cohesion: 0.24
Nodes (7): mountEscrowPanel(), invalidate(), refreshState(), bindPlanningShortcuts(), listener(), planningShortcut(), shortcuts

### Community 88 - "RemoteMatchEngine"
Cohesion: 0.09
Nodes (13): Arena, Broadcast, createBroadcast(), OfflineSessionOptions, MatchEngine, MatchState, RemoteMatchEngine, ENTRY_TOKENS (+5 more)

### Community 90 - "appwrite-locks.test.ts"
Cohesion: 0.08
Nodes (19): hashId(), commitLeaseWithNonceRecord(), computeHeartbeatIntervalMs(), createFencedAuthorityEscrowAdapter(), sendFencedTx(), createLeaseHeartbeat(), runExclusive(), scheduleNext() (+11 more)

### Community 91 - "Deadline"
Cohesion: 0.20
Nodes (11): AlreadyJoined, Deadline, NotFunded, ArenaCancelled, JoinRequested, SpawnsGenerated, cancelExpiredLobby(), _captureCancellation() (+3 more)

### Community 92 - "match-hosting.test.ts"
Cohesion: 0.08
Nodes (26): EPHIRUM_MATCH_ESCROW_ABI, EscrowAdapter, EscrowEntry, EscrowIdentity, EthersEscrowOptions, SEPOLIA_CHAIN_ID, createMatchHttpHandler(), loadMatchServerEnv() (+18 more)

### Community 93 - "wallet.ts"
Cohesion: 0.13
Nodes (10): EntryState, ESCROW_ABI, MatchConfig, readMatchConfig(), TOKEN_ABI, SEPOLIA_CHAIN_ID, WalletProvider, WalletState (+2 more)

### Community 94 - "createHarness"
Cohesion: 0.08
Nodes (17): DEFAULT_AUTHORITY_ADDRESS, DEFAULT_ESCROW_ADDRESS, DEFAULT_TOKEN_ADDRESS, createDeterministicRng(), createHarness(), authenticateWallet(), callApi(), runWorker() (+9 more)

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
Cohesion: 0.29
Nodes (26): handlePostFriendsStart(), handlePostLeave(), makeEntryDocId(), makeRoomLockId(), makeSnapshotDocId(), makeWorkerLockId(), isLockAlive(), makeLockOwner() (+18 more)

### Community 100 - "actions.test.ts"
Cohesion: 0.25
Nodes (3): ActionCase, Coords, PairMoveCase

### Community 102 - "authorized-viewer.ts"
Cohesion: 0.20
Nodes (7): Ethereum, openAuthorizedViewer(), decodeAuthorizedView(), OpponentView, Handle, readAuthorizedView(), SnapshotHandles

### Community 104 - "ref_node_fs"
Cohesion: 0.13
Nodes (10): APP_DIR, main(), OUT_DIR, PRACTICE_MAPS, fixture(), identities, Metrics, contracts (+2 more)

### Community 106 - "manifest.json"
Cohesion: 0.40
Nodes (4): capturedAt, captures, source, viewport

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 732 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **17 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `actions.test.ts`, `devDependencies`, `replay.test.ts`, `ref_node_fs`, `combat.test.ts`, `createReplayReader`, `deploy.ts`?**
  _High betweenness centrality (0.046) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `createApiHandler()` (e.g. with `.allow()` and `.json()`) actually correct?**
  _`createApiHandler()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1168091168091168 - nodes in this community are weakly interconnected._
- **Why does `createMatchService()` connect `createMatchService` to `createApiHandler`, `practice-rules.ts`, `MockEscrowAdapter`, `RemoteMatchEngine`, `service.ts`, `match-hosting.test.ts`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Should `zama/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.10822510822510822 - nodes in this community are weakly interconnected._
- **Why does `OfflineSession` connect `OfflineSession` to `main.ts`, `practice-rules.ts`, `OfflineArenaEngine`, `Character`, `RemoteMatchEngine`, `service.ts`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._