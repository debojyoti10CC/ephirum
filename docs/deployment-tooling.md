# Ephirum Sepolia deployment and tooling

The owner authorized deployment and funded the dedicated signer. Both production contracts were deployed on chain 11155111 and received exact creation/runtime source matches from Sourcify. Live gameplay remains unverified.

- Token: `0xBf34AeADF055C84B823Fefd977f4Adb64a3fC64b`, block 12327173.
- Arena: `0x62Ca20Db01ddC82Cb810d2060E5d07d30814c0d9`, block 12327174.
- Source commit: `a78c6b5d01c0665513020bee7c3f060d9f98865e`.
- Receipts, runtime hashes and source URLs: `zama/deployments/sepolia.json`.
- Exact-match verification job responses: `zama/deployments/verification-EphirumTestToken.json` and `verification-EphirumArena.json`.

The deployment command verified successful receipts, runtime code presence and immutable token binding. A subsequent public RPC batch independently returned successful receipts at both recorded addresses. Some follow-up RPC requests timed out; no unrecorded retry or second deployment was sent. Sourcify initially rejected the solc-js platform suffix; resubmission with `0.8.28+commit.7893614a` succeeded. Source matching is not a security audit or live FHE acceptance.

`zama/scripts/deploy.ts` / `npm run deploy:sepolia` require exported `SEPOLIA_RPC_URL` (HTTPS), `DEPLOYER_PRIVATE_KEY`, and **explicit** `EPHIRUM_DEPLOY_CONFIRM=deploy-ephirum-sepolia`. `.env` files are not automatically loaded. Never put a populated key in source, browser configuration or command-line arguments/history. Do not run this command until the owner approves spending test ETH.

Before deployment the script rejects an existing `zama/deployments/sepolia.json`, dirty/untracked contract sources or relevant pinned configuration, a non-Sepolia RPC, and an unfunded signer. It deploys only `EphirumTestToken` and `EphirumArena`, never test harnesses, mints no tokens, grants no operator approvals and makes no game deposits.

A journal is exclusively created **before broadcast**. Each contract records predicted address/nonce before sending, hash after submission, and block/runtime-code hash after a successful one-confirmation receipt. Token binding is checked after both deployments. Journal updates use temporary-file rename; this is not a power-loss-proof database. The final document still marks source verification pending and live lifecycle unverified. One receipt is not Ethereum finality.

Any partial/uncertain failure leaves the journal for manual investigation. Do not delete it and rerun blindly: a crash between broadcast and hash recording may require nonce/address-based chain investigation. The signer must be dedicated and unused concurrently; the script does not coordinate independent processes or wallet activity. Errors are sanitized to avoid printing RPC credentials or signed payloads. A journal left at `awaiting-broadcast` is not proof that nothing was sent.

## Local verification

```sh
cd zama
npx hardhat test test/deployment.test.ts
npm run typecheck
```

Three local-mock tests pass: authorization preconditions, actual local deployment of the production pair with journal transitions/runtime hashes/token binding, and refusal to broadcast if the initial journal callback fails. This does not test real Sepolia fees, infrastructure, source verification or live FHE acceptance. The committed deployment journal now contains real Sepolia transaction evidence, not mock addresses.

Remaining: independent deployment trust review, protocol/FHE compatibility, real six-wallet lifecycle/privacy/refunds/payout, frontend configuration/hosting and submission artifacts. Etherscan verification has not been established; the verified-source evidence is Sourcify. Tooling existence is not completion of any live deployment gate.
