# Ephirum — built on Zama

> Implementation plan and acceptance checklist. This document is not a claim that the implementation or deployment is complete.
>
> Target: a six-player, simultaneous-turn fog-of-war arena on Ethereum Sepolia, using Zama FHE for hidden gameplay and ERC-7984 tokens for the prize pool. Preserve Ephirum’s voxel identity, characters, atmospheric fog, and approachable onboarding.

## Six-player scope change — authoritative update

The owner now requires **six distinct players**, not a head-to-head match. `EphirumArena.PLAYER_COUNT` is 6; seat capacity, metadata arrays and lobby/refund tests use six players. Entry remains 10 test tokens per seat (nominal full pool: 60). Every funded seat must be verified before a future start operation.

The six-player rules below use one encrypted action per seat. Melee damages **every** adjacent living opponent after all moves. Liveness for attacks uses frozen pre-damage HP, preserving simultaneous kills. Eliminated players do not move or attack and receive masked enemy slots; their submission slots remain present to avoid publicly revealing elimination through interface shape. Outcome codes are 0 ongoing, 1–6 winner seat+1, 7 draw. These are explicit implementation defaults, not owner-selected winners.

## 1. Current status

Current implementation:

- Ephirum has experimental wallet connect/switch, an authorized voxel viewer, gated lobby/settlement controls, encrypted tactical submissions, arena-only invites and opt-in keyboard onboarding. Deposits remain disabled without a build-reviewed deployment; complete funding/results/replay UX and validated live gameplay remain unavailable. Retained character/texture/sound modules are not evidence that all controls are integrated.
- The Zama workspace has pinned dependencies, a passing FHE smoke test, an ERC-7984 test token and transfer tests.
- `EphirumArena` implements six-seat escrow, encrypted spawns/views/actions, staged movement/damage, proof-finalized outcomes, winner claims, draw refunds and whole-arena inactivity recovery. Local complete-match and proof-bound replay tests pass; browser integration and deployment remain incomplete.
- Both production contracts are deployed on Sepolia and exactly source-matched by Sourcify; see `docs/deployment-tooling.md` and `zama/deployments/sepolia.json`. This does not establish live gameplay or authorize bypassing the frontend trust review. Current acceptance gaps and bounded local evidence are mapped in `docs/acceptance-status.md`.
- Graphify is configured; see `docs/graphify.md`.
- Decisions and evidence are in `implement-stage/ASSUMPTIONS.md` and `docs/zama-phase0.md`.

**Do not represent local mocks as Sepolia evidence.**

## 2. Success criteria

The implementation is complete when all of these are demonstrated:

- [ ] Six independent wallets can complete a round and then a full match on Sepolia.
- [ ] Moves are encrypted before submission; positions and health remain encrypted during play.
- [ ] Rules execute on encrypted values through Zama FHE—not a trusted plaintext server or browser.
- [ ] Players can decrypt their own authorized view, but cannot decrypt the world or an opponent’s hidden state.
- [ ] Spawn randomness is generated through Zama onchain encrypted randomness, never a browser RNG or block timestamp.
- [ ] Verified terminal results determine an ERC-7984 payout, with no host-selected winner.
- [ ] Insufficient entry balances cannot create funded seats or drain the prize pool.
- [ ] Expired lobbies, draws and abandoned matches have tested refund paths.
- [ ] Voxel frontend supports wallet setup, funding, joining, planning, decryption, results and payout without requiring console commands.
- [ ] Contract tests, client checks and a real Sepolia lifecycle report pass.
- [ ] Documentation includes deployed addresses, verified source, privacy boundaries and reproduction commands.
- [ ] A three-minute video is produced and a project introduction is published on X.

Local FHEVM mocks are necessary development evidence, **not** evidence that Sepolia works.

## 3. Scope and fixed rules

### First playable release

| Setting | Specification |
|---|---|
| Players | Exactly 6, distinct Ethereum addresses |
| Arena | Public 8×8 open grid; coordinates 0–7 |
| Starting health | 3 HP each |
| Entry | 10 test tokens each; 6 decimals; 10,000,000 base units |
| Fee | None |
| Actions | Wait, north, east, south, west, melee attack |
| Action encoding | 0 wait, 1 north, 2 east, 3 south, 4 west, 5 attack |
| Movement | One orthogonal tile; out-of-bounds moves stay in place |
| Invalid encrypted action | Treated as wait; no plaintext action-validity disclosure |
| Attack | Hits every living opponent at Manhattan distance ≤1 after all moves resolve |
| Damage | 1 HP, saturating at zero |
| Visibility | Manhattan distance ≤2; no walls in the initial mode |
| Shared tile | Allowed; living occupants can attack next turn |
| Resolution | Simultaneous movement, then simultaneous damage |
| Sudden death | Starting with resolved round 8, all living players take an additional 1 HP per round |
| Finish | One survivor wins; simultaneous death is a draw |
| Draw | Each player recovers their actual entry deposit |
| Round numbering | First planning round is 1; outcome checked after every resolution |
| Planning window | Initially 90 seconds, configurable only as a deployment constant |
| Lobby expiry | Initially 15 minutes after arena creation |
| Infrastructure recovery | Global match inactivity recovery after 24 hours; see §9 |

The values above are explicit initial defaults, not claimed performance measurements. Tune timing before deployment using Sepolia measurements, update this document and tests together, and never change rules for a live arena.

### Spawn rules

- Six disjoint regions, row-major seats: x ranges 0–1, 2–3, 4–7 in each of two y halves 0–3 and 4–7.
- Region widths are public and intentionally unequal; no claim of uniform distribution over the whole map for each seat.
- Generate coordinates with protocol `FHE.randEuint8(2 or 4)` plus the public region offset, once after six verified deposits.
- No seed input, browser randomness, reroll or admin override. Distinct tiles follow from disjoint regions.
- Nearby spawns may immediately be visible under the planned Manhattan rule; fixed five-opponent initial views are implemented and tested locally.

### Deferred until the core loop passes

Bots, walls, ray-cast line of sight, loot, bows, powers, real-time movement, live spectator broadcast, ranked seasons, squads, production-value tokens, session-key infrastructure and gas sponsorship. Six-player arenas are required by the authoritative scope update above, not deferred.

Only teach controls implemented by the Solidity rules. Unsupported mechanics must not appear as live capabilities.

## 4. Architecture

```text
Browser
  Ethereum wallet ── ethers ─────────────────── Ethereum Sepolia
  Zama SDK: encrypt actions, sign decryption           │
  Voxel view: authorized snapshots only                ├─ EphirumArena
       │                                              │    encrypted rules/state
       └── Zama relayer / decryption service ──────────┤    ERC-7984 escrow
                                                      └─ EphirumTestToken
                                                           ERC-7984 faucet token
```

The relayer is infrastructure for encryption/decryption, not a trusted game referee. The browser never computes authoritative hits, health, payout amounts or winner selection.

### Modules to build and preserve

- Implement Solidity `EphirumArena` with encrypted world state, authorized views, protocol randomness and verified settlement.
- Use EIP-1193 wallets and Zama decryption authorization.
- Reuse `app/src/game/character.ts`, `textures.ts`, `sfx.ts` and `app/src/ui/style.css`.
- Build an exact 8×8 tactical renderer and a new session state machine.
- No live omniscient spectator feed in v1.

## 5. Confidentiality contract

### Public information

Contract addresses and code, arena ID, participants, cosmetic choices, fixed entry price, phase, round number, deadlines, submission flags, transaction sender/timing, funding-success boolean, terminal outcome and payout status.

The fixed stake and participant count make the nominal pool size inferable. **Do not market a fixed-entry pool as having an unknowable total.** ERC-7984 still protects token balances and transfer values at the protocol layer.

### Encrypted information during play

Player actions, coordinates, health, intermediate movement/damage/visibility predicates, escrow accounting handles, and token balances/amounts.

Use encrypted input proofs bound to the expected contract and submitting wallet. Plaintext move calldata, plaintext targets and action-specific entry points would leak strategy and are forbidden.

### Player view

Return the same number and types of ciphertext handles every round:

```text
View {
  ownX, ownY, ownHP,
  enemyVisible[5],
  enemyXOr255[5], enemyYOr255[5]
}
```

- Grant decryption access only to the view owner and required contract operations.
- Enemy HP remains hidden in v1, even while visible.
- Use encrypted selection to produce 255 coordinates when the enemy is hidden.
- Never grant a viewer access to raw opponent coordinates to implement visibility.
- Always compute and publish a fresh view snapshot at a fixed point in the round.
- Preserve fixed computation/output structure; do not emit enemy-dependent events or variable-length visible-player lists.
- The contract cannot keep the existence of ciphertexts or access grants secret. Design those patterns to be independent of hidden predicates.

**Snapshot warning:** permission grants are not a way to make a player forget a value already decrypted. Prior views remain historical knowledge. Only authorize masked snapshots, never mutable world secrets.

### FHE implementation rules

- Use encrypted comparisons and `FHE.select`, not Solidity `if` statements on secrets.
- Keep authoritative world handles usable by the contract with the documented persistent ACL mechanism.
- Grant transient permissions only when another contract needs a handle for that transaction.
- Do not assume encrypted arithmetic saturates. Prevent underflow explicitly for HP, subtraction and coordinate bounds.
- Compute absolute coordinate differences safely, then widen before summing if necessary.
- Normalize invalid encrypted actions to wait without returning an action-validity oracle.
- Run all living players’ movement from the same pre-round state, then evaluate attacks on the resulting positions.
- Calculate every target’s damage against frozen pre-damage HP, never partially updated HP; stage ordering must not change the result.
- Never replace FHE with plaintext maps, server-side simulation or client assertions in the release path.

## 6. Contracts and interfaces

Proposed layout:

```text
zama/
  contracts/
    EphirumArena.sol
    EphirumTestToken.sol
  test/
    arena.test.ts
    privacy.test.ts
    escrow.test.ts
  scripts/
    deploy.ts
    export-abi.ts
    sepolia-e2e.ts
  deployments/
    sepolia.json
  hardhat.config.ts
  tsconfig.json
  .env.example
  package.json
```

Names below describe the intended ABI. Final signatures must use the encrypted external-input and proof types supported by the pinned packages.

### `EphirumTestToken`

- Based on OpenZeppelin ERC-7984 and Zama network configuration.
- Clearly labeled **test-only**; no monetary value claim.
- Faucet mints a bounded amount per call to `msg.sender`, not arbitrary third parties.
- Explicit decimals and faucet amount; 6 decimals must be checked against the selected implementation.
- Do not use minting for prizes: winnings must come from actual deposited tokens.
- No admin seizure mechanism or production-token promise.

### `EphirumArena`

Deploy with one immutable trusted ERC-7984 token address. Do not accept arbitrary token contracts per arena in v1.

| Operation | Responsibility |
|---|---|
| `createArena` | Allocate lobby and immutable deadlines/rules; creator is not an admin referee |
| `requestJoin` | Reserve a unique seat, transfer exact entry request, retain actual encrypted receipt |
| `confirmJoin` | Verify public decryption proof of transfer-success predicate for that seat |
| `startArena` | Permissionless start after six confirmed deposits, before lobby expiry; randomize once |
| `submitAction` | Accept one proof-bound encrypted action for this wallet and current round |
| `resolveRound` | Lock actions, default missing actions to wait, freeze pre-damage HP, begin resolution |
| `resolveMove` / `resolveDamage` | Permissionless bounded per-seat stages; all moves finish before any damage |
| `prepareView` | Permissionless fixed-shape snapshot for one viewer; opens planning only after all six |
| `finalizeRound` | Verify outcome decryption proof; open next round or finalize terminal result |
| `getArena` | Return public metadata only |
| `getView` | Return fixed-shape encrypted view handles and round version |
| `claimPrize` | Transfer pot once to verified winner |
| `claimRefund` | Return caller’s recorded receipt once after draw/cancellation |
| `cancelExpiredLobby` | Permissionless cancellation after lobby expiry if not started |
| `recoverInactiveArena` | Permissionless global cancellation under the narrowly defined long-stop policy |
| `requestReplayReveal` | Terminal-only publication of gameplay transcript handles |

Prefer pull-based payout/refunds. Keep state changes before token external calls and add a reentrancy guard on transfer-bearing paths.

### Public state machine

```text
Lobby
  ├─ six verified deposits + start ──> PreparingViews
  │    └─ six bounded permissionless view preparations ──> Planning(round 1)
  └─ lobby expires ──────────────────> Cancelled

Planning(round N)
  └─ all six actions OR deadline ──> ResolvingMoves
       └─ six seat stages ──> ResolvingDamage
            └─ six target stages ──> AwaitingOutcome(round N)

AwaitingOutcome(round N)
  ├─ verified ongoing ──> PreparingViews ──> Planning(round N+1)
  ├─ verified player 0–5 win ─────────> Finished
  └─ verified simultaneous death ────> Draw

All unfinished phases
  └─ qualifying long-stop expiry ────> Cancelled

Finished -> winner claim flag
Draw / Cancelled -> independent per-seat refund flags
```

Claims are per entitlement; do not use a single global `Paid` state that prevents the second draw refund.

### Outcome proof

Define one encrypted outcome code per resolution:

- `0`: more than one survivor, continue.
- `1`–`6`: sole surviving player index + 1 wins.
- `7`: no survivors, draw.

Only this derived outcome is publicly decryptable during play. Keep HP private.

Store the exact current outcome handle. `finalizeRound` must verify Zama signatures against that handle and the canonical ABI-encoded cleartext, using the pinned version’s supported proof-verification API. Reject stale rounds, repeated finalizations, wrong handles and forged values.

A public relayer response alone is **not** enough to authorize a payout. A caller-supplied winner is never trusted.

## 7. ERC-7984 prize pool

### Entry flow

1. Show the player the token address, 10-token entry and cancellation policy.
2. Player authorizes the arena as an ERC-7984 operator with a limited expiration.
3. Arena requests a transfer of exactly the fixed entry amount from that player.
4. Record the **actual encrypted amount returned by the token**, not the requested amount.
5. Compute an encrypted predicate `actualReceived == entryAmount` and make only that boolean publicly decryptable.
6. Anyone can submit its valid decryption proof to `confirmJoin`.
7. A seat becomes funded only after verified success. Start requires six funded seats.

ERC-7984 transfers can report zero or otherwise less than the requested amount without the ERC-20-style behavior a developer might expect. Verify the selected token’s actual semantics; the pool must remain safe even if an insufficient transfer does not revert.

### Accounting invariants

- Each wallet occupies at most one seat per arena.
- Each seat has at most one entry receipt; do not allow repeated deposits into the same seat.
- Confirmed seats each have exactly one full entry.
- Pot equals the encrypted sum of actual receipts for that arena.
- No claim can debit funds allocated to another arena.
- Each recorded receipt is refundable once after cancellation/draw, including a failed or unconfirmed join with a nonzero receipt.
- Terminal win: one winner receives the full pot; loser receives no refund.
- Terminal draw/cancellation: each seat receives its own actual receipt, not a hardcoded amount.
- No admin withdrawal of deposits, fee skimming or token rescue bypass for the immutable game token.
- ACL permissions for transfers are scoped as narrowly as the token API allows.

The frontend should offer operator revocation after the match and explain that operator approval is not the same as a normal ERC-20 allowance.

## 8. Simultaneous rounds

### Planning

- Open the deadline only when the preceding outcome has been verified, so decryption latency does not consume the next planning window.
- Player selects a local draft; submission locks it for that round.
- All six wallets use the same submission function and ciphertext type for every action.
- Include arena ID and expected round in submission checks.
- Reject a second submission for the same wallet/round.
- The second submitter can observe that the first submitted, but cannot decrypt that action.

### Resolution

- Before the deadline: require all required submissions.
- At or after the deadline: resolve with encrypted wait for any missing action.
- Do not let a participant submit after the deadline just because no resolver transaction has run yet.
- Any address can resolve; no host or keeper is privileged.
- Save the normalized action handles and pre/post state references required for postgame replay.
- Compute movement, attacks, sudden-death damage, next views and outcome with no plaintext secret branches.
- Persist the outcome handle and transition to `AwaitingOutcome` exactly once.

### User experience

Use an explicit sequence: **Choose → Encrypt → Confirm transaction → Waiting → Resolve → Verify → Decrypt view**.

Display actual progress and retry actions, not fake timers or claims that encryption is instant. Animation may smooth an authorized state change, but must not show a predicted hit or opponent location as fact.

## 9. Deadlines, abandonment and failure recovery

These rules are part of the game, not optional operational cleanup:

- Lobby can be cancelled after 15 minutes if not started; anyone may trigger cancellation.
- Lobby creation alone does not move tokens. Seats without a receipt have no refund entitlement.
- Failed/unconfirmed funding never permits a start. Receipt recovery remains available after cancellation.
- Missing player actions become wait at the round deadline, preventing a player from permanently stalling the match.
- Waiting for the relayer does not by itself authorize a plaintext outcome fallback.
- Set a long-stop inactivity deadline of 24 hours from the last successful phase transition. Submissions, failed proofs and repeated calls must not extend it.
- On long-stop expiry, anyone may cancel the **entire** unfinished arena and enable per-seat refunds. Never let one player withdraw while an arena continues.
- A `Finished` or `Draw` arena cannot be changed into cancellation.
- Define equality boundaries consistently: submissions/start require `now < deadline`; timeout operations require `now >= deadline`.
- Recovery is a public liveness escape hatch, not guaranteed fairness under a prolonged decryption outage: an unresolved losing outcome could expire into a refund. Disclose this limitation and do not market it as production-ready economic security.
- A platform outage cannot be solved by giving an admin arbitrary payout authority.

Test races between resolution, finalization, cancellation and claims; transaction ordering must leave exactly one valid terminal state.

## 10. Randomness, reveal and verification

### During play

Use only the deployed Zama protocol’s supported onchain encrypted RNG for spawns. Do not use `Math.random`, a backend seed, `block.timestamp`, `blockhash` or a host-supplied seed for authoritative randomness.

This provides protocol-generated confidential randomness; it is not a separate Chainlink-style VRF proof. Explain the actual trust assumptions of Zama and its deployed network.

### At the end

- Winner/draw is accepted only after onchain verification of its decryption proof.
- Preserve a round-indexed transcript of gameplay handles for optional public replay verification.
- Initial release policy: **gameplay secrets become publicly revealable after any terminal state, including cancellation; token balances do not.** Explain this before entry.
- Keep gameplay transcript handles separate from token and unrelated wallet handles.
- Reveal includes initial spawns, normalized actions and relevant pre/post coordinates/HP, so a checker can reconstruct the result.
- Prove revealed values correspond to stored handles; do not export a browser-created plaintext history as proof.
- Generate replay reveal work in bounded batches to avoid an uncallable gas-heavy final transaction.
- Replay availability must not block a correctly verified winner claim.

A valid decryption proof binds a cleartext to a ciphertext; fairness also depends on the verified contract implementing the declared rules. Publish source and a deterministic plaintext replay checker for those rules.

## 11. Zama frontend

Suggested additions:

```text
app/src/
  zama-main.ts                 new default entry point after integration passes
  lib/zama/
    config.ts                  Sepolia chain ID, addresses, SDK network settings
    wallet.ts                  EIP-1193 connect/switch/account lifecycle
    client.ts                  contract calls and receipt confirmation
    encryption.ts              encrypted input creation and user/public decryption
    abi/                       exported contract ABI only
  game/
    tactical-session.ts        public phase + authorized-view state machine
    tactical-scene.ts          8×8 voxel arena using existing art
```

Keep modules small; combine files if separation adds no value. Do not keep obsolete chain-specific types in the Zama client interface.

### Required screens

1. **Title:** Ephirum identity, concise explanation, Connect wallet, how-to-play preview.
2. **Wallet/network:** Sepolia switch, account, ETH gas requirement, useful faucet links.
3. **Practice:** clearly labeled local tutorial for movement/attack/visibility; no implication of onchain confidentiality.
4. **Token setup:** mint test tokens, show wallet-decrypted token balance, scoped operator approval.
5. **Lobby:** create/join by arena code, fixed entry, funding verification, invite link, expiry/refund status.
6. **Planning:** own HP, last verified position, visible enemy only, move pad + attack/wait, deadline and opponent submission status.
7. **Processing:** transaction hash, phase-specific progress, retry/reconnect without duplicate action.
8. **Results:** verified winner/draw, pot claim/refund, reveal/replay, play again, optional operator revoke.

### Rendering/privacy rules

- The active game scene consumes only authorized view values.
- Hidden opponent coordinates are absent from render state, overlays, debug tools, telemetry and local caches.
- Radius-based visual fog must match the Manhattan visibility rule. Do not show circular or wall-based vision as authoritative.
- V1 has no live omniscient spectator route. Observers can see public phase/progress only.
- Replace the old X-ray panel with an honest privacy inspector: ciphertext handles, allowed own view and an unauthorized decryption test.
- Never show a failed RPC read as cryptographic proof of privacy. Test unauthorized decryption itself.
- Do not decrypt full world state just to hide it cosmetically in the browser.

### Wallet and relayer lifecycle

- Confirm chain ID 11155111 before write/sign operations.
- Reject missing, zero or wrong-chain deployment addresses; check deployed bytecode.
- Use the connected wallet for encryption binding and typed-data decryption authorization.
- Refresh authorization after wallet/account changes; discard decrypted state immediately on disconnect/account switch.
- Do not store wallet private keys, durable decryption secrets or reusable signatures in application local storage.
- Bound decryption authorization lifetime and make expiry/re-authentication understandable.
- Reconnect by reading authoritative phase/round/handles, not trusting cached match state.
- Cancel or ignore stale async responses after account, chain, arena or round changes.
- Handle wallet rejection, replacement/dropped transactions, expired approvals, RPC failures and relayer timeouts distinctly.
- Do not put private API credentials in `VITE_*` variables. Use only provider settings intended to be public in browser builds.

### Accessibility and polish

Keyboard and touch controls; labeled buttons; visible focus; readable high-contrast HUD; reduced-motion setting; mute control; text status alongside animation/color; responsive layout; no screen shake required to understand damage.

## 12. Toolchain and configuration

1. Inspect the currently installed `zama/package.json` and lockfile.
2. Check official Zama and OpenZeppelin documentation for the exact installed versions.
3. Pin a compatible combination of Solidity compiler, EVM target, FHEVM Solidity package, Hardhat/plugin, encrypted types, confidential-contracts and browser SDK.
4. Compile a minimal FHE example and run an encrypted-input + user-decrypt test before writing game rules.
5. Compile and test an ERC-7984 transfer, including insufficient balance behavior and ACL permissions.
6. Validate Sepolia network configuration from current official sources. Never copy old oracle/gateway addresses from unrelated SDK versions.
7. Record version choices and incompatibilities in this document or a linked toolchain note.

Do not assume the initially installed dependency set is audited or automatically compatible. Installation reported dependency vulnerabilities; triage with `npm audit`, distinguish runtime from development exposure, and document unresolved findings. Avoid blind `npm audit fix --force` upgrades.

### Planned scripts

Add these scripts before presenting them as available commands:

```text
zama: compile, test, deploy:sepolia, verify:sepolia, export-abi, e2e:sepolia
app:  build, test, dev
```

Expected operator workflow after implementation:

```bash
cd zama
npm ci
npm run compile
npm test
npm run deploy:sepolia
npm run verify:sepolia
npm run export-abi
npm run e2e:sepolia

cd ../app
npm ci
npm run build
npm run dev
```

### Environment templates

`zama/.env.example` should document:

```dotenv
SEPOLIA_RPC_URL=
DEPLOYER_PRIVATE_KEY=
ETHERSCAN_API_KEY=
# Additional Zama/provider settings only if required by pinned tooling
```

Use a dedicated funded test signer, never a production wallet. Real secrets belong in ignored local environment files. Shell commands and deployment logs must not print private keys.

`app/.env.example` should document public Sepolia RPC/provider settings and deployed arena/token addresses. Prefer one exported deployment manifest as the source of truth to avoid mismatched manual addresses.

## 13. Implementation order and gates

Work top-to-bottom. Do not begin visual polish while encryption or escrow remains a placeholder.

### Phase 0 — Toolchain and specification

- [x] Verify the Ephirum app production build. See `docs/zama-phase0.md`.
- [ ] Confirm the rules and disclosure boundaries in this file.
- [ ] Align `implement-stage/ASSUMPTIONS.md` with any later decisions.
- [ ] Add environment examples and generated-output ignore rules.
- [ ] Establish compatible toolchain and initial security-audit record.

**Gate:** minimal FHE compile/test passes; no existing source destroyed.

### Phase 1 — Confidential token and pool spine

- [x] Implement test token. Local transfer prerequisite evidence: `docs/zama-phase0.md`; pool gate remains open.
- [x] Implement create/requestJoin/confirmJoin with actual receipt accounting. Local evidence: `docs/escrow-evidence.md`.
- [x] Implement lobby timeout and per-seat refunds. Six-wallet expiry/refund and adversarial local tests pass; no Sepolia claim.
- [ ] Test operator expiry/revocation, insufficient balances and transfer ACLs.

**Gate:** six wallets deposit; only verified full receipts count; cancellation refunds the right actual amounts exactly once.

### Phase 2 — Encrypted game engine

- [x] Store encrypted world state and proof-bound encrypted actions. Submission and helper evidence: `docs/action-evidence.md`; complete staged rounds are covered by local mock tests; no Sepolia claim.
- [x] Generate confidential random spawns once. Six-region local spawn/ACL/recovery tests pass; no Sepolia evidence.
- [x] Implement simultaneous rules, bounds, visibility and sudden death. Local evidence: `docs/engine-evidence.md`; not a Sepolia or security-audit claim.
- [x] Generate fixed-shape authorized initial views. Five masked opponent slots; staged preparation and ACL tests pass locally. Round refresh remains to implement.
- [x] Implement deadline waits and permissionless resolution. Local evidence: `docs/engine-evidence.md`; not a Sepolia or security-audit claim.
- [x] Verify ongoing/winner/draw proofs and advance phases. Local evidence: `docs/engine-evidence.md`; not a Sepolia or security-audit claim.

**Gate:** complete mock match, both winner and draw paths; unauthorized world/view decryptions fail; no plaintext gameplay shortcut.

### Phase 3 — Payout, recovery and replay

- [x] Bind claims to terminal verified outcomes. Local evidence: `docs/engine-evidence.md`; not a Sepolia or security-audit claim.
- [x] Implement draw/cancellation refunds and inactivity recovery. Local evidence: `docs/engine-evidence.md`; not a Sepolia or security-audit claim.
- [x] Add reentrancy/double-claim/stale-proof protections. Local evidence: `docs/engine-evidence.md`; not a Sepolia or security-audit claim.
- [x] Retain transcript handles and terminal-only batched reveal. Complete and cancellation-prefix local evidence: `docs/replay-evidence.md`.
- [x] Add plaintext replay checker against verified transcript. Actual local contract proofs and full winner/draw replays verified; not a Sepolia claim.

**Gate:** escrow invariants hold across multiple concurrent arenas and all terminal paths.

### Phase 4 — Zama frontend spine

- [ ] Wallet connect/switch and relayer initialization.
- [ ] Mint, approve, deposit, confirm funding, create/join/start.
- [ ] Encrypt action, submit, resolve, verify result, user-decrypt view.
- [ ] Complete winner claim and draw refund from browser.
- [ ] Handle refresh, account/chain changes and rejected transactions.

**Gate:** six browser wallet contexts finish a match against the new contracts; no obsolete chain dependency in the Zama runtime path.

### Phase 5 — Voxel gameplay and onboarding

- [ ] Connect authorized views to voxel characters and exact 8×8 terrain.
- [ ] Implement planning controls, turn UI, status steps, invite links and tutorial.
- [ ] Add mobile, keyboard, reduced-motion and sound controls.
- [ ] Add privacy inspector and verified results/replay view.
- [ ] Switch default entry point and use only accurate Ephirum claims from the active UI.

**Gate:** a new player can complete the flow without developer instructions; hidden opponent data is absent from browser state.

### Phase 6 — Sepolia and submission

- [ ] Deploy token and arena using a dedicated funded signer.
- [ ] Verify source and publish deployment manifest.
- [ ] Execute real-wallet test matrix and capture transaction evidence.
- [ ] Deploy frontend with correct public configuration.
- [ ] Replace README with Zama-specific instructions and accurate limitations.
- [ ] Record three-minute demo; publish X introduction.

**Gate:** externally reproducible complete Sepolia match and escrow payout; all required submission links work.

After source changes run `graphify update .`. Use `graphify def`, `outline`, `callers` and `query` before broad source searches. Graph output is navigation assistance, not a security audit.

## 14. Test matrix

### Rule tests

- [ ] Every action code, invalid code and all four map boundaries.
- [ ] All six moves evaluated simultaneously, including swapping and sharing tiles.
- [ ] Attack distances 0, 1 and 2; hits use post-movement positions.
- [ ] Simultaneous lethal attacks produce draw.
- [ ] Saturating health; no wraparound or HP resurrection.
- [ ] Visibility at distances 2 and 3; hidden coordinates always 255.
- [ ] Sudden death starts exactly at round 8 and is applied after attack damage.
- [ ] All-wait match terminates by resolved round 10 from 3 HP.
- [ ] Spawn bounds, opposite halves and no duplicate starting tile.

### Access and proof tests

- [ ] Owner decrypts authorized view.
- [ ] Opponent and unrelated wallet cannot decrypt raw world, action or another player’s view.
- [ ] Own-view grants do not grant access to opponent underlying handles.
- [ ] Invalid input proof, wrong signer and wrong contract are rejected.
- [ ] Stale round/arena action is rejected by game state checks; document that valid old ciphertext reuse in a later round is not forbidden if it simply means choosing the same secret action again.
- [ ] Forged outcome/funding proof and mismatched handle are rejected.
- [ ] Old proof cannot finalize a later round or a different seat/arena.
- [ ] Gameplay transcript cannot become publicly decryptable before termination.
- [ ] Token balances are never included in gameplay reveal.

### Escrow tests

- [ ] Exact deposit, insufficient balance, absent/expired operator authorization.
- [ ] Duplicate seat, duplicate deposit and same-address two-seat attempt.
- [ ] Failed/unconfirmed join receipt recoverable on cancellation.
- [ ] Exact winner payout; loser cannot claim it.
- [ ] Draw returns all six entries independently.
- [ ] Claim/refund cannot repeat or cross arena boundaries.
- [ ] Two concurrent arenas do not subsidize one another.
- [ ] Reentrant token/call attempts cannot double-spend; trusted token restriction is enforced.
- [ ] No privileged withdrawal bypass.

### Liveness/state tests

- [ ] Outsider can start, resolve and finalize under valid conditions.
- [ ] No early resolution with missing action.
- [ ] Late submissions rejected; missing action defaults to wait.
- [ ] Long-stop deadline not extended by action spam or bad proofs.
- [ ] Cancellation/start/finalization race boundaries.
- [ ] Terminal state immutable; claims do not prevent a second entitled refund.

### Frontend tests

- [ ] Disconnected wallet, wrong chain, missing config and missing bytecode.
- [ ] Rejection at approval, submission and decryption-signature steps.
- [ ] Refresh/reconnect in lobby, planning, awaiting outcome and results.
- [ ] Relayer/RPC failure and retry without duplicate financial operations.
- [ ] Account/chain change clears old plaintext and cancels stale responses.
- [ ] Enemy hidden in renderer, DOM, debug state and telemetry.
- [ ] Touch/keyboard controls and reduced-motion mode.
- [ ] Production build contains no private secrets.

### Sepolia evidence

Record in `docs/sepolia-e2e.md`:

- Tool versions, UTC date, chain ID and deployment addresses.
- Six test player addresses and complete transaction hashes.
- Token mint/operator setup, deposits and verified funding proofs.
- Randomized start, encrypted submissions, resolution and verification.
- Authorized decrypt success plus unauthorized decrypt rejection.
- Terminal result proof, payout/refund and duplicate-claim rejection.
- Gas/FHE operation costs, round latency and relayer wait measurements.
- Draw, expired lobby and inactivity-recovery coverage; if long-stop is only locally tested, explicitly say so.

Never store reusable signatures, private keys or live-game secret views in public test artifacts. Publish gameplay plaintext only after its terminal reveal policy permits it.

## 15. Performance and feasibility checkpoint

Before committing to the final UI or six-player extensions:

1. Count encrypted operations and ACL grants for one six-player resolution.
2. Measure transaction gas and any protocol-specific FHE resource limits.
3. Measure input encryption, inclusion, public outcome verification and user decryption separately.
4. Confirm the complete resolution fits current Sepolia transaction/protocol limits.
5. If not, split resolution into a deterministic permissionless staged state machine with fixed work per stage; forbid action changes between stages and update tests/specification before proceeding.
6. Benchmark transcript storage and batched reveal; do not make settlement depend on unbounded loops.

Ethereum Sepolia is not a 125 ms game server. Explain tactical pacing honestly. The required **three-minute demo is a video length, not a promise that every match completes in three minutes**. Label time cuts in recordings.

## 16. Deployment checklist

- [ ] Deployment signer funded with Sepolia ETH; test-only private key supplied securely.
- [ ] Exact dependencies locked and compiler/optimizer/EVM settings recorded.
- [ ] All local gates pass; dependency findings triaged.
- [ ] Official current Sepolia/Zama configuration verified.
- [ ] Token first, arena second; immutable token reference checked.
- [ ] Deployment manifest includes chain ID, addresses, deploy tx hashes, block numbers and compiler/source identity.
- [ ] Source verification succeeds for both contracts.
- [ ] ABI export matches deployed contracts; frontend built against that manifest.
- [ ] Six-wallet Sepolia lifecycle and privacy tests pass.
- [ ] Frontend deployed over HTTPS; no production secrets bundled.
- [ ] Funding/relayer/provider rate limits tested and documented.
- [ ] Public demo links and invite flow checked from a fresh browser.

Do not commit real `.env` files. Do not fabricate deployment addresses if credentials or funding are unavailable; stop deployment work and record the exact missing input.

## 17. Documentation and launch deliverables

### README replacement

Present Ephirum as a game built on Zama, with only verified capabilities.

The new README must contain:

- What Ephirum is and why public-state gameplay would break it.
- Exact encrypted/public/revealed information boundaries.
- Rules, timing, draw, abandonment and postgame reveal policies.
- Zama architecture and ERC-7984 receipt/payout explanation.
- Setup, tests, deployment, faucet, wallet and troubleshooting instructions.
- Actual Sepolia addresses, verified explorer links and live frontend URL.
- Real evidence and known limitations; no unsupported test claims.

### Three-minute video outline

| Time | Content |
|---|---|
| 0:00–0:20 | Hook: public coordinates destroy fog of war; introduce encrypted hunt |
| 0:20–0:45 | Connect on Sepolia, mint test tokens, enter confidential pool |
| 0:45–1:35 | Six wallets choose hidden actions; show simultaneous resolution and voxel fog |
| 1:35–2:05 | Privacy inspector: own view works, opponent hidden-state decrypt fails |
| 2:05–2:40 | Verified finish, ERC-7984 payout, postgame replay proof |
| 2:40–3:00 | Architecture, live URL, source, replayability and honest limitations |

Use actual Zama footage. Identify fast-forwarded segments. Hide secrets and wallet recovery information. Include captions and readable transaction evidence.

### X introduction

Draft a short thread/article covering:

1. The hidden-information problem and gameplay hook.
2. Simultaneous encrypted actions and encrypted rules.
3. Per-player authorized visibility and what remains public.
4. Onchain encrypted randomness and verified outcome/payout.
5. ERC-7984 pool and test-only token disclaimer.
6. Demo, playable URL, source and Sepolia contracts.

Do not say “published” until a real public URL exists. Publishing requires the owner’s account access/approval.

## 18. Progress tracker and blocked-stop policy

For each phase record: files changed, commands run, test results, evidence links, unresolved findings and next action. Update this checklist as work lands—not from intention alone.

A phase is blocked when its prerequisite cannot be verified. Stop that phase rather than replacing confidentiality or proofs with a mock and calling it complete.

Expected external blockers:

- Funded Sepolia deployment/test signers.
- Public provider/relayer configuration required by the selected SDK.
- Frontend hosting access.
- X publishing access and video publication destination.
- Independent security review: no external reviewer is currently configured in this session; automated tests and this plan are not an audit.

When blocked, report the observed error, attempted paths, relevant logs without secrets, and the exact input needed to continue. Continue only independent work that does not bypass the failed gate.

**Definition of done:** a new player can join a funded Sepolia arena, submit a confidential action, decrypt only their authorized view, finish a verifiable game, and claim the correct confidential-token entitlement through the voxel UI—with reproducible evidence and no trusted plaintext referee.
