# Graph Report - Ephirum  (2026-12-13)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 180 nodes · 252 edges · 11 communities (9 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `dc3e05f8`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- character.ts
- app/package.json
- textures.ts
- Character
- compilerOptions
- devDependencies
- zama/package.json
- compilerOptions
- sfx.ts
- vercel.json
- main.ts

## God Nodes (most connected - your core abstractions)
1. `Character` - 17 edges
2. `compilerOptions` - 11 edges
3. `px()` - 8 edges
4. `compilerOptions` - 8 edges
5. `themeTextures()` - 7 edges
6. `voxelItem()` - 6 edges
7. `paintFace()` - 6 edges
8. `ac()` - 6 edges
9. `startAmbience()` - 6 edges
10. `@fhevm/hardhat-plugin` - 6 edges

## Surprising Connections (you probably didn't know these)
- `paintFace()` --calls--> `px()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts
- `paintFace()` --calls--> `rng()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts
- `fill()` --calls--> `px()`  [EXTRACTED]
  app/src/game/character.ts → app/src/game/textures.ts

## Import Cycles
- None detected.

## Communities (11 total, 2 thin omitted)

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

### Community 5 - "devDependencies"
Cohesion: 0.13
Nodes (17): chai, @fhevm/hardhat-plugin, hardhat, @nomicfoundation/hardhat-chai-matchers, @nomicfoundation/hardhat-ethers, solc, ts-node, config (+9 more)

### Community 6 - "zama/package.json"
Cohesion: 0.08
Nodes (28): ethers, @fhevm/solidity, @openzeppelin/confidential-contracts, @openzeppelin/contracts, @types/chai, @types/mocha, author, dependencies (+20 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, esModuleInterop, module, outDir, resolveJsonModule, strict, target, types (+1 more)

### Community 8 - "sfx.ts"
Cohesion: 0.53
Nodes (7): ac(), noise(), noiseBuffer(), out(), sfx, startAmbience(), tone()

### Community 12 - "vercel.json"
Cohesion: 0.40
Nodes (4): buildCommand, framework, outputDirectory, rewrites

## Knowledge Gaps
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `app/package.json` to `character.ts`, `textures.ts`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **Should `character.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11396011396011396 - nodes in this community are weakly interconnected._
- **Why does `Character` connect `Character` to `character.ts`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Should `app/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11255411255411256 - nodes in this community are weakly interconnected._
- **Should `Character` be split into smaller, more focused modules?**
  _Cohesion score 0.1323529411764706 - nodes in this community are weakly interconnected._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.12648221343873517 - nodes in this community are weakly interconnected._
- **Should `zama/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07881773399014778 - nodes in this community are weakly interconnected._