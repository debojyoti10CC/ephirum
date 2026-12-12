# Authorized voxel renderer — local evidence only

`app/src/game/arena-view.ts` draws an exact 64-tile 8×8 open board with an orthographic camera and retained voxel `Character` models. It accepts authorized snapshots only; it has no world-state reader, networking, game simulation, input targeting or live spectator API.

Visible opponents are instantiated only while visible. On disappearance, their character is detached, its retained position/target reset, its back-reference removed, and per-instance geometry/material/tag resources disposed. Cached skin materials/textures remain shared as required by `character.ts`. Hidden coordinates are never used. `clear()` removes every character, resets own sight highlighting and redraws an empty board; `dispose()` also releases board/GPU resources, observer and canvas. A dead viewer has no own character or visible opponents. No frame loop, motion interpolation or sound runs; updates are static and resize-driven.

## Delegation and review

Gemini/Antigravity produced the renderer in an isolated worktree but hit its 240-second terminal timeout before reporting verification. The primary agent inspected the full artifact and corrected shared skin-material disposal and snapshot validation (HP cap, duplicate seats, visible range, dead-viewer visibility), then independently built and tested it. The timeout is not a completed security review.

## Reproduction

```sh
cd app
npm ci
npx playwright install chromium
npm test
npm run test:browser
```

Actual results: **30 frontend unit tests and 4 Chromium browser tests pass**, including the production typecheck/build. The renderer browser test builds a temporary library bundle and instantiates a real WebGL renderer in Chromium using software graphics. It checks two characters become one when the opponent is masked, the removed character is detached/reset, clearing leaves no character entries, the board has 64 instances, dead-viewer masking, invalid snapshot clearing, generic accessible canvas label and idempotent canvas disposal. Test-only scene inspection is confined to the test page; no debug globals are added to production.

## Remaining

The renderer is not imported by the default landing or wired to real decrypted contract views. Synthetic authorized snapshots in this test are not blockchain privacy evidence. Real wallets, SDK authorization, phase/event-driven invalidation, context-loss recovery, visible-opponent reappearance resource checks, hardware/mobile sizing/accessibility and the full onboarding/control flow remain unverified or incomplete. No complete game or deployment claim follows.
