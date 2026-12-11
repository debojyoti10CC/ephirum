# Graph Report - Ephirum  (2026-12-13)

## Corpus Check
- 20 files · ~21,164 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 5)

## Summary
- 257 nodes · 362 edges · 15 communities (13 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `de4ec18d`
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
- EphirumTestToken
- Seat
- Arena
- vercel.json
- @fhevm/hardhat-plugin
- main.ts

## God Nodes (most connected - your core abstractions)
1. `EphirumArena` - 34 edges
2. `Character` - 17 edges
3. `compilerOptions` - 11 edges
4. `px()` - 8 edges
5. `_arena()` - 8 edges
6. `@fhevm/hardhat-plugin` - 8 edges
7. `hardhat` - 8 edges
8. `compilerOptions` - 8 edges
9. `themeTextures()` - 7 edges
10. `Seat` - 7 edges

## Surprising Connections (you probably didn't know these)
- `paintFace()` --calls--> `px()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts
- `paintFace()` --calls--> `rng()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts
- `fill()` --calls--> `px()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts

## Import Cycles
- None detected.

## Communities (15 total, 2 thin omitted)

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
Cohesion: 0.11
Nodes (32): EphirumArena, constructor(), Phase, Cancelled, Lobby, AlreadyConfirmed, AlreadyJoined, Deadline (+24 more)

### Community 6 - "zama/package.json"
Cohesion: 0.06
Nodes (42): ethers, @fhevm/solidity, @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, @openzeppelin/confidential-contracts, @openzeppelin/contracts, solc, ts-node (+34 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, esModuleInterop, module, outDir, resolveJsonModule, strict, target, types (+1 more)

### Community 8 - "sfx.ts"
Cohesion: 0.53
Nodes (7): ac(), noise(), noiseBuffer(), out(), sfx, startAmbience(), tone()

### Community 9 - "EphirumTestToken"
Cohesion: 0.14
Nodes (4): EphirumTestToken, FAUCET_AMOUNT, FHESmoke, results

### Community 10 - "Seat"
Cohesion: 0.29
Nodes (7): Seat, confirmed, funded, fundingSuccess, player, receipt, refunded

### Community 11 - "Arena"
Cohesion: 0.40
Nodes (5): Arena, deadline, phase, players, seats

### Community 12 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

### Community 13 - "@fhevm/hardhat-plugin"
Cohesion: 0.12
Nodes (8): chai, @fhevm/hardhat-plugin, hardhat, chai@4.5.0, @fhevm/hardhat-plugin@0.4.2, fixture(), fixture(), fixture()

## Knowledge Gaps
- **2 isolated node(s):** `Lobby`, `Cancelled`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 121 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `EphirumArena` connect `EphirumArena` to `EphirumTestToken`, `Seat`, `Arena`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **What connects `Lobby`, `Cancelled` to the rest of the system?**
  _2 weakly-connected nodes found - possible missing edges._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11396011396011396 - nodes in this community are weakly interconnected._
- **Why does `three` connect `app/package.json` to `character.ts`, `textures.ts`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Should `app/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11255411255411256 - nodes in this community are weakly interconnected._
- **Why does `Character` connect `Character` to `character.ts`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Should `Character` be split into smaller, more focused modules?**
  _Cohesion score 0.1323529411764706 - nodes in this community are weakly interconnected._