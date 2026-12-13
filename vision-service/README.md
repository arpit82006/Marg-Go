# `vision-service` — YOLOv8 Road Hazard Detection Microservice

Computer-vision engine and Flask REST API (`http://127.0.0.1:5001`) for detecting urban road hazards (**potholes**, **surface cracks**, and **open manholes**) and streaming normalized spatial observations to the UTIS Express gateway.

---

## Folder Contents

* `server.py` — Flask + CORS microservice on port `5001` exposing health, CSV detections, and lazy YOLOv8 image inference endpoints.
* `app.py` — YOLOv8 object-tracking script (`road_model.pt`) capturing video/webcam frames and logging detections with GPS metadata to `detections.csv`.
* `requirements.txt` — Python runtime dependencies (`flask`, `flask-cors`, `pandas`, `ultralytics`, `opencv-python`).
* `train.py`, `merge.py`, `download_model.py`, `data.yaml` — YOLOv8 dataset preparation and model training helpers.
* `.vscode/settings.json` — Configures VS Code Python tooling to resolve `.venv/Scripts/python.exe`.

---

## Python `.venv` Setup & Running

```powershell
cd vision-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python server.py
```

The server starts on **`http://127.0.0.1:5001`** (`debug=False`).

---

## Standardized `detections.csv` Schema

New detections logged by `app.py` use a standardized 6-column CSV schema:

```csv
timestamp,track_id,hazard_type,confidence,lat,lon
```

* `server.py` safely parses both the standardized 6-column format (with or without a header row) and legacy 5-column rows (`timestamp,track_id,hazard_type,lat,lon`), automatically defaulting missing `confidence` values to `0.80`.
* Invalid coordinates fall back cleanly without raising `KeyError` crashes.

---

## Port `5001` API Endpoints

### `GET /api/vision/health`
Returns service readiness and active CSV record count:
```json
{
  "status": "ok",
  "model": "road_model.pt",
  "detections_count": 50
}
```

### `GET /api/vision/detections`
Reads `detections.csv` and returns normalized hazard observations (`pothole` / `crack` mapped to `'pothole'`, `open_manhole` mapped to `'infrastructure'`):
```json
{
  "status": "ok",
  "count": 50,
  "detections": [
    {
      "id": "VIS-0001",
      "hazard_type": "pothole",
      "mapped_type": "pothole",
      "lat": 18.512096,
      "lng": 73.851943,
      "confidence": 0.8,
      "severity": "high",
      "timestamp": "2026-09-26T17:07:54Z",
      "track_id": 1
    }
  ]
}
```

### `POST /api/vision/infer`
Accepts a `multipart/form-data` upload with an `image` file field (and optional `lat`, `lng`, `conf` form fields). Lazily loads `road_model.pt` on first inference call so `GET /api/vision/detections` works without loading PyTorch into memory upfront, and returns `{ status, model, count, boxes, detections }`.
