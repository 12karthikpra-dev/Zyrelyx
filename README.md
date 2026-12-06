# RoomFit AI — AI Floor Plan & Furniture Layout Optimizer

RoomFit AI lets users upload a floor plan or room image, detect walls, doors, windows, and furniture with a custom-trained **YOLOv8** model, generate constraint-optimized layout alternatives (**OR-Tools**), style them across **20 architectural design movements**, and fine-tune furniture interactively in a **Three.js 3D editor**.

---

## Project Structure

```text
roomfit-ai/
├── frontend/                   # React + TypeScript + Tailwind + Three.js
│   ├── src/
│   │   ├── api/client.ts       # FastAPI backend client
│   │   ├── components/
│   │   │   ├── ThreeRoomEditor.tsx   # Interactive Three.js WebGL 3D room editor
│   │   │   ├── RoomCanvas.tsx        # 2D architectural & 3D isometric SVG renderer
│   │   │   ├── MovementSelector.tsx  # 20 historical/modern design movements
│   │   │   └── TopNav.tsx
│   │   └── pages/
│   │       ├── UploadPage.tsx        # Floor plan upload + YOLO/OpenCV inference
│   │       ├── ReviewPage.tsx        # Dimension & furniture detection review
│   │       ├── LayoutsPage.tsx       # 4 scored layout alternatives + Compare
│   │       ├── EditorPage.tsx        # 3D Three.js / 2D Plan interactive workspace
│   │       ├── ExportPage.tsx        # PNG / PDF / share export
│   │       └── TrainPage.tsx         # Google Drive sync, dataset prep & YOLOv8 trainer
├── backend/                    # Python FastAPI + SQLite + Google Drive API + OR-Tools
│   ├── main.py                 # REST endpoints (/api/drive, /api/dataset, /api/train, /api/infer, /api/layouts)
│   ├── drive_service.py        # Google Drive OAuth 2.0, Service Account & public-folder client
│   ├── optimizer.py            # OR-Tools CP-SAT constraint layout generator & scorer
│   ├── database.py             # SQLite persistence (projects, datasets, training_runs)
│   └── config.py
├── ml/                         # Dataset validation, augmentation, YOLOv8 training & inference
│   ├── dataset_prep.py         # Corrupt/tiny/duplicate checks, YOLO/COCO/VOC parser, 80/10/10 split, OpenCV augment
│   ├── train_yolo.py           # Transfer learning trainer + live epoch metric callbacks + test eval
│   ├── infer_yolo.py           # YOLOv8 inference -> scaled room dimensions & openings
│   └── colab_train_roomfit.ipynb # Ready-to-run Google Colab GPU training notebook
├── data/                       # Local storage (gitignored except .gitkeep)
│   ├── raw/                    # Downloaded Drive datasets
│   ├── processed/              # Validated, split (80/10/10), augmented datasets + data.yaml
│   ├── models/                 # Trained YOLOv8 checkpoints (roomfit_best.pt)
│   └── uploads/                # Uploaded floor plans for inference
├── requirements.txt
└── .env.example
```

---

## 1. Setup

### Prerequisites
- **Node.js** 18+ and **npm**
- **Python** 3.10–3.12 (with `pip`)
- Optional: **NVIDIA CUDA GPU** for fast local training (or use `ml/colab_train_roomfit.ipynb` on Google Colab)

### Backend Setup (FastAPI + ML)

```powershell
cd C:\Users\DELL\.gemini\antigravity\scratch\roomfit-ai
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn backend.main:app --reload --port 8000
```

### Frontend Setup (React + Three.js)

```powershell
cd C:\Users\DELL\.gemini\antigravity\scratch\roomfit-ai\frontend
npm install
npm run dev
```

Open **https://zyrelyx-roomfit.netlify.app/** for the room optimizer, or **https://zyrelyx-roomfit.netlify.app/** for the Google Drive dataset & YOLOv8 training studio.

---

## 2. Google Drive Authentication

RoomFit AI supports three ways to access your Drive dataset folder (`1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q`):

### Option A — OAuth 2.0 (Recommended for personal Google Drive)
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable the **Google Drive API**.
3. Under **APIs & Services → Credentials**, create an **OAuth 2.0 Client ID** (Application type: **Web application**).
4. Add `http://localhost:8000/api/drive/oauth/callback` as an **Authorized redirect URI**.
5. Download the JSON file and save it as `backend/credentials/client_secrets.json` (or point `GOOGLE_OAUTH_CLIENT_SECRETS` in `.env` to it).
6. On the **Train model** page (`/train`), click **Connect Google Drive (OAuth)** to sign in.

### Option B — Service Account
1. Create a Service Account in Google Cloud Console and download its JSON key.
2. Set `GOOGLE_SERVICE_ACCOUNT_FILE=./backend/credentials/service-account.json` in `.env`.
3. Share your Drive folder with the service account's `client_email` (`Viewer` access).

### Option C — Public Folder Link Fallback
If your folder is shared as **Anyone with the link**, you can paste the folder link directly on `/train` without setting up OAuth (or optionally set `GOOGLE_DRIVE_API_KEY` in `.env` for higher rate limits).

---

## 3. Dataset Labeling & Training Workflow

1. **Inspect & Download Drive Folder (`/train`):**
   - Paste your folder link (`https://drive.google.com/drive/folders/1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q`) and click **Inspect folder** → **Download to backend**.
   - RoomFit AI automatically detects whether labels exist (`YOLO .txt`, `COCO .json`, or `Pascal VOC .xml`).
   - If your folder currently has `.jpg` images only (no labels), the UI reports the missing labels and guides you to annotate them in **Roboflow**, **CVAT**, or **Label Studio** using these classes:
     `wall, door, window, bed, sofa, table, chair, wardrobe, desk` (plus any custom classes in your labels).
   - Once annotated, upload your exported `.zip` / `.json` labels directly in `/train` (or place them in your Drive folder).
2. **Validate, Split & Augment (`/train` or CLI):**
   - Checks every image for corruption, tiny dimensions (`< 128px`), and exact/perceptual duplicates.
   - Splits valid labeled images **80% train / 10% val / 10% test**, applies OpenCV augmentations (flip, 90°/180°/270° rotation, brightness/contrast, mild scale), and writes `data.yaml`.
3. **Train YOLOv8 (Local or Google Colab GPU):**
   - **Local:** Set `base_model`, `epochs`, `imgsz`, `batch_size` on `/train` and click **Start training** (or run `python -m ml.train_yolo --dataset <folder_id> --epochs 50`). Live epoch progress, loss curves, mAP@50, precision, and recall stream into the UI, and `best.pt` is saved under `data/models/`.
   - **Google Colab GPU:** Open `ml/colab_train_roomfit.ipynb` in Colab with a GPU runtime, run training, download `best.pt`, and upload it via **Upload Colab best.pt** on `/train`.
4. **Inference & 3D Optimization:**
   - Upload any floor plan on `/upload` → `POST /api/infer` runs your trained `roomfit_best.pt` (with an explicit OpenCV fallback notice before training).
   - Review detected dimensions and furniture on `/review`, generate OR-Tools constraint-optimized layouts on `/layouts`, and drag/rotate pieces live in the **Three.js 3D Editor** (`/editor`).
