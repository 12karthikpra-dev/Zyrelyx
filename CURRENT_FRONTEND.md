# RoomFit AI — Current Frontend Overview (v2)

This document reflects the rebuilt **RoomFit AI** frontend in this workspace, following `FRONTEND_DESIGN_V2.md` and `MASTER.md`.

---

## 1. Visual Language & Palette

Defined in [`src/theme/tokens.css`](src/theme/tokens.css), [`tailwind.config.js`](tailwind.config.js), and [`src/theme/movementTheme.ts`](src/theme/movementTheme.ts):

- **Abeto-Led Palette:**
  - World & Marketing: Sea-teal (`--rf-sea: #6DCABB`), mint (`--rf-sea-light: #B1DFCB`), deep water (`--rf-sea-deep: #4F8F8B`), cream (`--rf-cream: #EBF2E2`), sage (`--rf-sage: #A0A898`), forest (`--rf-forest: #366347`), leaf (`--rf-leaf: #62A886`), sun yellow (`--rf-sun: #EDD35D`, `--rf-sun-edge: #C99A3A`), brick (`--rf-brick: #C0483B`), orange (`--rf-orange: #E8895A`), and green-tinted ink (`--rf-ink: #1F2420`).
  - Studio Surfaces: Cream-mint drafting paper (`--rf-paper: #F3F7EC`), graph-paper grid (`--rf-paper-grid: #D9E6D6`), and white sheets (`--rf-white: #FFFFFF`) with `2 px` ink outlines.
- **Typography:**
  - `Silkscreen` (`font-slab`) for uppercase slab CTAs (`BEGIN`, `Open studio`, `Send`, `Export`).
  - `Bricolage Grotesque` (`font-display`) at `7–12 vw` for About page uppercase statements.
  - `Inter` (`font-sans`) for UI/body and `JetBrains Mono` (`font-mono`) for dimensions, scores, and schedules.
- **Shared Kit Components:**
  - [`Slab.tsx`](src/components/Slab.tsx): `2 px` ink outline, darker top edge, `3 px` press-down in `80 ms`, hover lift `2 px`, optional `-1°` tilt on marketing.
  - [`Specks.tsx`](src/components/Specks.tsx): Canvas drifting particles with pointer parallax.
  - [`Grain.tsx`](src/components/Grain.tsx): Stepped `24 fps` film grain overlay (`opacity: 0.06`).
  - [`HouseLoader.tsx`](src/components/HouseLoader.tsx): Hand-drawn house/floor-plan icon with `8 fps` outline boil and `LOADING` label.
  - [`DiagonalWipe.tsx`](src/components/DiagonalWipe.tsx): `-12°` clip-path polygon wipe.

---

## 2. Routes & Pages

1. **Landing (`/` — [`LandingPage.tsx`](src/pages/LandingPage.tsx)):**
   - Full-viewport `100dvh` `#6DCABB` sea-teal screen with no header bar and no text column.
   - Lazy-loaded Three.js diorama ([`DioramaScene.tsx`](src/landing/DioramaScene.tsx)) built with [`toon.ts`](src/landing/toon.ts) (3-step toon ramp, noise-modulated inverted-hull ink outlines at `10 fps` boil, diagonal cliff hatching, dev-time palette assert) and [`titleGlyphs.ts`](src/landing/titleGlyphs.ts) (procedural 3D extruded `ROOM / FIT` block letters with cut-in grooves).
   - Cutaway house on the island displays a furnished miniature room that cycles through the 20 movements every `5 s` without changing world colours.
   - Timed **BEGIN** transition: button press → camera dolly + `12°` roll → planet drifts left / letters slide right → white `-12°` diagonal wipe → `HouseLoader` → `/upload`.
   - [`DioramaFallback.tsx`](src/landing/DioramaFallback.tsx) handles mobile (`< 640 px`), reduced motion, missing WebGL, or `< 30 fps`.

2. **About (`/about` — [`AboutPage.tsx`](src/pages/AboutPage.tsx)):**
   - Lazy-loaded with Lenis + GSAP `ScrollTrigger` (static stacked page under `prefers-reduced-motion`).
   - Six chapters ([`chapters.ts`](src/about/chapters.ts)) with `overflow: hidden` line-mask reveals (`0.9 s power4.out`, `0.08 s` stagger), [`EraBackground.tsx`](src/about/EraBackground.tsx) with teal multiply tint, horizontal rendered still strip, velocity-skew [`MovementMarquee.tsx`](src/about/MovementMarquee.tsx), desktop custom cursor ring, full-screen cream overlay menu in [`MarketingLayout.tsx`](src/layouts/MarketingLayout.tsx), and [`FeedbackForm.tsx`](src/about/FeedbackForm.tsx) with room chips and ink-drawn heart success state.

3. **Studio ("The Teal Desk" — `/app`, `/app/new`, `/app/:id/review`, `/app/:id/layouts`, `/app/:id/editor`, `/app/:id/export`):**
   - Fixed `100 dvh` desktop stage (`rf-v2-stage-lock` — zero desktop page scroll at `1440×900` and `1280×720`) rendered over a living sea-teal desk (`--rf-app-frame: #6DCABB`), `14 px` gutters, floating forest pill-rail ([`Rail.tsx`](src/app/Rail.tsx)), transparent `56 px` [`TopBar.tsx`](src/app/TopBar.tsx), desktop custom ring cursor ([`Cursor.tsx`](src/app/stage/Cursor.tsx)), and [`Magnetic.tsx`](src/app/stage/Magnetic.tsx) CTAs.
   - Living desk layers (`src/app/desk/`): zero-blur radial-gradient [`BlobField.tsx`](src/app/desk/BlobField.tsx), per-route camera-tweened [`WorldStill.tsx`](src/app/desk/WorldStill.tsx) (`public/world/world-{wide,house,room}.webp` via [`worldCamera.ts`](src/app/desk/worldCamera.ts)), single `30 fps` 2D speck + prop [`DeskCanvas.tsx`](src/app/desk/DeskCanvas.tsx), [`MovementTicker.tsx`](src/app/desk/MovementTicker.tsx), governed by [`MotionMode.tsx`](src/app/stage/MotionMode.tsx) (`Full` / `Calm` / `Off`), [`autoDegrade.ts`](src/app/motion/autoDegrade.ts), and Editor pointer-capture freeze (`.is-interacting`, resumes `300 ms` after `pointerup`).
   - Transitions & reveals (`src/app/motion/`): [`TransitionProvider.tsx`](src/app/motion/TransitionProvider.tsx) ("The Swing" camera tilt + diagonal wipe + `Esc`/click skip) & GSAP core [`reveals.ts`](src/app/motion/reveals.ts) (`line-mask`, `clip-path` band reveal, hairline draw, row stagger — zero `ScrollTrigger`, zero `Lenis`).
   - Screens: [`ProjectsHome.tsx`](src/app/pages/ProjectsHome.tsx) (paged arc of bobbing mini-planet islands + Noomo-style hairline list with pointer-following thumbnail), [`UploadDetect.tsx`](src/app/pages/UploadDetect.tsx) (tracing-paper drop sheet + mini-planets + breathing world detect), [`Review.tsx`](src/app/pages/Review.tsx) (`65% / 35%` sheets + 8-row paged schedule), [`Layouts.tsx`](src/app/pages/Layouts.tsx) (4 cream cards in one row + Compare modal), [`Editor.tsx`](src/app/pages/Editor.tsx) (`56 px Space Grotesk 300` score + ambient-low freeze), and [`Export.tsx`](src/app/pages/Export.tsx) (white `RF-01` sheet + sparkle burst).
   - FastAPI client and offline fallback/mock mode live in [`src/api/`](src/api/client.ts); backend contract gaps are documented in [`docs/backend-gaps.md`](docs/backend-gaps.md). Scoring formulas (`src/utils/scoring.ts`), `ProjectContext` state shape, and `roomfit_ai_project_v1` remain preserved.

4. **Internal Model Lab (`/lab`, `/lab/drive`, `/lab/prepare`, `/lab/train`, `/lab/runs`, `/lab/runs/:runId`, `/lab/weights`):**
   - Same fixed-viewport stage in night-desk tokens (`--rf-lab-*`) with drifting night-aurora blobs ([`LabShell.tsx`](src/lab/LabShell.tsx)), strictly gated behind `VITE_ENABLE_LAB=true`; `/train` redirects to `/lab/drive` to preserve Google Drive OAuth callbacks.

5. **Backdrop Renderer (`/__backdrop?movement=<id>` — [`BackdropRenderPage.tsx`](src/pages/BackdropRenderPage.tsx) & [`scripts/render-backdrops.mjs`](scripts/render-backdrops.mjs)):**
   - Hidden route + Playwright script to render WebP stills into `public/backdrops/`.
