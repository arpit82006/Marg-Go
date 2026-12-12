from ultralytics import YOLO

if __name__ == '__main__':
    # Load the base model
    model = YOLO("yolov8n.pt")

    # Train on your RTX 3050 (device=0)
    model.train(
        data="data.yaml",
        epochs=30,
        imgsz=640,
        batch=8,
        workers=2,
        device=0
    )
    