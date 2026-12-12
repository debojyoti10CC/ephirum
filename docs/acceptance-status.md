# Interim acceptance map — objective NOT achieved

Objective: deliver the six-player Ephirum game built on Zama described in `implementation-plan.md` (owner-renamed from `migration.md`), use Gemini terminal subagents, review their artifacts and push small logical commits. Completion means an externally reproducible Sepolia match and payout, authorized private browser gameplay, deployment/source evidence, hosting, video and X publication—not simply passing local tests.

This is an **interim** evidence map, not an exhaustive final audit or approval. The detailed rule/security test matrix in plan §14 remains unchecked until item-by-item evidence review. Missing/uncertain coverage stays incomplete.

## Plan §2 success criteria

| Requirement | Actual artifacts/evidence | Remaining / verdict |
|---|---|---|
| Six independent wallets finish a round/full Sepolia match | `zama/test/engine.test.ts` runs local complete winner/draw matches with six signers | **Incomplete:** no real Sepolia wallet lifecycle |
| Moves encrypted before submission; positions/HP encrypted during play | Arena and encrypted action/combat/visibility libraries; local input/ACL tests | Local evidence only; browser submission + live validation missing |
| Rules execute through Zama FHE, not plaintext referee | Production Solidity engine and local FHEVM suite; no plaintext server | Live protocol/resource compatibility still unverified |
| Authorized own views; deny raw/opponent state | Visibility/spawn/submission tests; strict view decoder/reader; WebGL hiding tests | Actual wallet-signature/user-decrypt/renderer chain and live denial matrix missing |
| Onchain encrypted spawn RNG, no client RNG | `EphirumArena.startArena`, `zama/test/spawn.test.ts` | Local evidence; real execution pending |
| Verified outcome controls ERC-7984 payout | Engine/escrow tests and actual local winner payout | Real proof acceptance and Sepolia payout missing |
| Insufficient balances cannot fund/drain pool | Token/escrow/operator/security tests | Live financial matrix missing; local security is not an independent audit |
| Expiry/draw/abandonment refunds | Escrow/engine/replay tests, production recovery paths | Local evidence; real timeout/refund matrix missing |
| Voxel wallet/funding/join/planning/decrypt/results/payout without console | Wallet controls, experimental read-only viewer, separate action controller/renderer | **Incomplete:** no financial/write UI, end-to-end control/onboarding/results flow |
| Contract/client checks + real Sepolia report | 89 local contract tests, 33 frontend unit tests, 5 Chromium tests | Local checks pass; real lifecycle report missing |
| Addresses, verified source, privacy boundaries, reproduction | Evidence docs, deployment script/journal design, ABI export | No real deployment manifest/addresses or verified-source links |
| Three-minute demo and X introduction | No claimed artifact | **Incomplete:** recording, hosting/publication access and approval needed |

## Phase gates and named artifacts

- Phases 0–3: local contracts/escrow/FHE engine/replay exist with bounded evidence under `docs/*-evidence.md`; live latency/protocol proof is not supplied by those tests. Do not reinterpret earlier checked implementation tasks as live acceptance.
- Phase 4: wallet/session/SDK/view/action/transaction modules exist under `app/src/lib/zama/`. The default page has read-only viewing only. Six real browser wallet contexts completing a match is **not demonstrated**.
- Phase 5: `app/src/game/arena-view.ts` uses retained `character.ts` and textures. Static authorized rendering is tested, but tactical controls, tutorial/invites, results/replay UX, sound/mobile/accessibility and full state-machine integration remain incomplete. Synthetic WebGL snapshots are not network privacy evidence.
- Phase 6: `zama/scripts/deploy.ts` exists and its helper is locally tested. No deployment was performed. Source verification, real-wallet matrix, frontend hosting, video and X publication remain open.
- Proposed contract paths `zama/contracts/EphirumArena.sol` and `EphirumTestToken.sol` exist. Plan's proposed `arena.test.ts`/`privacy.test.ts` are instead split across named engine, spawn, visibility, submission, escrow and replay suites; this naming difference alone neither proves nor disproves individual requirements.
- `zama/scripts/export-abi.ts` exists; published ABIs are under `app/src/lib/zama/abi/`. `zama/scripts/sepolia-e2e.ts` and a real `zama/deployments/sepolia.json` **do not exist**. No manifest is fabricated from infrastructure bytecode probes.
- Existing Hardhat/TypeScript/package/env files are pinned/configured; `docs/dependency-security.md` records 11 low contract-development findings. Latest full frontend audit has zero findings. Neither audit establishes application security.
- Gemini/Antigravity terminal delegation produced encrypted helper/replay work and the renderer; SDK declaration findings were independently checked. Renderer timeout output was not accepted as verification: the primary agent reviewed/fixed it and ran build/WebGL tests. Other timed-out security reviews are not approvals.
- Work is pushed directly in small commits to `origin/main`; no PR-based completion claim is made. Remote push success is version-control evidence, not functional acceptance.

## Latest concrete verification surface

```sh
cd zama
npm test                    # 89 passing local tests
npm run typecheck           # pass
cd ../app
npm test                    # 33 passing isolated unit tests
npm run test:browser         # production build + 5 Chromium tests pass
```

The browser suite checks mock-wallet handling, real WebGL scene cleanup and mocked-RPC viewer rejection. It does **not** exercise an actual extension, funded signer, real user decryption, a live match, financial UI or publication links. The browser SDK dummy-input probe records actual encryption, not contract-side proof acceptance.

Graphify is navigation/state maintenance, not a verifier of any acceptance requirement. Documentation-only updates do not semantically index this prose in the code-only graph.

## Next blockers and implementation work

1. Finish gated game-write UI/state machine, explicit funding/revocation UX, tactical controls and results/replay integration; test failure/refresh/identity races.
2. Obtain owner-approved funded dedicated Sepolia access; deploy, independently verify sources and protocol binding, then validate actual encryption/authorization/proofs across six wallets.
3. Execute and record the plan's complete live privacy/liveness/escrow/frontend test matrix; audit every unchecked requirement against real artifacts before any completion decision.
4. Host frontend and produce/publish the requested demo/introduction only with account access and approval.

The active goal remains open. No completion tool should be called on this evidence.
