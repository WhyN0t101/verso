# Model credits

All models are CC0 (public domain) from [Poly Haven](https://polyhaven.com). Each was packed into one `.glb` with
`@gltf-transform/cli optimize` (meshopt compression, WebP textures at 512 px). The originals are 1k glTF.

| File | Asset | Author |
| --- | --- | --- |
| `armchair.glb` | [Arm Chair 01](https://polyhaven.com/a/ArmChair_01) | Kirill Sannikov |
| `table.glb` | [Side Table 01](https://polyhaven.com/a/side_table_01) | James Ray Cock |
| `lamp.glb` | [Vintage Oil Lamp](https://polyhaven.com/a/vintage_oil_lamp) | Monsta3D |
| `plant.glb` | [Potted Plant 04](https://polyhaven.com/a/potted_plant_04) | James Ray Cock |
| `painting.glb` | [Fancy Picture Frame 01](https://polyhaven.com/a/fancy_picture_frame_01) | Rob Tuytel, Rico Cilliers |
| `picture.glb` | [Standing Picture Frame 01](https://polyhaven.com/a/standing_picture_frame_01) | James Ray Cock |
| `vase.glb` | [Ceramic Vase 02](https://polyhaven.com/a/ceramic_vase_02) | James Ray Cock |

Phase 2 (November 2026): the painting and the armchair textures were 1024 px, about 4x more than they show on screen (the painting is about 280 px wide at 1280 px viewport width). Both were resized to 512 px with `@gltf-transform/cli` 4.5.1 (`resize`, `webp --quality 80`, `meshopt --level medium`), run once from a scratch folder outside the project. Sizes: painting.glb 325.2 KB to 92.1 KB, armchair.glb 415.5 KB to 141.4 KB. GPU texture memory (RGBA8 with mipmaps): painting 33.5 MB to 8.4 MB, armchair 16.8 MB to 4.2 MB.
