import type { PlanningScenario } from '../types';
import type { DynamicEvent, SimulationRun } from './types';
export function validateEvents(events: DynamicEvent[], scenario: PlanningScenario, horizonMs: number): string | null {
  const ids = new Set<string>();
  for (const e of events) {
    if (!e || typeof e.id!=='string' || !e.id || ids.has(e.id) || !['corridor-close','capacity'].includes(e.type)) return '异常事件ID或类型无效';
    ids.add(e.id);
    if (![e.startMs,e.endMs].every(Number.isSafeInteger) || e.startMs < 0 || e.endMs <= e.startMs || e.endMs > horizonMs) return '事件时间应满足 0 ≤ 生效 < 结束 ≤ 运行时长';
    if (e.type === 'corridor-close' ? !scenario.corridors.some(c=>c.id===e.targetId) : !scenario.stations.some(s=>s.id===e.targetId)) return '事件作用对象不存在';
    if (e.type === 'capacity' && (!Number.isSafeInteger(e.capacity) || e.capacity! < 0)) return '事件容量必须为非负整数';
    if (events.some(other=>other!==e && other.type===e.type && other.targetId===e.targetId && other.startMs<e.endMs && e.startMs<other.endMs)) return '同一对象的同类事件不可重叠';
  }
  return null;
}
export function runtimeNetwork(run: SimulationRun): PlanningScenario {
  return { ...run.input.scenarioSnapshot, corridors: run.input.scenarioSnapshot.corridors.map(c=>({...c,available:c.available && !run.dynamicState?.closedCorridorIds.includes(c.id)})) };
}
