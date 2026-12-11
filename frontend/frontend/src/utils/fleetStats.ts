import { Bus } from '../types';

export interface FleetStats {
  total: number;
  active: number;
  onTime: number;
  delayed: number;
  critical: number;
  maintenance: number;
  offline: number;
  onTimePercent: number;
}

/**
 * Single source of truth for fleet status counts derived directly from Bus[] records.
 * Active buses = On Time + Delayed + Critical (all non-Offline, non-Maintenance vehicles).
 * Invariant: onTime + delayed + critical + maintenance + offline === total,
 *            and active + maintenance + offline === total.
 */
export function computeFleetStats(buses: Bus[]): FleetStats {
  let onTime = 0;
  let delayed = 0;
  let critical = 0;
  let maintenance = 0;
  let offline = 0;

  for (const bus of buses) {
    switch (bus.status) {
      case 'On Time':
        onTime++;
        break;
      case 'Delayed':
        delayed++;
        break;
      case 'Critical':
        critical++;
        break;
      case 'Maintenance':
        maintenance++;
        break;
      case 'Offline':
        offline++;
        break;
    }
  }

  const total = buses.length;
  const active = onTime + delayed + critical;
  const onTimePercent = active > 0 ? Math.round((onTime / active) * 100) : 0;

  return {
    total,
    active,
    onTime,
    delayed,
    critical,
    maintenance,
    offline,
    onTimePercent
  };
}
