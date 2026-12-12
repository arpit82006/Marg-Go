import tkinter as tk
import tkintermapview
import pandas as pd
import os

def load_markers():
    # Read the CSV and plot offline markers
    if os.path.exists("detections.csv"):
        try:
            df = pd.read_csv("detections.csv")
            map_widget.delete_all_marker() # Clear old markers
            
            for index, row in df.iterrows():
                lat = row.get("Latitude")
                lon = row.get("Longitude")
                label = row.get("Hazard_Type", "Unknown")
                
                if pd.notna(lat) and pd.notna(lon):
                    map_widget.set_marker(lat, lon, text=label)
        except Exception as e:
            print(f"Waiting for valid CSV data... {e}")
            
    # Auto-refresh loop every 3000 milliseconds (3 seconds)
    root.after(3000, load_markers)

# 1. Setup Custom Frontend Styling
root = tk.Tk()
root.geometry("900x700")
root.title("Urban Tracking System - Live Map Dashboard")
root.configure(bg="#1e1e1e")

# Header Label
header = tk.Label(root, text="Operation Vanguard: Live Hazard Tracking", 
                  font=("Helvetica", 16, "bold"), bg="#1e1e1e", fg="#00ff00")
header.pack(pady=10)

# 2. Initialize Offline-Capable Map Widget
map_widget = tkintermapview.TkinterMapView(root, width=850, height=600, corner_radius=10)
map_widget.pack(fill="both", expand=True, padx=20, pady=10)

# Center exactly on Pune
map_widget.set_position(18.5204, 73.8567)
map_widget.set_zoom(13)

# 3. Start Data Loop
load_markers()

# Launch the Application
root.mainloop()