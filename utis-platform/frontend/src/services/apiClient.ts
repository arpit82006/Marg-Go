import { Bus, Route, RouteDirectionShape, StopsData, PassengerDemand, TrafficData, Alert, AIRecommendation, Grievance, KPIAudit, ApiServiceStatus, UrbanObservation, VisionInferResponse } from '../types';
import { 
  INITIAL_BUSES, 
  INITIAL_STOPS, 
  INITIAL_DEMAND, 
  INITIAL_TRAFFIC, 
  INITIAL_ALERTS, 
  INITIAL_RECOMMENDATIONS, 
  INITIAL_API_SERVICES, 
  INITIAL_GRIEVANCES, 
  INITIAL_KPI_AUDIT 
} from '../data/staticData';
import { URBAN_OBSERVATIONS } from '../data/mockData';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';
const STATIC_ROUTES_URL = '/data/pmpml-routes.json';

// In-memory runtime fallback storage
let localBuses: Bus[] = [...INITIAL_BUSES];
let localAlerts: Alert[] = [...INITIAL_ALERTS];
let localRecommendations: AIRecommendation[] = [...INITIAL_RECOMMENDATIONS];
let localGrievances: Grievance[] = [...INITIAL_GRIEVANCES];
let cachedRoutes: Route[] | null = null;

function isValidCoordPair(pt: unknown): pt is [number, number] {
  return (
    Array.isArray(pt) &&
    pt.length >= 2 &&
    typeof pt[0] === 'number' &&
    typeof pt[1] === 'number' &&
    Number.isFinite(pt[0]) &&
    Number.isFinite(pt[1]) &&
    pt[0] >= -90 &&
    pt[0] <= 90 &&
    pt[1] >= -180 &&
    pt[1] <= 180
  );
}

function normalizeRoutes(raw: unknown): Route[] {
  if (!Array.isArray(raw)) return [];
  const normalized: Route[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<Route>;
    if (!r.id && !r.code) continue;

    const directions: RouteDirectionShape[] = Array.isArray(r.directions)
      ? r.directions
          .map((d) => {
            const pts = Array.isArray(d?.waypoints) ? d.waypoints.filter(isValidCoordPair) : [];
            if (pts.length < 2) return null;
            return {
              directionId: String(d.directionId ?? '0'),
              headsign: String(d.headsign ?? r.name ?? ''),
              shapeId: String(d.shapeId ?? ''),
              tripCount: typeof d.tripCount === 'number' ? d.tripCount : undefined,
              distanceKm: typeof d.distanceKm === 'number' ? d.distanceKm : undefined,
              waypoints: pts
            } as RouteDirectionShape;
          })
          .filter((d): d is RouteDirectionShape => d !== null)
      : [];

    const fallbackWaypoints = Array.isArray(r.waypoints) ? r.waypoints.filter(isValidCoordPair) : [];
    const primaryWaypoints = directions[0]?.waypoints ?? fallbackWaypoints;
    if (primaryWaypoints.length < 2) continue;

    normalized.push({
      id: String(r.id ?? r.code),
      code: String(r.code ?? r.id),
      name: String(r.name ?? r.code ?? r.id),
      agencyId: r.agencyId,
      routeType: r.routeType,
      routeTypeLabel: r.routeTypeLabel,
      status: String(r.status ?? 'Scheduled'),
      delayMin: typeof r.delayMin === 'number' ? r.delayMin : 0,
      busesActive: typeof r.busesActive === 'number' ? r.busesActive : 0,
      distanceKm: typeof r.distanceKm === 'number' ? r.distanceKm : (directions[0]?.distanceKm ?? 0),
      avgTripTime: String(r.avgTripTime ?? 'Scheduled'),
      color: String(r.color ?? '#1D4ED8'),
      waypoints: primaryWaypoints,
      directions: directions.length > 0 ? directions : undefined
    });
  }

  return normalized;
}

export const apiClient = {
  async getBuses(): Promise<Bus[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/buses`);
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Backend not running, use local state
    }
    return localBuses;
  },

  async getRoutes(): Promise<Route[]> {
    if (cachedRoutes && cachedRoutes.length > 0) {
      return cachedRoutes;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/routes`);
      if (res.ok) {
        const json = await res.json();
        const parsed = normalizeRoutes(json.data);
        if (parsed.length > 0) {
          cachedRoutes = parsed;
          return parsed;
        }
      }
    } catch {
      // Backend not running, fallback to preprocessed static GTFS asset
    }

    try {
      const staticRes = await fetch(STATIC_ROUTES_URL);
      if (staticRes.ok) {
        const json = await staticRes.json();
        const parsed = normalizeRoutes(json);
        cachedRoutes = parsed;
        return parsed;
      }
    } catch {
      // Failed to load static routes JSON
    }

    return [];
  },

  async getStops(): Promise<StopsData> {
    try {
      const res = await fetch(`${API_BASE_URL}/stops`);
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    return INITIAL_STOPS;
  },

  async getDemand(): Promise<PassengerDemand> {
    try {
      const res = await fetch(`${API_BASE_URL}/demand`);
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    return INITIAL_DEMAND;
  },

  async getTraffic(): Promise<TrafficData> {
    try {
      const res = await fetch(`${API_BASE_URL}/traffic`);
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    return INITIAL_TRAFFIC;
  },

  async getAlerts(): Promise<Alert[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/alerts`);
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    return localAlerts;
  },

  async acknowledgeAlert(id: string): Promise<Alert | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/alerts/${id}/acknowledge`, { method: 'POST' });
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    const alert = localAlerts.find(a => a.id === id);
    if (alert) {
      alert.status = 'Acknowledged';
      alert.acknowledgedAt = new Date().toLocaleTimeString('en-IN') + ' IST';
      return { ...alert };
    }
    return null;
  },

  async getRecommendations(): Promise<AIRecommendation[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/recommendations`);
      if (res.ok) {
        const json = await res.json();
        return json.data.recommendations || [];
      }
    } catch {
      // Fallback
    }
    return localRecommendations;
  },

  async approveRecommendation(id: string): Promise<AIRecommendation | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/recommendations/${id}/approve`, { method: 'POST' });
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    const rec = localRecommendations.find(r => r.id === id);
    if (rec) {
      rec.status = 'APPROVED';
      rec.approvedAt = new Date().toLocaleTimeString('en-IN') + ' IST';
      if (rec.type === 'DISPATCH_STANDBY') {
        const newBus: Bus = {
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
        if (!localBuses.find(b => b.id === newBus.id)) {
          localBuses.push(newBus);
        }
      }
      return { ...rec };
    }
    return null;
  },

  async getGrievances(): Promise<Grievance[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/grievances`);
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    return localGrievances;
  },

  async submitGrievance(data: Partial<Grievance>): Promise<Grievance> {
    try {
      const res = await fetch(`${API_BASE_URL}/grievance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        return json.data;
      }
    } catch {
      // Fallback
    }
    const newTicket: Grievance = {
      ticketId: `GRV-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      name: data.name || 'Citizen',
      email: data.email || 'citizen@pune.gov.in',
      category: data.category || 'General Feedback',
      route: data.route || 'N/A',
      description: data.description || '',
      status: 'Submitted',
      timestamp: new Date().toLocaleString('en-IN') + ' IST'
    };
    localGrievances.unshift(newTicket);
    return newTicket;
  },

  async getReports(): Promise<{ kpiAudit: KPIAudit }> {
    try {
      const res = await fetch(`${API_BASE_URL}/reports`);
      if (res.ok) {
        const json = await res.json();
        return json;
      }
    } catch {
      // Fallback
    }
    return { kpiAudit: INITIAL_KPI_AUDIT };
  },

  async getUrbanObservations(): Promise<UrbanObservation[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/observations`, {
        signal: AbortSignal.timeout(3000)
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.data) && json.data.length > 0) {
          return json.data as UrbanObservation[];
        }
      }
    } catch {
      // Express backend unreachable; fall back to local mock observations
    }
    return URBAN_OBSERVATIONS;
  },

  async inferRoadHazardImage(
    file: File,
    options?: { lat?: number; lng?: number; conf?: number }
  ): Promise<VisionInferResponse> {
    const formData = new FormData();
    formData.append('image', file);
    if (options?.lat !== undefined) formData.append('lat', String(options.lat));
    if (options?.lng !== undefined) formData.append('lng', String(options.lng));
    if (options?.conf !== undefined) formData.append('conf', String(options.conf));

    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/observations/infer`, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(22000)
      });
    } catch {
      throw new Error('Unable to reach UTIS Express gateway (:5000). Ensure Express backend and Vision microservice are running.');
    }

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.error || `Vision inference failed (HTTP ${res.status}).`);
    }

    return {
      status: 'ok',
      model: json?.model,
      count: typeof json?.count === 'number' ? json.count : (json?.newObservations?.length ?? 0),
      boxes: Array.isArray(json?.boxes) ? json.boxes : [],
      detections: Array.isArray(json?.detections) ? json.detections : [],
      newObservations: Array.isArray(json?.newObservations) ? (json.newObservations as UrbanObservation[]) : []
    };
  },

  async getApiServices(): Promise<ApiServiceStatus[]> {
    return INITIAL_API_SERVICES;
  }
};
