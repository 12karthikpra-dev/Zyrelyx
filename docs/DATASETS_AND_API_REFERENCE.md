# LAYR Datasets & API Configuration Reference

All datasets, training runs, and Edge API endpoints powering **LAYR** (`Imagine It. Arrange It. Live It`).

> **Security Note:** Never commit private server secrets (`KAGGLE_API_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_DRIVE_API_KEY`) into source control. Configure them via Supabase Edge Secrets or local environment variables.

## 1. Datasets Registry

| Dataset ID | Source / Link | Records / Images | Label Format | Role |
|---|---|---:|---|---|
| `hf-victorzarzu-prompt-edit` | Hugging Face: `victorzarzu/interior-design-prompt-editing-dataset-train` (`load_dataset`) | 4,259 pairs (500 streamed + 65 visual vectors) | `prompt-edit-image-pair` | Instruction-guided room edit action parsing & ControlNet style logits (`hf_prompt_editing_controlnet.json`). |
| `kaggle-houzz-captions` | Kaggle: `joox1113/interior-room-images-captions-houzz` (`kagglehub.dataset_download`) | 13,731 captions (36 sampled JPGs) | `houzz-room-caption-pairs` | Room-type captions across 6 interior categories & calibration priors (`kaggle_houzz_priors.json`). |
| `hf-controlnet-seg-room` | Hugging Face Model: `BertChristiaens/controlnet-seg-room` | Pretrained ControlNet (ADE20K) | `diffusers-controlnet-rgb` | Semantic segmentation conditioning across 15 room types & ~30 styles. |
| `hf-controlnet-layout` | Hugging Face Model: `kujiale-ai/controlnet-layout` (`control_v1_sd15_layout_fp16`) | Pretrained ControlNet (7-ch) | `diffusers-controlnet-7ch-layout` | Structural depth + normal + segmentation ControlNet preserving walls, floors, and ceilings. |
| `hf-ellljoy-interior-design` | Hugging Face: `ellljoy/interior-design` (`hf://datasets/ellljoy/interior-design/data/train-00000-of-00001-dda5b1ba796822a6.parquet` & Croissant JSON-LD `https://huggingface.co/api/datasets/ellljoy/interior-design/croissant`) | 60 (30 paired records) | `huggingface-croissant-image-condition-prompt` | Wireframe conditions, aesthetic style centroids, and open-center / symmetry dynamics. |
| `kaggle-mazharrehan-floorplan` | Kaggle: `mazharrehan/floorplan` | 308 | `json-room-metadata` | Plot area, room proportions, and bounds calibration. |
| `kaggle-cvc-fp` | Kaggle: `iamdebasishdas/cvc-fc` | 122 | `coco` | Wall, door, and window detection priors. |
| `kaggle-fatima-floorplan` | Kaggle: `fatimaazfarziya/floorplan` | 39,685 | Unlabeled floor plans | Large-volume structural wall layout examples. |
| `kaggle-interior-design-styles` | Kaggle: `stepanyarullin/interior-design-styles` | 133 | `folder-classes` | 24-D color & style centroid vectors across movements. |
| `kaggle-cubicasa5k` | Kaggle: `qmarva/cubicasa5k` | 35 (sampled SVGs) | `svg-semantic-polygons` | Architectural symbol & fixed furniture priors. |
| `kaggle-5datasets` | Unified 5-Dataset Prior | 40,283 | `coco+svg+json+style-folders` | Consolidated Kaggle + HF classifier priors. |
| `1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q` | Google Drive Reference Folder (`https://drive.google.com/drive/folders/1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q`) | Sync target | Reference imagery | Floorplan & style reference sync via `/api/drive/*`. |
| `public/furniture-refs/*.jpg` | Third-party interior websites (Catalog reference only) | 75 curated photos | 8 categories | Displayed in Studio cards with third-party reference attribution. |

## 2. API Endpoints & Environment Variables

- **Supabase Project URL:** `https://hsquurhbgakixldpcbav.supabase.co`
- **Edge Function Base URL:** `https://hsquurhbgakixldpcbav.supabase.co/functions/v1/roomfit-api`
- **Public Client Key (`VITE_SUPABASE_PUBLISHABLE_KEY`):** `sb_publishable__x2eaKaTaWy-tFTvjEd97g_HWRo1BSc`
- **Required Server / Training Env Vars (stored outside Git):**
  - `KAGGLE_API_TOKEN` — Kaggle Dataset Download API bearer token
  - `SUPABASE_SERVICE_ROLE_KEY` — Supabase Edge Runtime admin key
  - `GOOGLE_DRIVE_API_KEY` — Optional Google Drive API v3 key (falls back to public folder view when unset)

### Active Edge Routes

- `GET /api/health`
- `GET /api/kaggle/models` & `GET /api/hf/models` (includes `prompt_editing_controlnet_url`, `houzz_priors_url`, `controlnet_models`)
- `POST /api/kaggle/classify-style` & `POST /api/hf/predict-dynamics`
- `POST /api/ai/prompt-edit` (parses room editing prompts using `controlnet-seg-room` & `controlnet-layout` conditioning)
- `POST /api/cad/fetch` (supports `.dwj`, `.dwg`, `.dxf`, `.svg`, images, and Google Drive share URLs)
- `POST /api/infer`
- `GET` / `POST /api/projects`
- `POST /api/drive/inspect`
