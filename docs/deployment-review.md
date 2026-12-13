# Deployment trust review — blocked, not approved

The production pair is deployed on Ethereum Sepolia and has exact Sourcify creation/runtime matches (see `zama/deployments/`). Those matches establish correspondence to submitted compiler inputs, not application security or live FHE acceptance.

A separate read-only Codex review was attempted against commit `3b385eb`. Requested scope: deployment/source evidence binding, contract escrow and recovery, operator grants, wallet lifecycle races, pending transaction handling and the pinned frontend trust boundary. The reviewer was required to query Graphify before source inspection, make no edits or transactions, avoid credentials and leave the null trust anchor unchanged.

The reviewer could not begin source inspection because its command sandbox failed:

```text
bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted
approval request failed
```

It returned no verified file:line findings and no readiness decision. This failed attempt is **not** an independent review, an approval, a clean security result or evidence that no blockers exist. No sandbox bypass was used to obtain an apparent approval.

## Remaining gate

Run a bounded independent review in a functioning read-only reviewer environment, address concrete findings, revalidate deployment source/runtime identity and protocol binding, and then decide whether to populate the frontend trust anchor. Keep `reviewedDeployment = null` until this gate is satisfied. Live six-wallet FHE/privacy/escrow validation remains a separate requirement even after review.
