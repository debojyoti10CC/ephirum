# Gemini escrow review disposition

Antigravity CLI invocation: `agy --dangerously-skip-permissions --model gemini-4-neon-medium --print-timeout 90s -p ...`. The prompt supplied the current contract and requested a bounded read-only security review without tool execution. It returned five findings. This is automated review, not an independent audit or a positive security verdict.

An earlier tool-enabled review timed out at 180 seconds without substantive findings. Its timeout is not counted as review coverage.

| Reviewer finding | Assessment and action |
|---|---|
| An unfunded wallet can occupy a lobby seat until expiry | Valid availability limitation under the specified reserved-seat policy. No automatic eviction added: replacing a seat risks orphaning actual receipts and requires a policy change. Failed seats stay recoverable. Disclose a possible 15-minute lock and allow users to create a fresh lobby. Revisit invite/early-cancellation design before public launch. |
| Joins near expiry may not finish asynchronous proof confirmation | Valid liveness limitation; cancellation/refund is the safe outcome. Retained the specification's strict common deadline rather than silently adding a grace period or letting start occur after expiry. UI must warn against near-expiry entry. No funds may be forfeited because a proof is late. |
| Refund marks complete without checking encrypted returned transfer amount | Correct for arbitrary fee/rebasing or malicious tokens; the release design trusts one immutable standard test token and preserves actual receipts. Deployment must use the reviewed `EphirumTestToken`, not a caller-selected token. Existing concurrent-arena/refund tests cover standard-token conservation. Malicious-token behavior is not certified; deployment gate remains open. |
| Getter omits confirmed flag; funding failure is public | Added fixed six-element `confirmed` metadata so clients can distinguish pending/failed/funded seats. Funding success/failure is deliberately public in implementation confidentiality boundaries; no claim that it hides entry affordability. |
| Missing proof/underfunded/unconfirmed/refund/boundary tests | These cases are covered by `escrow-security.test.ts`, added while review ran. Full suite must be rerun on merged changes. Additional operator integration tests are delegated to an isolated Antigravity implementation worktree. |

Remaining blockers include six-player rule design, game start and resolution, payout/replay/recovery, browser integration, dependency findings, live-network proof/ACL testing and publication evidence. No review finding authorizes bypassing those gates.
