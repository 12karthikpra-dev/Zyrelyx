# RoomFit AI (`zyrelyx`) — Master Project Overview

## 1. What This Project Is Really About

**RoomFit AI** (`roomfit-ai`) is a client-side, interactive **interior space planning and furniture layout optimizer** built with React, TypeScript, Tailwind CSS, and Vite.

At its core, the application opens with an interactive **Three.js 3D miniature world landing experience** (`/`), then transitions via a cinematic camera dive into a **5-stage architectural studio** that turns a **2D floor plan** into **scored, style-themed, interactive 2D/3D room layouts** and **exportable deliverables**—all running client-side in the browser with zero backend dependencies.

### The Core Idea
1. **3D Miniature World Entry (`/`)**: Opens on an atmospheric sky backdrop featuring a cel-shaded Three.js low-poly planet populated with miniature houses, trees, roads, walking characters, floating clouds, and birds. Users can drag to orbit and click **ENTER THE WORLD** to dive smoothly into the planning studio (or return anytime via **World view** in the top bar).
2. **Spatial ergonomics meets interior aesthetics**: Most room planners only let you drag boxes around. RoomFit AI pairs **real-time ergonomic scoring** (walkway clearance, natural daylight blockage, and floor-area density) with **20 historical and modern design movements** (from *Renaissance* to *Minimalism* and *Memphis Design*) that dynamically restyle wall architecture, floor finishes, rug patterns, and furniture palettes.
3. **Guided 5-stage architectural studio workflow**: Users progress linearly—or jump freely once unlocked—through **Upload → Review → Layouts → Edit → Export**.
4. **Lightweight custom SVG 3D room engine**: Inside the studio (`/layouts`, `/editor`, `/export`), rooms and multi-part extruded furniture are projected in isometric 3D (and orthographic 2D) using pure SVG geometry, directional face shading, painter's depth sorting, and pointer-capture drag/rotate interaction.

### What Is Live vs. Simulated Today
Understanding what is computed dynamically vs. preset-driven is key to extending the project:

| Capability | Current Implementation | Where |
| --- | --- | --- |
| **3D World Landing (`/`)** | **Live Three.js WebGL**: Cel-shaded miniature planet, orbit/parallax, magnetic CTA, camera dive into `/upload`, plus SVG fallback if WebGL is unavailable. | [`LandingPage.tsx`](src/pages/LandingPage.tsx) |
| **Floor-plan upload & CV detection** | **Simulated**: Reads uploaded image/PDF locally (generates an SVG blueprint placeholder for PDFs) and seeds dimensions/openings/5 detected items from the default preset (`Nordic Living Room`). | [`UploadPage.tsx`](src/pages/UploadPage.tsx), [`ProjectContext.tsx`](src/context/ProjectContext.tsx) (`uploadCustomPlan`) |
| **Layout generation** | **Hybrid**: Uses preset layout templates (`Open flow`, `Cozy corner`/`Zoned nook`, `Daylight first`, `Social hub`) mapped to the user's included/added furniture and scaled to custom room dimensions, then scored live. | [`presets.ts`](src/data/presets.ts), [`ProjectContext.tsx`](src/context/ProjectContext.tsx) (`generateLayouts`) |
| **Spatial scoring & clearances** | **Live client-side math**: Computes rotated bounding boxes, overlap/proximity penalties, entry door clearance, window daylight blockage, and floor-coverage ratio in real time. | [`scoring.ts`](src/utils/scoring.ts) (`computeLayoutMetrics`) |
| **AI suggestions & Re-optimize** | **Live rule-based heuristics**: Generates targeted move/rotation suggestions and auto-snaps items inside wall margins, away from windows, and to 15° angles. | [`scoring.ts`](src/utils/scoring.ts) (`generateAISuggestions`, `reoptimizeItems`) |
| **2D / 3D Isometric Canvas** | **Live custom SVG engine**: Interactive drag-to-move, top-handle drag-to-rotate (15° snap), undo/redo history, and 20 movement-driven architectural finishes. | [`RoomCanvas.tsx`](src/components/RoomCanvas.tsx) |
| **Persistence & Export** | **Live client-side**: Auto-saves state to `localStorage` (`roomfit_ai_project_v1`), exports `1520×1040` PNG via `<canvas>`, prints PDF via `window.print()`, and copies a share URL. | [`ProjectContext.tsx`](src/context/ProjectContext.tsx), [`ExportPage.tsx`](src/pages/ExportPage.tsx) |

---

## 2. Tech Stack & Repository Structure

- **Framework**: React `18.3.1`, React Router DOM `6.28.0`, TypeScript `5.6.3`
- **3D Entry Scene**: Three.js (`three` `^0.187.0`, `@types/three` `^0.187.0`)
- **Build & Tooling**: Vite `5.4.11`, Tailwind CSS `3.4.15` + `@tailwindcss/forms`
- **Fonts & Icons**: `Inter`, `JetBrains Mono`, and `Material Symbols Outlined` (loaded in [`index.html`](index.html))

```text
zyrelyx/
├── index.html                                  # Root HTML, fonts, Material Symbols
├── MASTER.md                                   # Master project architecture & overview
├── package.json                                # roomfit-ai scripts & dependencies (incl. three)
├── tailwind.config.js                          # Design tokens, typography scale, spacing, radii
├── vite.config.ts                              # Vite React config
├── roomfit_ai_3d_world_entry.html              # Source HTML prototype for the 3D world landing page
├── raw/
│   └── stitch_roomfit_ai_interior_optimizer/   # Original Google Stitch design system & 5 HTML prototypes
└── src/
    ├── main.tsx                                # React root mount
    ├── App.tsx                                 # Router (/ -> LandingPage, studio routes), ambient backdrop
    ├── index.css                               # Tailwind layers, Apple glassmorphism, world-sky & landing transitions
    ├── types/
    │   └── roomfit.ts                          # Domain interfaces (RoomDimensions, PlacedFurnitureItem, DesignMovement, etc.)
    ├── context/
    │   └── ProjectContext.tsx                  # Global state, localStorage persistence, undo/redo history, actions
    ├── data/
    │   ├── presets.ts                          # 12-item FURNITURE_CATALOG & 3 SAMPLE_PRESETS with 4 layouts each
    │   └── movements.ts                        # 20 DESIGN_MOVEMENTS with palettes, finishes, and metric biases
    ├── utils/
    │   └── scoring.ts                          # Bounding boxes, Movement/Light/Space scoring, AI suggestions, re-optimize
    ├── components/
    │   ├── TopNav.tsx                          # Frosted sticky header, 5-step indicator, World view, save & toast HUD
    │   ├── MovementSelector.tsx                # Quick bar / compact trigger + 20-movement searchable modal
    │   └── RoomCanvas.tsx                      # Custom 2D/3D isometric SVG renderer + pointer drag/rotate engine
    └── pages/
        ├── LandingPage.tsx                     # Step 0 (/): Three.js 3D miniature planet & cinematic world entry
        ├── UploadPage.tsx                      # Step 1 (/upload): Drag-drop upload, 3 sample presets, feature overview
        ├── ReviewPage.tsx                      # Step 2 (/review): Detection overlay inspection, room dims, item checklist/add
        ├── LayoutsPage.tsx                     # Step 3 (/layouts): Priority-ranked 4-card grid, movement bar, compare modal
        ├── EditorPage.tsx                      # Step 4 (/editor): 3-column 2D/3D studio, catalog, live score gauge, AI suggestions
        └── ExportPage.tsx                      # Step 5 (/export): Final preview, PNG/PDF/link export, summary & inventory
```

---

## 3. End-to-End User Workflow (3D Entry + 5 Studio Stages)

0. **3D Miniature World Entry (`/` — [`LandingPage.tsx`](src/pages/LandingPage.tsx))**
   - Integrated from [`roomfit_ai_3d_world_entry.html`](roomfit_ai_3d_world_entry.html) into React + Three.js (`TopNav` and the studio backdrop are hidden on `/` so the 3D world owns the viewport).
   - Renders a faceted low-poly planet (`IcosahedronGeometry`, `MeshToonMaterial` with a 4-step `DataTexture` gradient) featuring 12 miniature houses (some with rising chimney smoke), 28 pine/deciduous trees, equatorial/meridian roads, a stylized pond, 4 walking characters, 7 drifting clouds, and 3 flying birds.
   - Supports pointer parallax, drag-to-orbit, magnetic cursor attraction on the **ENTER THE WORLD** pill, `prefers-reduced-motion`, and a static SVG planet fallback if WebGL is unavailable.
   - Clicking **ENTER THE WORLD** triggers a `1350ms` (`260ms` reduced-motion) cubic-bezier camera dive and `#F5F1E9` veil fade into `/upload`. Users can return to `/` from any studio page via **World view** in [`TopNav.tsx`](src/components/TopNav.tsx).

1. **Upload (`/upload` — [`UploadPage.tsx`](src/pages/UploadPage.tsx))**
   - Accepts drag-and-drop or file selection for images (`image/*`) and `.pdf` files up to **25 MB**.
   - Provides three instant **Sample Presets**:
     - **Nordic Living Room** (`4.8 × 3.9 m`, 5 detected items)
     - **Primary Bedroom** (`4.2 × 3.8 m`)
     - **Compact Studio** (`6.2 × 4.6 m`)

2. **Detection Review (`/review` — [`ReviewPage.tsx`](src/pages/ReviewPage.tsx))**
   - Displays the floor plan with color-coded detection overlays: **Walls**, **Doors** (`warning`), **Windows** (`info`), and clickable **Furniture** (`primary`) bounding boxes.
   - Lets the user adjust room **Width**, **Length** (`1.5–20 m`), and **Height** (`2.0–6.0 m`), toggle detected items on/off, or add custom furniture items (`Seating`, `Tables`, `Beds`, `Storage`, `Decor`).

3. **Layout Alternatives (`/layouts` — [`LayoutsPage.tsx`](src/pages/LayoutsPage.tsx))**
   - Displays 4 generated layout options (`Open flow`, `Cozy corner` / `Zoned nook`, `Daylight first`, `Social hub`) sorted dynamically by the selected priority tab (**Movement**, **Light**, or **Space**).
   - Includes the **Movement Selector** bar to restyle all previews in real time across 20 movements.
   - Supports selecting up to 2 layouts into a **Compare** tray and opening a side-by-side comparison modal.

4. **Interactive 2D/3D Editor (`/editor` — [`EditorPage.tsx`](src/pages/EditorPage.tsx))**
   - **Top Toolbar**: Undo/Redo (up to 25 history snapshots), Rotate (+15°), Delete, Movement Selector, **2D / 3D** view toggle, **Re-optimize**, and **Export** link.
   - **Left Sidebar (`Furniture library`)**: Searchable, category-filtered 12-item catalog (`3-Seat Sofa`, `Lounge Chair`, `Dining Chair`, `Coffee Table`, `Oak Desk`, `Side Table`, `Queen Bed`, `Single Daybed`, `Bookshelf`, `Wardrobe`, `Floor Plant`, `Floor Lamp`) that can be clicked or dragged directly onto the canvas.
   - **Center Canvas**: Interactive `RoomCanvas` with floating dimension/selection pill and rotation hint (`Snap 15°`).
   - **Right Sidebar**: Circular SVG **Live layout score** gauge (`0–100`, badged `Optimal` ≥ 88, `Balanced` ≥ 75, `Needs space` < 75), sub-score progress bars, and clickable **AI suggestions**.

5. **Export & Share (`/export` — [`ExportPage.tsx`](src/pages/ExportPage.tsx))**
   - Toggleable **3D Isometric** / **2D Plan** preview (`#export-room-svg`).
   - **Download image**: Serializes the SVG to a `1520 × 1040` PNG on an offscreen `<canvas>`.
   - **Download PDF**: Triggers `window.print()` with `.no-print` rules hiding UI chrome and glass effects.
   - **Copy share link**: Copies `/export?layout=<id>` to clipboard.
   - Displays the **Layout summary** (Movement/Light/Space breakdown, active movement color swatches, and full furniture dimension list) plus a **Start new project** reset action.

---

## 4. Technical Architecture Deep Dive

### A. State & Persistence (`src/context/ProjectContext.tsx`)
- `ProjectProvider` manages `ProjectState` (`projectName`, `sourceKind`, `sampleId`, `planImageUrl`, `dimensions`, `openings`, `detectedItems`, `layouts`, `selectedLayoutId`, `selectedMovementId`, `editorItems`, `appliedSuggestions`, `maxStepIndex`, `savedAt`) and `EditorHistory` (`past` / `future` stacks capped at 25 snapshots).
- State persists automatically to `localStorage` under `roomfit_ai_project_v1` (gracefully ignoring quota errors on large custom uploads).
- `liveMetrics` and `aiSuggestions` are memoized derivations from `editorItems`, `dimensions`, `openings`, and `selectedMovement.metricBias`.

### B. Spatial Scoring & Optimization Engine (`src/utils/scoring.ts`)
- **`getBoundingBox(item)`**: Computes the axis-aligned footprint of a rotated furniture piece in meters:
  - $\text{effW} = w|\cos\theta| + d|\sin\theta|$
  - $\text{effD} = w|\sin\theta| + d|\cos\theta|$
- **`computeLayoutMetrics(items, dimensions, openings, movementBias)`**:
  - **Space**: Starts at `95 - |ratio - 0.30| * 85` (targeting 24%–38% floor coverage), subtracting `9` for each piece closer than `0.08 m` to a wall boundary.
  - **Movement**: Starts at `94`, subtracting `14` for overlapping footprints or `4` for near-touching footprints (`< 0.15 m` gap), and `10` for any piece within `1.0 m` of an entry door.
  - **Light**: Starts at `92`, subtracting `14` for tall `Storage`/`shelf` pieces (or `4` for other items) within `0.65 m` of the window wall and horizontally overlapping the window span (`widthM * 0.6`).
  - Adds optional `movementBias`, clamps each sub-score to `[45, 99]`, and sets `total = round((movement + light + space) / 3)`.
- **`generateAISuggestions` & `reoptimizeItems`**: Inspects sofa/bed distance to windows, chair angle, shelf wall alignment, and door swing clearance (`85 cm`), offering one-click spatial adjustments or a full-room `reoptimizeItems` pass.

### C. Custom 2D/3D Isometric SVG Engine (`src/components/RoomCanvas.tsx`)
- **Isometric Projection**: `projectIso(lx, ly, zPx)` rotates room coordinates by $45^\circ$ (`SQRT1_2`) and applies a `0.58` vertical foreshortening factor onto a `760 × 520` SVG viewBox.
- **Depth Sorting**: Sorts 3D furniture back-to-front using painter's ordering (`a.x + a.y - (b.x + b.y)`).
- **Extrusion & Lighting**: `renderIsoBox` constructs visible side faces via edge normals and shades left-lit (`0.87`) vs. right-shaded (`0.74`) faces using `shadeHex`, plus casts a translucent daylight beam polygon from the back-left glazed window across the floor.
- **Pointer Interaction**: Dragging an item in 3D inverts the isometric transform back to room meters (`x`, `y`), clamped `0.35 m` inside walls; dragging the top rotation handle snaps angles to `15°` increments and commits a history snapshot on pointer release.

### D. 20 Design Movements (`src/data/movements.ts`)
Each `DesignMovement` defines a historical period, summary, `metricBias`, color palette, and architectural render modes (`floorFinish`, `wallTreatment`, `rugPattern`):

| # | Movement | Period | # | Movement | Period |
| --- | --- | --- | --- | --- | --- |
| 1 | Renaissance | 14th–17th century | 11 | Modernism | 1920s–1960s |
| 2 | Baroque | 17th–18th century | 12 | International Style | 1920s–1960s |
| 3 | Rococo | 18th century | 13 | Scandinavian Modern | 1930s–1960s |
| 4 | Neoclassicism | 18th–19th century | 14 | Mid-Century Modern | 1945–1969 |
| 5 | Victorian | 1837–1901 | 15 | Brutalism | 1950s–1970s |
| 6 | Arts and Crafts | 1860–1910 | 16 | Pop Art | 1950s–1970s |
| 7 | Art Nouveau | 1890–1910 | 17 | Minimalism | 1960s–present |
| 8 | Art Deco | 1920s–1930s | 18 | Postmodernism | 1970s–1990s |
| 9 | Bauhaus | 1919–1933 | 19 | Memphis Design | 1980s |
| 10 | De Stijl | 1917–1931 | 20 | Contemporary Design | 1980s–present |

Supported architectural combinations in `RoomCanvas`:
- **Floor finishes**: `oak-planks`, `concrete`, `terrazzo`, `parquet`, `marble`, `white-plane`
- **Wall treatments**: `paneling`, `slats`, `concrete-seams`, `color-block`, `memphis`, `clean-gallery`
- **Rug patterns**: `woven`, `kilim`, `mondrian`, `terrazzo`, `deco-geo`, `minimal`

---

## 5. Visual Design System & Apple Glassmorphism Layer

The UI evolved from the Stitch design system in [`raw/stitch_roomfit_ai_interior_optimizer/roomfit_ai_design_system.md`](raw/stitch_roomfit_ai_interior_optimizer/roomfit_ai_design_system.md)—pairing a warm architectural base (`#FAF7F2` / `#F5F1E9`) and deep teal primary accent (`#004440`) with an **Apple Glassmorphism** material layer defined in [`src/index.css`](src/index.css) and [`src/App.tsx`](src/App.tsx):

- **Ambient Mesh Backdrop**: Soft fixed radial glows (`#A9DDD7`, `#FFDCC2`, `#CBE2EC`, `#E5E8CE`) behind the studio routes (and `.world-sky-bg` behind the 3D landing world) provide depth and color refraction for translucent panels.
- **Glass Surfaces**: `.glass-nav`, `.glass-card`, `.glass-card-interactive`, `.glass-subtle`, `.glass-elevated`, `.glass-pill`, `.glass-btn-primary`, `.glass-btn-secondary`, `.glass-input`, `.glass-dark-toast`, and `.enter-world-btn` combine `backdrop-filter: blur(...) saturate(...)`, white specular rim borders, and subtle inset top highlights.
- **Landing Transitions**: `.landing-layer`, `.landing-ui-chrome` (`.is-exiting`), and `.transition-veil` coordinate the camera dive transition with `prefers-reduced-motion` fallbacks.
- **Print Integrity**: `@media print` strips `backdrop-filter` and shadows so exported PDFs remain crisp and ink-friendly.

---

## 6. Running Locally

```powershell
# Install dependencies
npm.cmd install

# Start Vite dev server (http://localhost:5173/)
npm.cmd run dev

# Type-check & build for production
npm.cmd run build
```
> Note: On Windows systems where PowerShell script execution policy blocks `npm.ps1`, use `npm.cmd` (or run from Command Prompt).
