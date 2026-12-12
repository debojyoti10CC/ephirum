# Graph Report - Ephirum  (2026-12-13)

## Corpus Check
- 33 files · ~33,026 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 5)

## Summary
- 386 nodes · 551 edges · 20 communities (18 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `4b404042`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- character.ts
- app/package.json
- textures.ts
- Character
- compilerOptions
- EphirumArena
- zama/package.json
- compilerOptions
- sfx.ts
- EphirumArena.sol
- abi-export.test.ts
- Arena
- vercel.json
- @fhevm/hardhat-plugin
- main.ts
- Seat
- overrides
- View
- Phase
- EncryptedActions

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 55 edges
2. `_arena()` - 17 edges
3. `Character` - 17 edges
4. `Arena` - 16 edges
5. `EncryptedActions` - 13 edges
6. `chai` - 12 edges
7. `hardhat` - 12 edges
8. `InvalidPhase` - 11 edges
9. `ActionsHarness` - 11 edges
10. `@fhevm/hardhat-plugin` - 11 edges

## Surprising Connections (you probably didn't know these)
- `submitAction()` --calls--> `normalize()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedActions.sol
- `prepareView()` --calls--> `maskEnemy()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedVisibility.sol
- `evaluateAction()` --calls--> `normalize()`  [EXTRACTED]
  zama/contracts/test/ActionsHarness.sol → zama/contracts/EncryptedActions.sol
- `evaluatePairMove()` --calls--> `normalize()`  [EXTRACTED]
  zama/contracts/test/ActionsHarness.sol → zama/contracts/EncryptedActions.sol
- `evaluateAction()` --calls--> `move()`  [EXTRACTED]
  zama/contracts/test/ActionsHarness.sol → zama/contracts/EncryptedActions.sol

## Import Cycles
- None detected.

## Communities (20 total, 2 thin omitted)

### Community 0 - "character.ts"
Cohesion: 0.11
Nodes (24): AXE_ROWS, CAPES, box(), limb(), Face, FACES, faceSize(), HAMMER_ROWS (+16 more)

### Community 1 - "app/package.json"
Cohesion: 0.11
Nodes (20): dependencies, three@0.186.1, devDependencies, @types/node@26.6.5, @types/three@0.186.0, typescript@5.9.3, vite@8.3.4, typescript (+12 more)

### Community 2 - "textures.ts"
Cohesion: 0.16
Nodes (19): paintFace(), fill(), vary(), bricks(), cache, iconCache, ICONS, LOOT_ICONS (+11 more)

### Community 4 - "compilerOptions"
Cohesion: 0.15
Nodes (12): compilerOptions, esModuleInterop, lib, module, moduleResolution, noEmit, resolveJsonModule, skipLibCheck (+4 more)

### Community 5 - "EphirumArena"
Cohesion: 0.09
Nodes (49): EphirumArena, constructor(), AlreadyConfirmed, AlreadyJoined, AlreadyPrepared, AlreadySubmitted, Deadline, InvalidArena (+41 more)

### Community 6 - "zama/package.json"
Cohesion: 0.06
Nodes (41): ethers, @fhevm/solidity, @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, @openzeppelin/confidential-contracts, @openzeppelin/contracts, solc, ts-node (+33 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, esModuleInterop, module, outDir, resolveJsonModule, strict, target, types (+1 more)

### Community 8 - "sfx.ts"
Cohesion: 0.53
Nodes (7): ac(), noise(), noiseBuffer(), out(), sfx, startAmbience(), tone()

### Community 9 - "EphirumArena.sol"
Cohesion: 0.07
Nodes (16): EncryptedVisibility, _absDiff(), maskEnemy(), HIDDEN_COORD, VISIBILITY_RANGE, EphirumTestToken, FAUCET_AMOUNT, FHESmoke (+8 more)

### Community 10 - "abi-export.test.ts"
Cohesion: 0.36
Nodes (3): contracts, exportAbis(), names

### Community 11 - "Arena"
Cohesion: 0.12
Nodes (16): Arena, actions, deadline, hp, lastTransition, phase, planningDeadline, players (+8 more)

### Community 12 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 13 - "@fhevm/hardhat-plugin"
Cohesion: 0.07
Nodes (14): chai, @fhevm/hardhat-plugin, hardhat, hardhat@2.30.0, ActionCase, Coords, PairMoveCase, fixture() (+6 more)

### Community 15 - "Seat"
Cohesion: 0.29
Nodes (7): Seat, confirmed, funded, fundingSuccess, player, receipt, refunded

### Community 16 - "overrides"
Cohesion: 0.17
Nodes (12): ws, diff, glob, minimatch, serialize-javascript, overrides, ethers, mocha (+4 more)

### Community 17 - "View"
Cohesion: 0.29
Nodes (7): View, enemyVisible, enemyXOr255, enemyYOr255, ownHP, ownX, ownY

### Community 18 - "Phase"
Cohesion: 0.40
Nodes (5): Phase, Cancelled, Lobby, Planning, PreparingViews

### Community 19 - "EncryptedActions"
Cohesion: 0.08
Nodes (30): EncryptedActions, move(), normalize(), _stepAxis(), ACTION_ATTACK, ACTION_EAST, ACTION_NORTH, ACTION_SOUTH (+22 more)

## Knowledge Gaps
- **4 isolated node(s):** `Lobby`, `Cancelled`, `Planning`, `PreparingViews`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 195 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `Arena`, `Seat`, `View`, `Phase`?**
  _High betweenness centrality (0.117) - this node is a cross-community bridge._
- **What connects `Lobby`, `Cancelled`, `Planning` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11396011396011396 - nodes in this community are weakly interconnected._
- **Why does `ActionsHarness` connect `EncryptedActions` to `EphirumArena.sol`?**
  _High betweenness centrality (0.035) - this node is a cross-community bridge._
- **Should `app/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11255411255411256 - nodes in this community are weakly interconnected._
- **Why does `Arena` connect `Arena` to `EphirumArena`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `Character` be split into smaller, more focused modules?**
  _Cohesion score 0.1323529411764706 - nodes in this community are weakly interconnected._