# Ephirum deployment tooling — not deployed

No Ephirum Sepolia deployment was performed to test this tooling. Funded dedicated signer access and explicit approval remain required.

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

Three local-mock tests pass: authorization preconditions, actual local deployment of the production pair with journal transitions/runtime hashes/token binding, and refusal to broadcast if the initial journal callback fails. This does not test real Sepolia fees, infrastructure, source verification or live FHE acceptance. No `deployments/sepolia.json` is fabricated or committed.

Remaining: owner-approved funded deployment, manifest review, source verification, protocol/FHE compatibility, real six-wallet lifecycle/privacy/refunds/payout, frontend configuration/hosting and submission artifacts. Tooling existence is not completion of any live deployment gate.
