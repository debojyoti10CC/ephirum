# Ephirum frontend spine — partial local evidence

`app/src/lib/zama/wallet-session.ts` supplies an EIP-1193 identity guard without new dependencies. Account, chain and disconnect events synchronously clear caller-owned private state and invalidate pending read/decrypt results. Chain switching clears state before requesting Sepolia. Rejection propagates; disposed sessions detach listeners. No keys, signatures or plaintext are persisted by this module.

Callers must publish plaintext only **after** awaiting `runPrivate`; callbacks must not publish state or send transactions. Generation checks cannot undo callback side effects or already submitted transactions. All private state must be erased in the supplied clearing callback. This is not protection against a dishonest wallet/provider or malicious browser extensions.

Reproduce on pinned Node 22:

```sh
node --experimental-transform-types --test app/test/wallet-session.test.ts
npm --prefix app run build
```

Five isolated provider-mock tests pass: disconnected/wrong-chain/rejection handling, each of the three identity events during a pending private read, and disposal. These tests do not exercise a real wallet or Zama relayer. The module is not yet wired into the landing page; no browser game functionality is claimed. SDK compatibility investigation is delegated to Gemini through the terminal; its findings are not yet accepted as evidence.

Remaining: browser SDK initialization, deployed-bytecode/configuration validation, wallet UI, contract transaction lifecycle, authorized view decryption, voxel integration, six-browser end-to-end tests, and every live deployment/publication gate in `implementation-plan.md`. Phase 4 remains unchecked.
