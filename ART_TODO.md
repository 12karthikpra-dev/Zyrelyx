# Art & 3D Asset Placeholder Log (`ART_TODO.md`)

All 3D geometry on the landing diorama (`DioramaScene.tsx`) is currently built procedurally from Three.js primitives (`BoxGeometry`, `CylinderGeometry`, `IcosahedronGeometry`, `ConeGeometry`) restyled through `src/landing/toon.ts`.

| Asset / Prop | Current Implementation | Future Artist Replacement |
| --- | --- | --- |
| Island / Cliffs / Lake | Perturbed `CylinderGeometry` / `IcosahedronGeometry` with vertex displacement + flat lake disc | Hand-sculpted low-poly island `.glb` |
| Cutaway House & Roof | Procedural walls + pitched roof slabs | Hand-modelled cutaway architectural shell `.glb` |
| Furniture in Cutaway Room | Procedural multi-box assemblies scaled from `FURNITURE_CATALOG` | CC0 Kenney / Quaternius furniture `.glb` pack |
| Trees & Brick Tower | Stacked cones / cylinders / boxes | Hand-modelled foliage & tower props |
| Title Letters (`ROOM / FIT`) | Procedural 5×7 glyph grid extruded boxes with cut-in grooves | Custom sculpted block glyphs if desired |
