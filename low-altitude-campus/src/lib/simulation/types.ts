import type { PlanningScenario, Task } from '../types';
export const LEGACY_ENGINE_VERSION = 'fcfs-des-v1';
export const ENGINE_VERSION = 'multi-des-v2';
export const LEGACY_METRIC_VERSION = 'log-metrics-v1';
export const METRIC_VERSION = 'log-metrics-v2';
export interface TaskSet { id: string; name: string; baseTimeISO: string; tasks: Task[]; seed: number | null }
export interface SimulationParameters { horizonMs: number; loadMs: number; unloadMs: number; transitMs: number; handoverMs: number; direction: 'undirected'; strategy: 'fcfs' | 'priority-eta'; strategyParameters?: PriorityEtaParameters; events?: DynamicEvent[]; }
export interface PriorityEtaParameters { priorityWeight: number; waitWeight: number; costWeight: number; urgencyWeight: number; agingMs: number; costScaleMs: number }
export const DEFAULT_ETA: PriorityEtaParameters = { priorityWeight: 2, waitWeight: 1, costWeight: 1, urgencyWeight: 1, agingMs: 120000, costScaleMs: 120000 };
export interface DynamicEvent { id: string; type: 'corridor-close' | 'capacity'; targetId: string; startMs: number; endMs: number; capacity?: number }
export interface Decision { strategy: string; score: number; priority: number; waiting: number; cost: number; urgency: number; etaMs: number }
export const DEFAULT_PARAMETERS: SimulationParameters = { horizonMs: 3_600_000, loadMs: 30_000, unloadMs: 20_000, transitMs: 10_000, handoverMs: 60_000, direction: 'undirected', strategy: 'fcfs' };
export interface RoutePlan { stationIds: string[]; corridorIds: string[]; lengthM: number }
export interface RunInput { comparisonMode?: 'strategy'; scenarioSnapshot: PlanningScenario; taskSet: TaskSet; parameters: SimulationParameters; engineVersion: string; metricVersion: string; fingerprint: string }
export type TaskStatus = 'scheduled' | 'queued' | 'assigned' | 'pickup' | 'transporting' | 'handover' | 'completed' | 'failed';
export interface TaskRuntime { id: string; order: number; status: TaskStatus; droneId?: string; failure?: string; assignedAtMs?: number; completedAtMs?: number; pickupRoute?: RoutePlan; deliveryRoute?: RoutePlan }
export type DroneStatus = 'idle' | 'empty_flight' | 'loaded_flight' | 'waiting_service' | 'loading' | 'unloading' | 'transit' | 'waiting_route';
export interface FlightLeg { fromId: string; toId: string; corridorId: string; startMs: number; endMs: number; lengthM: number; loaded: boolean }
export interface DroneRuntime { id: string; stationId: string; status: DroneStatus; taskId?: string; route?: RoutePlan; routeIndex: number; loaded: boolean; leg?: FlightLeg }
export type ServiceKind = 'loading' | 'unloading' | 'transit';
export interface ServiceRequest { droneId: string; taskId: string; kind: ServiceKind; requestedAtMs: number; seq: number }
export interface StationRuntime { id: string; occupied: number; queue: ServiceRequest[] }
export type EventType = 'TASK_RELEASED' | 'TASK_ASSIGNED' | 'TASK_FAILED' | 'LEG_STARTED' | 'LEG_ARRIVED' | 'SERVICE_QUEUED' | 'SERVICE_STARTED' | 'SERVICE_ENDED' | 'DRONE_IDLE' | 'HANDOVER_STARTED' | 'TASK_COMPLETED' | 'RUN_ENDED' | 'DYNAMIC_STARTED' | 'DYNAMIC_ENDED' | 'REPLAN_SUCCEEDED' | 'REPLAN_WAITING';
export interface SimulationEvent { seq: number; timeMs: number; type: EventType; taskId?: string; droneId?: string; stationId?: string; service?: ServiceKind; occupied?: number; leg?: FlightLeg; reason?: string; dynamicId?: string; capacity?: number; decision?: Decision; oldRoute?: RoutePlan; newRoute?: RoutePlan }
export interface SimulationMetrics {
  totalTasks: number; completedTasks: number; failedTasks: number; unfinishedTasks: number; assignedTasks: number; unassignedTasks: number; onTimeTasks: number; lateTasks: number;
  completionRate: number | null; meanDeliverySeconds: number | null; meanWaitSeconds: number | null; utilization: number | null;
  stationUtilization: Record<string, number | null>; emptyDistanceM: number; loadedDistanceM: number; observedMs: number;
  totalCompletionSeconds?: number | null; timeoutRate?: number | null; replanSuccessRate?: number | null; replanAttempts?: number; replanSuccesses?: number;
}
export type RunStatus = 'ready' | 'running' | 'paused' | 'ended' | 'aborted';
export interface SimulationRun { id: string; createdAt: string; name?: string; kind?: 'single' | 'paired'; pairId?: string; input: RunInput; status: RunStatus; clockMs: number; eventLog: SimulationEvent[]; taskStates: TaskRuntime[]; droneStates: DroneRuntime[]; stationStates: StationRuntime[]; result: SimulationMetrics | null; dynamicState?: { closedCorridorIds: string[]; capacities: Record<string, number>; activeEventIds: string[] } }
export interface ScheduledEvent { timeMs: number; phase: number; seq: number; kind: 'release' | 'arrive' | 'service_end' | 'complete' | 'dynamic_start' | 'dynamic_end'; taskId: string; dynamicId?: string; droneId?: string; stationId?: string; service?: ServiceKind }
export interface EngineState { run: SimulationRun; pending: ScheduledEvent[]; scheduleSeq: number; requestSeq: number }
