import type { PlanningScenario, Station } from './types';
import {validReference,validGisPosition} from './gisCoordinates';
import type {GisReference} from './gisCoordinates';
import { isInCampus } from './geometry';
import { checkNetwork } from './network';
export function stationFieldErrors(station: Station, reference?:GisReference): Partial<Record<keyof Station, string>> {
  const errors: Partial<Record<keyof Station, string>> = {};
  if (typeof station.name !== 'string' || !station.name.trim()) errors.name = '设施名称不能为空';
  if (!['hub', 'transfer', 'delivery'].includes(station.type)) errors.type = '设施类型无效';
  if (!Number.isSafeInteger(station.capacity) || station.capacity <= 0) errors.capacity = '容量必须为正整数';
  if (!Number.isFinite(station.serviceRadiusM) || station.serviceRadiusM <= 0) errors.serviceRadiusM = '服务半径必须为正数';
  if (!['existing', 'near', 'future'].includes(station.stage)) errors.stage = '规划阶段无效';
  if (!['demo', 'unverified', 'verified'].includes(station.dataStatus)) errors.dataStatus = '数据状态无效';
  if (!(reference?validGisPosition(station.position):isInCampus(station.position))) errors.position = '坐标必须位于校园有效边界内';
  return errors;
}
export function validateScenario(s: PlanningScenario): string | null {
  if(s?.coordinateReference!==undefined&&!validReference(s.coordinateReference))return 'GIS 坐标基准无效或版本不兼容';
  if (!s || typeof s.name !== 'string' || !s.name.trim()) return '方案名称不能为空';
  if (!Array.isArray(s.stations) || !Array.isArray(s.corridors) || !Array.isArray(s.drones)) return '方案结构损坏';
  const ids = new Set<string>();
  for (const entity of [...s.stations, ...s.corridors, ...s.drones]) {
    if (!entity || typeof entity.id !== 'string' || !entity.id || ids.has(entity.id)) return '对象ID缺失或重复';
    ids.add(entity.id);
  }
  for (const station of s.stations) {
    const errors = Object.values(stationFieldErrors(station,s.coordinateReference));
    if (errors.length) return `${station.name?.trim() || station.id}：${errors[0]}`;
  }
  if (s.corridors.some(c => typeof c.available !== 'boolean')) return '航路可用状态无效';
  const error = checkNetwork(s).issues.find(x => x.kind === 'error'); if (error) return error.message;
  for (const d of s.drones) if (!s.stations.some(station => station.id === d.initialStationId) || !Number.isFinite(d.maxPayloadKg) || d.maxPayloadKg <= 0 || !Number.isFinite(d.speedMps) || d.speedMps <= 0) return '无人机初始设施或模拟参数无效';
  return null;
}
export function copyScenario(s: PlanningScenario, name: string, id: string): PlanningScenario {
  if (!name.trim()) throw new Error('新方案名称不能为空');
  return { ...structuredClone(s), id, name: name.trim(), version: 1, updatedAt: new Date().toISOString() };
}
export function saveRevision(draft: PlanningScenario, saved: PlanningScenario): PlanningScenario {
  const error = validateScenario(draft); if (error) throw new Error(error);
  return { ...structuredClone(draft), name: draft.name.trim(), stations: draft.stations.map(s => ({ ...structuredClone(s), name: s.name.trim() })), version: saved.version + 1, updatedAt: new Date().toISOString() };
}
