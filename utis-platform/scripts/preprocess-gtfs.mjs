import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

// Resolve GTFS input directory (supports frontend/data/gtfs or root data/gtfs)
const candidateDirs = [
  path.join(projectRoot, 'data', 'gtfs'),
  path.resolve(projectRoot, '..', 'data', 'gtfs')
];
const gtfsDir = candidateDirs.find((dir) => fs.existsSync(dir));

if (!gtfsDir) {
  console.error('Error: Could not find data/gtfs directory.');
  process.exit(1);
}

const ROUTES_FILE = path.join(gtfsDir, 'routes.txt');
const TRIPS_FILE = path.join(gtfsDir, 'trips.txt');
const SHAPES_FILE = path.join(gtfsDir, 'shapes.txt');

const DATASET_OUT = path.join(projectRoot, 'dataset', 'routes.json');
const FRONTEND_PUBLIC_OUT = path.join(projectRoot, 'frontend', 'public', 'data', 'pmpml-routes.json');

const ROUTE_PALETTE = [
  '#1D4ED8', '#059669', '#D97706', '#7C3AED', '#0284C7',
  '#DC2626', '#0D9488', '#4F46E5', '#EA580C', '#15803D',
  '#9333EA', '#B45309'
];

const GTFS_ROUTE_TYPES = {
  0: 'Tram / Light Rail',
  1: 'Subway / Metro',
  2: 'Rail',
  3: 'Bus',
  4: 'Ferry',
  5: 'Cable Tram',
  6: 'Aerial Lift',
  7: 'Funicular',
  11: 'Trolleybus',
  12: 'Monorail'
};

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeDistanceKm(waypoints) {
  let total = 0;
  for (let i = 1; i < waypoints.length; i++) {
    total += haversineKm(
      waypoints[i - 1][0],
      waypoints[i - 1][1],
      waypoints[i][0],
      waypoints[i][1]
    );
  }
  return Number(total.toFixed(2));
}

function getRouteColor(routeId) {
  let hash = 0;
  for (let i = 0; i < routeId.length; i++) {
    hash = (hash * 31 + routeId.charCodeAt(i)) >>> 0;
  }
  return ROUTE_PALETTE[hash % ROUTE_PALETTE.length];
}

async function streamCsv(filePath, onRow) {
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: 'utf8' }),
    crlfDelay: Infinity
  });

  let headers = null;
  for await (const rawLine of rl) {
    if (!rawLine || !rawLine.trim()) continue;
    const cleanLine = headers === null ? rawLine.replace(/^\uFEFF/, '') : rawLine;
    const cols = parseCsvLine(cleanLine);

    if (headers === null) {
      headers = cols.map((h) => h.trim());
      continue;
    }

    const row = {};
    for (let i = 0; i < headers.length; i++) {
      row[headers[i]] = (cols[i] ?? '').trim();
    }
    onRow(row);
  }
}

async function main() {
  const stats = {
    totalRouteRows: 0,
    invalidRouteRows: 0,
    duplicateRouteRows: 0,
    totalTripRows: 0,
    invalidTripRows: 0,
    tripsWithUnknownRoute: 0,
    tripsMissingShapeId: 0,
    totalShapePointRows: 0,
    invalidShapePointRows: 0,
    outOfBoundsShapePoints: 0,
    unusedShapePointRows: 0,
    uniqueRouteDirectionShapeCombos: 0,
    combosMissingShapeGeometry: 0,
    routesWithoutValidGeometry: 0
  };

  // 1. Parse routes.txt
  const routesMap = new Map();
  await streamCsv(ROUTES_FILE, (row) => {
    stats.totalRouteRows++;
    const routeId = row.route_id;
    if (!routeId) {
      stats.invalidRouteRows++;
      return;
    }
    if (routesMap.has(routeId)) {
      stats.duplicateRouteRows++;
      return;
    }

    const shortName = row.route_short_name || routeId;
    const longName = row.route_long_name || shortName;
    const parsedType = Number.parseInt(row.route_type, 10);
    const routeType = Number.isFinite(parsedType) ? parsedType : 3;

    routesMap.set(routeId, {
      id: routeId,
      code: shortName,
      name: longName,
      agencyId: row.agency_id || 'PMPML',
      routeType,
      routeTypeLabel: GTFS_ROUTE_TYPES[routeType] || `Type ${routeType}`,
      color: getRouteColor(routeId)
    });
  });

  // 2. Parse trips.txt and deduplicate route-direction-shape combinations
  const routeCombosMap = new Map(); // route_id -> Map('directionId|shapeId' -> info)
  const neededShapeIds = new Set();

  await streamCsv(TRIPS_FILE, (row) => {
    stats.totalTripRows++;
    const routeId = row.route_id;
    const shapeId = row.shape_id;
    const directionId = row.direction_id !== undefined && row.direction_id !== '' ? row.direction_id : '0';
    const headsign = row.trip_headsign || '';

    if (!routeId) {
      stats.invalidTripRows++;
      return;
    }
    if (!routesMap.has(routeId)) {
      stats.tripsWithUnknownRoute++;
      return;
    }
    if (!shapeId) {
      stats.tripsMissingShapeId++;
      return;
    }

    if (!routeCombosMap.has(routeId)) {
      routeCombosMap.set(routeId, new Map());
    }
    const comboKey = `${directionId}|${shapeId}`;
    const combos = routeCombosMap.get(routeId);

    if (!combos.has(comboKey)) {
      combos.set(comboKey, {
        directionId,
        headsign,
        shapeId,
        tripCount: 1
      });
      neededShapeIds.add(shapeId);
    } else {
      const existing = combos.get(comboKey);
      existing.tripCount++;
      if (!existing.headsign && headsign) {
        existing.headsign = headsign;
      }
    }
  });

  // 3. Stream shapes.txt keeping only referenced shapes and valid coordinates
  const shapesPointsMap = new Map(); // shape_id -> Array<[seq, lat, lon]>
  await streamCsv(SHAPES_FILE, (row) => {
    stats.totalShapePointRows++;
    const shapeId = row.shape_id;
    if (!shapeId) {
      stats.invalidShapePointRows++;
      return;
    }
    if (!neededShapeIds.has(shapeId)) {
      stats.unusedShapePointRows++;
      return;
    }

    const lat = Number.parseFloat(row.shape_pt_lat);
    const lon = Number.parseFloat(row.shape_pt_lon);
    const seq = Number.parseFloat(row.shape_pt_sequence);

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(seq)) {
      stats.invalidShapePointRows++;
      return;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      stats.outOfBoundsShapePoints++;
      return;
    }

    if (!shapesPointsMap.has(shapeId)) {
      shapesPointsMap.set(shapeId, []);
    }
    shapesPointsMap.get(shapeId).push([seq, Number(lat.toFixed(6)), Number(lon.toFixed(6))]);
  });

  // Sort each shape's points by shape_pt_sequence ascending
  const orderedShapes = new Map();
  for (const [shapeId, pts] of shapesPointsMap.entries()) {
    pts.sort((a, b) => a[0] - b[0]);
    if (pts.length >= 2) {
      orderedShapes.set(
        shapeId,
        pts.map((p) => [p[1], p[2]])
      );
    }
  }
  shapesPointsMap.clear();

  // 4. Assemble final deduplicated routes with directions and geometry
  const finalRoutes = [];
  let validGeometriesCount = 0;

  for (const route of routesMap.values()) {
    const combos = routeCombosMap.get(route.id);
    if (!combos || combos.size === 0) {
      stats.routesWithoutValidGeometry++;
      continue;
    }

    const directions = [];
    const sortedCombos = Array.from(combos.values()).sort((a, b) => {
      if (a.directionId !== b.directionId) {
        return a.directionId.localeCompare(b.directionId, undefined, { numeric: true });
      }
      return a.shapeId.localeCompare(b.shapeId, undefined, { numeric: true });
    });

    for (const combo of sortedCombos) {
      stats.uniqueRouteDirectionShapeCombos++;
      const waypoints = orderedShapes.get(combo.shapeId);
      if (!waypoints || waypoints.length < 2) {
        stats.combosMissingShapeGeometry++;
        continue;
      }

      const distanceKm = computeDistanceKm(waypoints);
      directions.push({
        directionId: combo.directionId,
        headsign: combo.headsign || route.name,
        shapeId: combo.shapeId,
        tripCount: combo.tripCount,
        distanceKm,
        waypoints
      });
      validGeometriesCount++;
    }

    if (directions.length === 0) {
      stats.routesWithoutValidGeometry++;
      continue;
    }

    const primary = directions[0];
    finalRoutes.push({
      id: route.id,
      code: route.code,
      name: route.name,
      agencyId: route.agencyId,
      routeType: route.routeType,
      routeTypeLabel: route.routeTypeLabel,
      status: 'Scheduled',
      delayMin: 0,
      busesActive: 0,
      distanceKm: primary.distanceKm,
      avgTripTime: 'Scheduled',
      color: route.color,
      directions
    });
  }

  // Sort routes naturally by route code
  finalRoutes.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  const serialized = JSON.stringify(finalRoutes);
  fs.mkdirSync(path.dirname(DATASET_OUT), { recursive: true });
  fs.mkdirSync(path.dirname(FRONTEND_PUBLIC_OUT), { recursive: true });
  fs.writeFileSync(DATASET_OUT, serialized, 'utf8');
  fs.writeFileSync(FRONTEND_PUBLIC_OUT, serialized, 'utf8');

  console.log(JSON.stringify({
    gtfsDir,
    outputs: [DATASET_OUT, FRONTEND_PUBLIC_OUT],
    integratedRoutesCount: finalRoutes.length,
    validGeometriesCount,
    outputSizeMB: Number((Buffer.byteLength(serialized, 'utf8') / (1024 * 1024)).toFixed(2)),
    stats
  }, null, 2));
}

main().catch((err) => {
  console.error('GTFS preprocessing failed:', err);
  process.exit(1);
});
