import csv
import math
import os
import time
from flask import Flask, jsonify, request
from flask_cors import CORS

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CSV_PATH = os.path.join(BASE_DIR, "detections.csv")
MODEL_FILENAME = "road_model.pt"
MODEL_PATH = os.path.join(BASE_DIR, MODEL_FILENAME)
DEFAULT_CONFIDENCE = 0.80
DEFAULT_PUNE_LAT = 18.5204
DEFAULT_PUNE_LNG = 73.8567

app = Flask(__name__)
CORS(app)

_yolo_model = None


def map_hazard_type(hazard_type: str) -> str:
    normalized = (hazard_type or "").strip().lower()
    if normalized in ("pothole", "crack", "cracks"):
        return "pothole"
    if normalized == "open_manhole":
        return "infrastructure"
    return "other"


def compute_severity(hazard_type: str, confidence: float) -> str:
    normalized = (hazard_type or "").strip().lower()
    if normalized == "open_manhole":
        return "critical" if confidence >= 0.70 else "high"
    if normalized == "pothole":
        return "high" if confidence >= 0.75 else "medium"
    if confidence >= 0.50:
        return "medium"
    return "low"


def _parse_float(value, fallback: float | None = None) -> float | None:
    try:
        parsed = float(value)
        if math.isfinite(parsed):
            return parsed
    except (TypeError, ValueError):
        pass
    return fallback


def _is_valid_coord(lat: float | None, lng: float | None) -> bool:
    return (
        lat is not None
        and lng is not None
        and -90.0 <= lat <= 90.0
        and -180.0 <= lng <= 180.0
    )


def build_observation(
    obs_id: str,
    hazard_type: str,
    lat: float,
    lng: float,
    confidence: float,
    timestamp: str,
    track_id,
) -> dict:
    clean_hazard = (hazard_type or "unknown").strip().lower()
    clean_conf = round(max(0.0, min(1.0, float(confidence))), 4)
    return {
        "id": obs_id,
        "hazard_type": clean_hazard,
        "mapped_type": map_hazard_type(clean_hazard),
        "lat": round(float(lat), 6),
        "lng": round(float(lng), 6),
        "confidence": clean_conf,
        "severity": compute_severity(clean_hazard, clean_conf),
        "timestamp": timestamp,
        "track_id": track_id,
    }


def load_observations() -> list[dict]:
    """
    Safely parses detections.csv whether it has a header row or is headerless,
    and whether rows use 5 columns (legacy: timestamp,track_id,hazard_type,lat,lon)
    or 6 columns (timestamp,track_id,hazard_type,confidence,lat,lon).
    """
    if not os.path.exists(CSV_PATH):
        return []

    observations: list[dict] = []
    header_map: dict[str, int] | None = None

    with open(CSV_PATH, mode="r", encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        for row_idx, raw_row in enumerate(reader):
            row = [cell.strip() for cell in raw_row]
            if not row or all(cell == "" for cell in row):
                continue

            # Detect optional header row
            first_lower = row[0].lower()
            if row_idx == 0 and first_lower in ("timestamp", "time"):
                header_map = {col.lower(): idx for idx, col in enumerate(row)}
                continue

            timestamp = ""
            track_id = None
            hazard_type = ""
            confidence = DEFAULT_CONFIDENCE
            lat = None
            lng = None

            if header_map and len(row) == len(header_map):
                timestamp = row[header_map.get("timestamp", 0)] if "timestamp" in header_map else ""
                if "track_id" in header_map:
                    track_raw = row[header_map["track_id"]]
                    track_id = int(track_raw) if track_raw.isdigit() else (track_raw or None)
                if "hazard_type" in header_map:
                    hazard_type = row[header_map["hazard_type"]]
                if "confidence" in header_map:
                    confidence = _parse_float(row[header_map["confidence"]], DEFAULT_CONFIDENCE)
                lat_col = "lat" if "lat" in header_map else "latitude"
                lng_col = "lon" if "lon" in header_map else ("lng" if "lng" in header_map else "longitude")
                if lat_col in header_map:
                    lat = _parse_float(row[header_map[lat_col]])
                if lng_col in header_map:
                    lng = _parse_float(row[header_map[lng_col]])
            elif len(row) >= 6:
                # 6-column format: timestamp,track_id,hazard_type,confidence,lat,lon
                timestamp = row[0]
                track_id = int(row[1]) if row[1].isdigit() else (row[1] or None)
                hazard_type = row[2]
                confidence = _parse_float(row[3], DEFAULT_CONFIDENCE)
                lat = _parse_float(row[4])
                lng = _parse_float(row[5])
            elif len(row) == 5:
                # Legacy 5-column format: timestamp,track_id,hazard_type,lat,lon
                timestamp = row[0]
                track_id = int(row[1]) if row[1].isdigit() else (row[1] or None)
                hazard_type = row[2]
                confidence = DEFAULT_CONFIDENCE
                lat = _parse_float(row[3])
                lng = _parse_float(row[4])
            else:
                continue

            if not _is_valid_coord(lat, lng) or lat is None or lng is None or not hazard_type:
                continue

            safe_confidence = DEFAULT_CONFIDENCE if confidence is None else confidence
            obs_id = f"VIS-{len(observations) + 1:04d}"
            observations.append(
                build_observation(
                    obs_id=obs_id,
                    hazard_type=hazard_type,
                    lat=lat,
                    lng=lng,
                    confidence=safe_confidence,
                    timestamp=timestamp,
                    track_id=track_id,
                )
            )

    return observations


def get_yolo_model():
    """Lazily loads road_model.pt only when inference is requested."""
    global _yolo_model
    if _yolo_model is not None:
        return _yolo_model

    if not os.path.exists(MODEL_PATH):
        raise FileNotFoundError(f"Model artifact '{MODEL_FILENAME}' not found at {MODEL_PATH}")

    from ultralytics import YOLO

    _yolo_model = YOLO(MODEL_PATH)
    return _yolo_model


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "service": "UTIS Road Hazard Vision API",
        "port": 5001,
        "endpoints": [
            "/api/vision/health",
            "/api/vision/detections",
            "/api/vision/infer",
        ],
    })


@app.route("/api/vision/health", methods=["GET"])
def vision_health():
    observations = load_observations()
    return jsonify({
        "status": "ok",
        "model": MODEL_FILENAME,
        "detections_count": len(observations),
    })


@app.route("/api/vision/detections", methods=["GET"])
def get_vision_detections():
    try:
        observations = load_observations()
        return jsonify({
            "status": "ok",
            "count": len(observations),
            "detections": observations,
        })
    except Exception as exc:
        return jsonify({"status": "error", "error": str(exc)}), 500


@app.route("/api/detections", methods=["GET"])
def get_legacy_detections():
    """Backwards-compatible endpoint using the safe CSV loader."""
    return get_vision_detections()


@app.route("/api/vision/infer", methods=["POST"])
def infer_road_hazards():
    if "image" not in request.files:
        return jsonify({"status": "error", "error": "Missing multipart 'image' file field."}), 400

    image_file = request.files["image"]
    image_bytes = image_file.read()
    if not image_bytes:
        return jsonify({"status": "error", "error": "Uploaded 'image' file is empty."}), 400

    parsed_conf = _parse_float(request.form.get("conf"), 0.25)
    conf_threshold = 0.25 if parsed_conf is None else parsed_conf
    parsed_lat = _parse_float(request.form.get("lat"), DEFAULT_PUNE_LAT)
    parsed_lng = _parse_float(request.form.get("lng"), DEFAULT_PUNE_LNG)
    if not _is_valid_coord(parsed_lat, parsed_lng) or parsed_lat is None or parsed_lng is None:
        lat, lng = DEFAULT_PUNE_LAT, DEFAULT_PUNE_LNG
    else:
        lat, lng = parsed_lat, parsed_lng

    try:
        import cv2
        import numpy as np

        np_buf = np.frombuffer(image_bytes, dtype=np.uint8)
        frame = cv2.imdecode(np_buf, cv2.IMREAD_COLOR)
        if frame is None:
            return jsonify({"status": "error", "error": "Unable to decode uploaded image."}), 400

        model = get_yolo_model()
        results = model.predict(source=frame, conf=conf_threshold, verbose=False)
    except ImportError as exc:
        return jsonify({
            "status": "error",
            "error": f"Vision inference dependencies missing: {exc}",
        }), 503
    except FileNotFoundError as exc:
        return jsonify({"status": "error", "error": str(exc)}), 503
    except Exception as exc:
        return jsonify({"status": "error", "error": f"Inference failed: {exc}"}), 500

    timestamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    boxes_out = []
    observations = []

    if results and len(results) > 0 and results[0].boxes is not None:
        boxes = results[0].boxes
        xyxy_list = boxes.xyxy.cpu().tolist()
        cls_list = boxes.cls.int().cpu().tolist()
        conf_list = boxes.conf.cpu().tolist()
        names = results[0].names

        for idx, bbox in enumerate(xyxy_list):
            cls_id = cls_list[idx]
            hazard_name = str(names.get(cls_id, cls_id) if isinstance(names, dict) else names[cls_id])
            conf_val = round(float(conf_list[idx]), 4)

            boxes_out.append({
                "class_id": cls_id,
                "hazard_type": hazard_name.strip().lower(),
                "confidence": conf_val,
                "bbox": [round(float(v), 2) for v in bbox],
            })
            observations.append(
                build_observation(
                    obs_id=f"INF-{idx + 1:04d}",
                    hazard_type=hazard_name,
                    lat=lat,
                    lng=lng,
                    confidence=conf_val,
                    timestamp=timestamp,
                    track_id=idx + 1,
                )
            )

    return jsonify({
        "status": "ok",
        "model": MODEL_FILENAME,
        "count": len(observations),
        "boxes": boxes_out,
        "detections": observations,
    })


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001, debug=False)
