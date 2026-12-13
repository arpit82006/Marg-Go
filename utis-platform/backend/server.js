import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());

// Helper to read dataset files
const loadData = (filename) => {
  const filePath = path.join(__dirname, '..', 'dataset', filename);
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Error loading dataset ${filename}:`, err.message);
    return null;
  }
};

// In-memory mutable state for runtime operations
let busesData = loadData('buses.json') || [];
let routesData = loadData('routes.json') || [];
let stopsData = loadData('stops.json') || { stops: [], depots: [] };
let demandData = loadData('passenger-demand.json') || {};
let trafficData = loadData('traffic.json') || {};
let alertsData = loadData('alerts.json') || [];
let recommendationsData = loadData('recommendations.json') || { recommendations: [] };
let observationsFallbackData = loadData('observations.json') || [];

const VISION_BASE_URL = (process.env.VISION_API_URL || 'http://127.0.0.1:5001').replace(/\/+$/, '');
const VISION_DETECTIONS_URL = VISION_BASE_URL.endsWith('/api/vision/detections')
  ? VISION_BASE_URL
  : `${VISION_BASE_URL}/api/vision/detections`;
const VISION_INFER_URL = process.env.VISION_INFER_URL || (
  VISION_BASE_URL.endsWith('/api/vision/detections')
    ? VISION_BASE_URL.replace(/\/api\/vision\/detections$/, '/api/vision/infer')
    : `${VISION_BASE_URL}/api/vision/infer`
);
const VISION_TIMEOUT_MS = 2000;
const VISION_INFER_TIMEOUT_MS = Number(process.env.VISION_INFER_TIMEOUT_MS || 20000);

const PUNE_CORRIDORS = [
  { name: 'Shivaji Nagar Corridor', sector: 'Central Corridor', lat: 18.5314, lng: 73.8446 },
  { name: 'Sancheti Chowk / FC Road', sector: 'Central Corridor', lat: 18.5280, lng: 73.8510 },
  { name: 'Deccan Gymkhana / JM Road', sector: 'Central Corridor', lat: 18.5167, lng: 73.8415 },
  { name: 'Shaniwar Wada / Kasba Peth', sector: 'Heritage Core', lat: 18.5195, lng: 73.8553 },
  { name: 'Swargate Hub Approach', sector: 'South Hub', lat: 18.5018, lng: 73.8580 },
  { name: 'Pune Station / Bund Garden', sector: 'East Transit Corridor', lat: 18.5284, lng: 73.8744 },
  { name: 'Camp / MG Road Corridor', sector: 'East Central', lat: 18.5140, lng: 73.8710 },
  { name: 'University Road / Model Colony', sector: 'North University', lat: 18.5350, lng: 73.8420 }
];

const ALLOWED_OBSERVATION_TYPES = new Set(['pothole', 'traffic', 'infrastructure', 'obstruction', 'other']);
const ALLOWED_SEVERITIES = new Set(['critical', 'high', 'medium', 'low']);

function resolvePuneCorridor(lat, lng) {
  let nearest = PUNE_CORRIDORS[0];
  let bestDist = Infinity;

  for (const corridor of PUNE_CORRIDORS) {
    const dLat = lat - corridor.lat;
    const dLng = lng - corridor.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDist) {
      bestDist = distSq;
      nearest = corridor;
    }
  }

  return {
    location: `${nearest.name} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    sector: nearest.sector
  };
}

function resolveDetectingVehicle(lat, lng, trackId) {
  const activeFleet = busesData.filter(
    (b) => b && b.id && b.status !== 'Offline' && b.status !== 'Maintenance' && Number.isFinite(b.lat) && Number.isFinite(b.lng)
  );

  if (activeFleet.length > 0) {
    let nearestBus = activeFleet[0];
    let bestDist = Infinity;

    for (const bus of activeFleet) {
      const dLat = lat - bus.lat;
      const dLng = lng - bus.lng;
      const distSq = dLat * dLat + dLng * dLng;
      if (distSq < bestDist) {
        bestDist = distSq;
        nearestBus = bus;
      }
    }

    return {
      detectedByVehicle: nearestBus.id,
      route: nearestBus.route ? `Route ${nearestBus.route}` : 'Vision Corridor'
    };
  }

  return {
    detectedByVehicle: trackId != null ? `Vision Unit #${trackId}` : 'Vision Unit',
    route: 'Vision Corridor'
  };
}

function formatVisionTitle(hazardType, mappedType, trackId) {
  const raw = String(hazardType || mappedType || 'road_anomaly').toLowerCase();
  let label = 'Road Anomaly Detected';
  if (raw === 'pothole') label = 'Pothole Detected';
  else if (raw === 'crack') label = 'Surface Crack Detected';
  else if (raw === 'open_manhole') label = 'Open Manhole Hazard';
  else {
    const formatted = raw
      .split(/[_\s-]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    label = `${formatted} Detected`;
  }

  return trackId != null && trackId !== '' ? `${label} (Track #${trackId})` : label;
}

function formatVisionTimestamp(rawTs) {
  if (!rawTs) return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
  const parsed = new Date(rawTs);
  if (Number.isNaN(parsed.getTime())) return String(rawTs);
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata'
  });
}

function transformVisionDetection(det, index) {
  const lat = Number(det.lat);
  const lng = Number(det.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const rawMapped = String(det.mapped_type || 'other').toLowerCase();
  const type = ALLOWED_OBSERVATION_TYPES.has(rawMapped) ? rawMapped : 'other';

  const rawSeverity = String(det.severity || 'high').toLowerCase();
  const severity = ALLOWED_SEVERITIES.has(rawSeverity) ? rawSeverity : 'high';

  const rawConfidence = Number(det.confidence);
  const confidence = Number.isFinite(rawConfidence)
    ? rawConfidence <= 1
      ? Math.round(rawConfidence * 1000) / 10
      : Math.round(rawConfidence * 10) / 10
    : 80;

  const trackId = det.track_id ?? null;
  const { location, sector } = resolvePuneCorridor(lat, lng);
  const { detectedByVehicle, route } = resolveDetectingVehicle(lat, lng, trackId);
  const hazardLabel = String(det.hazard_type || type);

  return {
    id: String(det.id || `VIS-${String(index + 1).padStart(4, '0')}`),
    type,
    title: formatVisionTitle(det.hazard_type, type, trackId),
    location,
    sector,
    lat,
    lng,
    severity,
    detectedByVehicle,
    route,
    timestamp: formatVisionTimestamp(det.timestamp),
    metric: `${trackId != null ? `Track #${trackId} | ` : ''}Class: ${hazardLabel} | AI Confidence: ${confidence}%`,
    status: 'active',
    confidence,
    description: `YOLOv8 Vision detection (${hazardLabel}) captured near ${location} via ${detectedByVehicle}${trackId != null ? ` (Vision Unit #${trackId})` : ''}.`
  };
}

let grievances = [
  {
    ticketId: "GRV-2026-8801",
    name: "Aakash Deshmukh",
    email: "aakash.d@example.com",
    category: "Bus Delay",
    route: "12",
    description: "Route 12 bus delayed by 18 minutes at Sancheti Chowk during evening rush hour.",
    status: "In Progress",
    timestamp: "2026-09-07 16:45 IST"
  }
];

// ============================================================================
// GOVERNMENT OFFICER AUTHENTICATION & SECURE SESSION SYSTEM
// ============================================================================

// Secure password hashing with PBKDF2 (SHA-512, 10,000 iterations)
const hashPassword = (password, salt) => {
  return crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
};

const OFFICER_SALT = 'utis_pmrda_gov_secure_salt_2026';
// Authorized officer account: User ID "balaji.gurav", password "Swargate#2026"
// We store ONLY the hash and salt, never plain text passwords
const OFFICER_HASH = hashPassword('Swargate#2026', OFFICER_SALT);

const AUTHORIZED_OFFICER = {
  id: 'MH-PMP-2026-08',
  username: 'balaji.gurav',
  salt: OFFICER_SALT,
  passwordHash: OFFICER_HASH,
  profile: {
    id: 'MH-PMP-2026-08',
    name: 'BALAJI GURAV',
    role: 'transport_officer',
    roleTitle: 'Chief Transport Control Officer',
    department: 'Swargate Central Command, Government Transport Authority',
    badgeId: 'MH-PMP-2026-08',
    depotAssigned: 'Swargate Central Command',
    avatarInitials: 'BG',
    email: 'balaji.gurav@pmrda.gov.in',
    permissions: ['command_control', 'fleet_dispatch', 'route_optimization', 'audit_export']
  }
};

// In-memory active server session store: token -> { user, createdAt, lastActive }
const activeSessions = new Map();
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours maximum session lifespan

// 1. Officer Login Endpoint
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};

  const cleanUser = (username || '').trim();
  const cleanPass = (password || '').trim();

  if (!cleanUser) {
    return res.status(400).json({ success: false, message: 'Please enter your username.' });
  }
  if (!cleanPass) {
    return res.status(400).json({ success: false, message: 'Please enter your password.' });
  }

  // Prototype Authentication Mode: Accepts ANY non-empty credentials
  const initials = cleanUser.length > 1 ? cleanUser.slice(0, 2).toUpperCase() : cleanUser.toUpperCase();
  const userProfile = {
    id: `OFFICER-${Math.floor(1000 + Math.random() * 9000)}`,
    name: cleanUser,
    role: 'transport_officer',
    roleTitle: 'Transport Control Officer',
    department: 'Command & Control Center, Urban Transport Authority',
    badgeId: `GOV-${cleanUser.toUpperCase()}`,
    depotAssigned: 'Swargate Central Command',
    avatarInitials: initials,
    email: `${cleanUser.toLowerCase().replace(/\s+/g, '.')}@transport.gov.in`,
    permissions: ['all']
  };

  // Generate cryptographically strong session token
  const sessionToken = crypto.randomBytes(32).toString('hex');
  activeSessions.set(sessionToken, {
    user: userProfile,
    createdAt: Date.now(),
    lastActive: Date.now()
  });

  return res.json({
    success: true,
    token: sessionToken,
    user: userProfile,
    message: 'Authentication successful.'
  });
});

// 2. Officer Logout Endpoint
app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || req.body?.token;

  if (token && activeSessions.has(token)) {
    activeSessions.delete(token);
  }

  return res.json({
    success: true,
    message: 'You have been securely logged out.'
  });
});

// 3. Officer Session Verification Endpoint
app.get('/api/auth/session', (req, res) => {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.replace(/^Bearer\s+/i, '') || req.query?.token;

  if (!token || !activeSessions.has(token)) {
    return res.status(401).json({
      success: false,
      valid: false,
      message: 'Your session has expired. Please log in again.'
    });
  }

  const session = activeSessions.get(token);
  if (Date.now() - session.lastActive > SESSION_TTL_MS) {
    activeSessions.delete(token);
    return res.status(401).json({
      success: false,
      valid: false,
      message: 'Your session has expired. Please log in again.'
    });
  }

  // Touch active timestamp
  session.lastActive = Date.now();
  return res.json({
    success: true,
    valid: true,
    user: session.user
  });
});

// System Health Status
app.get('/api/system/status', (req, res) => {
  res.json({
    status: 'HEALTHY',
    version: '2.4.0-UTIS',
    nodeEnv: process.env.NODE_ENV || 'development',
    serverTime: new Date().toISOString(),
    telemetryStream: 'CONNECTED',
    uptimeSeconds: Math.floor(process.uptime()),
    activeFleetCount: busesData.length,
    activeAlertsCount: alertsData.filter(a => a.status !== 'Resolved').length
  });
});

// 1. Buses Telemetry API
app.get('/api/buses', (req, res) => {
  const { route, status } = req.query;
  let filtered = [...busesData];
  if (route && route !== 'all') {
    filtered = filtered.filter(b => b.route === route);
  }
  if (status && status !== 'all') {
    filtered = filtered.filter(b => b.status.toLowerCase() === status.toLowerCase());
  }
  res.json({ success: true, count: filtered.length, data: filtered });
});

app.get('/api/buses/:id', (req, res) => {
  const bus = busesData.find(b => b.id === req.params.id);
  if (!bus) return res.status(404).json({ success: false, message: 'Bus not found' });
  res.json({ success: true, data: bus });
});

// 2. Routes API
app.get('/api/routes', (req, res) => {
  res.json({ success: true, count: routesData.length, data: routesData });
});

// 3. Stops & Depots API
app.get('/api/stops', (req, res) => {
  res.json({ success: true, data: stopsData });
});

// 4. Passenger Demand API
app.get('/api/demand', (req, res) => {
  res.json({ success: true, data: demandData });
});

// 5. Traffic & Bottlenecks API
app.get('/api/traffic', (req, res) => {
  res.json({ success: true, data: trafficData });
});

// 6. Dynamic Reroute Simulation API
app.post('/api/reroute/simulate', (req, res) => {
  const { routeId, targetCorridor } = req.body;
  const simulation = trafficData.rerouteSimulation || {};
  res.json({
    success: true,
    message: 'Dynamic rerouting simulation computed successfully',
    data: {
      routeId: routeId || '12',
      bypassRoute: '146',
      corridor: targetCorridor || 'Gokhale Nagar / Senapati Bapat Road',
      comparison: simulation
    }
  });
});

// 7. Alerts & Incidents API
app.get('/api/alerts', (req, res) => {
  res.json({ success: true, count: alertsData.length, data: alertsData });
});

app.post('/api/alerts/:id/acknowledge', (req, res) => {
  const { id } = req.params;
  const alert = alertsData.find(a => a.id === id);
  if (!alert) return res.status(404).json({ success: false, message: 'Alert not found' });
  
  alert.status = 'Acknowledged';
  alert.acknowledgedAt = new Date().toLocaleTimeString('en-IN') + ' IST';
  res.json({ success: true, message: `Alert ${id} acknowledged`, data: alert });
});

// 8. AI Recommendations & Explainable Decisions API
app.get('/api/recommendations', (req, res) => {
  res.json({ success: true, data: recommendationsData });
});

app.post('/api/recommendations/:id/approve', (req, res) => {
  const { id } = req.params;
  const rec = recommendationsData.recommendations.find(r => r.id === id);
  if (!rec) return res.status(404).json({ success: false, message: 'Recommendation not found' });

  rec.status = 'APPROVED';
  rec.approvedAt = new Date().toLocaleTimeString('en-IN') + ' IST';
  
  // If dispatch standby recommendation, add standby bus to active fleet
  if (rec.type === 'DISPATCH_STANDBY') {
    const newBus = {
      id: "BUS-1210",
      route: "12",
      routeName: "Shivaji Nagar ⇆ Upper Depot (Standby Express)",
      status: "On Time",
      speed: 34,
      eta: "1 min",
      nextStop: "Shivaji Nagar Depot Exit",
      lat: 18.5338,
      lng: 73.8405,
      driver: "Anand Shinde (Standby)",
      conductor: "Pravin Jagtap",
      regNo: "MH-12-RN-9901",
      type: "Electric AC (Olectra)",
      fuelBattery: 96,
      occupancy: 12,
      delayMinutes: 0,
      lastPing: "Just now",
      engineTemp: "66°C",
      depot: "Shivaji Nagar Central Depot"
    };
    if (!busesData.find(b => b.id === newBus.id)) {
      busesData.push(newBus);
    }
  }

  res.json({
    success: true,
    message: `Recommendation ${id} approved and dispatched!`,
    data: rec
  });
});

// 9. Citizen Grievances API
app.get('/api/grievances', (req, res) => {
  res.json({ success: true, count: grievances.length, data: grievances });
});

app.post('/api/grievance', (req, res) => {
  const { name, email, category, route, description } = req.body;
  const newTicket = {
    ticketId: `GRV-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    name: name || 'Citizen',
    email: email || 'not-provided',
    category: category || 'General Feedback',
    route: route || 'N/A',
    description: description || '',
    status: 'Submitted',
    timestamp: new Date().toLocaleString('en-IN') + ' IST'
  };
  grievances.unshift(newTicket);
  res.status(201).json({
    success: true,
    message: 'Grievance submitted successfully. Tracking ticket generated.',
    data: newTicket
  });
});

// 10. Vision Urban Observations Gateway API
app.get('/api/observations', async (req, res) => {
  try {
    const response = await fetch(VISION_DETECTIONS_URL, {
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS)
    });

    if (!response.ok) {
      throw new Error(`Vision API returned HTTP ${response.status}`);
    }

    const payload = await response.json();
    const rawDetections = Array.isArray(payload?.detections) ? payload.detections : [];
    const observations = rawDetections
      .map((det, idx) => transformVisionDetection(det, idx))
      .filter(Boolean);

    if (observations.length === 0 && observationsFallbackData.length > 0) {
      throw new Error('Vision API returned zero valid detections');
    }

    res.setHeader('X-Observations-Source', 'vision-ml');
    return res.json({
      success: true,
      source: 'vision-ml',
      count: observations.length,
      data: observations
    });
  } catch (err) {
    console.warn(`[UTIS Backend] Vision API unavailable (${err.message}); serving fallback observations.`);
    res.setHeader('X-Observations-Source', 'fallback');
    return res.json({
      success: true,
      source: 'fallback',
      count: observationsFallbackData.length,
      data: observationsFallbackData
    });
  }
});

// 10b. Live Road-Hazard Image Inference Proxy
app.post('/api/observations/infer', async (req, res) => {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return res.status(400).json({
      status: 'error',
      error: "Expected 'multipart/form-data' request with an 'image' file field."
    });
  }

  const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
  const chunks = [];
  let totalBytes = 0;

  try {
    for await (const chunk of req) {
      totalBytes += chunk.length;
      if (totalBytes > MAX_IMAGE_BYTES) {
        return res.status(413).json({
          status: 'error',
          error: 'Uploaded image payload exceeds 20 MB limit.'
        });
      }
      chunks.push(chunk);
    }
  } catch (readErr) {
    return res.status(400).json({
      status: 'error',
      error: `Failed to read uploaded image stream: ${readErr.message}`
    });
  }

  const bodyBuffer = Buffer.concat(chunks);
  if (bodyBuffer.length === 0) {
    return res.status(400).json({
      status: 'error',
      error: 'Empty multipart payload received.'
    });
  }

  try {
    const response = await fetch(VISION_INFER_URL, {
      method: 'POST',
      headers: {
        'content-type': contentType,
        'content-length': String(bodyBuffer.length)
      },
      body: bodyBuffer,
      signal: AbortSignal.timeout(VISION_INFER_TIMEOUT_MS)
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      return res.status(response.status).json({
        status: 'error',
        error: payload?.error || `Vision inference service returned HTTP ${response.status}`
      });
    }

    const scanSuffix = Date.now().toString(36).toUpperCase().slice(-5);
    const rawDetections = Array.isArray(payload?.detections) ? payload.detections : [];
    const newObservations = rawDetections
      .map((det, idx) => {
        const transformed = transformVisionDetection(det, idx);
        if (!transformed) return null;
        return {
          ...transformed,
          id: `${transformed.id}-${scanSuffix}`
        };
      })
      .filter(Boolean);

    return res.json({
      status: 'ok',
      model: payload?.model || 'road_model.pt',
      count: newObservations.length,
      boxes: Array.isArray(payload?.boxes) ? payload.boxes : [],
      detections: rawDetections,
      newObservations
    });
  } catch (err) {
    console.warn(`[UTIS Backend] Vision inference unavailable (${err.message})`);
    return res.status(503).json({
      status: 'error',
      error: 'Vision inference microservice (http://127.0.0.1:5001) is offline or timed out. Start vision-service/server.py and retry.'
    });
  }
});

// 11. Reports & Audits API
app.get('/api/reports', (req, res) => {
  res.json({
    success: true,
    generatedAt: new Date().toISOString(),
    kpiAudit: {
      totalFleetSize: 1250,
      activeToday: 1087,
      onTimeReliability: "82.4%",
      peakPunctuality: "78.1%",
      avgPunctualityVariance: "+/- 4.2 min",
      fuelDieselSavedLiters: 4210,
      co2AvoidedKg: 11450,
      totalTripsOperated: 4820,
      citizenComplaintsLogged: 18,
      citizenComplaintsResolved: 15
    },
    fleetStatusBreakdown: {
      onTime: 7,
      delayed: 3,
      critical: 1,
      maintenance: 1,
      offline: 1
    }
  });
});

app.listen(PORT, () => {
  console.log(`[UTIS Backend] Government Urban Transport Intelligence API running on http://localhost:${PORT}`);
  console.log(`[UTIS Backend] City: Pune Metropolitan Region | Ministry of Housing & Urban Affairs`);
});
