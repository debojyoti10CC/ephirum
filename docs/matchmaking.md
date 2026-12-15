# Six-player Play and Play with Friends

The title has two primary modes, both with six seats:

- **Play** queues real players on the selected map for up to 30 seconds, starts immediately if six join, and fills remaining seats with vision-isolated bots.
- **Play with Friends** creates or joins a private invite-code room. The host can start with **Fill empty seats with bots** enabled. With it disabled, all six seats must have real players. Private rooms never join the public queue.

Each real player connects an Ethereum wallet on Sepolia, authenticates with a single-use wallet signature, and pays **10 Ephirum test tokens**. Existing unsettled entries are reused; reconnecting does not charge a second entry. Bots have no wallet and pay no entry. The faucet remains available for test onboarding. Test tokens have no monetary value.

| Finish | Gross payout | Net after entry |
| --- | ---: | ---: |
| 1 | 30 | +20 |
| 2 | 18 | +8 |
| 3 | 9 | -1 |
| 4 | 3 | -7 |
| 5 | 0 | -10 |
| 6 | 0 | -10 |

Last survivor ranks first. Earlier eliminations rank lower regardless of kills. Eliminations caused by the same authoritative action/border resolution share consecutive places and split their combined rewards equally, rounded down to token base units (6 decimals). For example, tied second/third receive 13.5 each. Six simultaneous final deaths share first through sixth and receive 10 each; there is no slot-index winner.

A sponsor treasury funds payouts. The escrow reserves the full 30-token maximum before accepting each ticket and accounts for actual, proof-confirmed confidential token receipts. It refuses entries when reserve is insufficient. Human entry receipts become available treasury funds only when their match settles. Bot positions do not receive transfers. This is a bounded test-token reward treasury, not a claim that bot entry fees exist or that skill-based play is economically self-funding.

## Trust and architecture

`EphirumMatchEscrow` is separate from the existing six-wallet `EphirumArena`. The latter's deployment and trust anchor are preserved.

The persistent match service runs the simulation, chooses a cryptographically random seed, assigns shuffled seats, advances the border, runs fixed normal-difficulty bots, and accepts only authenticated players' own actions. Bots read only their own vision. The browser receives its own view; dead players may access the delayed spectator broadcast. The full world is released only after the game ends. Movement pacing and combat cooldowns are enforced on the server engine.

**Gameplay and rankings trust the configured match authority. They are not FHE-executed or cryptographically proven gameplay.** Zama FHE/ERC7984 protects the test-token balances and transfers. Proofs of actual receipt are checked by the escrow before entry is marked funded. The authority automatically submits settlement for every human, including zero-payout results, so losing players do not have to volunteer a claim.

The frontend requires a build-configured escrow address, runtime code hash and authority, along with the existing reviewed test-token identity. It checks those identities and Sepolia before wallet writes. The API's configuration response alone is not a trust anchor. Source review and live lifecycle verification remain deployment steps.

The match service keeps consumed entry IDs and settlement results in an atomic, fsynced JSON store with an exclusive process lock. Run one service instance per database/escrow authority. After a hard crash, remove a stale `.lock` only after verifying that the previous process has stopped; it is not a stateless Vercel function. Wallet sessions and signatures stay in memory, not browser local storage.

## Leaving, reconnecting and failures

- Leaving a waiting room requests an on-chain cancellation/refund through the authority. A Friends host who leaves transfers host status to a remaining friend.
- Closing the browser during play does not cancel, pause, reroll or refund the game. Reconnect with the same wallet to retrieve the server-assigned seat.
- Funding failures refund the actual receipt, once. A full or invalid room does not consume a ticket in the service; that funded ticket remains available for another room or eventual expiry recovery.
- Entries expire 15 minutes after request. Any unsettled receipt can then be returned to its original wallet through `refundExpired`, once.
- The service requires nine minutes remaining when a ticket joins and eight minutes before starting a room, allowing a full five-minute match plus chain confirmation/settlement headroom. Waiting rooms are automatically cancelled/refunded before this buffer is lost. All human tickets are checked before starting any of them on-chain. A match that exceeds five minutes without natural completion enters recovery; the service does not invent placement.
- Consumed IDs cannot be reused after service restart. Queued entries are cancelled where possible. Started games whose runtime was lost enter expiry-refund recovery. Completed results are stored before settlement and pending settlement is retried after restart. Retry confirmation checks on-chain rank/amount metadata, so a refunded ticket is never reported as a match payout.

## Configuration and operation

The checked-in [match escrow journal](../zama/deployments/match-escrow-sepolia.json) records a deployed, source-matched escrow and historical treasury top-ups. The Appwrite API and worker are deployed and smoke-tested; the live frontend exposes wallet connection in both lobbies. The full wallet-to-payout lifecycle remains unverified. Those journal entries are not a fresh network check. An unconfigured build still shows the rules and disables paid entry.

1. Review the existing deployment journal before deploying anything. For a new deployment, review/commit contract sources and the lockfile, then deploy the separate escrow using `zama/scripts/deploy-match.ts`. The script requires the existing deployment environment (`SEPOLIA_RPC_URL`, `DEPLOYER_PRIVATE_KEY`, `EPHIRUM_DEPLOY_CONFIRM=deploy-ephirum-sepolia`) and `EPHIRUM_MATCH_AUTHORITY_ADDRESS`. Token identity comes from `EPHIRUM_MATCH_TOKEN_ADDRESS` or the existing deployment journal. The new journal is `zama/deployments/match-escrow-sepolia.json`; existing deployments are not overwritten.
2. Verify the deployed source/runtime and immutable authority/token. Fund the authority wallet with Sepolia gas. Sponsor treasury top-ups use ERC7984 operator authorization, `requestTopUp`, public decryption of `getTopUpHandle`, and `confirmTopUp` with the proof; 100 test tokens are recognized only after a valid success proof. Failed top-ups have a separate actual-receipt refund path.
3. Copy `app/server/.env.example` to `app/server/.env` and configure the private RPC and dedicated authority key, escrow/token addresses, a persistent writable database path, and exact allowed frontend origin. Keep the key/RPC credentials server-side. Start with `npm --prefix app run match:server`. The server binds to loopback by default; put it behind a TLS reverse proxy or explicitly configure `MATCH_HOST` for a container.
4. Configure the public fields in `app/.env.example`: `VITE_MATCH_API_URL` (HTTPS origin), `VITE_MATCH_ESCROW_ADDRESS`, `VITE_MATCH_ESCROW_CODE_HASH`, `VITE_MATCH_AUTHORITY_ADDRESS`, and the existing `VITE_TOKEN_ADDRESS`. Never put keys or private RPC credentials in `VITE_*`. Rebuild the frontend. A same-origin reverse proxy may use a blank API origin.
5. Verify an actual wallet lifecycle on Sepolia: faucet, bounded operator grant, successful and failed entry proofs, public and friend matchmaking, optional bot fill, disconnect/reconnect, all ranks/ties, settlement receipts, cancellation and expiry recovery. Local mocked tests do not establish this live acceptance.

### Wallet connection checks

The primary lobby connects, requests a Sepolia switch (or adds Sepolia if missing), verifies the configured contracts, and asks for a domain-bound, expiring Sign-In with Ethereum login message. Wallet approval is always required. A connected wallet with unfinished authentication shows **Finish wallet sign-in**, not **Connect wallet**; account/network changes invalidate the session. Login does not approve spending or transfer tokens. Wallet security/reputation warnings are controlled by the wallet and must not be bypassed.

Run the opt-in live browser smoke from `app/`:

```sh
EPHIRUM_WALLET_TEST_URL=https://ephirum.vercel.app node --test test/browser/match-wallet-live.mjs
```

It uses an ephemeral unfunded wallet and an injected test provider, with real Sepolia read calls and hosted authentication. It tests switch, connection events, cancellation/retry, connected controls, and account invalidation without submitting transactions. It does not exercise native extension dialogs, site reputation warnings, or paid entry/payout.

The original local practice engine remains available through **How to Play → Try controls offline** for learning the controls, with six players and explicit offline labeling. It does not pay tokens.

## Local checks

```sh
npm --prefix app test
npm --prefix app run build
npm --prefix app run test:browser
npm --prefix zama test
npm --prefix zama run typecheck
```

The contract tests use the local FHEVM mock. Match-service tests use an injectable escrow adapter and real HTTP/signature authentication, without live token transfers. Browser lobby fixtures mock the wallet/chain boundary; production-build browser checks also confirm that incomplete deployment configuration disables paid entry.

## Appwrite backend

An alternative to the single-process Node server is implemented in `app/appwrite/`. It uses database transactions, distributed leases/fencing, per-wallet snapshots, a room worker, and persisted settlement recovery. Do not point both backends at the same authority concurrently.

Build both Node 22 function entrypoints locally:

```sh
npm --prefix app ci
npm --prefix app run build:appwrite
```

The generated files are `app/appwrite/dist/api.mjs` and `worker.mjs`. Package the bundles with an installable `package.json` and lockfile that provide the external runtime dependency `ethers`; these are server bundles, not browser assets. Generated bundles are ignored by Git.

Use `app/appwrite/schema.json` as the provisioning specification for the database, private collections/indexes, function IDs, permissions, and environment. It is a project specification, not an automatically executed Appwrite CLI deployment. `appwrite.config.json` identifies the project only. Verify the target project before provisioning.

- Expose only the API function to clients. Wallet authentication is enforced inside the API; clients must have no direct database permissions.
- Keep the worker private. Both functions use document read/write scopes. The API dispatches workers and needs execution-write scope; the worker also schedules recovery executions and therefore needs execution-write scope.
- Supply the runtime API endpoint/project ID, `APPWRITE_DATABASE_ID`, `APPWRITE_WORKER_FUNCTION_ID`, `SEPOLIA_RPC_URL`, `MATCH_ESCROW_ADDRESS`, `MATCH_TOKEN_ADDRESS`, `MATCH_AUTHORITY_PRIVATE_KEY`, `MATCH_ALLOWED_ORIGIN`, and `MATCH_SESSION_SECRET` to both functions. Use a cryptographically random session secret of at least 32 characters. Never expose these credentials through Vite.
- The runtime must inject the scoped ephemeral `x-appwrite-key` header. The adapter rejects executions without it.
- Route the public function's `/api/match/*` paths to the frontend's configured API origin and preserve the exact allowed frontend origin. Verify CORS before connecting a wallet.
- Configure worker timeouts and maintenance/recovery executions according to the schema. The implementation also schedules one-off recovery executions; verify scheduling support and resource limits on the chosen Appwrite plan.

For CLI production deployments, build from the full checkout with `vercel build --prod --cwd app`, then use `vercel deploy --prebuilt --prod --cwd app`: a remote upload scoped to `app/` omits required `shared/` and `zama/lib/` imports. Ensure all public `VITE_*` settings are populated during the build; sensitive Vercel variables pull as empty values. Never supply private keys through Vite.

The local adapter/locking tests use an injectable store and escrow; they do not prove Appwrite provisioning, hosted scheduling, a funded treasury, or real Sepolia settlement. Verify those separately before enabling online entry.
