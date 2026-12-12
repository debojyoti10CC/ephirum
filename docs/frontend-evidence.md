# Ephirum frontend spine — partial local evidence

`app/src/lib/zama/wallet-session.ts` supplies an EIP-1193 identity guard without new dependencies. Account, chain and disconnect events synchronously clear caller-owned private state and invalidate pending read/decrypt results. Chain switching clears state before requesting Sepolia. Rejection propagates; disposed sessions detach listeners. No keys, signatures or plaintext are persisted by this module.

Callers must publish plaintext only **after** awaiting `runPrivate`; callbacks must not publish state or send transactions. Generation checks cannot undo callback side effects or already submitted transactions. All private state must be erased in the supplied clearing callback. This is not protection against a dishonest wallet/provider or malicious browser extensions.

Reproduce on pinned Node 22:

```sh
node --experimental-transform-types --test app/test/*.test.ts
npm --prefix app run build
```

Five isolated provider-mock tests pass: disconnected/wrong-chain/rejection handling, each of the three identity events during a pending private read, and disposal. These tests do not exercise a real wallet or Zama relayer. The identity guard is now wired into the landing page's connect/switch buttons and accessible status area. Wallet errors render a generic message rather than arbitrary provider payloads. Buttons serialize requests; identity changes require explicit reconnect. No browser game or financial transaction functionality is claimed. A local headless Chromium smoke with an injected mock provider passed missing-wallet, Sepolia-connect, account-change clearing and sanitized-rejection cases; this is not six real wallets or relayer evidence. The broad Gemini terminal SDK investigation timed out after 240 seconds without substantive findings; a narrower local-declaration review was launched.

`app/src/lib/zama/config.ts` rejects missing/zero/malformed/identical contract addresses and non-HTTPS or credential-bearing RPC URLs. The presence preflight requires Sepolia and nonempty valid bytecode at both addresses; RPC failures reject. Three additional mock tests cover these checks (eight frontend unit tests total). Presence is **not** contract identity, source verification, token-binding validation or permission to accept deposits. RPC query/path credentials are not detectable generically; use only a public browser-safe endpoint. Configuration/presence helpers are not yet connected to the UI; no deposits are enabled.

`app/src/lib/zama/view.ts` decodes exactly 18 authorized uint8 values (own x/y/hp followed by five visibility/x/y triples). It checks map/HP/visibility bounds, radius-2 visibility and dead-viewer masking. Hidden renderer entries contain only seat and `visible:false`, never coordinates or enemy HP. Four additional tests cover all viewer-seat orderings, radius boundaries and malformed/masking rejection. **13 frontend tests now pass.** This decoder is not yet wired to contract reads or the voxel renderer, so it does not establish browser privacy end to end. The experimental SDK adapter and its limitations are documented in `browser-sdk-evidence.md`.

`app/src/lib/zama/view-reader.ts` connects a caller-bound ethers arena to the decoder: pin initial state/view reads to one block with the viewer's `from`, require confirmed membership and Planning, flatten the five opponent triples explicitly, then reject phase/round drift after decryption. Wallet-session guards reject identity drift. Three additional mocked-reader tests cover flattening, identity/phase/round drift, failed authorization and provider/relayer failure. **16 frontend tests pass.** `app/tsconfig.json` now includes the actual `test/` directory, so the production typecheck checks these tests too (previously only runtime execution covered them). No real contract/relayer/browser end-to-end evidence is implied by these mocks. A planning snapshot may become stale immediately after the final read; integration must refresh on phase/round events and clear old state.

Remaining: browser SDK initialization, trusted deployment/source/token-binding validation and UI wiring, wallet UI, contract transaction lifecycle, authorized view decryption, voxel integration, six-browser end-to-end tests, and every live deployment/publication gate in `implementation-plan.md`. Phase 4 remains unchecked.
