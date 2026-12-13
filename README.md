# Urban Transport Intelligence System (UTIS)

An end-to-end 2-day rapid-build prototype combining Pune (**PMPML**) municipal transit telemetry with **YOLOv8** computer-vision road-hazard intelligence inside a unified command dashboard.

---

## What It Does

* **Real PMPML Transit Network:** Loads and renders **346 PMPML GTFS bus routes** (with directional shapes and headsigns) alongside aligned stop, corridor, traffic, and passenger demand datasets.
* **Unified Live Fleet Monitoring:** Tracks vehicle status (`On Time`, `Delayed`, `Critical`, `Maintenance`, `Offline`) from a single source of truth across the sidebar badge, KPI summaries, map markers, and fleet table.
* **AI Road-Hazard Detection:** Detects road anomalies—such as **potholes**, **surface cracks**, and **open manholes**—from video streams or uploaded road images, plots them on the Pune GIS map, and feeds real-time activity logs.

---

## How It Works

The workspace is structured into two cleanly decoupled modules forming a 3-tier local runtime:

1. **`./vision-service` (`http://127.0.0.1:5001`):** Python + Flask microservice powered by Ultralytics **YOLOv8** (`road_model.pt`) and OpenCV. It logs road-hazard detections and runs on-demand optical inference on uploaded road images.
2. **`./utis-platform` Express Gateway (`http://localhost:5000`):** Node.js/Express API serving PMPML GTFS routes and transit telemetry while proxying and normalizing Vision detections (`/api/observations` and `/api/observations/infer`), automatically falling back to static JSON data if `./vision-service` is offline.
3. **`./utis-platform` React Dashboard (`http://localhost:5173`):** React 19 + TypeScript + Vite command portal featuring interactive Leaflet GIS maps, Chart.js analytics, and an interactive **Scan Road Image** drawer that plots newly detected hazards straight onto the live map.

---

## Tech Stack

* **Frontend:** React 19, TypeScript, Vite, Leaflet, Chart.js, Lucide React
* **API Gateway:** Node.js, Express
* **Vision & ML Service:** Python, Flask, Ultralytics YOLOv8, OpenCV, Pandas

---

## How to Run Everything

Open three terminals from the repository root (`.`):

### 1. Start the Python Vision Microservice (`:5001`)

```powershell
cd ./vision-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python server.py
```

### 2. Start the UTIS Express Gateway (`:5000`)

```powershell
cd ./utis-platform
npm install --prefix backend
npm run dev:backend
```

### 3. Start the React Dashboard (`:5173`)

```powershell
cd ./utis-platform
npm install --prefix frontend
npm run dev
```

*(Optional)* If you place raw PMPML GTFS files (`routes.txt`, `trips.txt`, `shapes.txt`) in `./utis-platform/data/gtfs/`, regenerate the preprocessed route JSONs with:

```powershell
cd ./utis-platform
npm run preprocess:gtfs
```

Open **`http://localhost:5173`** in your browser to access the UTIS dashboard.

---

## Live Deployment (Vercel)

The React + Vite frontend (`./utis-platform/frontend`) deploys standalone on Vercel without requiring local Express (`:5000`) or Python (`:5001`) servers:

* **Vercel Root Directory:** `utis-platform/frontend`
* **Build & Output:** `npm run build` → `dist` (configured in `./utis-platform/frontend/vercel.json` with SPA client-side routing rewrites `/(.*) -> /index.html`).
* **Bundled Transit Data:** `./utis-platform/frontend/public/data/pmpml-routes.json` is tracked and bundled so all **346 PMPML GTFS routes** render out of the box.
* **Optional `VITE_API_BASE_URL`:** Leave unset on Vercel to run cleanly on bundled fleet, demand, traffic, and observation datasets without failed API console errors; set it to a hosted UTIS Express gateway URL (`https://.../api`) to enable live telemetry and **Scan Road Image** inference.

---

## Module Documentation

* **[`./utis-platform/README.md`](./utis-platform/README.md)** — React 19 UI architecture, GTFS preprocessing (`preprocess-gtfs.mjs`), Express gateway endpoints, Vite `/api` proxy configuration, and unified fleet statistics.
* **[`./vision-service/README.md`](./vision-service/README.md)** — Python `.venv` environment setup, YOLOv8 model inference, standardized `detections.csv` schema, and port `5001` API contracts.
