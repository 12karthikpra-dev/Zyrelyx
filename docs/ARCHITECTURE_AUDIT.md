# LAYR Architecture Audit

**Audit Date:** 2026-12-27  
**Repository:** `https://github.com/12karthikpra-dev/Zyrelyx` (local path: `roomfit-ai`)  
**Live URL:** `https://layr-roomfit.onrender.com/`

## 1. Deployed Architecture vs Repository Reality

| Layer | File / Config | Actual Behavior Identified During Audit |
|---|---|---|
| **Deployed Frontend** | `render.yaml` (`layr-roomfit`, static) | Builds root `src/` via `npm ci && npm run build` and publishes `dist/`. Note: a separate legacy `frontend/` directory exists in the repo and is disconnected. |
| **Frontend API Target** | `render.yaml` (`VITE_API_URL`) | Points to `https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api` — **NOT** the Render `layr-api` Node service or Python FastAPI service. |
| **Render API Service** | `render.yaml` (`layr-api`, node) | Runs `node backend/server.mjs` on port `PORT`. |
| **Python Optimization Service** | `backend/main.py` + `backend/optimizer.py` | Completely **disconnected** from `render.yaml` and the active frontend workflow. Uses OR-Tools CP-SAT when installed. |
| **Layout Generation Flow** | `src/context/ProjectContext.tsx` | Calls `buildPresetLayouts()` → `generateArchitecturalLayouts()` purely in the browser. `apiClient.generateLayouts()` is never called during normal layout generation. |

## 2. Critical Problems Identified

### P0 — Hardcoded & Misleading Backend Responses (`backend/server.mjs`)
1. **`POST /api/layouts/generate` (lines 692–715):** Simply clamps item coordinates to `[0.45, dim-0.45]` and returns **one** layout with hardcoded `metrics: { movement: 93, light: 94, space: 90, total: 91 }`.
2. **`POST /api/layouts/score` (lines 717–719):** Returns hardcoded `{ movement: 92, light: 93, space: 90, total: 91 }` regardless of room, items, or overlaps.
3. **`GET /api/kaggle/models` & `GET /api/hf/models` (lines 371–374):** Return fabricated `training_runs` with `status: 'completed'` and `created_at: new Date().toISOString()`.
4. **`GET /api/train/runs` (lines 431–452):** Returns a fabricated completed training run with fake `best_metrics: { map50: 0.89 }`.
5. **`POST /api/ai/visual-evaluate` (line 679):** Returns hardcoded `aestheticScore: 86` when Gemini is unavailable or consent is not granted.
6. **`POST /api/layouts/optimize` & `POST /api/layouts/validate` (lines 911–932):** Only checks simple axis-aligned out-of-bounds without rotation, overlap, polygon, or door-swing checks.
7. **`POST /api/design/recommend` (line 943):** Returns hardcoded `score: 88`.

### P0 — Scoring & Optimizer Deficiencies
1. **Python `backend/optimizer.py`:** `score_layout()` hardcodes `c_score = 86`, `mv_acc = 88`, `mat_score = 86`, `pref_score = 88` regardless of inputs. Space score is almost entirely a function of total furniture footprint (`used_area / room_area`), so distinct arrangements receive near-identical scores.
2. **No Occupancy Grid Analysis:** Neither `backend/server.mjs` nor `backend/optimizer.py` performs BFS/flood-fill circulation or connected open-area analysis.
3. **No Height-Aware Daylight Raycasting:** Lighting checks only test proximity to a window wall without ray visibility, height occlusion, or desk glare risk.
4. **Inconsistent Style Count References:** `src/types/roomfit.ts` defines **30** canonical movements (`CANONICAL_MOVEMENT_IDS`), while `backend/dataset_catalog.py` states "20 canonical interior movements" and docs/UI mix references to 17/20/30.

### P1 — Dataset Utilization Honesty
- `backend/server.mjs` and `backend/dataset_catalog.py` mark datasets as `status: 'trained'`, `lifecycleStage: 'trained'`, or `'active-api'` simply because `KAGGLE_API_TOKEN` or `HF_TOKEN` is set or URLs exist.
- No distinction is made between *registered metadata*, *reachable API*, and *actually loaded artifacts contributing to inference*.

### P1 — Async State & Fallback Transparency
- `ProjectContext.tsx` generates layouts synchronously on the client with no backend call, no abort/stale-response protection, and no generation metadata (`generationId`, `engine`, `fallbackUsed`, `candidateCount`, `durationMs`).

### P2 — Customer-Facing Terminology
- Technical labels appear in customer UI (`Verify Geometry`, `Spatial Options`, `Change Class`, `3D ISO`, `3D Real`, `Envelope`, `Match AI`).

## 3. Remediation Plan Executed

1. Build authoritative `backend/spatial_engine.mjs` (metres, 10 cm occupancy grid, Layer A hard geometry, Layer B room-type ergonomics, 8-criterion normalized scoring, 6-strategy distinct candidate generation, diversity filtering, explainable reasons, full generation metadata).
2. Remove all hardcoded scores, fake training runs, and misleading dataset statuses from `backend/server.mjs` and `backend/dataset_catalog.py`.
3. Add optional `PYTHON_OPTIMIZER_URL` forwarding in `backend/server.mjs` so Python FastAPI/OR-Tools seamlessly plugs in when deployed, while transparently reporting the active engine.
4. Upgrade `backend/optimizer.py` with occupancy-grid scoring, normalized weights, `budget-friendly` strategy, and generation metadata.
5. Connect `src/context/ProjectContext.tsx` to `apiClient.generateLayouts()` with stale-response guards, explicit offline fallback labeling, and metadata tracking.
6. Upgrade `src/utils/scoring.ts` with matching occupancy-grid & height-aware daylight scoring for instant client drag recalculations and offline fallback parity.
7. Align style counts dynamically to `DESIGN_MOVEMENTS.length` (30), refine customer-facing labels, and add `/api/diagnostics` + Lab Diagnostics view.
8. Add automated regression tests (`tests/spatial-engine.test.mjs`) and verify production build (`npm run build`).
