# Zama game decisions (declared before implementation)

| ID | Decision | Source | Consequence |
|---|---|---|---|
| A1 | Separate `zama/` workspace for contracts built on Zama. | implementation default | The app and contract toolchains remain independently testable. |
| A2 | First confidential mode is a six-player 8×8 open arena, 3 HP, simultaneous wait/move/attack. | implementation default | Real-time weapons, walls, bots and spectator feed are out of scope. |
| A9 | Six-player spawn regions use columns x=0–1, 2–3, 4–7 and two y halves 0–3 / 4–7; seat index is row-major. | declared implementation default before start code | Six disjoint regions; unequal region widths are public, bounded protocol FHE RNG only. Own initial state access is implemented first; combat and masked opponent views remain pending. |
| A10 | Initial visibility snapshots are prepared permissionlessly one viewer per transaction, with five opponent slots in ascending seat order excluding self. Start enters PreparingViews; only the sixth successful preparation opens Planning and its 90-second deadline. | declared before visibility integration | Fixed bounded work; no reroll, move, or funding changes during preparation. Individual preparations do not extend the 24-hour long-stop; the completed phase transition does. Masks are radius-2 Manhattan with 255 sentinel and no enemy HP. |
| A3 | Manhattan visibility radius 2, melee radius 1; hidden enemy output is 255. | implementation default | Fixed-shape views expose only authorized snapshots. |
| A4 | Random encrypted spawns in opposite arena halves; round deadlines default missing actions to wait. Starting with resolved round 8 everyone loses 1 HP per round. | implementation default | Bounded game; draws refund both stakes. No client randomness affects outcomes. |
| A5 | Deploy a freely mintable test ERC-7984 token; entry 10 tokens at 6 decimals, no fee. | implementation default | Test-only economy. Join verifies actual encrypted transfer success with a public boolean proof before play. |
| A6 | Public lobby, participants, submission timing, funding success and round outcome; encrypted actions, positions, health, balances. | implementation default | Fixed stakes imply publicly inferable pot size. Winner revelation is intentional. |
| A7 | No automatic real deployment or social publishing without funded signer / account access. | environment boundary | Mock tests are not Sepolia evidence. |
| A8 | Zama frontend uses a development landing while the tactical renderer is built with voxel Character and textures. | implementation default | Onboarding must match implemented controls; no fabricated connection fallback. |
