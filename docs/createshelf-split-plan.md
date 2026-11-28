# Plan: splitting `createShelf` (not done)

Status: plan only. `createShelf` in `src/scene/shelf.ts` is about 420 lines. It was judged too risky to split without a net: it needs a WebGL context, and the only guard today is the draw, texture and idle counts from `scripts/perf.mjs`, which say nothing about camera, hover, selection or search behaviour.

## What is already out

`loop.ts` (frame loop, `createRedraw`: wake flag and clock), `quality.ts` (governor), `shadow.ts` (frustum, tier, map size), `uploadBudget.ts`, `nav.ts`, `bookTextures.ts`, `wallBuild.ts`, `wood.ts`, `camera.ts`, `picking.ts`, `bookMotion.ts`. What is left in `createShelf` is wiring plus about 15 closure variables.

## Shared mutable state (the reason it is hard)

`wall`, `pitch`, `Hs`, `Wtot`, `caseView`, `bucket`, `shadowCase`, `viewKey`, `sectionsKey`, `filterKey`, `prevSel`, `visible`, `shadowDirty`, and the `rig`. Today every function closes over them. A split must replace them with one explicit object, for example `ShelfState`, passed to each module, with a single owner per field.

## Proposed modules, in order, one commit each

1. **`scene/lighting.ts`**: renderer-independent lights (`hemi`, `key`, `fill`, environment) and `applySettings` for wood and light presets. State: none shared except `key`. Test: build with a fake scene, apply each preset id, assert light colours and intensities from `LIGHTS`. Risk: low.
2. **`scene/viewport.ts`**: `onResize`, width bucket, `placeCamera`, `framing`, `emitView`. State: `bucket`, `viewKey`, `sectionsKey`, `caseView`, `pitch`, `Wtot`, `Hs`, `rig`. Test: pure functions over a fake rig and wall (`framing`, which view event is emitted when the target case or sections change). Risk: medium (resize and first build order).
3. **`scene/shadowAim.ts`**: the re-aim block of `tick` (nearest case changes, fit frustum, mark dirty). State: `shadowCase`, `shadowBox`, `shadowDirty`. Test: fake light and camera, assert the box and `needsUpdate` after a case change and after a resize. Risk: low.
4. **`scene/devHooks.ts`**: the `window.__verso` object. Takes read-only getters. No tests (dev only); the perf script exercises it.
5. **`scene/frame.ts`**: `tick` itself (pointer easing, rig step, selection target, filter key, entry stepping, sleep decision). Takes the state object and the modules above. Test: a fake renderer with `render()` counting calls, fake entries and a fake rig; assert the loop sleeps when nothing moves, draws once for a forced frame, and wakes the texture release on sleep. Risk: highest; do last.
6. What remains in `shelf.ts` is construction and the public `Shelf` object.

## How each step is checked

Before the first step, add a headless regression net that does not need a GPU test: `scripts/perf.mjs --check` (counts and idle) **plus** a recorded interaction script run through the same DevTools connection: select a book by key, search, pan, resize to 375 and 2560, and compare `window.__verso.shadowInfo()` and the selected book's pose with values recorded from the unsplit build. Each step must keep: 503 draw calls and 130 textures at 500 books, idle rAF 0, and the recorded values equal. A step that changes one of them is reverted.

## Why not now

The net in the last paragraph does not exist yet, and building it is its own task. Without it a split would only be checked by eye, which the repository rules do not accept for the loop.
