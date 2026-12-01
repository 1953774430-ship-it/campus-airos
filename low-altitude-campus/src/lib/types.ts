export type Stage = 'existing' | 'near' | 'future';
export interface Position { x: number; y: number }
export interface Building { id: string; name: string; position: Position; width: number; height: number; zone: string }
export interface Campus { id: string; name: string; coordinateSystem: 'local-meters'; buildings: Building[]; roads: { id: string; points: Position[] }[]; zones: { id: string; name: string; position: Position }[] }
export type DataStatus = 'demo' | 'unverified' | 'verified';
export interface Station { id: string; name: string; type: 'hub' | 'transfer' | 'delivery'; position: Position; capacity: number; stage: Stage; serviceRadiusM: number; dataStatus: DataStatus }
export interface Corridor { id: string; fromStationId: string; toStationId: string; available: boolean }
export interface Drone { id: string; initialStationId: string; maxPayloadKg: number; speedMps: number }
export type RequesterCategory = 'student' | 'teacher' | 'staff';
export type ServiceType = 'item' | 'document' | 'supplies';
export interface Task { id: string; fromStationId: string; toStationId: string; weightKg: number; submittedAt: string; deadlineAt: string; priority: number; requesterId?: string; requesterCategory?: RequesterCategory; serviceType?: ServiceType }
export interface PlanningScenario { coordinateReference?: import('./gisCoordinates').GisReference; id: string; name: string; version: number; stations: Station[]; corridors: Corridor[]; drones: Drone[]; updatedAt: string }
export type { SimulationRun } from './simulation/types';
export interface SavedData { schemaVersion: 2 | 3; scenarios: PlanningScenario[]; selectedId: string }
