# Graph Report - ephirum  (2026-12-13)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 857 nodes · 1489 edges · 63 communities (53 shown, 10 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 20 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `87c125bf`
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
- Character
- hardhat
- authorized-viewer.ts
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
- arena-view.test.mjs
- replay-checker.test.ts
- vercel.json
- fixture
- replay.ts
- devDependencies
- game-lifecycle.test.mjs
- WalletSession
- mountEscrowPanel
- replay-reader.ts
- createFheClient
- memoryStorage
- devDependencies
- EncryptedActions
- ref_node_assert
- arena-actions.ts
- hit
- verifyReplay
- ZamaEthereumConfig
- PairCombatResult
- MockReplayReader
- PendingStorage
- outcome
- hardhat.config.ts
- PairMoveResult
- deploy.ts
- scripts
- wallet-session.ts
- VisibilityHarness
- scripts
- EncryptedVisibility
- visibility.test.ts
- ActionResult
- main
- directories
- main.ts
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
- `fixture()` --calls--> `TransactionTracker`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/transactions.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/wallet-session.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/wallet-session.test.ts → app/src/lib/zama/wallet-session.ts

## Import Cycles
- None detected.

## Communities (63 total, 10 thin omitted)

### Community 0 - "EphirumArena"
Cohesion: 0.05
Nodes (87): EphirumArena, constructor(), AlreadyConfirmed, AlreadyJoined, AlreadyPrepared, AlreadyResolved, AlreadyRevealed, AlreadySubmitted (+79 more)

### Community 1 - "character.ts"
Cohesion: 0.07
Nodes (43): AXE_ROWS, CAPES, box(), limb(), Face, FACES, faceSize(), HAMMER_ROWS (+35 more)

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

### Community 8 - "Character"
Cohesion: 0.08
Nodes (13): ArenaView, createCharacter(), disposeCharacter(), getCappedPixelRatio(), isGridCoord(), isSeat(), TILE_EVEN, TILE_ODD (+5 more)

### Community 9 - "hardhat"
Cohesion: 0.14
Nodes (7): chai, @fhevm/hardhat-plugin, hardhat, fixture(), fixture(), fixture(), fixture()

### Community 10 - "authorized-viewer.ts"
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

### Community 19 - "sfx.ts"
Cohesion: 0.53
Nodes (7): ac(), noise(), noiseBuffer(), out(), sfx, startAmbience(), tone()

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

### Community 26 - "arena-view.test.mjs"
Cohesion: 0.26
Nodes (4): Metrics, contracts, exportAbis(), names

### Community 27 - "replay-checker.test.ts"
Cohesion: 0.16
Nodes (17): REPLAY_PHASE, ReplayBatch, ReplayRecord, abiCoder, buildCompleteMatchFixture(), chunkValuesIntoBatches(), flattenTriples(), fullMask() (+9 more)

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 30 - "replay.ts"
Cohesion: 0.10
Nodes (20): abiCoder, ABORTED_HANDLE_COUNT, ATTACK_ACTION, ATTACK_RANGE, COMPLETE_HANDLE_COUNT, INITIAL_HANDLE_COUNT, INITIAL_HP, MAX_COORD (+12 more)

### Community 31 - "devDependencies"
Cohesion: 0.17
Nodes (12): ts-node, @types/chai, @types/mocha, devDependencies, chai@4.5.0, @fhevm/hardhat-plugin@0.4.2, hardhat@2.30.0, ts-node@10.9.2 (+4 more)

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

### Community 38 - "devDependencies"
Cohesion: 0.20
Nodes (10): devDependencies, playwright@1.65.2, @types/node@26.6.5, @types/three@0.186.0, typescript@5.9.3, vite@8.3.4, typescript, playwright (+2 more)

### Community 39 - "EncryptedActions"
Cohesion: 0.20
Nodes (10): EncryptedActions, ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH, ACTION_WAIT, ACTION_WEST, MAX_COORD (+2 more)

### Community 40 - "ref_node_assert"
Cohesion: 0.23
Nodes (5): arenaIdFromInvite(), createArenaInvite(), parseArenaId(), applyInvite(), scope

### Community 41 - "arena-actions.ts"
Cohesion: 0.13
Nodes (14): Hex, PublicProof, openGameClient(), PendingTransaction, SubmittedTransaction, TransactionScope, TransactionTracker, checkReviewedDeployment() (+6 more)

### Community 42 - "hit"
Cohesion: 0.29
Nodes (8): _canAttack(), hit(), _decodeFour(), evaluateApplyDamage(), evaluateHit(), evaluatePairCombat(), _grantDerived(), _incomingForTarget()

### Community 43 - "verifyReplay"
Cohesion: 0.24
Nodes (17): assert(), assertValidReader(), assertWorldStatesEqual(), computeMovedCoords(), computeOutcome(), computePostHP(), fullMask(), indexDocumentRecords() (+9 more)

### Community 44 - "ZamaEthereumConfig"
Cohesion: 0.22
Nodes (4): EphirumTestToken, FAUCET_AMOUNT, FHESmoke, results

### Community 45 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 46 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 48 - "outcome"
Cohesion: 0.67
Nodes (3): outcome(), _decodeSix(), evaluateOutcome()

### Community 49 - "hardhat.config.ts"
Cohesion: 0.25
Nodes (7): @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, config, @nomicfoundation/hardhat-chai-matchers@2.1.2, @nomicfoundation/hardhat-ethers@3.1.4, solc@0.8.28

### Community 50 - "PairMoveResult"
Cohesion: 0.29
Nodes (7): PairMoveResult, normalizedActionA, normalizedActionB, nxA, nxB, nyA, nyB

### Community 51 - "deploy.ts"
Cohesion: 0.38
Nodes (5): Artifact, deployArenaPair(), DeploymentRecord, readDeploymentEnvironment(), main()

### Community 52 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, benchmark:mock, compile, deploy:sepolia, export-abi, test, typecheck

### Community 53 - "wallet-session.ts"
Cohesion: 0.25
Nodes (3): SEPOLIA_CHAIN_ID, WalletState, fixture()

### Community 54 - "VisibilityHarness"
Cohesion: 0.29
Nodes (6): VisibilityHarness, snapshots, Snapshot, visible, xOr255, yOr255

### Community 55 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, preview, test, test:browser

### Community 56 - "EncryptedVisibility"
Cohesion: 0.40
Nodes (6): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, evaluateSnapshot()

### Community 58 - "ActionResult"
Cohesion: 0.50
Nodes (4): ActionResult, normalizedAction, nx, ny

### Community 61 - "main.ts"
Cohesion: 0.15
Nodes (12): Ethereum, openAuthorizedViewer(), checkDeploymentPresence(), PublicConfig, readPublicConfig(), loadPublicArena(), PHASE_NAMES, PublicArena (+4 more)

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 392 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `Arena`, `ZamaEthereumConfig`, `Phase`, `Transcript`, `Seat`, `View`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.052507836990595615 - nodes in this community are weakly interconnected._
- **Why does `hardhat` connect `hardhat` to `zama/package.json`, `combat.test.ts`, `hardhat.config.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `visibility.test.ts`, `arena-view.test.mjs`, `devDependencies`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06972789115646258 - nodes in this community are weakly interconnected._
- **Why does `chai` connect `hardhat` to `zama/package.json`, `combat.test.ts`, `deploy.ts`, `createReplayReader`, `actions.test.ts`, `visibility.test.ts`, `arena-view.test.mjs`, `replay-checker.test.ts`, `devDependencies`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `EphirumArena.sol` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._