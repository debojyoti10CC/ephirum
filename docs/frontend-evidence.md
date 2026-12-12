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

Remaining: browser SDK initialization, trusted deployment/source/token-binding validation and UI wiring, wallet UI, contract transaction lifecycle, authorized view decryption, voxel integration, six-browser end-to-end tests, and every live deployment/publication gate in `implementation-plan.md`. Phase 4 remains unchecked.
