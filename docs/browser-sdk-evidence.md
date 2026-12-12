# Experimental browser SDK adapter

## Choice and review

Trial `@zama-fhe/sdk` **3.9.2** and ethers **6.17.0** in `app/` only. Contract dependencies remain unchanged. The old transitive relayer SDK is not a browser API template.

A focused Gemini/Antigravity terminal review read the published package declarations locally. Primary review independently checked:

- `@zama-fhe/sdk/ethers`: `createConfig({chains, ethereum, relayers, ...})`.
- `@zama-fhe/sdk/web`: `web()`; encryption worker offload defaults to auto, with fallback to main thread.
- `sdk.encrypt({values:[{type:'euint8',value:bigint}],contractAddress,userAddress})` returns `encryptedValues` and `inputProof`.
- `sdk.decryption.decryptValues([{encryptedValue,contractAddress}])` uses wallet authorization; `decryptPublicValues(uniqueHandles)` returns values, ABI encoding and proof.
- SDK construction is lazy, not proof that WASM/key fetch or a relayer call works. Browser default storage is IndexedDB; this adapter explicitly overrides both credential stores with fresh `MemoryStorage`, disables telemetry and uses a one-day maximum credential lifetime. Runtime validation rejects fractional permit days; a local test caught this and the setting was corrected.

`app/src/lib/zama/fhe-client.ts` is an experimental, **not UI-connected** adapter. Its private methods use the wallet generation guard. Integration must dispose the client on account/chain/disconnect and recreate it after reconnect; this is not implemented in the landing page yet. Only authorized snapshot handles may be supplied. Public proof results must still be verified against authoritative contract references; SDK output alone cannot finalize a result.

## Actual checks

- `node --experimental-transform-types --test app/test/*.test.ts`: **9 passing local tests**. The adapter test constructs/disposes the actual SDK using a fake provider, rejects bad action/handle inputs and disconnected operations; it performs no encryption/decryption or relayer calls.
- `npm --prefix app run build`: TypeScript checks and landing build pass. The adapter is not imported by that landing entry.
- A separate temporary Vite library build with `fhe-client.ts` as entry succeeds, bundling SDK/WASM modules into `/tmp/ephirum-fhe-browser-build`. This verifies bundling only, not worker/WASM execution. Do not commit these generated outputs.
- `npm --prefix app audit --omit=dev`: **0 vulnerabilities** at this check. Initial installation reported a high `ws` advisory transitively through ethers; the app override pins patched `ws` **8.23.0**. Contract-workspace audit limitations remain separately documented.

## Unverified / remaining

SDK 3.9.2 depends on `@fhevm/sdk` 0.13.9. No real Sepolia input proof, user-decrypt authorization, KMS proof, worker execution, CSP/cross-origin isolation requirements, latency, or compatibility with the deployed protocol and pinned Solidity 0.11.1 has been demonstrated. Do not enable financial/game actions on this evidence. Complete live compatibility checks and deploy/source/token binding before browser integration gates can pass.
