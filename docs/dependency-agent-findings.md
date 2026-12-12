# Ephirum Dependency Hardening Findings (`zama/`)

## Summary

Targeted, parent-scoped transitive dependency overrides were applied in `zama/package.json` and locked in `zama/package-lock.json` to remediate all High, Moderate, and safely addressable Low development-toolchain advisories while preserving every pinned direct dependency version (Solidity, FHEVM, OpenZeppelin, ethers v6, Hardhat v2, and Chai v4).

| Scope | Before | After |
| --- | --- | --- |
| Runtime (`npm audit --omit=dev`) | 0 vulnerabilities | 0 vulnerabilities |
| Full (`npm audit`) | 20 vulnerabilities (2 high, 3 moderate, 15 low) | 11 vulnerabilities (0 high, 0 moderate, 11 low) |

No forced upgrades (`npm audit fix --force`) were run. All 14 direct `dependencies` and `devDependencies` in `zama/package.json` remain pinned to their exact prior versions, the existing `ethers -> ws@8.23.0` override is preserved, and `scripts` were not modified.

## Targeted Overrides Applied

| Parent Scope | Package | Before | After | Advisories Remediated | Compatibility & Scope Rationale |
| --- | --- | --- | --- | --- | --- |
| `solc` | `tmp` | `0.0.33` | `0.2.7` | GHSA-ph9p-34f9-6g65 (High), GHSA-52f5-9888-hmc6 (Low) | Covers both direct `solc@0.8.28` and `hardhat@2.30.0 > solc@0.8.26`. `solc/smtsolver.js` uses `tmp.fileSync({ postfix: '.smt2' })` and `removeCallback()`; verified working on `tmp@0.2.7` (zero dependencies, CJS). |
| `mocha` | `serialize-javascript` | `6.0.2` | `7.1.5` | GHSA-5c6j-r48x-rmvq (High), GHSA-qj8w-gfj5-8c6v (Moderate), GHSA-m5mm-p8h7-m29v (Low) | Used by `mocha/lib/nodejs/buffered-worker-pool.js` (`serializeOptions` with `{ unsafe: true, ignoreFunction: true }`). Verified round-trip option serialization on `7.1.5` (zero dependencies, CJS, Node `>=20`). |
| `mocha` | `glob` | `10.5.0` | `14.0.9` | GHSA-3g3m-2fjr-6pw4 (Moderate), GHSA-c6wh-w8c3-cv3g (Moderate) | Used by `mocha/lib/cli/lookup-files.js` (`hasMagic`, `sync`) and `watch-run.js` (`new Glob(...).patterns` / `globString()`). Verified all call sites and `mocha` `lookupFiles` directly on `14.0.9` (dual CJS/ESM); also removes the `glob@10.5.0` deprecation warning. |
| `mocha` | `minimatch` | `9.0.9` | `11.0.12` | GHSA-g3hv-75wg-m249 (Moderate), GHSA-c859-jr93-m5j4 (Moderate) | Used by `mocha/lib/cli/watch-run.js` and `collect-files.js`, and deduplicated cleanly with `glob@14.0.9` (`minimatch@^11.0.8`). Verified CJS named export `{ minimatch }` and `windowsPathsNoEscape` option behavior. |
| `mocha` | `diff` | `7.0.0` | `8.0.4` | GHSA-73rr-hh4g-fpgx (Low) | Scoped to `mocha` so `ts-node@10.9.2 > diff@4.0.4` (unaffected by `>=6.0.0 <8.0.3`) remains untouched. Verified `diff.createPatch`, `diff.diffWordsWithSpace`, and `mocha/lib/reporters/base.js` (`Base.generateDiff`) on `8.0.4`. |
| `@sentry/node` | `cookie` | `0.4.2` | `0.7.2` | GHSA-pxg6-pf52-xh8x (Low) | Scoped to `hardhat@2.30.0 > @sentry/node@5.30.0`. `cookie@0.7.2` is the CJS-compatible `0.x` security release (`parse`/`serialize` verified). |

## Preserved Direct Versions

- `dependencies`: `@fhevm/solidity@0.11.1`, `@openzeppelin/confidential-contracts@0.5.3`, `@openzeppelin/contracts@5.6.1`, `ethers@6.17.0`
- `devDependencies`: `@fhevm/hardhat-plugin@0.4.2`, `@nomicfoundation/hardhat-chai-matchers@2.1.2`, `@nomicfoundation/hardhat-ethers@3.1.4`, `@types/chai@4.3.20`, `@types/mocha@10.0.10`, `chai@4.5.0`, `hardhat@2.30.0`, `solc@0.8.28`, `ts-node@10.9.2`, `typescript@5.9.3`
- Existing override preserved: `ethers -> ws@8.23.0`

## Remaining Risk and Exact Blocker

All 11 remaining `npm audit` entries are Low-severity dev-toolchain propagation from a single upstream leaf advisory:

- **Package**: `elliptic@6.6.1`
- **Advisory**: [GHSA-848j-6mx2-7j84](https://github.com/advisories/GHSA-848j-6mx2-7j84) (`<=6.6.1`, Low — risky cryptographic primitive implementation)
- **Dependency chain**:
  `hardhat@2.30.0` -> `@ethersproject/abi@5.8.0` -> `@ethersproject/hash@5.8.0` -> `@ethersproject/abstract-signer@5.8.0` -> `@ethersproject/abstract-provider@5.8.0` -> `@ethersproject/transactions@5.8.0` -> `@ethersproject/signing-key@5.8.0` -> `elliptic@6.6.1`
  (reported also on `hardhat`, `@nomicfoundation/hardhat-ethers`, `@nomicfoundation/hardhat-chai-matchers`, and `@fhevm/hardhat-plugin`)
- **Why no safe remediation is available**:
  1. `elliptic@6.6.1` is the latest published version on npm; there is no patched upstream `elliptic` release to override to.
  2. `@ethersproject/abi@5.8.0` and `@ethersproject/signing-key@5.8.0` are the final ethers v5 releases; `hardhat@2.30.0` imports `@ethersproject/abi` directly (`hardhat/internal/util/abi-helpers.js`).
  3. Eliminating this chain requires upgrading to Hardhat v3 (`hardhat@3.x`) and compatible v3 plugins, which is a breaking major upgrade out of scope while the Ephirum FHEVM toolchain pins Hardhat v2 (`hardhat@2.30.0`), `@fhevm/hardhat-plugin@0.4.2`, and Chai v4 (`chai@4.5.0`).
- **Exposure assessment**: Development-only (`npm audit --omit=dev` reports 0 vulnerabilities). Runtime contract dependencies and `ethers@6.17.0` do not depend on `elliptic`.
- **Unblock condition**: Upgrade when `@fhevm/hardhat-plugin` and the Ephirum Hardhat stack officially support Hardhat v3 (or if upstream Hardhat v2 drops `@ethersproject/abi`).

## Verification

Executed locally in `zama/` on Node `v22.22.3` / npm `10.9.8` with a fresh local `node_modules` directory (not a symlink):

1. `rm -rf node_modules && npm ci` — passed (`added 269 packages, and audited 270 packages`).
2. `npx hardhat clean && npm run compile` — passed (`Compiled 19 Solidity files successfully (evm target: cancun)`).
3. `npm test` — passed (`14 passing (1s)` across all 5 test suites).
4. `npm run typecheck` — passed (`tsc --noEmit`, exit 0).
5. Consumer call-site compatibility checks — passed for `glob@14.0.9`, `mocha` `lookupFiles`, `minimatch@11.0.12`, `mocha` `diff@8.0.4` (`Base.generateDiff`) with `ts-node` `diff@4.0.4` preserved, `serialize-javascript@7.1.5` (`BufferedWorkerPool.serializeOptions`), `tmp@0.2.7` under both `solc@0.8.28` and `hardhat/node_modules/solc@0.8.26`, and `@sentry/node > cookie@0.7.2`.
6. `npm audit --omit=dev` — passed (`found 0 vulnerabilities`, exit 0).
7. `npm audit` — `11 low severity vulnerabilities` (solely the `elliptic@6.6.1` Hardhat v2 blocker above; 0 critical, 0 high, 0 moderate).
