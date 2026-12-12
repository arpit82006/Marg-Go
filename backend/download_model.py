import urllib.request
import os

# This is a direct link to a finished, pre-trained YOLOv8 pothole model on Hugging Face
url = "https://huggingface.co/peterhdd/pothole-detection-yolov8/resolve/main/best.pt"
filename = "pothole.pt"

print("Downloading the pre-trained pothole AI... (This is about 20MB, it will take a few seconds)")

try:
    urllib.request.urlretrieve(url, filename)
    print(f"Success! '{filename}' has been saved to your folder.")
    print("You can now run your app.py!")
except Exception as e:
    print(f"Oops, something went wrong: {e}")