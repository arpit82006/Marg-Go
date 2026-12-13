# `utis-platform` — UTIS Frontend Portal & Express API Gateway

Municipal transit command center for **Pune (PMPML)** operations, housing the React 19 + TypeScript + Vite dashboard (`utis-platform/frontend/`) and the Node.js/Express API gateway (`utis-platform/backend/`).

---

## Architecture & Directory Layout

```text
utis-platform/
├── backend/              # Express API gateway (port 5000) & Vision proxy
│   └── server.js
├── dataset/              # Aligned transit, fleet, demand, traffic & fallback observation JSONs
├── frontend/             # React 19 + TypeScript + Vite web dashboard (port 5173)
│   ├── public/data/      # Generated PMPML GTFS route geometry output (gitignored)
│   ├── src/
│   │   ├── components/   # GIS maps, AIDetection (+ Scan Road Image drawer), FleetStatus, Modals
│   │   ├── context/      # AppContext (shared transit/observation state + addObservations)
│   │   ├── data/         # Aligned staticData.ts & mockData.ts fallbacks
│   │   ├── pages/        # Dashboard, Fleet, GISMap, TrafficRoutes, PassengerPortal, AIAnalytics
│   │   ├── services/     # apiClient.ts (VITE_API_BASE_URL || '/api' with static fallback)
│   │   └── utils/        # fleetStats.ts (single source of truth), mapRoutes.ts, formatters.ts
│   ├── .env.example      # Optional VITE_API_BASE_URL override template
│   └── vite.config.ts    # Dev proxy forwarding /api/* -> http://localhost:5000
├── scripts/
│   └── preprocess-gtfs.mjs # Streams raw GTFS feeds into deduplicated route-direction-shape JSON
└── package.json          # Workspace helper scripts (`dev`, `dev:backend`, `build`, `preprocess:gtfs`)
```

---

## PMPML GTFS Preprocessing

Raw GTFS source feeds (`routes.txt`, `trips.txt`, `shapes.txt` placed in `utis-platform/data/gtfs/`) are processed into deduplicated route-direction-shape geometries across all **346 PMPML routes**:

```powershell
cd utis-platform
npm run preprocess:gtfs
```

This runs `scripts/preprocess-gtfs.mjs` and generates:
* `utis-platform/dataset/routes.json` (served by Express `GET /api/routes`)
* `utis-platform/frontend/public/data/pmpml-routes.json` (static offline fallback loaded by `apiClient.getRoutes()`)

All bus, stop, demand, traffic, alert, recommendation, and observation datasets reference verified PMPML route codes (`12`, `146`, `175`, `2A`, `101`, `103`, `5`).

---

## Express Gateway Routes (`:5000`)

`utis-platform/backend/server.js` reads `PORT` (default `5000`) and `VISION_API_URL` (default `http://127.0.0.1:5001`) from `process.env`:

* `GET /api/routes` — Returns all 346 PMPML GTFS routes with multi-direction waypoint geometries.
* `GET /api/buses` — Returns the 12 aligned fleet unit telemetry records (`route` & `status` filterable).
* `GET /api/observations` — Queries `VISION_API_URL/api/vision/detections` (2s timeout), transforms detections into frontend `UrbanObservation` objects (`source: 'vision-ml'`), and falls back cleanly to `dataset/observations.json` (`source: 'fallback'`, `X-Observations-Source: fallback`) with HTTP `200` if `:5001` is offline.
* `POST /api/observations/infer` — Forwards `multipart/form-data` road image uploads to `VISION_API_URL/api/vision/infer` (20s timeout for lazy model loading), transforms detections via `transformVisionDetection`, and returns `{ status: 'ok', detections, newObservations }` (or HTTP `503` JSON when `:5001` is offline).
* Additional endpoints: `/api/stops`, `/api/demand`, `/api/traffic`, `/api/reroute/simulate`, `/api/alerts`, `/api/recommendations`, `/api/grievances`, `/api/reports`, `/api/auth/*`.

---

## Vite Proxy & Unified Fleet Statistics

* **Vite Proxy & API Configuration:** `utis-platform/frontend/vite.config.ts` proxies `/api` requests to `http://localhost:5000` during development. Both `apiClient.ts` and `authConfig.ts` resolve `import.meta.env.VITE_API_BASE_URL || '/api'` (customizable via `.env` using `frontend/.env.example`), with automatic local static fallback if Express is unreachable.
* **Unified Live Fleet Statistics:** `src/utils/fleetStats.ts` computes `total`, `active` (`On Time` + `Delayed` + `Critical`), `onTime`, `delayed`, `critical`, `maintenance`, and `offline` counts from the single `buses` dataset in `AppContext`, ensuring identical counts across `Sidebar.tsx`, `Fleet.tsx`, `KPICards.tsx`, and `FleetStatus.tsx`.
* **Live Road-Hazard Vision Scan:** `AIDetection.tsx` includes a **"Scan Road Image"** drawer connected to `POST /api/observations/infer` that plots newly detected hazards directly into `AppContext` (`addObservations`), updating `IntelligenceMap.tsx`, category totals, and `RecentActivity.tsx` immediately.

---

## Development & Build Commands

```powershell
cd utis-platform

# 1. Start Express gateway (:5000)
npm install --prefix backend
npm run dev:backend

# 2. Start Vite dev server (:5173)
npm install --prefix frontend
npm run dev

# 3. TypeScript check & production bundle
npm run build
```
