import type { PlanningScenario, Position, Station } from './types';
import {validGisPosition} from './gisCoordinates';
import type {GisReference} from './gisCoordinates';
import { isInCampus } from './geometry';
import { connectionError } from './network';
export const defaultRadius = (type: Station['type']) => type === 'hub' ? 180 : type === 'transfer' ? 120 : 30;
export function createStation(type: Station['type'], position: Position, reference?:GisReference): Station {
  if (!(reference?validGisPosition(position):isInCampus(position))) throw new Error('设施坐标必须位于校园有效边界内');
  return { id: `station-${crypto.randomUUID()}`, name: '', type, position: { ...position }, capacity: 1, stage: 'future', serviceRadiusM: defaultRadius(type), dataStatus: 'demo' };
}
export function moveStation(scenario: PlanningScenario, id: string, position: Position): PlanningScenario {
  if (!(scenario.coordinateReference?validGisPosition(position):isInCampus(position))) throw new Error('设施坐标必须位于校园有效边界内');
  const copy = structuredClone(scenario), station = copy.stations.find(s => s.id === id);
  if (!station) throw new Error('设施不存在');
  station.position = { ...position }; return copy;
}
export function removalImpact(scenario: PlanningScenario, id: string) {
  const remaining = scenario.stations.filter(s => s.id !== id);
  const replacement = remaining.find(s => s.type === 'hub') ?? remaining[0];
  return { corridorCount: scenario.corridors.filter(c => c.fromStationId === id || c.toStationId === id).length, droneCount: scenario.drones.filter(d => d.initialStationId === id).length, replacement };
}
export function removeStation(scenario: PlanningScenario, id: string): PlanningScenario {
  if (!scenario.stations.some(s => s.id === id)) throw new Error('设施不存在');
  const copy = structuredClone(scenario), { replacement } = removalImpact(copy, id);
  copy.stations = copy.stations.filter(s => s.id !== id);
  copy.corridors = copy.corridors.filter(c => c.fromStationId !== id && c.toStationId !== id);
  copy.drones = copy.drones.flatMap(d => d.initialStationId !== id ? [d] : replacement ? [{ ...d, initialStationId: replacement.id }] : []);
  return copy;
}
export function addCorridor(scenario: PlanningScenario, fromId: string, toId: string): PlanningScenario {
  const error = connectionError(scenario, fromId, toId); if (error) throw new Error(error);
  const copy = structuredClone(scenario);
  copy.corridors.push({ id: `corridor-${crypto.randomUUID()}`, fromStationId: fromId, toStationId: toId, available: true }); return copy;
}
