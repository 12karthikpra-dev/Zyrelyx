# Backend Gaps & API Assumptions

This file tracks endpoints, response shapes, and missing backend features observed during Pre-Flight (`backend/` and `ml/` are not present in this workspace; `http://localhost:8000` is currently offline).

## 1. Missing / Unverified Endpoints in Current Workspace

| Area | Endpoint / Feature | Status | UI Behaviour |
| --- | --- | --- | --- |
| **Delete Project** | `DELETE /api/projects/{id}` | Missing in backend spec | Delete button rendered visibly disabled with tooltip `"needs backend"`. |
| **Get Project by ID** | `GET /api/projects/{id}` | Missing in backend spec | Deep-linking `/app/:id/*` loads from list cache or `roomfit_ai_project_v1` fallback; marked `"needs backend"` where server fetch is expected. |
| **Authentication** | Auth / User Sessions for Studio & Lab | Missing in backend spec | Lab is hidden unless `VITE_ENABLE_LAB=true` (flagged as internal view only, not security). |
| **Detection Progress** | Streaming / WebSocket progress for `POST /api/infer` | Blocking HTTP call | UI shows honest indeterminate scanning state (`Reading your plan…` → `Looking for walls and openings…` → `Spotting furniture…`) with AbortController Cancel. |
| **Pixel-to-Metre Scale** | `scale_px_per_m` or real dimensions in `/api/infer` | Unverified (`ml/infer_yolo.py` absent) | Typed with `// TODO` in `src/api/types.ts`; Review provides an interactive two-point **Set scale** tool whenever real scale is absent. |
| **Drive OAuth Redirect** | Backend redirects to `FRONTEND_ORIGIN/train?drive_connected=1` | Route mismatch | Frontend adds a `<Navigate to="/lab?drive_connected=1" />` redirect from `/train` to `/lab` (or update backend `FRONTEND_ORIGIN/lab?drive_connected=1`). |

## 2. Assumed `/api/infer` Response Shape (`TODO` until `ml/infer_yolo.py` or sample JSON is supplied)

```ts
export interface InferDetectionBox {
  id: string;
  class_name: 'wall' | 'door' | 'window' | 'bed' | 'sofa' | 'table' | 'chair' | 'wardrobe' | 'desk';
  bbox_norm: [number, number, number, number]; // [x, y, w, h] normalized 0..1
  confidence?: number;
}

export interface InferResponse {
  image_width: number;
  image_height: number;
  scale_px_per_m?: number;
  dimensions_m?: { widthM: number; lengthM: number; heightM: number };
  detections: InferDetectionBox[];
}
```

## 3. Scoring Parity (`backend/optimizer.py` `score_layout` vs `src/utils/scoring.ts` `computeLayoutMetrics`)

Both scorers preserve identical base scoring constants (`space = 95 - |ratio - 0.30| * 85`, `-9` wall margin `< 0.08m`, `movement = 94`, `-14` overlap, `-4` gap `< 0.15m`, `light = 92`, `clamp 45..99`) and are kept unmodified per constraints. Three structural differences were verified by direct code comparison:

| Aspect | Backend `optimizer.py` `score_layout` | Frontend `scoring.ts` `computeLayoutMetrics` | Impact on Dashboard |
| --- | --- | --- | --- |
| **Door clearance distance** | Measures distance from item **center** to `(offsetRatio * room_w, room_l - 0.45 \| 0.45)` on first door (`< 1.0m` → `-10`). | Evaluates **all doors** using nearest point on furniture bounding box to opening center (`DOOR_CLEARANCE_M`). | Frontend catches corner/edge door collisions and left/right-wall doors accurately. |
| **Window daylight zone** | Checks `ay1 < 0.65` and `|x - wx| < ww * 0.6` on the **first window** (`-14` shelf / `-4` low). | Raycasts inward across **all four walls** (`WINDOW_PROXIMITY_M`, `WINDOW_SPAN_FACTOR`). | Multi-window presets (e.g. `nordic-living` West + North windows) differ by ~4–14 points in `light`. |
| **Opening & Dimension keys** | Uses `{ width, length, height }` and `offsetRatio` (`0..1`) + `widthCm`/`depthCm`. | Uses `{ widthM, lengthM, heightM }`, `offsetM` (m), and `widthM`/`depthM` (m). | Handled cleanly by `src/api/adapters.ts` (`fromBackendLayout` re-runs `computeLayoutMetrics` locally so Studio gauges stay consistent). |

