# RoomFit AI — AI Furniture Layout Optimizer

RoomFit AI lets users upload a room layout or floor plan, detects room dimensions, walls, doors, windows, and furniture, generates multiple constraint-optimized layout alternatives (**OR-Tools**) aligned with interior design patterns learned from your Google Drive image collection, and lets you drag and drop furniture interactively in a **Three.js 3D room**.

---

## Project Structure

```text
roomfit-ai/
├── frontend/                   # React + TypeScript + Tailwind + Three.js
│   └── src/
│       ├── api/client.ts       # FastAPI client (inference, layout optimizer, project save)
│       ├── components/
│       │   ├── ThreeRoomEditor.tsx   # Interactive Three.js WebGL 3D cutaway room editor
│       │   ├── RoomCanvas.tsx        # 2D architectural & 3D isometric SVG renderer
│       │   ├── MovementSelector.tsx  # 20 historical/modern design movements
│       │   └── TopNav.tsx
│       └── pages/
│           ├── UploadPage.tsx        # Upload room layout / floor plan
│           ├── ReviewPage.tsx        # Verify detected dimensions, doors, windows & furniture
│           ├── LayoutsPage.tsx       # Multiple scored alternatives (Movement, Light, Space)
│           ├── EditorPage.tsx        # Interactive Three.js 3D & 2D Plan editor
│           └── ExportPage.tsx        # PNG / PDF / share export
├── backend/                    # Python FastAPI + SQLite + Google Drive API + OR-Tools
│   ├── main.py                 # API endpoints + automatic background Drive pattern sync
│   ├── drive_service.py        # Google Drive OAuth 2.0, Service Account & public-folder client
│   ├── optimizer.py            # OR-Tools CP-SAT constraint layout generator & scorer
│   ├── database.py             # SQLite persistence
│   └── config.py
├── ml/                         # ML pattern learning, YOLOv8 detection & training pipeline
│   ├── drive_pattern_learner.py # Unsupervised KMeans + NearestNeighbors design & spatial pattern learner
│   ├── dataset_prep.py         # Image validation, 80/10/10 split & OpenCV augmentation
│   ├── train_yolo.py           # YOLOv8 detector trainer (when labeled annotations exist)
│   ├── infer_yolo.py           # Floor plan geometry & furniture detector
│   └── colab_train_roomfit.ipynb
├── data/                       # Local storage (raw Drive images, learned models, SQLite DB)
├── requirements.txt
└── .env.example
```

---

## 1. Setup

### Backend (FastAPI + Pattern Learner + OR-Tools)
```powershell
cd C:\Users\DELL\.gemini\antigravity\scratch\roomfit-ai
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn backend.main:app --reload --port 8000
```

### Frontend (React + Three.js)
```powershell
cd C:\Users\DELL\.gemini\antigravity\scratch\roomfit-ai\frontend
npm install
npm run dev
```

Open **http://localhost:5173/upload**.

---

## 2. Learning Designs & Patterns from Your Google Drive Folder

The website stays focused on the 5-step room optimization workflow (`Upload → Review → Layouts → Edit → Export`). All Google Drive dataset syncing and pattern learning run automatically in the backend against folder `1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q`:

1. **Authenticate Drive** (once) using OAuth 2.0 (`backend/credentials/client_secrets.json`), a Service Account (`GOOGLE_SERVICE_ACCOUNT_FILE`), or by sharing the folder as **Anyone with the link**.
2. **Automatic Pattern Learning**:
   - On backend startup (or via `python -m ml.drive_pattern_learner --folder 1u8GsKkzyfLp6TPnJb26pICr1FXTZ0z_Q`), `ml/drive_pattern_learner.py` downloads all images from your Drive folder, extracts dominant palettes, brightness/daylight distribution, symmetry, edge/wall alignment, and open-center spatial ratios, clusters the design styles, and saves `data/models/drive_patterns.json` + `data/models/drive_pattern_index.joblib`.
   - Whenever a user uploads a floor plan on `/upload`, `POST /api/infer` matches it against the learned Drive design patterns to recommend the matching movement finish and layout archetype automatically, and `backend/optimizer.py` prioritizes layout alternatives matching those learned spatial patterns.
