# Design note: instancing and a texture atlas for the books

Status: proposal only, no code. Phase 2 decision 2 defers this; the note exists so the decision can be made with numbers.

## What costs what today (measured, November 2026, headless Edge, 1280x800, default settings)

| Books | Draw calls | Triangles | Geometries | Geometry bytes | Textures |
| --- | --- | --- | --- | --- | --- |
| 50 | 215 | 24 321 | 60 | 1.53 MB | 64 |
| 200 | 479 to 503 | 35 328 to 37 128 | 220 | 5.56 MB | 124 to 130 |
| 500 | 479 to 503 | 35 328 to 37 128 | 544 | 14.17 MB | 124 to 130 |

- Draw calls and triangles stop growing past about 200 books: only the books in the frustum are drawn, because every book is its own `Mesh` and three culls each one. At 500 books 500 of 544 geometries exist but about 120 books are on screen.
- Geometry memory is 97 % books (14.4 MB of 14.8 MB at 500). The bookcases are 39 merged geometries (138 kB) and decor shares three loaded models (318 kB).
- A book is one mesh with four material groups (cover, back board, spine, pages), so about four draw calls per visible book. That is the 503.
- Spine textures exist only near the camera (`spineReach`) and are released when far; this is why textures stay near 130.

## What instancing would save

Draw calls would fall from about four per visible book to about four per bookcase (one per material slot) if every book in a case were one instance. The measured frame cost today is already small in headless Edge (about 2 to 8 ms per steady frame with GPU finish), so the gain is for weak GPUs and phones, which are not yet measured. **Decide only after the real-device pass.**

## Why it does not drop in

1. **Unique geometry.** Every book has its own continuous `w`, `h`, `d` (owner decision 1: no quantising). `InstancedMesh` shares one geometry and scales it per instance; scaling a `RoundedBoxGeometry` distorts the corner radius and the packed UVs. Two ways out:
   - `BatchedMesh` (in three since r159): different geometries in one draw per material, each with its own matrix. Memory is the same as today (the geometries are still all stored) but draws collapse. This fits the data model without touching book sizes.
   - A unit box with the radius baked into a vertex shader. Needs a custom shader and breaks the standard material's shadows and lights; not recommended.
2. **Per-book textures.** Each spine is its own canvas texture (about 120 to 220 by 620 to 880 px). A shared material needs one texture. An atlas per bookcase (12 to 40 books) would be about 4096 x 2048, built with the same spine canvases and a per-instance UV offset and scale. `BatchedMesh` has no per-instance UV transform in r187 that was verified here; it would need `onBeforeCompile` or a data texture lookup. Verify the API before committing to it.
3. **Per-book material state.** `e.base`, `e.tint`, glow, emissive on the cover and the cross-fade plane are per material today. Instanced rendering needs `instanceColor` plus a custom attribute for glow, or the book being animated is lifted out into its own mesh.
4. **Pose animation.** Hover, selection and the pulled-out book change one matrix per frame. Instances make that one `setMatrixAt` plus an upload of the instance matrix buffer (64 bytes per book, about 2.5 kB per case). Cheap, but the code in `bookMotion` and `picking` assumes a `Group` per book and must be reworked.
5. **Picking and shadows.** `Raycaster` supports `InstancedMesh` and `BatchedMesh` (instance id), so picking can work. Shadow casting works with both.
6. **Eviction and uploads.** An atlas turns "evict one spine" into "repaint part of a shared texture". The per-frame upload budget (`uploadBudget.ts`) already limits the cost, but a partial `texSubImage2D` is not exposed by three's `CanvasTexture`; a re-upload of the whole atlas is 32 MB at 4096 x 2048 RGBA. Smaller atlases (2048 x 2048, 15 to 18 spines) keep that near 16 MB.

## Risks

- Large rewrite of `wallBuild`, `bookMotion`, `bookTextures` and `picking`; the tests in `tests/` mostly cover pure logic, so the visual result needs the side-by-side checks in AGENTS.md at every step.
- A bad atlas pack shows as the wrong spine on a book, which is worse than a slow frame.
- Texture memory could rise: a mostly empty atlas wastes the pixels spines do not use today.
- Frame time could get worse on GPUs where draw calls were never the limit.

## Suggested order if it goes ahead

1. Measure a real phone and an older laptop at `?books=500` with `node scripts/perf.mjs` plus the frame-rate observation. If frame time is fine, stop here.
2. Prototype `BatchedMesh` per bookcase with flat colours only (no textures), behind a constant; compare draw calls, frame time and the look.
3. Add the atlas for spines only, keep the cover face on a separate mesh for the selected book.
4. Remove the old path only after a release with the switch off by default.
