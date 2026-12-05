# Reference Teardown & Visual Gap Analysis (Phase 0)

## 1. Observed Measurements from `/reference` (`1918×1000` capture)

- **Background:** Flat sea-teal `#6DCABB` filling 100% of the viewport. No header bar, no navigation links, no side text column.
- **Planet:** Centred horizontally and vertically; occupies **~45% of viewport width** and **~72–75% of viewport height**. Features an irregular organic silhouette, central lake (`#4F8F8B`), rocky cliffs with sparse diagonal hatch lines, green tree clusters (`#366347`, `#62A886`), small buildings, and a brick-red structure (`#C0483B`) on the left edge.
- **3D Title (`MES / SEN / GER` → `ROOM / FIT`):** Standing directly on the planet in front. Chunky 3D block letters with cream front faces (`#EBF2E2`), sage side faces (`#A0A898`), maze-like cut-in grooves, and dark ink outlines (`#1F2420`). Slight per-letter tilt.
- **CTA Button (`BEGIN`):** Single chunky yellow slab (`#EDD35D`) below the planet (~8vh from bottom), ~11% viewport width, darker ochre top edge (`#C99A3A`), 2 px ink outline, blocky uppercase lettering, tilted ~`-1°`.
- **Line Quality & Texture:** Uneven dark ink outlines (~2–2.5 px screen-space) with subtle organic boil; pale mint/white specks (`#B1DFCB` / `#FFFFFF`) drifting across the teal field.
- **BEGIN Transition (`abeto-begin-transition-0.2s-steps.png`):**
  1. `0–150 ms`: Button presses down, top edge collapses, label squashes.
  2. `100–900 ms`: Camera dollies and rolls ~12°; planet drifts left and shrinks (~85%); 3D letters slide right and scale up (~140%).
  3. `500–1200 ms`: Scene lightens toward `#B1DFCB` as a white diagonal wipe (~`-12°` edge) rises from bottom-right.
  4. `1200–1500 ms`: Full white hold.
  5. `1300–1700 ms`: Tiny hand-drawn line icon + `LOADING` fades in centred on white.

## 2. Biggest Visual Gaps in Current v1 Build

1. **Two-column SaaS hero** with headline/copy on left and diorama on right instead of a single centred floating planet.
2. **HTML `<h1>` title** instead of in-world 3D extruded block glyphs (`ROOM / FIT`).
3. **Top navigation bar** visible on `/` instead of a pure full-viewport canvas with minimal floating controls.
4. **Smooth Three.js primitives** without noise-modulated screen-space outlines, 10 fps line boil, or cliff hatching.
5. **Cream paper `#FAF7F2` landing background** instead of fixed flat sea-teal `#6DCABB`.
6. **Standard rounded button** instead of the tilted `-1°` yellow `Slab` with ochre top edge and 80 ms press-down.
7. **Missing drifting specks and 24 fps grain** overlays.
8. **Simple opacity fade transition** instead of camera roll + diagonal `-12°` white wipe + `HouseLoader`.
9. **About page** lacks `7–12 vw` `Bricolage Grotesque` line-mask reveals, teal-dominant chapters, horizontal rendered image strip, and overlay menu.
10. **Studio** uses soft glass/cream cards everywhere instead of `--rf-paper` (`#F3F7EC`), 2 px ink outlines, and `Slab` CTAs.
