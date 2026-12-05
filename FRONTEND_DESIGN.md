# RoomFit AI — Frontend Design Brief (Agent Instructions)

> **Read this together with `MASTER.md`.** MASTER.md describes what exists today (state, scoring, SVG engine, 5-stage workflow). This file describes what to **design and build on top of it**: a new **Landing page**, a new **About page**, and a redesigned **Dashboard** (the existing 5-stage studio).

---

## 0. How to Work With This File

1. Read `MASTER.md` fully before touching code.
2. Work in the phases listed in **Section 14**. Finish and verify one phase before starting the next.
3. After every phase run `npm.cmd run build` (Windows) and fix all TypeScript errors. Do not leave the build broken.
4. Do **not** change the scoring formulas in `src/utils/scoring.ts`, the `ProjectContext` state shape, or the `localStorage` key `roomfit_ai_project_v1`. You may **add** new exported helpers and new optional state fields (with safe defaults so old saved projects still load).
5. If something in this brief conflicts with `MASTER.md`, this brief wins for **visuals and routing**; `MASTER.md` wins for **data, state and scoring**.
6. Ask before adding any dependency not listed in **Section 2**.

---

## 1. Product Positioning & Design Intent

**RoomFit AI** turns a 2D floor plan into scored, style-themed room layouts. The point of difference no other room planner has: **it understands design history and ergonomics**, and it shows both visibly.

The frontend must communicate three ideas, in this order of importance:

1. **Rooms are shaped by design history** → the 20 movements visibly restyle the interface itself.
2. **Ergonomics you can see** → clearance, daylight and walkways are drawn, not just scored.
3. **It all runs in your browser** → fast, private, no sign-up wall.

### Overall visual language (one sentence)
> *An architect's drafting table that has been hand-drawn by a friendly illustrator, and that changes its clothes to match the design movement you pick.*

### Three layers of the language

| Layer | What it is | Where it dominates |
| --- | --- | --- |
| **Hand-drawn warmth** (from Abeto Messenger reference) | Imperfect outlines, subtle line flicker, calm/strange mood, one-world-one-button simplicity | Landing page, empty states, loaders |
| **Scroll storytelling** (from Noomo reference) | Fixed morphing background, one big statement per screen, marquee, big-type rhythm, personable footer | About page |
| **Drafting table + Movement-reactive chrome** | Hairline linework, title blocks, dimension marks, mono annotations; UI colours/type/ornament shift with the selected movement | Dashboard (all 5 steps) |

> **Reference rules.** The two reference sites are for *structure, rhythm and feel only*. Never copy their text, logos, images, code or assets. Never invent client logos, testimonials or statistics.

---

## 2. Tech Constraints & Allowed Dependencies

**Keep:** React 18, React Router 6, TypeScript, Vite, Tailwind 3 + `@tailwindcss/forms`, the pure-SVG `RoomCanvas` engine.

**Allowed new dependencies (and only these):**

| Package | Used for | Where |
| --- | --- | --- |
| `gsap` (+ `ScrollTrigger`) | Scroll-driven timelines | About page only |
| `lenis` | Smooth scrolling | About page only |
| `three`, `@types/three` | Diorama scene | Landing hero only |

**Hard rules**
- **three.js is allowed on the Landing hero only**, and must be **dynamically imported** (`import('three')`) inside a lazy component so it never enters the main bundle or the dashboard bundle. The editor stays **pure SVG**. (This intentionally overrides the "no WebGL" line in MASTER.md for the landing page only.)
- GSAP + Lenis load only on `/about` (route-level `React.lazy`).
- No CSS-in-JS libraries. Use Tailwind utilities + CSS variables.
- No image assets for backgrounds, era visuals or furniture on landing/about. **Generate everything procedurally** (SVG patterns, CSS gradients, three.js primitives) from existing data in `movements.ts` and `presets.ts`.
- Every animated feature needs a **reduced-motion** fallback (Section 12).

---

## 3. Information Architecture & Routing

Add two public routes and two layout shells. Keep all existing studio routes working.

| Route | Page | Layout shell |
| --- | --- | --- |
| `/` | **LandingPage** (new) | `MarketingLayout` |
| `/about` | **AboutPage** (new) | `MarketingLayout` |
| `/upload` | UploadPage | `StudioLayout` |
| `/review` | ReviewPage | `StudioLayout` |
| `/layouts` | LayoutsPage | `StudioLayout` |
| `/editor` | EditorPage | `StudioLayout` |
| `/export` | ExportPage | `StudioLayout` |

- `/` must **not** redirect to `/upload` any more. The landing CTA leads there.
- `MarketingLayout`: minimal top bar (logo, `About`, `Open studio` button), no stepper, no save HUD.
- `StudioLayout`: the existing `TopNav` (restyled per Section 7), stepper, save/toast HUD.
- Add a small `Studio` link in the marketing nav that goes to `/upload` (or to the last unlocked step if a saved project exists).

New files:

```text
src/
├── layouts/
│   ├── MarketingLayout.tsx
│   └── StudioLayout.tsx
├── pages/
│   ├── LandingPage.tsx
│   └── AboutPage.tsx
├── theme/
│   ├── tokens.css              # CSS variable defaults + per-movement overrides
│   ├── movementTheme.ts        # movement -> chrome token mapping + contrast guard
│   └── ThemeProvider.tsx       # sets data-movement / data-intensity on <html>
├── landing/
│   ├── DioramaScene.tsx        # lazy three.js scene
│   ├── DioramaFallback.tsx     # SVG fallback using RoomCanvas (read-only)
│   ├── Preloader.tsx
│   └── BeginButton.tsx
├── about/
│   ├── EraBackground.tsx       # fixed morphing background
│   ├── chapters.ts             # chapter content + era mapping
│   ├── MovementMarquee.tsx
│   └── FeedbackForm.tsx
└── components/
    ├── TitleBlock.tsx          # drafting title block
    ├── DimensionLine.tsx
    ├── BlueprintStepper.tsx
    ├── OverlayControls.tsx     # ergonomic overlay toggles
    ├── CommandPalette.tsx
    └── HandDrawn.tsx           # hand-drawn SVG filter/utility wrappers
```

---

## 4. Design Tokens

### 4.1 Base tokens (CSS variables on `:root`)

Keep the current warm base and teal accent as the **default (no movement / "Contemporary")** look.

```css
:root {
  /* surfaces */
  --rf-bg:        #FAF7F2;
  --rf-bg-alt:    #F5F1E9;
  --rf-surface:   #FFFFFF;
  --rf-paper-grid:#E9E3D6;      /* graph-paper lines */

  /* ink */
  --rf-ink:       #1E2422;
  --rf-ink-muted: #5E6763;
  --rf-line:      #1E2422;      /* drafting hairlines */

  /* accent */
  --rf-accent:        #004440;
  --rf-accent-soft:   #A9DDD7;
  --rf-accent-ink:    #FFFFFF;  /* text on accent; MUST pass AA */

  /* semantic (ergonomics) */
  --rf-ok:      #2E7D5B;
  --rf-warn:    #C77D14;
  --rf-danger:  #B3402F;
  --rf-daylight:#F2C14E;

  /* shape + line */
  --rf-radius-sm: 6px;
  --rf-radius-md: 10px;
  --rf-radius-lg: 16px;
  --rf-hairline:  1px;
  --rf-line-style: solid;       /* solid | dashed | double */

  /* type */
  --rf-font-body:    "Inter", system-ui, sans-serif;
  --rf-font-mono:    "JetBrains Mono", ui-monospace, monospace;
  --rf-font-display: "Space Grotesk", "Inter", system-ui, sans-serif;
  --rf-display-case: uppercase;
  --rf-display-tracking: -0.02em;
}
```

Expose these in `tailwind.config.js` (`colors.rf.*`, `borderRadius.rf-*`, `fontFamily.display`). **Components must use tokens, never hard-coded hex values**, so movement theming works everywhere.

### 4.2 Typography

| Role | Font | Rules |
| --- | --- | --- |
| Display (landing/about/headings) | `Space Grotesk` (variable) | Uppercase only for **3–6 word** headlines. Never uppercase full paragraphs. |
| Body / UI | `Inter` | 14–16 px UI, 16–18 px reading text |
| Data / annotations / title block | `JetBrains Mono` | Dimensions, scores, sheet numbers, scale, coordinates |
| Optional hand note | `Caveat` | Max 1–2 tiny annotations per screen (e.g. "start here"). Load with `display=swap`. |

Per-movement display font overrides are **optional** and must be lazy-loaded only when that movement is active (see Section 6).

### 4.3 Spacing, grid, line

- 8 px spacing scale. Marketing pages use a 12-column grid with large outer margins; studio uses dense 4/8 px rhythm.
- **Hairline rule:** structural borders in the dashboard are `1px` (not shadows). Elevation is expressed with line + offset, not blur.
- **Graph-paper background** for the studio: a subtle two-level grid (8 px minor / 64 px major) using `--rf-paper-grid`, drawn with CSS `background-image` linear-gradients. Replace the old coloured mesh backdrop in the studio with this.

### 4.4 Glass usage (restricted)

Glassmorphism (`.glass-*` in `index.css`) is **kept but demoted**. Allowed only on:
- floating tool palettes over the canvas (Editor toolbar, overlay controls, selection pill),
- the command palette and modals,
- toasts.

Not allowed on: page backgrounds, cards in lists/grids, sidebars, the top nav. Those use solid `--rf-surface` with a hairline border.

---

## 5. Hand-Drawn Rendering Utility (shared)

Create `HandDrawn.tsx` providing:

1. **`<HandDrawnFilter />`** — an SVG `<filter>` using `feTurbulence` + `feDisplacementMap` (scale 1–2.5 px) to wobble strokes slightly. Applied to logo, hero outlines, section dividers, underline accents.
2. **`useLineBoil(fps = 8)`** — a hook that re-seeds the turbulence `seed` attribute at a stepped low frame rate (6–10 fps) to create the subtle "flicker" feel. **Disabled** under `prefers-reduced-motion`.
3. **`<ScribbleUnderline />`, `<ScribbleCircle />`** — hand-drawn SVG paths used to emphasise one word per section. Animate with `stroke-dashoffset`.

Rules: use sparingly (1–2 hand-drawn accents per viewport). **Never apply the wobble filter to the editor canvas, scores, numbers or form fields**: accuracy surfaces must stay crisp.

---

## 6. Movement-Reactive Chrome (the signature feature)

The interface restyles itself to match the selected movement (`selectedMovementId` in `ProjectContext`).

### 6.1 Mechanism

- `ThemeProvider` reads `selectedMovement` and sets on `<html>`:
  - `data-movement="<movement-id>"`
  - `data-intensity="off | subtle | full"`
- `tokens.css` contains `[data-movement="bauhaus"] { ... }` overrides for the variables in 4.1.
- Derive `--rf-accent`, `--rf-bg`, `--rf-accent-soft` from the movement's existing `palette` in `movements.ts`. **Do not invent a second colour source.**
- `movementTheme.ts` includes a **contrast guard**: compute WCAG contrast for ink-on-bg and accent-ink-on-accent; if below **4.5:1** (3:1 for large text), automatically darken/lighten the ink or pick black/white. Never ship an unreadable movement.
- Transition between movements: animate CSS variables over **400 ms** (`transition` on `background-color, color, border-color`), plus a quick 250 ms crossfade on the title block.

### 6.2 Intensity per area

| Area | Intensity |
| --- | --- |
| Landing, About | `full` (palette, display type, ornament, background pattern) |
| Layouts page, Export page | `full` |
| Editor, Review, Upload | `subtle` — accent colour, radius, line style, title block only. **Panels, toolbars, text and score colours stay neutral and legible.** |

Add a user setting **Theme intensity: Off / Subtle / Full** (stored in `ProjectState` as an optional field, default by area above) so users can turn it off completely.

### 6.3 Personality per movement

Colours come from `palette`. This table defines the **non-colour personality** (radius, line, ornament, display type feel). Display fonts are optional lazy-loaded Google Fonts; fall back to `Space Grotesk` if not loaded.

| # | Movement | Radius | Line | Ornament | Display type feel |
| --- | --- | --- | --- | --- | --- |
| 1 | Renaissance | 4 px | double hairline | corner brackets | classical serif caps (e.g. Cormorant) |
| 2 | Baroque | 10 px | solid + inner stroke | scroll flourish dividers | high-contrast serif italic accents |
| 3 | Rococo | 18 px | thin curvy | shell/curl corner marks | light serif, generous tracking |
| 4 | Neoclassicism | 0 px | solid | column-rule dividers | roman serif caps |
| 5 | Victorian | 6 px | solid + dotted inner | lace-dot borders | decorative serif |
| 6 | Arts and Crafts | 4 px | hand-drawn wobble | leaf motif corners | sturdy slab/serif |
| 7 | Art Nouveau | 14 px | flowing curves | whiplash vine corners | organic display |
| 8 | Art Deco | 0 px | gold double hairline | stepped corners, sunburst | geometric caps (e.g. Poiret-style) |
| 9 | Bauhaus | 0 px | thick solid | primary-shape glyphs (circle/triangle/square) | geometric sans, bold |
| 10 | De Stijl | 0 px | thick black grid lines | Mondrian colour blocks | blocky sans |
| 11 | Modernism | 2 px | thin solid | none | clean grotesk |
| 12 | International Style | 0 px | thin solid | strict grid ticks | Helvetica-like grotesk |
| 13 | Scandinavian Modern | 8 px | thin, soft | none, lots of whitespace | light humanist sans |
| 14 | Mid-Century Modern | 12 px | solid | boomerang/atomic dots | rounded retro sans |
| 15 | Brutalism | 0 px | thick solid, offset shadow | raw slab blocks | heavy mono/grotesk |
| 16 | Pop Art | 8 px | thick outline | halftone dots, speech-bubble tags | comic/poster display |
| 17 | Minimalism | 0–2 px | hairline | none | light sans |
| 18 | Postmodernism | 6 px | mixed solid/dashed | playful geometric clash | mixed |
| 19 | Memphis Design | 6 px | squiggle/dashed | confetti shapes, squiggles | chunky playful sans |
| 20 | Contemporary Design | 10 px | thin solid | none | default (`Space Grotesk`) |

> The default theme (no movement chosen / Contemporary) must look like the current RoomFit teal-on-warm-paper brand.

---

## 7. Dashboard (Studio) — Drafting Table Design

The five existing stages stay functionally identical. Visuals change as follows.

### 7.1 Global studio shell

- **Background:** graph paper (4.3), solid surfaces, hairline borders.
- **TopNav:** solid bar, hairline bottom rule, logo wordmark (JetBrains Mono "ROOMFIT" + small hand-drawn mark), `BlueprintStepper`, movement chip, save indicator, command palette hint `Ctrl K`. No frosted glass.
- **`BlueprintStepper`:** replaces the current 5-step indicator. A horizontal drawn line with 5 nodes labelled `01 UPLOAD … 05 EXPORT`. Completed segments are drawn solid and "inked in" with a short stroke animation; locked steps are dashed. Clicking an unlocked node navigates (same unlock rules as today via `maxStepIndex`).
- **Sheet numbering:** each page shows a small mono label like `SHEET 03 / 05 — LAYOUTS` in the header.
- **Command palette (`Ctrl/Cmd+K`)** (glass modal): jump to step, switch movement (typeahead over 20), add furniture (typeahead over catalog), toggle 2D/3D, toggle overlays, Re-optimize, Undo/Redo, Export PNG. Keyboard-first, fully accessible.

### 7.2 Step 1 — Upload

- Drop zone styled as a **sheet of tracing paper** with corner registration marks and a dashed border; on drag-over the border becomes solid and the grid brightens.
- Three sample presets as **small drawn floor-plan thumbnails** (generate simple SVG from preset dimensions/openings), each with a mono caption (`4.8 × 3.9 m`).
- Add a one-line privacy note: "Your plan stays on this device."
- Keep file limits and behaviour from MASTER.md (images + PDF, 25 MB).

### 7.3 Step 2 — Review

- Detection overlay uses **dimension-line styling**: walls as heavy lines, doors with swing arcs, windows as double lines, furniture as dashed boxes. Keep the existing colour semantics (doors `warning`, windows `info`, furniture `primary`), mapped to tokens.
- Add `DimensionLine` annotations along the room's width and length, live-updating with the sliders.
- Item checklist becomes a compact **schedule table** (mono type: ID, item, W×D, include checkbox), like a drawing's door/window schedule.

### 7.4 Step 3 — Layouts

- Four layout cards as **drawing sheets**: each has a `TitleBlock` footer (layout name, scale, movement, three sub-scores in mono).
- Intensity `full`: card borders, ornaments and previews follow the movement.
- The priority tabs (Movement / Light / Space) reorder cards with a **FLIP animation** (cards slide to new positions, 300 ms).
- Compare tray: pinned bottom drawer (glass allowed) showing the two chosen sheets; the comparison modal overlays them with diff highlights on the sub-scores.

### 7.5 Step 4 — Editor (focused tool)

Layout stays 3-column but becomes canvas-first:

- **Left (Furniture library):** solid panel, collapsible to an icon rail. Items show a tiny top-view icon + mono dimensions. Drag-to-canvas unchanged.
- **Center:** `RoomCanvas` fills available space on graph paper. **Floating glass toolbar** (top-center): Undo/Redo, Rotate, Delete, 2D/3D, Re-optimize, Overlay menu. Floating glass **selection pill** (bottom-center) with name, W×D, angle, `Snap 15°`.
- **Right (Score panel):** solid panel, collapsible. Circular gauge + sub-score bars.
  - **Animate live:** gauge and bars tween (200 ms ease-out) as items move during drag, and the number uses tabular mono digits so it doesn't jitter.
  - Show a **delta chip** (`+3` / `−5`) next to the total for 1.5 s after each committed change.
  - AI suggestions as cards with a "Show on canvas" hover that highlights the affected item and draws the proposed move as a ghost outline.
- **Re-optimize → Before/After:** clicking Re-optimize opens a **before/after split slider** over the canvas (drag handle left/right). Buttons: `Keep`, `Undo`. History snapshot rules unchanged.
- **Mobile (<768 px):** canvas full-screen; catalog and score become **bottom sheets** (snap points: peek / half / full); the toolbar collapses into a bottom pill with an overflow menu. Overlay and 2D/3D toggles stay one tap away.

### 7.6 Step 5 — Export (the "drawing sheet")

- The preview is framed as an **architectural sheet** with a full `TitleBlock`:
  - Project name, room name, **scale** (e.g. `1:50`), date, movement name + period, sheet `RF-01`, "Drawn by RoomFit AI", the three scores.
  - Palette swatches (from movement palette) and a short style blurb from the movement summary.
- PNG export (1520×1040) and print/PDF must include the title block and palette strip. Update `.no-print` rules so only chrome is hidden.
- Add an optional **"Design board"** layout toggle: render + swatches + furniture list + blurb on one share-ready card (also exportable as PNG).
- Furniture inventory as a mono **schedule table**.
- Keep: Copy share link, Start new project (with an in-page confirm, no `window.confirm`).

---

## 8. Ergonomic Overlay Mode (new canvas feature)

Make the score visible. Add an **Overlay** menu in the Editor toolbar (and command palette) with independent toggles, remembered per project:

| Layer | What it draws | Source logic |
| --- | --- | --- |
| **Walkways** | 90 cm wide paths: door → window, door → each seating/bed item. Band turns `--rf-danger` where it intersects a furniture footprint. | New helper `getWalkPaths(items, dimensions, openings)` |
| **Door swing** | Quarter-circle arc (85 cm radius, per MASTER.md) at every door; red if blocked. | New helper `getDoorSwingArcs(openings)` + bounding-box intersection |
| **Clearance zones** | Soft rings around items showing the 0.08 m wall margin and 0.15 m / 1.0 m thresholds that already drive penalties. | Reuse the thresholds from `computeLayoutMetrics` (extract into shared constants) |
| **Daylight** | Heatmap beam from each window across the floor, intensity falling with distance; shadow where tall items block. | Reuse window-span logic from the Light score |
| **Dimensions** | Dimension lines for room and selected item. | `DimensionLine` |

Implementation rules:
- Add helpers as **new named exports** in `scoring.ts`. Do **not** alter `computeLayoutMetrics` output.
- Extract shared thresholds into `src/utils/constants.ts` and import them from both `scoring.ts` and the overlay code so overlay and score can never disagree.
- Overlays are a separate SVG `<g>` layer in `RoomCanvas`, below the selection handles and above the floor, **non-interactive** (`pointer-events: none`).
- Each layer toggle shows a small legend chip (colour + meaning).
- Hovering a score sub-bar in the right panel **temporarily highlights** the matching overlay layer (Movement → walkways/door, Light → daylight, Space → clearance).
- Works in both 2D and 3D modes. In 3D, draw overlays on the floor plane via `projectIso`.
- Persist `overlays: { walkways, doorSwing, clearance, daylight, dimensions }` as an optional field in `ProjectState` (default all off except `dimensions`).

---

## 9. Landing Page (`/`)

**Reference feel:** Abeto *Messenger* — one small world, one button, calm and slightly strange, hand-drawn outlines.
**Goal:** In under 5 seconds a visitor understands "this restyles rooms by design movement" and clicks **BEGIN**.

### 9.1 Structure (single screen + small strip)

1. **Preloader** (first visit per session only, max 1.2 s, skippable on click/key): the RoomFit mark draws itself stroke by stroke using `stroke-dashoffset` with the hand-drawn filter. Do not block on assets; it ends as soon as the scene (or fallback) is ready.
2. **Hero scene** (full viewport): a tiny **floating cutaway room** (floor slab + two back walls) with a few furniture pieces, slowly rotating on a soft background that takes the current movement's palette.
3. **Headline** (3–6 words, display type): e.g. **"DESIGN ROOMS THROUGH HISTORY"**. One supporting line (max 20 words): what it does + privacy. Example: "Upload a floor plan. Get scored layouts in 20 design styles. Everything stays in your browser."
4. **BEGIN button** (the only primary CTA) + secondary text link **"Try a sample room"** → `/upload` with the default sample preselected.
5. **Movement chip** (bottom-left): shows the current movement name + period; hover/tap to pause cycling; click to open the `MovementSelector` modal and pick one.
6. **Scroll cue**: tiny pixel-arrow + "How it works", leading to a thin strip with the 5 stages drawn as a `BlueprintStepper` (static, non-interactive) and a link to `/about`.
7. **Sound toggle** (off by default, bottom-right). Optional soft ambient loop; if no audio asset is provided, omit the control entirely.

### 9.2 Hero scene (three.js) — `DioramaScene.tsx`

- **Lazy load** via `React.lazy` + `Suspense`; show the static fallback instantly as the poster, then crossfade to the live scene.
- **Geometry:** build procedurally from `FURNITURE_CATALOG` dimensions (boxes/cylinders, multi-part where useful). No external model files. Room proportions derived from the default Nordic Living Room preset.
- **Outline style:** inverted-hull outlines (back-face scaled mesh) with a slightly irregular line width driven by noise, **or** a post-process edge pass. Outline colour = `--rf-ink`. Flat/toon shading with 3 tone steps, no PBR.
- **Flicker:** jitter outline vertices/noise seed at a stepped **8–12 fps**, subtle (≤1.5 px equivalent).
- **Movement cycling:** every ~4 s (or on user pick) crossfade floor finish, wall treatment, rug pattern and palette using the data in `movements.ts` (`floorFinish`, `wallTreatment`, `rugPattern`). Show the movement name with a hand-drawn underline.
- **Camera:** gentle auto-orbit; user can drag to orbit within limits (azimuth ±35°, polar 55°–75°), **no zoom**, inertia damping. Automate everything else (Abeto lesson: remove options for non-gamers).
- **BEGIN transition:** camera dollies toward the room over ~900 ms while the page fades to paper colour, then `navigate('/upload')`. Reduced-motion: instant navigation.
- **Performance guardrails:**
  - Cap `devicePixelRatio` at 2; antialias on desktop only.
  - Pause rendering when the tab is hidden or the canvas is off-screen (`IntersectionObserver`, `visibilitychange`).
  - Measure FPS for the first 2 s; if average < 30 fps, **tear down three.js and switch to the fallback**.
  - Dispose geometries, materials and renderer on unmount.
  - three.js chunk budget: ≤ 220 KB gzipped, tree-shaken (import named modules only).

### 9.3 Fallback — `DioramaFallback.tsx`

Used for: mobile/low-power devices, no WebGL, `prefers-reduced-motion`, FPS fallback, and as the instant poster.
- Reuse the existing `RoomCanvas` in 3D isometric mode, **read-only** (no drag/rotate), driven by the same movement cycle with a CSS crossfade.
- Same headline, BEGIN button and layout as the live version. Nothing is lost functionally.

### 9.4 Landing copy rules
- Headline ≤ 6 words. Support line ≤ 20 words. No jargon ("AI-powered", "revolutionary").
- Do **not** claim real computer-vision detection (it is simulated today — see MASTER.md). Say "Upload a floor plan" and "Try a sample room", not "AI reads your plan".
- No testimonials, client logos or user counts.

---

## 10. About Page (`/about`)

**Reference feel:** Noomo — one bold statement per screen, a fixed background that morphs as you scroll, a marquee, a personable ending.
**Goal:** Tell the story "rooms are shaped by history + ergonomics you can see + private by design", ending in a call to try the studio.

### 10.1 Scroll engine
- **Lenis** for smooth scroll; **GSAP ScrollTrigger** for pinned sections and scrubbed timelines. Sync them (`lenis.on('scroll', ScrollTrigger.update)` and drive Lenis from `gsap.ticker`).
- Route-level `React.lazy`; clean up all triggers and Lenis on unmount.
- Reduced-motion: disable Lenis and scrubbing; sections become normal stacked blocks with simple fade-ins.

### 10.2 `EraBackground` (fixed, moves with every scroll)

A `position: fixed; inset: 0; z-index: -1` layer made of **stacked procedural era layers** that crossfade according to scroll progress. Each layer is generated from a movement's `wallTreatment` / `floorFinish` / palette (no images):

| Layer | Generated from | Visual |
| --- | --- | --- |
| Renaissance | `paneling` | warm wood paneling grid with subtle mouldings |
| Baroque → Rococo | ornament pattern | curl/flourish SVG pattern, rich colours |
| Art Deco | `deco-geo` | stepped fans/sunburst, gold hairlines |
| Bauhaus / De Stijl | `color-block` / `mondrian` | primary-colour blocks and thick black lines |
| Mid-Century | `slats` | vertical slats + atomic dots |
| Minimalism | `clean-gallery` | near-white plane with one hairline |

Motion rules:
- **Parallax:** background layers translate at ~0.25–0.4× scroll speed.
- **Crossfade:** layer opacity and `clip-path` wipe scrubbed by scroll, not time-based.
- **Theme sync:** as the era changes, set `data-movement` on the page wrapper so headline colour, type and accent shift with it (use the contrast guard from Section 6).
- Keep it GPU-friendly: animate only `transform` and `opacity`. Total fixed-layer SVG node count kept low (use `<pattern>` + `<use>`).

### 10.3 Chapters (`chapters.ts`)

One viewport-height section per chapter, pinned while its inner timeline plays, with a tiny mono progress indicator on the right edge (`01 / 06`).

| # | Era background | Headline (3–6 words) | Body (≤ 40 words) | Scroll-scrubbed moment |
| --- | --- | --- | --- | --- |
| 0 | Renaissance paneling | **ROOMS ARE DESIGNED BY HISTORY** | Why a Bauhaus room and a Baroque room feel different, and how RoomFit captures that. | Headline letters draw in; paneling slowly parallaxes. |
| 1 | Baroque → Art Deco → Bauhaus | **TWENTY MOVEMENTS, ONE CLICK** | Pick a style and floors, walls, rugs and palettes follow. | A small iso room swaps finishes as you scroll through eras. |
| 2 | De Stijl / Bauhaus | **ERGONOMICS YOU CAN SEE** | Walkways, door swings and daylight are drawn, not just scored. | Overlay layers (walkways, door arc, daylight beam) draw on one by one. |
| 3 | Mid-Century | **FROM PLAN TO LAYOUT** | Upload, review, compare layouts, edit, export: five calm steps. | The 5-node `BlueprintStepper` inks in step by step. |
| 4 | Minimalism | **PRIVATE BY DESIGN** | Everything runs in your browser. Your floor plan never leaves your device. | Background empties to a single line; one hairline draws across. |
| 5 | Contemporary (default brand) | **LET'S FURNISH A ROOM** | Short invitation + CTA. | Marquee + CTA + feedback form. |

> Copy above is a starting point; keep the 3–6 word headline rule and the honesty rules (no fake claims, no fake social proof).

### 10.4 Components
- **`MovementMarquee`:** infinite horizontal marquee of all 20 movement names with periods, in display type; each name tinted with its own palette accent; pauses on hover; reverses direction on scroll-direction change (nice detail, optional). Replaces the "client logos" marquee from the reference.
- **Scroll cue:** small "Scroll" label + pixel-arrow at the bottom of the first screen; fades after first scroll.
- **Custom cursor (desktop only):** small hand-drawn ring that grows over links/buttons. Must not hide the native cursor on touch or when reduced-motion is set; never required for any interaction.
- **Closing section:** big CTA button "Open the studio" → `/upload`; secondary link "Try a sample room".
- **`FeedbackForm`:** fields: email (optional), message, optional "what are you designing?" chips (`Living room`, `Bedroom`, `Studio`, `Other`). No backend exists: submit via `mailto:` link built from the fields **or** a clearly marked `TODO` handler behind one function `submitFeedback()` so a backend can be added later. Show an inline "Thank you" state with a hand-drawn heart/check (no `alert()`).
- **Footer (personable):** small friendly line (your own wording, e.g. a short note about being built for people who love rooms), links to Studio, About, GitHub/contact if provided. Do not copy the reference footer text.

---

## 11. Motion System

| Token | Value | Use |
| --- | --- | --- |
| `--rf-ease-out` | `cubic-bezier(.2,.8,.2,1)` | Entrances, panels |
| `--rf-ease-in-out` | `cubic-bezier(.65,0,.35,1)` | Crossfades, FLIP |
| `--rf-dur-fast` | 150 ms | Hover, toggles |
| `--rf-dur-base` | 250–300 ms | Panels, tabs, FLIP |
| `--rf-dur-slow` | 400–600 ms | Movement theme change, page transitions |
| Hero dolly | ~900 ms | Landing → Upload |

Rules:
- Animate `transform` / `opacity` only where possible.
- Page transitions in the studio: short (200 ms) fade + 8 px rise; none on `/editor` to keep it snappy.
- No animation may delay interaction. Preloader and transitions are skippable.
- Score/gauge tweening must never block pointer events during drag.

---

## 12. Accessibility, Responsiveness, Performance

**Accessibility**
- WCAG AA contrast in **every** movement theme (enforced by the contrast guard).
- `prefers-reduced-motion`: disable Lenis, scrubbing, line boil, auto-orbit, marquee movement, cursor effects; swap three.js for the fallback; replace tweens with instant updates.
- Full keyboard support: stepper, command palette, toolbar, furniture library (arrow-key navigation + Enter to add), overlay toggles. Visible focus rings (2 px, `--rf-accent`).
- Canvas has an `aria-label` summarising the room; selection changes announced via an `aria-live="polite"` region (e.g. "Sofa selected, 2.1 by 0.9 metres, rotated 30 degrees"). Score changes announced politely and throttled.
- Don't convey ergonomic status by colour alone (add icons/patterns: hatching for blocked, dashes for warnings).
- Decorative SVG gets `aria-hidden="true"`.

**Responsive**
- Breakpoints: `sm 640`, `md 768`, `lg 1024`, `xl 1280`.
- Landing and About must be fully usable on a 360 px wide phone. Studio pages degrade gracefully; the Editor uses the bottom-sheet pattern below 768 px.
- Touch targets ≥ 44×44 px.

**Performance budgets**
- Initial JS (landing, excluding lazy three chunk): ≤ 150 KB gzipped.
- LCP ≤ 2.5 s on a mid-range phone using the fallback poster.
- No layout shift from fonts (`display=swap` + size-adjusted fallbacks).
- Dashboard bundle must not include three, GSAP or Lenis.
- Never block the main thread > 50 ms during canvas drag.

---

## 13. Voice & Content Guidelines

- Calm, clear, a little playful. Short sentences. Plain language over jargon.
- Headlines 3–6 words; supporting copy ≤ 20 words; chapter body ≤ 40 words.
- Honest about capabilities: detection from uploads is simulated today; layouts are template-based and scored live. Don't overclaim.
- Never fabricate testimonials, customer logos, press mentions or statistics.
- Use "movement" (not "theme") for the 20 design styles; use "layout" (not "design") for the generated arrangements.
- UK/US spelling: pick one and keep it consistent (default: **UK** — "colour", "metres").

---

## 14. Build Phases (do in this order)

**Phase 1 — Foundation**
- Add `tokens.css`, Tailwind token mapping, `ThemeProvider`, `movementTheme.ts` with contrast guard.
- Add `MarketingLayout` / `StudioLayout`, new routes (`/`, `/about`), update `App.tsx`.
- Replace studio mesh backdrop with graph-paper; demote glass per 4.4.
- *Done when:* all old pages render with tokens, movement switching recolours chrome at `subtle` intensity, build passes.

**Phase 2 — Studio shell & components**
- `BlueprintStepper`, `TitleBlock`, `DimensionLine`, restyled `TopNav`, `CommandPalette`.
- Restyle Upload, Review, Layouts per Section 7.
- *Done when:* steps 1–3 match the spec and keyboard navigation works.

**Phase 3 — Editor & overlays**
- Floating toolbar/selection pill, collapsible panels, animated score + delta chip, suggestion ghost preview, before/after slider.
- Add overlay helpers + `constants.ts` + overlay SVG layer + legend + sub-bar hover highlight.
- Mobile bottom sheets.
- *Done when:* overlays match score thresholds exactly and drag stays smooth (no dropped frames noticeable on a mid-range laptop).

**Phase 4 — Export**
- Title block sheet, palette strip, design-board toggle, PNG/PDF include new chrome, schedule table.
- *Done when:* exported PNG and printed PDF both show the title block correctly.

**Phase 5 — Landing**
- Preloader, fallback first (so the page works), then lazy three.js diorama, cycling, BEGIN transition, FPS guard.
- *Done when:* fallback and live scene both work, bundle budgets met, reduced-motion path verified.

**Phase 6 — About**
- Lenis + ScrollTrigger setup, `EraBackground`, six chapters, marquee, feedback form, footer.
- *Done when:* scroll is smooth, background morphs with scroll, reduced-motion path is a clean static page.

**Phase 7 — Polish & QA**
- Cross-browser (Chrome, Safari, Firefox), mobile checks, contrast audit across all 20 movements, Lighthouse pass, cleanup of unused CSS (`.glass-*` leftovers).

---

## 15. Acceptance Checklist

- [ ] `npm.cmd run build` passes with no TS errors.
- [ ] Old saved projects (`roomfit_ai_project_v1`) still load.
- [ ] Scoring outputs are identical to before for the same inputs.
- [ ] Every one of the 20 movements passes the contrast guard in all three intensities.
- [ ] Editor bundle contains no three.js / GSAP / Lenis.
- [ ] Landing works with WebGL disabled and with reduced motion.
- [ ] About works with reduced motion (no scrubbing, no smooth scroll).
- [ ] Overlay layers use the same thresholds as `computeLayoutMetrics`.
- [ ] Export PNG/PDF include the title block.
- [ ] All interactive elements reachable and operable by keyboard.
- [ ] No fabricated testimonials, logos or claims anywhere.
- [ ] No `alert()` / `confirm()` / `prompt()` in new code.

---

## 16. Do / Don't

**Do**
- Use tokens for every colour, radius and line.
- Keep accuracy surfaces (canvas, scores, numbers, forms) crisp and un-wobbled.
- Reuse `movements.ts` and `presets.ts` as the single source for palettes, finishes and furniture sizes.
- Build the fallback before the fancy version.
- Keep copy short and honest.

**Don't**
- Don't copy any text, assets or code from the reference sites.
- Don't add glass to page backgrounds, lists or sidebars.
- Don't ship a movement theme that fails contrast.
- Don't change scoring formulas or the persisted state key.
- Don't load three.js, GSAP or Lenis outside the pages that need them.
- Don't rely on colour alone, hover alone, or motion alone to convey information.
- Don't use all-caps for sentences or paragraphs.
