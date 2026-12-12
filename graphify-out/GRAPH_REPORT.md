# Graph Report - ephirum  (2026-12-13)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 752 nodes · 1231 edges · 53 communities (42 shown, 11 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 17 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ab177089`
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
- abi-export.test.ts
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
- textures.ts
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
- .constructor
- replay-reader.ts
- createFheClient
- devDependencies
- view-reader.ts
- outcome
- wallet-session.ts
- TransactionTracker
- MockReplayReader
- hardhat.config.ts
- scripts
- config.test.ts
- fixture
- fixture
- visibility.test.ts
- fixture
- submission.test.ts
- directories

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 95 edges
2. `CombatHarness` - 30 edges
3. `_arena()` - 25 edges
4. `createArenaActions()` - 24 edges
5. `verifyReplay()` - 23 edges
6. `Arena` - 23 edges
7. `WalletSession` - 21 edges
8. `Character` - 17 edges
9. `write()` - 17 edges
10. `InvalidPhase` - 17 edges

## Surprising Connections (you probably didn't know these)
- `MockReplayReader` --implements--> `ReplayReader`  [EXTRACTED]
  zama/test/replay-checker.test.ts → zama/lib/replay.ts
- `fixture()` --calls--> `TransactionTracker`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/transactions.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/arena-actions.test.ts → app/src/lib/zama/wallet-session.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/view-reader.test.ts → app/src/lib/zama/wallet-session.ts
- `fixture()` --calls--> `WalletSession`  [EXTRACTED]
  app/test/wallet-session.test.ts → app/src/lib/zama/wallet-session.ts

## Import Cycles
- None detected.

## Communities (53 total, 11 thin omitted)

### Community 0 - "EphirumArena"
Cohesion: 0.05
Nodes (87): EphirumArena, constructor(), AlreadyConfirmed, AlreadyJoined, AlreadyPrepared, AlreadyResolved, AlreadyRevealed, AlreadySubmitted (+79 more)

### Community 1 - "character.ts"
Cohesion: 0.13
Nodes (17): AXE_ROWS, CAPES, Face, FACES, faceSize(), HAMMER_ROWS, HATS, materialsFor() (+9 more)

### Community 2 - "EphirumArena.sol"
Cohesion: 0.06
Nodes (17): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, EphirumTestToken, FAUCET_AMOUNT, FHESmoke (+9 more)

### Community 3 - "zama/package.json"
Cohesion: 0.15
Nodes (16): @fhevm/solidity, @openzeppelin/confidential-contracts, @openzeppelin/contracts, author, dependencies, ethers@6.17.0, @fhevm/solidity@0.11.1, @openzeppelin/confidential-contracts@0.5.3 (+8 more)

### Community 4 - "EncryptedActions"
Cohesion: 0.08
Nodes (30): EncryptedActions, move(), normalize(), _stepAxis(), ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH (+22 more)

### Community 5 - "app/package.json"
Cohesion: 0.08
Nodes (30): dependencies, ethers@6.17.0, three@0.186.1, @zama-fhe/sdk@3.9.2, devDependencies, playwright@1.65.2, @types/node@26.6.5, @types/three@0.186.0 (+22 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (23): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+15 more)

### Community 7 - "CombatHarness"
Cohesion: 0.14
Nodes (14): CombatHarness, AlreadyResolved, InvalidSeat, NotAllResolved, NotInitialized, finalizeRound(), initRound(), resolveSeat() (+6 more)

### Community 9 - "hardhat"
Cohesion: 0.18
Nodes (6): chai, @fhevm/hardhat-plugin, hardhat, fixture(), fixture(), fixture()

### Community 10 - "abi-export.test.ts"
Cohesion: 0.21
Nodes (5): main(), Metrics, contracts, exportAbis(), names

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

### Community 21 - "textures.ts"
Cohesion: 0.18
Nodes (16): bricks(), cache, iconCache, ICONS, LOOT_ICONS, makeTexture(), noise(), Paint (+8 more)

### Community 22 - "actions.test.ts"
Cohesion: 0.25
Nodes (3): ActionCase, Coords, PairMoveCase

### Community 23 - "Seat"
Cohesion: 0.29
Nodes (7): Seat, confirmed, funded, fundingSuccess, player, receipt, refunded

### Community 24 - "View"
Cohesion: 0.29
Nodes (7): View, enemyVisible, enemyXOr255, enemyYOr255, ownHP, ownX, ownY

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

### Community 34 - ".constructor"
Cohesion: 0.27
Nodes (10): box(), limb(), makeAxe(), makeBow(), makeHammer(), makeSpear(), makeSword(), nameTag() (+2 more)

### Community 35 - "replay-reader.ts"
Cohesion: 0.19
Nodes (8): MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId(), PublicReplayDecryption, readVerifiedReplay(), ReplayDocument, ReplayReader, ReplayVerificationError

### Community 36 - "createFheClient"
Cohesion: 0.31
Nodes (5): Address, createFheClient(), active(), checkHandles(), Ethereum

### Community 37 - "devDependencies"
Cohesion: 0.17
Nodes (12): ts-node, @types/chai, @types/mocha, devDependencies, chai@4.5.0, @fhevm/hardhat-plugin@0.4.2, hardhat@2.30.0, ts-node@10.9.2 (+4 more)

### Community 38 - "view-reader.ts"
Cohesion: 0.24
Nodes (7): AuthorizedView, decodeAuthorizedView(), OpponentView, Handle, readAuthorizedView(), SnapshotHandles, fixture()

### Community 39 - "outcome"
Cohesion: 0.67
Nodes (3): outcome(), _decodeSix(), evaluateOutcome()

### Community 40 - "wallet-session.ts"
Cohesion: 0.24
Nodes (4): SEPOLIA_CHAIN_ID, WalletProvider, WalletState, root

### Community 41 - "TransactionTracker"
Cohesion: 0.20
Nodes (5): Hex, PublicProof, PendingTransaction, SubmittedTransaction, TransactionTracker

### Community 43 - "MockReplayReader"
Cohesion: 0.25
Nodes (4): ReplayStatus, TranscriptInfo, MockReplayReader, StoredMockRound

### Community 44 - "hardhat.config.ts"
Cohesion: 0.25
Nodes (7): @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, config, @nomicfoundation/hardhat-chai-matchers@2.1.2, @nomicfoundation/hardhat-ethers@3.1.4, solc@0.8.28

### Community 45 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, benchmark:mock, compile, export-abi, test, typecheck

### Community 46 - "config.test.ts"
Cohesion: 0.38
Nodes (4): checkDeploymentPresence(), PublicConfig, readPublicConfig(), env

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 351 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `Arena`, `Phase`, `Transcript`, `Seat`, `View`?**
  _High betweenness centrality (0.111) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `verifyReplay()` (e.g. with `.getReplayStatus()` and `.getTranscriptInfo()`) actually correct?**
  _`verifyReplay()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.052507836990595615 - nodes in this community are weakly interconnected._
- **Why does `three` connect `app/package.json` to `character.ts`, `textures.ts`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1286549707602339 - nodes in this community are weakly interconnected._
- **Why does `chai` connect `hardhat` to `zama/package.json`, `devDependencies`, `abi-export.test.ts`, `combat.test.ts`, `visibility.test.ts`, `submission.test.ts`, `actions.test.ts`, `escrow-operators.test.ts`, `createReplayReader`, `replay-checker.test.ts`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._