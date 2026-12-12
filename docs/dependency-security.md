# Dependency security checkpoint

## Baseline and exposure

Commands: `cd zama && npm audit --json` and `npm audit --omit=dev --json`.

Before remediation, the complete lockfile reported 24 findings (12 low, 3 moderate, 9 high). The production dependency graph reported two high findings: `ethers` inherited the advisory from its Node WebSocket dependency `ws@8.21.0`.

- Advisory: [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), unbounded automatic pong responses causing memory exhaustion.
- Affects `ws >=8.0.0 <8.23.0`.
- Exposure: long-lived Node WebSocket clients processing hostile peer traffic. This is not a Solidity vulnerability. Browser wallet integration is not implemented, so no claim is made about its eventual bundle exposure.

## Targeted remediation

`package.json` overrides only the `ethers` subtree's `ws` dependency to **8.23.0**, an available patched release in the same major line. Ethers, Hardhat, FHE plugin and Solidity package versions remain pinned. This is deliberate transitive dependency remediation, not `npm audit fix --force` or a switch to incompatible ethers v5 / Hardhat v3.

After regenerating the lockfile:
- Runtime-only audit: **0 findings**.
- Complete audit: **20 findings (15 low, 3 moderate, 2 high)**.

Verified with `npm ci`, `npm ls ws`, `npm run compile`, `npm test` (14 passing), `npm run typecheck`, and `npm audit --omit=dev` (0 findings). Ethers resolves `ws@8.23.0`; Hardhat retains its separate `ws@7.5.15`. Local compatibility checks pass; they do not establish live-network safety.

## Remaining development-tool findings

Developer processes can read signing credentials and write artifacts; development-only does not mean safe. Do not process untrusted projects or run production signers through this toolchain.

| Dependency family | Advisory / exposure | Disposition |
|---|---|---|
| `tmp` via pinned compiler tooling | GHSA-52f5-9888-hmc6, GHSA-ph9p-34f9-6g65: symlink/path traversal writes | Open; do not supply attacker-controlled temporary-directory inputs. Evaluate patch compatibility separately. |
| `serialize-javascript` via Mocha | GHSA-5c6j-r48x-rmvq, GHSA-qj8w-gfj5-8c6v, GHSA-m5mm-p8h7-m29v: crafted object serialization / exhaustion / XSS | Open; local trusted tests only. No untrusted serialized report service. |
| `glob`, `minimatch` | GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4: path matching and traversal limits | Open; avoid attacker-controlled patterns/paths. |
| `diff` | GHSA-73rr-hh4g-fpgx: crafted patch exhaustion | Open; no untrusted patch parsing service. |
| `elliptic` through older tooling | GHSA-848j-6mx2-7j84: risky cryptographic primitive implementation | Open; development tooling is not approved for production keys. |
| `cookie` through tooling telemetry | GHSA-pxg6-pf52-xh8x: invalid cookie attributes | Open; no app cookie service built from this dependency. |

Counts include inherited advisory paths, not 20 independent exploitable bugs. The current audit/peer matrix must be rechecked before deployment, and remaining findings must not be advertised as resolved. No independent security audit has been completed.

## Parallel Antigravity remediation — latest state

Reviewed and merged the parent-scoped overrides documented in [dependency-agent-findings.md](dependency-agent-findings.md). Clean install, clean compile, all **19 merged tests**, typecheck and ABI export pass. Runtime audit reports 0 findings; full audit reports **11 low, 0 moderate, 0 high, 0 critical**. The first post-merge full audit request returned HTTP 400 from npm's retiring quick-audit endpoint; retry succeeded. Remaining entries propagate the unresolved `elliptic` advisory through the pinned Hardhat v2 toolchain. Earlier tables preserve baseline history, not current unresolved status.
