import type { Corridor, PlanningScenario } from './types';
import { distance } from './geometry';
export interface NetworkIssue { kind: 'error' | 'warning'; message: string; stationIds: string[]; corridorId?: string }
export interface NetworkReport { status: '网络可用' | '存在未连通设施' | '缺少物流集散中心' | '存在无效连接'; issues: NetworkIssue[]; unreachableIds: string[]; isolatedIds: string[]; invalidStationIds: string[]; availableCount: number; closedCount: number }
export function corridorLength(scenario: PlanningScenario, corridor: Corridor): number | null {
  const from = scenario.stations.find(x => x.id === corridor.fromStationId), to = scenario.stations.find(x => x.id === corridor.toStationId);
  return from && to ? distance(from.position, to.position) : null;
}
export function connectionError(scenario: PlanningScenario, fromId: string, toId: string): string | null {
  if (!scenario.stations.some(s => s.id === fromId) || !scenario.stations.some(s => s.id === toId)) return '航路端点设施不存在';
  if (fromId === toId) return '不能将设施连接到自身';
  if (scenario.corridors.some(c => (c.fromStationId === fromId && c.toStationId === toId) || (c.fromStationId === toId && c.toStationId === fromId))) return '两设施之间已有航路（包含反向或关闭航路）';
  return null;
}
export function checkNetwork(scenario: PlanningScenario): NetworkReport {
  const issues: NetworkIssue[] = [], edges = new Set<string>(), invalid = new Set<string>();
  const adjacency = new Map(scenario.stations.map(s => [s.id, new Set<string>()]));
  for (const c of scenario.corridors) {
    const endpoints = [c.fromStationId, c.toStationId];
    const key = JSON.stringify([...endpoints].sort());
    let error = '';
    if (!adjacency.has(c.fromStationId) || !adjacency.has(c.toStationId)) error = '端点不存在';
    else if (c.fromStationId === c.toStationId) error = '存在自连接';
    else if (edges.has(key)) error = '存在重复航路（含反向）';
    edges.add(key);
    if (error) { issues.push({ kind: 'error', message: `航路 ${c.id}：${error}`, stationIds: endpoints.filter(id => adjacency.has(id)), corridorId: c.id }); endpoints.forEach(id => { if (adjacency.has(id)) invalid.add(id); }); continue; }
    if (c.available) { adjacency.get(c.fromStationId)!.add(c.toStationId); adjacency.get(c.toStationId)!.add(c.fromStationId); }
  }
  const hubs = scenario.stations.filter(s => s.type === 'hub');
  if (!hubs.length) issues.push({ kind: 'warning', message: '缺少物流集散中心：至少需要一个 hub 才能构成配送网络。', stationIds: [] });
  const reached = new Set(hubs.map(s => s.id)), queue = [...reached];
  for (let i = 0; i < queue.length; i++) for (const id of adjacency.get(queue[i]) ?? []) if (!reached.has(id)) { reached.add(id); queue.push(id); }
  const unreachableIds = scenario.stations.filter(s => s.type !== 'hub' && !reached.has(s.id)).map(s => s.id);
  const isolatedIds = scenario.stations.filter(s => !adjacency.get(s.id)?.size).map(s => s.id);
  for (const s of scenario.stations) {
    if (unreachableIds.includes(s.id)) issues.push({ kind: 'warning', message: `${s.name || s.id}：无法通过可用航路到达物流集散中心${isolatedIds.includes(s.id) ? '，且为孤立设施' : ''}。`, stationIds: [s.id] });
    else if (isolatedIds.includes(s.id)) issues.push({ kind: 'warning', message: `${s.name || s.id}：孤立设施，没有可用连接。`, stationIds: [s.id] });
  }
  return { status: issues.some(x => x.kind === 'error') ? '存在无效连接' : !hubs.length ? '缺少物流集散中心' : unreachableIds.length || isolatedIds.length ? '存在未连通设施' : '网络可用', issues, unreachableIds, isolatedIds, invalidStationIds: [...invalid], availableCount: scenario.corridors.filter(c => c.available).length, closedCount: scenario.corridors.filter(c => !c.available).length };
}
