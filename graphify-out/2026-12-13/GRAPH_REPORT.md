# Graph Report - Ephirum  (2026-12-13)

## Corpus Check
- 28 files · ~28,340 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 5)

## Summary
- 333 nodes · 474 edges · 19 communities (17 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b35d1bfc`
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

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 50 edges
2. `Character` - 17 edges
3. `_arena()` - 15 edges
4. `Arena` - 13 edges
5. `compilerOptions` - 11 edges
6. `InvalidPhase` - 10 edges
7. `chai` - 10 edges
8. `@fhevm/hardhat-plugin` - 10 edges
9. `hardhat` - 10 edges
10. `prepareView()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `prepareView()` --calls--> `maskEnemy()`  [EXTRACTED]
  zama/contracts/EphirumArena.sol → zama/contracts/EncryptedVisibility.sol
- `evaluateSnapshot()` --calls--> `maskEnemy()`  [EXTRACTED]
  zama/contracts/test/VisibilityHarness.sol → zama/contracts/EncryptedVisibility.sol
- `paintFace()` --calls--> `px()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts
- `paintFace()` --calls--> `rng()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts
- `fill()` --calls--> `px()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts

## Import Cycles
- None detected.

## Communities (19 total, 2 thin omitted)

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
Nodes (44): EphirumArena, constructor(), AlreadyConfirmed, AlreadyJoined, AlreadyPrepared, Deadline, InvalidArena, InvalidPhase (+36 more)

### Community 6 - "zama/package.json"
Cohesion: 0.06
Nodes (40): ethers, @fhevm/solidity, @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, @openzeppelin/confidential-contracts, @openzeppelin/contracts, solc, ts-node (+32 more)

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
Cohesion: 0.15
Nodes (13): Arena, deadline, hp, lastTransition, phase, planningDeadline, players, preparedCount (+5 more)

### Community 12 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 13 - "@fhevm/hardhat-plugin"
Cohesion: 0.09
Nodes (11): chai, @fhevm/hardhat-plugin, hardhat, @fhevm/hardhat-plugin@0.4.2, hardhat@2.30.0, fixture(), fixture(), fixture() (+3 more)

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

## Knowledge Gaps
- **4 isolated node(s):** `Lobby`, `Cancelled`, `Planning`, `PreparingViews`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 164 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumArena.sol`, `Arena`, `Seat`, `View`, `Phase`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **What connects `Lobby`, `Cancelled`, `Planning` to the rest of the system?**
  _4 weakly-connected nodes found - possible missing edges._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11396011396011396 - nodes in this community are weakly interconnected._
- **Why does `three` connect `app/package.json` to `character.ts`, `textures.ts`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `app/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11255411255411256 - nodes in this community are weakly interconnected._
- **Why does `chai` connect `@fhevm/hardhat-plugin` to `abi-export.test.ts`, `zama/package.json`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Should `Character` be split into smaller, more focused modules?**
  _Cohesion score 0.1323529411764706 - nodes in this community are weakly interconnected._