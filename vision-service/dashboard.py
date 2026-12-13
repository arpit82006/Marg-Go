from flask import Flask
import pandas as pd
import folium
import os

app = Flask(__name__)

@app.route('/')
def map_view():
    # Base location: Pune, Maharashtra
    start_coords = [18.5204, 73.8567]
    
    # Initialize a sleek dark-themed map
    m = folium.Map(location=start_coords, zoom_start=14, tiles="CartoDB dark_matter")

    if os.path.exists("detections.csv"):
        try:
            df = pd.read_csv("detections.csv")
            
            # Read local logs and plot simulated coordinate progression
            for i, row in df.iterrows():
                # Simulate bus movement by offsetting coordinates slightly per detection
                lat = start_coords[0] + (i * 0.0005)
                lon = start_coords[1] + (i * 0.0008)
                
                label = str(row.get('Hazard_Type', 'Unknown')).upper()
                conf = row.get('Confidence', 0.0)
                time = row.get('Timestamp', '')
                
                # Dynamic pin styling based on hazard type
                color = "red" if label in ["POTHOLE", "CRACK"] else "orange" if label == "OPEN_MANHOLE" else "blue"
                
                folium.Marker(
                    location=[lat, lon],
                    popup=f"<b>{label}</b><br>Confidence: {conf}<br>Time: {time}",
                    icon=folium.Icon(color=color, icon="info-sign")
                ).add_to(m)
        except Exception as e:
            print(f"Error reading CSV: {e}")

    # Inject custom CSS for premium frontend finishes
    m.get_root().header.add_child(folium.Element("""
        <style>
            body { background-color: #121212; margin: 0; padding: 20px; }
            .folium-map { border-radius: 12px; box-shadow: 0 6px 12px rgba(0,255,0,0.15); border: 1px solid #333; }
        </style>
    """))
    
    return m.get_root().render()

if __name__ == '__main__':
    # Run offline on localhost port 5000
    app.run(debug=True, port=5000)