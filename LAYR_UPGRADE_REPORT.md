# LAYR Upgrade Report

**Repository:** `https://github.com/12karthikpra-dev/Zyrelyx` (`roomfit-ai`)  
**Live Deployment:** `https://layr-roomfit.onrender.com/`  
**Date:** 2026-12-27

## 1. Executive Summary

We completed a full architecture audit and implemented **P0–P2** upgrades to eliminate hardcoded/misleading backend responses, build an authoritative computational-geometry and occupancy-grid scoring engine, connect the active frontend to the real backend with stale-response guards and explicit fallback labeling, unify canonical style counts (30), upgrade structured conversational actions, refine customer-facing copy, and add a protected developer diagnostics endpoint and UI panel.

## 2. Modified & Created Files

### Created
- [docs/ARCHITECTURE_AUDIT.md](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/docs/ARCHITECTURE_AUDIT.md) — Full Phase 1 architecture audit & remediation record
- [backend/spatial_engine.mjs](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/backend/spatial_engine.mjs) — Authoritative metres-based computational geometry, SAT rotated-box validation, 10 cm occupancy-grid BFS scoring, raycast estimated daylight, 8-criterion normalized scoring, 6-strategy candidate generator (30–60 candidates), diversity filtering, infeasibility diagnosis, and generation metadata
- [src/lab/Diagnostics.tsx](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/src/lab/Diagnostics.tsx) — Developer diagnostics panel displaying live backend telemetry and last generation trace without exposing credentials or images
- [tests/spatial-engine.test.mjs](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/tests/spatial-engine.test.mjs) — 10 automated unit/regression tests covering geometry, SAT overlaps, L-shaped polygons, door swings, window daylight occlusion, locked items, oversized/infeasible rooms, empty rooms, and budget scoring
- `LAYR_UPGRADE_REPORT.md` — This report

### Modified
- [backend/server.mjs](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/backend/server.mjs) — Replaced all hardcoded layout/score/training/eval values with `spatial_engine.mjs`, added optional `PYTHON_OPTIMIZER_URL` forwarding, upgraded `/api/ai/prompt-edit` to structured validated `actions`, made `/api/datasets/catalog` honest about `active_in_inference`, added `/api/diagnostics`
- [backend/optimizer.py](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/backend/optimizer.py) — Replaced hardcoded `c_score=86`/`mv_acc=88`/`mat_score=86`/`pref_score=88` with real 10 cm BFS occupancy-grid circulation and dynamic alignment metrics
- [backend/dataset_catalog.py](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/backend/dataset_catalog.py) — Corrected canonical movement count (`20` → `30`) and added `active_in_inference`
- [render.yaml](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/render.yaml) — Pointed `layr-roomfit` `VITE_API_URL` to `https://layr-api.onrender.com` and declared `PYTHON_OPTIMIZER_URL` and `DIAGNOSTICS_TOKEN`
- [.env.example](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/.env.example) — Documented `PYTHON_OPTIMIZER_URL` and `DIAGNOSTICS_TOKEN` (variable names only, no secret values)
- [src/api/types.ts](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/src/api/types.ts) — Added `GenerationMetadata` and extended `BackendLayoutResponseItem`
- [src/api/client.ts](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/src/api/client.ts) — Added request timeouts, transient retries, `scoreLayout`, `validateLayout`, and `getDiagnostics`
- [src/context/ProjectContext.tsx](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/src/context/ProjectContext.tsx) — Connected `generateLayouts()` to `apiClient.generateLayouts()` with `AbortController` + monotonic `genRequestIdRef` stale-response guard, `isGeneratingLayouts`, `generationError`, `lastGenerationMeta`, and explicitly labeled `local-offline-fallback`
- [src/app/pages/Editor.tsx](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/src/app/pages/Editor.tsx), [src/app/pages/Layouts.tsx](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/src/app/pages/Review.tsx), [src/app/TopBar.tsx](file:///C:/Users/DELL/.gemini/antigravity/scratch/roomfit-ai/src/app/TopBar.tsx) — Replaced technical jargon (`Verify Geometry` → `Confirm Your Room`, `Spatial Options` → `Your Layouts`, `Change class` → `Change Furniture Type`, `3D Iso` → `3D Overview`, `3D Real` → `Realistic View`, `Match AI` → `Find My Style`, `OR-Tools solver` → `Smart layout engine`, `AI: PolyHaven` → `Studio Live`)

## 3. Verified Test & Integration Results

### Spatial Engine Unit Suite (`node --test tests/spatial-engine.test.mjs`)
- **Result:** `10 / 10 passed` in `402.6 ms`
- Verified: small bedroom, large living room distinct strategies, empty room, L-shaped polygon clipping, rotated SAT overlap rejection, entrance door-swing blocking invalidation, window daylight occlusion reducing estimated daylight score, locked furniture immutability, infeasible/oversized room reporting (no invalid layout returned as valid), and budget compatibility scoring.

### Live Node Backend API Probe (`backend/server.mjs`)
- `/api/health` → `engine: "layr-spatial-engine-2.0.0"`, `canonical_styles_count: 30`
- `/api/train/runs` → `runs: []` (no fabricated `completed` / `map50: 0.89` records)
- `/api/diagnostics` → `activeInInference: ["polyhaven-ambientcg", "furniture-refs-75"]`, `hasApiKeyLeak: false`
- `/api/ai/prompt-edit` → `"Keep my sofa and paint walls olive green under ₹40,000"` returned structured actions `["LOCK_ITEM", "CHANGE_COLOR", "UPDATE_BUDGET"]`
- `/api/layouts/generate` → `5` valid distinct layouts from `48` evaluated candidates in **`78 ms`**

## 4. Dataset Utilization Honesty Status

| Resource | Status in Runtime |
|---|---|
| `polyhaven-ambientcg` | **Active** (CC0 texture/HDRI lookup with caching) |
| `furniture-refs-75` | **Active** (curated furniture references mapped across 30 canonical styles) |
| Kaggle datasets (`cubicasa5k`, `houzz-captions`, `cvc-fp`, `interior-design-styles`, etc.) | **Registered / Not loaded in Node runtime** (honestly marked `active_in_inference: false` until trained artifacts are verified and loaded) |
| Hugging Face ControlNet (`controlnet-seg-room`, `controlnet-layout`) | **Reference only / Not loaded in Node runtime** |
| `3D-FRONT` / `3D-FUTURE` / `ADE20K` / `Hypersim` | **Reference schema** |

## 5. Remaining Limitations & Manual Configuration

1. **Python Runtime Not Installed Locally:** Only the Windows Store `python.exe` stub is present on this machine, so `backend/optimizer.py` (OR-Tools CP-SAT) and `pytest` could not be executed locally. `backend/server.mjs` seamlessly handles production requests via `layr-spatial-engine-2.0.0` and will automatically forward to `PYTHON_OPTIMIZER_URL` if a FastAPI OR-Tools container is deployed.
2. **Optional Diagnostics Auth:** Set `DIAGNOSTICS_TOKEN` in Render env vars to require `x-diagnostics-token` on `/api/diagnostics` in production.
3. **Production Deployment Not Mutated:** Changes are saved locally in `roomfit-ai`; push/deploy to Render only when ready.
4. **Further Incremental Roadmap (not blocking P0–P2):** GLTF/Draco/KTX2 asset pipeline with persistent Supabase model storage, full OpenCLIP + pgvector retrieval index built offline, and Playwright visual regression suite against live deployed URL.
