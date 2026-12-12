# Ephirum — proof-bound replay built on Zama

## Scope and privacy

After **Finished, Draw or Cancelled**, anyone may request bounded public reveal of stored uint8 gameplay handles. No live arena can use these APIs. Each request covers at most 12 logical transcript slots; fully revealed requests fail; partial overlaps reveal only the remaining slots so competing callers cannot block standard batches. Payout and refunds do not wait for replay.

Only gameplay positions, HP, normalized actions and derived outcomes are included. ERC-7984 receipts and wallet balances are euint64 values in separate accounting fields and are never selected by replay. Tests verify that public gameplay reveal does not make token balances publicly decryptable.

The entry policy must disclose permanent postgame publication, including cancellation. Planning actions already submitted when a game is cancelled are captured; missing actions are wait. Partial resolution captures the actual mixed pre/post state and public stage-completion mask. Cancellation capture copies existing handles and uses a stored encrypted wait, requiring no new FHE computation.

## Transcript layout

All slots contain uint8 gameplay values:

| Record | Flat slot order | Count |
|---|---|---:|
| Round 0 | Six spawn `(x,y,hp)` triples | 18 |
| Complete round | Six pre-state triples, six normalized actions, six post-state triples, outcome | 43 |
| Aborted current round | Six pre-state triples, six actions, six actual partial post-state triples | 42 |

`getTranscriptInfo` records existence, completion, proof finalization, reveal mask, and (for an incomplete cancelled round) aborted phase and resolved-seat mask. Planning-aborted state does not apply actions; movement-aborted state applies only marked moves; damage-aborted state has all moves but only marked damage. Complete-but-unfinalized outcomes are retained when timeout cancellation wins; they do not grant winner entitlement.

An expired empty lobby has no fabricated spawn transcript. Cancellation during initial view preparation has only round 0. After an ongoing verified result, cancellation during the next view-preparation phase need not invent a new gameplay round.

## Proof verification and SDK duplicate handling

`getReplayHandles` selects only stored slots. `verifyReplayBatch` checks canonical ABI bytes and Zama signatures against the **first-occurrence-ordered unique handle list**. Identical immutable handles can legitimately appear in multiple slots or records; a valid proof for the same handles/values can be reused. A proof is not intrinsically bound to an arbitrary JSON round label: the contract's stored references and the deterministic checker establish that context.

Public SDK decryption results use a map keyed by handle. Passing duplicate handles directly can produce inconsistent signature/ABI payload shapes in the pinned mock SDK. Collection therefore requests `publicDecrypt(uniqueHandles)`, expands the returned map back into every logical slot, and verifies the unique proof. The checker rejects a document that assigns different values to repeated instances of one handle, even if its remaining proof is valid.

The ABI encoding is a flat tuple of unique uint8 values, **not a dynamic uint8 array**. No user-decryption authorization, wallet private key or reusable wallet signature is required by public postgame collection. Public KMS proof bytes remain in test memory; they are not committed as evidence files.

## Checker and trusted-reader boundary

Antigravity implemented `zama/lib/replay.ts` and 31 explicitly labeled unit tests with a mock `ReplayReader`. The primary agent reviewed the implementation, added duplicate-handle consistency/size guards, and integrated:

- `createReplayReader(trustedArenaContract)`: real contract reads and `verifyReplayBatch.staticCall` proof checks.
- `readVerifiedReplay(reader, arenaId, publicDecrypt)`: terminal/full-reveal preflight, bounded collection, unique SDK requests, then complete proof/rule verification before returning a report.

Bind the reader to the caller's trusted, source-verified deployment and honest chain provider. Replay JSON supplies no RPC URL or replacement contract address. A custom mock reader is useful for unit tests but is **not** proof of blockchain verification. RPC failures and unavailable verifiers throw rather than produce success. Deployment identity and live infrastructure still require independent validation.

The checker reconstructs six-player spawns, every move, frozen-preHP simultaneous multi-target combat, saturation, round-8 sudden death, outcomes, cross-round continuity and cancellation prefixes. It rejects malformed/truncated/duplicate data, missing proofs, handle/encoding/value mismatches, invalid actions, impossible state transitions, premature reveal and phase/outcome inconsistencies. It never drives or overrides the authoritative game contract.

## Actual local integration evidence

`cd zama && npm run compile && npm test && npm run typecheck && npm run export-abi`: **86 passing tests**, successful compile/typecheck/export. `npm run benchmark:mock` separately passes.

- Production arena, random encrypted spawns, ten-round deadline-wait draw: six refunds precede reveal; 11 records and **42 actual proof batches** verify through the contract and checker.
- Production arena, random encrypted spawns, nine-round winner match: wallets choose encrypted moves from their own authorized views, converge, then one melee defeats adjacent opponents. Actual 60-token pot is claimed before reveal; **38 proof batches** verify the full nine-round winner replay. No test state injector is used for either complete replay.
- Actual contract proof calls verify cancelled planning and partial movement/damage records, initial-view cancellation, empty-lobby cancellation and complete-unfinalized outcome cancellation.
- On-chain tests reject altered cleartexts, malformed proofs, wrong stored ranges and invalid batch bounds. A duplicated-handle plaintext substitution is rejected by the deterministic checker.
- Token balance public decryption remains rejected after gameplay reveal; authorized balance decryption succeeds.

Benchmark samples bound reveal requests and proof checks separately. Latest bytecode/gas measurements are in [mock-benchmark.json](mock-benchmark.json). These are FHEVM mock results, **not Sepolia execution or an independent security audit**.

## Focused automated review

A Gemini/Antigravity terminal review identified partial-overlap reveal griefing: a one-slot request could revert another caller's normal batch. Fixed by processing only unrevealed slots and rejecting only fully revealed ranges. The contract integration test now reveals one slot before the standard 12-slot batch, verifies its proof, and checks duplicate rejection. All six replay integration tests and TypeScript checks pass after this fix. This bounded automated review is not an independent audit.

## Reproduction and remaining gates

```sh
cd zama
npm ci
npm run compile
npm test
npm run typecheck
npm run export-abi
npm run benchmark:mock
```

The browser wallet/relayer/voxel flow, trusted deployment manifest, verified source, live six-wallet lifecycle, public hosting, video and publishing remain incomplete. Do not call the overall objective complete from these tests alone.
