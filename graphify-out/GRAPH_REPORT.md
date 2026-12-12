# Graph Report - ephirum  (2026-12-13)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 517 nodes · 759 edges · 32 communities (26 shown, 6 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `30261b54`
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
- EncryptedCombat
- compilerOptions
- combat.test.ts
- main.ts
- RoundState
- overrides
- Phase
- compilerOptions
- sfx.ts
- Transcript
- hit
- actions.test.ts
- Seat
- View
- escrow-operators.test.ts
- fixture
- visibility.test.ts
- vercel.json
- PairCombatResult
- escrow-security.test.ts
- outcome

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 74 edges
2. `CombatHarness` - 30 edges
3. `_arena()` - 24 edges
4. `Arena` - 22 edges
5. `Character` - 17 edges
6. `EncryptedCombat` - 17 edges
7. `InvalidPhase` - 16 edges
8. `hardhat` - 15 edges
9. `chai` - 14 edges
10. `EncryptedActions` - 13 edges

## Surprising Connections (you probably didn't know these)
- `ArenaEngineHarness` --inherits--> `EphirumArena`  [EXTRACTED]
  zama/contracts/test/ArenaEngineHarness.sol → zama/contracts/EphirumArena.sol
- `prepareView()` --calls--> `maskEnemy()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedVisibility.sol
- `resolveDamage()` --calls--> `applyDamage()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedCombat.sol
- `resolveDamage()` --calls--> `hit()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedCombat.sol
- `resolveDamage()` --calls--> `outcome()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedCombat.sol

## Import Cycles
- None detected.

## Communities (32 total, 6 thin omitted)

### Community 0 - "EphirumArena"
Cohesion: 0.07
Nodes (66): EphirumArena, constructor(), AlreadyConfirmed, AlreadyJoined, AlreadyPrepared, AlreadyResolved, AlreadySubmitted, Deadline (+58 more)

### Community 1 - "character.ts"
Cohesion: 0.07
Nodes (43): AXE_ROWS, CAPES, box(), limb(), Face, FACES, faceSize(), HAMMER_ROWS (+35 more)

### Community 2 - "EphirumArena.sol"
Cohesion: 0.06
Nodes (17): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, EphirumTestToken, FAUCET_AMOUNT, FHESmoke (+9 more)

### Community 3 - "zama/package.json"
Cohesion: 0.06
Nodes (42): ethers, @fhevm/solidity, @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, @openzeppelin/confidential-contracts, @openzeppelin/contracts, solc, ts-node (+34 more)

### Community 4 - "EncryptedActions"
Cohesion: 0.08
Nodes (30): EncryptedActions, move(), normalize(), _stepAxis(), ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH (+22 more)

### Community 5 - "app/package.json"
Cohesion: 0.11
Nodes (20): dependencies, three@0.186.1, devDependencies, @types/node@26.6.5, @types/three@0.186.0, typescript@5.9.3, vite@8.3.4, typescript (+12 more)

### Community 6 - "Arena"
Cohesion: 0.09
Nodes (22): Arena, actions, deadline, hp, hpBeforeDamage, lastTransition, outcome, phase (+14 more)

### Community 7 - "CombatHarness"
Cohesion: 0.14
Nodes (14): CombatHarness, AlreadyResolved, InvalidSeat, NotAllResolved, NotInitialized, finalizeRound(), initRound(), resolveSeat() (+6 more)

### Community 9 - "hardhat"
Cohesion: 0.18
Nodes (7): chai, @fhevm/hardhat-plugin, hardhat, @fhevm/hardhat-plugin@0.4.2, fixture(), fixture(), fixture()

### Community 10 - "abi-export.test.ts"
Cohesion: 0.21
Nodes (5): main(), Metrics, contracts, exportAbis(), names

### Community 11 - "EncryptedCombat"
Cohesion: 0.18
Nodes (14): EncryptedCombat, _absDiff(), applyDamage(), _capIncoming(), _inAttackRange(), _saturatingSub(), ACTION_ATTACK, ATTACK_RANGE (+6 more)

### Community 12 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, esModuleInterop, lib, module, moduleResolution, noEmit, resolveJsonModule, skipLibCheck (+4 more)

### Community 13 - "combat.test.ts"
Cohesion: 0.15
Nodes (5): Coords, DamageCase, HitCase, OutcomeCase, SixNumbers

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
Cohesion: 0.22
Nodes (9): Transcript, actions, outcome, postHP, postX, postY, preHP, preX (+1 more)

### Community 21 - "hit"
Cohesion: 0.29
Nodes (8): _canAttack(), hit(), _decodeFour(), evaluateApplyDamage(), evaluateHit(), evaluatePairCombat(), _grantDerived(), _incomingForTarget()

### Community 22 - "actions.test.ts"
Cohesion: 0.25
Nodes (3): ActionCase, Coords, PairMoveCase

### Community 23 - "Seat"
Cohesion: 0.29
Nodes (7): Seat, confirmed, funded, fundingSuccess, player, receipt, refunded

### Community 24 - "View"
Cohesion: 0.29
Nodes (7): View, enemyVisible, enemyXOr255, enemyYOr255, ownHP, ownX, ownY

### Community 28 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 29 - "PairCombatResult"
Cohesion: 0.40
Nodes (5): PairCombatResult, hitAtoB, hitBtoA, postHPA, postHPB

### Community 31 - "outcome"
Cohesion: 0.67
Nodes (3): outcome(), _decodeSix(), evaluateOutcome()

## Knowledge Gaps
- **9 isolated node(s):** `AwaitingOutcome`, `Cancelled`, `Draw`, `Finished`, `Lobby` (+4 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 272 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `Arena`, `Phase`, `Transcript`, `Seat`, `View`?**
  _High betweenness centrality (0.179) - this node is a cross-community bridge._
- **What connects `AwaitingOutcome`, `Cancelled`, `Draw` to the rest of the system?**
  _9 weakly-connected nodes found - possible missing edges._
- **Should `EphirumArena` be split into smaller, more focused modules?**
  _Cohesion score 0.07010402532790593 - nodes in this community are weakly interconnected._
- **Why does `CombatHarness` connect `CombatHarness` to `EphirumArena.sol`, `RoundState`, `hit`, `PairCombatResult`, `outcome`?**
  _High betweenness centrality (0.073) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06972789115646258 - nodes in this community are weakly interconnected._
- **Why does `Arena` connect `Arena` to `EphirumArena`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Should `EphirumArena.sol` be split into smaller, more focused modules?**
  _Cohesion score 0.06025369978858351 - nodes in this community are weakly interconnected._