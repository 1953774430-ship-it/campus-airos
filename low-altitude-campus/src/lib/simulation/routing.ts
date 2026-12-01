import type { Corridor, Station } from '../types';
import { distance } from '../geometry';
import type { RoutePlan } from './types';
interface Network { stations: readonly Station[]; corridors: readonly Corridor[] }
export function shortestPath(network: Network, fromId: string, toId: string): RoutePlan | null {
  const positions = new Map(network.stations.map(s => [s.id, s.position]));
  if (!positions.has(fromId) || !positions.has(toId)) return null;
  if (fromId === toId) return { stationIds: [fromId], corridorIds: [], lengthM: 0 };
  const adjacency = new Map(network.stations.map(s => [s.id, [] as { to: string; edge: string; length: number }[]]));
  for (const c of network.corridors) {
    if (!c.available || c.fromStationId === c.toStationId) continue;
    const a = positions.get(c.fromStationId), b = positions.get(c.toStationId); if (!a || !b) continue;
    const length = distance(a, b); if (!Number.isFinite(length)) continue;
    adjacency.get(c.fromStationId)!.push({ to: c.toStationId, edge: c.id, length });
    adjacency.get(c.toStationId)!.push({ to: c.fromStationId, edge: c.id, length });
  }
  for (const edges of adjacency.values()) edges.sort((a, b) => a.to.localeCompare(b.to) || a.edge.localeCompare(b.edge));
  const distances = new Map<string, number>([[fromId, 0]]), previous = new Map<string, { from: string; edge: string }>(), settled = new Set<string>();
  while (true) {
    const next = [...distances].filter(([id]) => !settled.has(id)).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))[0];
    if (!next) return null;
    const [id, length] = next; settled.add(id); if (id === toId) break;
    for (const edge of adjacency.get(id)!) {
      if (settled.has(edge.to)) continue;
      const candidate = length + edge.length;
      if (candidate < (distances.get(edge.to) ?? Infinity)) { distances.set(edge.to, candidate); previous.set(edge.to, { from: id, edge: edge.edge }); }
    }
  }
  const stationIds = [toId], corridorIds: string[] = [];
  let cursor = toId;
  while (cursor !== fromId) { const p = previous.get(cursor)!; corridorIds.unshift(p.edge); stationIds.unshift(p.from); cursor = p.from; }
  return { stationIds, corridorIds, lengthM: distances.get(toId)! };
}
