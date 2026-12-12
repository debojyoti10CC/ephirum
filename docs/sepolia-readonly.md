# Zama Sepolia read-only infrastructure check

Ephirum is built on Zama. This check concerns Zama protocol infrastructure, **not deployed Ephirum contracts or a completed Sepolia match**.

## Observed evidence

[Machine-readable report](sepolia-readonly.json), recorded 2026-12-12 20:37:51 UTC, using `https://ethereum-sepolia-rpc.publicnode.com`:

- `eth_chainId` returned `0xaa36a7` (11155111, Ethereum Sepolia).
- At block **12324572**, `eth_getCode` returned nonempty bytecode at the ACL, coprocessor and KMS verifier addresses selected by the official installed `@fhevm/solidity@0.11.1` Sepolia configuration.
- Each returned 170 bytes, consistent with indirection/proxy code. Implementation identity, upgrade state and compatibility are **not established** by nonempty proxy bytecode.
- The installed `@zama-fhe/relayer-sdk@0.4.1` Sepolia settings agree on ACL/KMS addresses and chain ID. That package is deprecated; selecting a browser SDK and validating current live protocol compatibility remain open.
- No signing key, transaction submission, encryption payload or gameplay plaintext was involved.

## Reproduction

Read the Sepolia addresses in `zama/node_modules/@fhevm/solidity/config/ZamaConfig.sol` after `npm ci`. For each address, query the exact report block:

```sh
curl --fail -sS --max-time 20 https://ethereum-sepolia-rpc.publicnode.com \
  -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}'

# Replace ADDRESS with an address from the report; BLOCK_HEX with the report block in hex.
curl --fail -sS --max-time 20 https://ethereum-sepolia-rpc.publicnode.com \
  -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":2,"method":"eth_getCode","params":["ADDRESS","BLOCK_HEX"]}'
```

A Node `fetch` probe failed in this environment; the curl-based JSON-RPC path succeeded. No application RPC fallback was implemented or inferred from that observation.

## Still required

Independent provider/source verification, proxy implementation/configuration checks, live encrypted input and user/public decryption, gas/FHE limits, funded dedicated test signers, deployment and source verification, six-wallet rounds and settlement evidence. No network readiness or deployment gate is cleared by this read-only probe alone.
