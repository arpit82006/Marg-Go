import L from 'leaflet';
import { Route, RouteDirectionShape } from '../types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getRouteDirections(route: Route): RouteDirectionShape[] {
  if (route.directions && route.directions.length > 0) {
    return route.directions;
  }
  if (route.waypoints && route.waypoints.length >= 2) {
    return [
      {
        directionId: '0',
        headsign: route.name,
        shapeId: route.id,
        distanceKm: route.distanceKm,
        waypoints: route.waypoints
      }
    ];
  }
  return [];
}

export interface RenderRoutesOptions {
  selectedRouteId?: string | null;
  selectedDirectionId?: string | null;
  map?: L.Map | null;
  fitSelected?: boolean;
  baseWeight?: number;
  onSelectRoute?: (route: Route) => void;
}

/**
 * Renders PMPML GTFS routes and all their valid direction/shape geometries onto a Leaflet LayerGroup,
 * preserving each shape's exact coordinate sequence.
 */
export function renderRoutesLayer(
  layerGroup: L.LayerGroup,
  routes: Route[],
  options: RenderRoutesOptions = {}
): void {
  layerGroup.clearLayers();

  const {
    selectedRouteId = null,
    selectedDirectionId = null,
    map = null,
    fitSelected = false,
    baseWeight = 2.5,
    onSelectRoute
  } = options;

  const hasSelection = Boolean(selectedRouteId);
  const selectedBounds = L.latLngBounds([]);

  routes.forEach((route) => {
    const isSelectedRoute = selectedRouteId === route.id;
    const directions = getRouteDirections(route);
    if (directions.length === 0) return;

    directions.forEach((dir, dirIdx) => {
      if (isSelectedRoute && selectedDirectionId && dir.directionId !== selectedDirectionId) {
        return;
      }
      if (!dir.waypoints || dir.waypoints.length < 2) return;

      const isReverseDirection = dir.directionId === '1' || dirIdx > 0;
      const strokeColor = route.color || '#1D4ED8';
      const weight = isSelectedRoute ? 5 : hasSelection ? 1.5 : baseWeight;
      const opacity = isSelectedRoute ? 0.95 : hasSelection ? 0.16 : 0.52;

      const polyline = L.polyline(dir.waypoints, {
        color: strokeColor,
        weight,
        opacity,
        dashArray: isReverseDirection ? '7, 6' : undefined
      });

      const safeCode = escapeHtml(route.code);
      const safeName = escapeHtml(route.name);
      const safeType = escapeHtml(route.routeTypeLabel || 'Bus');
      const safeAgency = escapeHtml(route.agencyId || 'PMPML');
      const safeDirId = escapeHtml(dir.directionId);
      const safeHeadsign = escapeHtml(dir.headsign || route.name);
      const safeShapeId = escapeHtml(dir.shapeId || 'N/A');
      const distText = typeof dir.distanceKm === 'number' && dir.distanceKm > 0
        ? `${dir.distanceKm} km`
        : `${route.distanceKm} km`;

      polyline.bindPopup(`
        <div style="font-family: inherit; font-size: 12px; line-height: 1.45; min-width: 210px;">
          <div style="font-weight: 800; color: #0A2540; font-size: 13px; margin-bottom: 4px;">
            Route ${safeCode}: ${safeName}
          </div>
          <div><strong>Agency / Type:</strong> ${safeAgency} • ${safeType} (GTFS #${route.routeType ?? 3})</div>
          <div><strong>Direction ${safeDirId}:</strong> ${safeHeadsign}</div>
          <div><strong>Shape ID:</strong> <code>${safeShapeId}</code> (${dir.waypoints.length} pts)</div>
          <div><strong>Route Length:</strong> ${distText}</div>
          ${directions.length > 1 ? `<div style="color: #1D4ED8; font-weight: 600; margin-top: 3px;">${directions.length} directions available in GTFS</div>` : ''}
        </div>
      `);

      if (onSelectRoute) {
        polyline.on('click', () => onSelectRoute(route));
      }

      layerGroup.addLayer(polyline);

      if (isSelectedRoute) {
        polyline.bringToFront();
        selectedBounds.extend(polyline.getBounds());
      }
    });
  });

  if (fitSelected && hasSelection && map && selectedBounds.isValid()) {
    map.fitBounds(selectedBounds, { padding: [40, 40], maxZoom: 15 });
  }
}
