# Automated engine review disposition

Ephirum is built on Zama. This is a bounded automated review record, **not an independent security audit or deployment approval**.

A broad Gemini High review timed out after 180 seconds without substantive findings. A focused read-only Gemini Medium invocation through Antigravity completed with no concrete critical/high/medium findings in the supplied resolution and settlement functions. It explicitly excluded unseen dependencies and initialization/refund paths.

The review checked staged state transitions, frozen pre-damage HP, exact stored-handle proof verification, contract-only state ACL and one-shot prize claims. Its limitations were addressed as follows:

| Reviewer condition | Concrete evidence |
|---|---|
| `hit` must return at most 1; incoming must not wrap | `EncryptedCombat.hit` selects encrypted 0/1; at most five opponents. Range/dead/action tests and integrated multi-target kill test pass. |
| Saturation and outcome code range must hold | Helper tests cover zero HP/no resurrection, round 7/8, every winner code 1–6, ongoing 0 and draw 7. Full ten-round all-wait match draws at round 10. |
| Planning must get a fresh future deadline | Only sixth `prepareView` opens 90 seconds; partial preparation cannot open planning. Ten verified rounds refresh snapshots/deadlines. |
| Draw/cancel refunds must not drain a finished winner pot | Refund accepts only Draw/Cancelled; winner claim accepts only Finished. Tests verify loser rejection, exact pot, independent draw refunds, double-claim rejection and cross-arena receipt conservation. |
| Persistent raw state/receipts and six-seat arrays | FHE.allowThis at creation/import/update, fixed PLAYER_COUNT=6; complete match operation succeeds across transactions. Test-only world/action getters verify player/outsider decryption denial after snapshot grants; public world decryption also fails. |

Global cancellation of an unresolved losing outcome after 24 hours is intentional and tested; it is a fairness limitation during outages, not a production economic-security guarantee. Tokens must be the reviewed immutable standard test token, not a fee/rebasing/malicious substitute. Live protocol behavior, malicious dependency execution, replay reveal/checker, wallet/renderer integration and Sepolia settlement remain outside this review.
