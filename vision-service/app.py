import cv2
import numpy as np
import os
import time
import random
from ultralytics import YOLO

# ==========================================
# CONFIGURATION
# ==========================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_SOURCE = os.path.join(BASE_DIR, "test_video.mp4")  # Path to your video file (or 0 for webcam)
MODEL_PATH = os.path.join(BASE_DIR, "road_model.pt")
CONFIDENCE_THRESHOLD = 0.25
CSV_OUTPUT_FILE = os.path.join(BASE_DIR, "detections.csv")

# Performance toggles
FRAME_SKIP = 2       # Run YOLO every 2nd frame (increase to 3 if still slow)
USE_CLAHE = False    # Set to True only if contrast enhancement is strictly needed

# ==========================================
# HELPER FUNCTIONS
# ==========================================

def enhance_contrast(frame):
    lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    cl = clahe.apply(l)
    return cv2.cvtColor(cv2.merge((cl, a, b)), cv2.COLOR_LAB2BGR)

def generate_simulated_pune_gps():
    lat = 18.5204 + random.uniform(-0.015, 0.015)
    lon = 73.8567 + random.uniform(-0.015, 0.015)
    return round(lat, 6), round(lon, 6)

def log_detection(hazard_type, confidence=0.80, track_id=None):
    lat, lon = generate_simulated_pune_gps()
    timestamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    entry_id = track_id if track_id is not None else random.randint(1000, 9999)
    conf_val = round(float(confidence), 4)

    line = f"{timestamp},{entry_id},{hazard_type},{conf_val:.4f},{lat},{lon}\n"
    with open(CSV_OUTPUT_FILE, "a", encoding="utf-8") as f:
        f.write(line)
    print(f"[DETECTED] {hazard_type} (ID: {entry_id}, conf: {conf_val:.2f}) at Lat: {lat}, Lon: {lon}")

# ==========================================
# MAIN LOOP
# ==========================================

def main():
    if not os.path.exists(MODEL_PATH):
        print(f"Error: Model file '{MODEL_PATH}' not found.")
        return

    if not os.path.exists(CSV_OUTPUT_FILE):
        with open(CSV_OUTPUT_FILE, "w", encoding="utf-8") as f:
            f.write("timestamp,track_id,hazard_type,confidence,lat,lon\n")

    print(f"Loading YOLO model: {MODEL_PATH}...")
    model = YOLO(MODEL_PATH)

    print(f"Opening video: {VIDEO_SOURCE}...")
    cap = cv2.VideoCapture(VIDEO_SOURCE)

    if not cap.isOpened():
        print(f"Error: Could not open '{VIDEO_SOURCE}'.")
        return

    logged_tracks = set()
    last_untracked_log_time = 0
    frame_count = 0
    cached_boxes = []

    print("Marg-Go Vision System Running.")
    print("Controls: [Space] or [P] to Play/Pause | [Q] to Quit")

    while True:
        ret, frame = cap.read()

        if not ret:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ret, frame = cap.read()
            if not ret:
                break

        frame_count += 1
        annotated_frame = frame.copy()

        # Run AI inference only on target frames to maintain smooth playback
        if frame_count % FRAME_SKIP == 0:
            input_frame = enhance_contrast(frame) if USE_CLAHE else frame
            
            try:
                results = model.track(source=input_frame, persist=True, conf=CONFIDENCE_THRESHOLD, verbose=False)
                use_tracking = True
            except Exception:
                results = model.predict(source=input_frame, conf=CONFIDENCE_THRESHOLD, verbose=False)
                use_tracking = False

            boxes = results[0].boxes
            cached_boxes = []

            if boxes is not None and len(boxes) > 0:
                xyxy = boxes.xyxy.cpu().numpy()
                classes = boxes.cls.int().cpu().tolist()
                confs = boxes.conf.cpu().numpy()
                track_ids = boxes.id.int().cpu().tolist() if (use_tracking and boxes.id is not None) else None

                for i in range(len(xyxy)):
                    cls_id = classes[i]
                    hazard_name = results[0].names[cls_id]
                    t_id = track_ids[i] if track_ids is not None else None
                    cached_boxes.append((xyxy[i], hazard_name, float(confs[i]), t_id))

                    # Handle CSV logging
                    det_conf = float(confs[i])
                    if t_id is not None:
                        if t_id not in logged_tracks:
                            logged_tracks.add(t_id)
                            log_detection(hazard_name, det_conf, t_id)
                    else:
                        now = time.time()
                        if now - last_untracked_log_time > 1.5:
                            log_detection(hazard_name, det_conf)
                            last_untracked_log_time = now

        # Draw cached detections across all frames
        color = (0, 140, 255)
        for (box, name, conf, t_id) in cached_boxes:
            x1, y1, x2, y2 = map(int, box)
            label = f"{name} {conf:.2f}" if t_id is None else f"ID:{t_id} {name} {conf:.2f}"

            cv2.rectangle(annotated_frame, (x1, y1), (x2, y2), color, 2)
            cv2.rectangle(annotated_frame, (x1, y1 - 20), (x1 + len(label) * 9, y1), color, -1)
            cv2.putText(annotated_frame, label, (x1 + 3, y1 - 5),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)

        cv2.imshow("Marg-Go AI Vision", annotated_frame)

        # Keyboard Controls Handler
        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'):
            break
        elif key == ord('p') or key == ord(' '):  # Press 'p' or spacebar to pause
            # Add a red "PAUSED" text to the frozen frame
            cv2.putText(annotated_frame, "PAUSED", (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
            cv2.imshow("Marg-Go AI Vision", annotated_frame)
            
            # Freeze the loop until the user unpauses
            while True:
                pause_key = cv2.waitKey(30) & 0xFF
                if pause_key == ord('p') or pause_key == ord(' '):
                    break  # Resume video
                elif pause_key == ord('q'):
                    cap.release()
                    cv2.destroyAllWindows()
                    return

    cap.release()
    cv2.destroyAllWindows()

if __name__ == "__main__":
    main()