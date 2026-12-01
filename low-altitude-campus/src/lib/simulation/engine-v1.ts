import { distance } from '../geometry';
import { shortestPath } from './routing';
import { calculateMetrics } from './metrics';
import { deepFreeze } from './snapshot';
import { taskOffset } from './tasks';
import type { DroneRuntime, EngineState, RoutePlan, RunInput, ScheduledEvent, ServiceKind, SimulationEvent, SimulationRun } from './types';
export function createEngine(input: RunInput, id = `run-${crypto.randomUUID()}`): EngineState {
  // 再复制一次，调用方无法持有可变输入；运行状态与输入分离。
  const frozen = deepFreeze(structuredClone(input));
  const run: SimulationRun = { id, createdAt: new Date().toISOString(), input: frozen, status: 'ready', clockMs: 0, eventLog: [], result: null,
    taskStates: frozen.taskSet.tasks.map((t, order) => ({ id: t.id, order, status: 'scheduled' })),
    droneStates: frozen.scenarioSnapshot.drones.map(d => ({ id: d.id, stationId: d.initialStationId, status: 'idle' as const, routeIndex: 0, loaded: false })).sort((a, b) => a.id.localeCompare(b.id)),
    stationStates: frozen.scenarioSnapshot.stations.map(s => ({ id: s.id, occupied: 0, queue: [] })) };
  return { run, pending: frozen.taskSet.tasks.map((t, seq) => ({ timeMs: taskOffset(frozen.taskSet, t), phase: 2, seq, kind: 'release', taskId: t.id })), scheduleSeq: frozen.taskSet.tasks.length, requestSeq: 0 };
}
function emit(state: EngineState, event: Omit<SimulationEvent, 'seq' | 'timeMs'>) { state.run.eventLog.push({ ...event, seq: state.run.eventLog.length, timeMs: state.run.clockMs }); }
function schedule(state: EngineState, event: Omit<ScheduledEvent, 'seq'>) { state.pending.push({ ...event, seq: state.scheduleSeq++ }); }
function queueService(state: EngineState, d: DroneRuntime, kind: ServiceKind) {
  d.status = 'waiting_service';
  state.run.stationStates.find(s => s.id === d.stationId)!.queue.push({ droneId: d.id, taskId: d.taskId!, kind, requestedAtMs: state.run.clockMs, seq: state.requestSeq++ });
  emit(state, { type: 'SERVICE_QUEUED', taskId: d.taskId, droneId: d.id, stationId: d.stationId, service: kind });
}
function fly(state: EngineState, d: DroneRuntime) {
  const route = d.route!, nextId = route.stationIds[d.routeIndex + 1];
  if (!nextId) { queueService(state, d, d.loaded ? 'unloading' : 'loading'); return; }
  const scenario = state.run.input.scenarioSnapshot, from = scenario.stations.find(s => s.id === d.stationId)!, to = scenario.stations.find(s => s.id === nextId)!;
  const lengthM = distance(from.position, to.position), speed = scenario.drones.find(x => x.id === d.id)!.speedMps;
  const leg = { fromId: from.id, toId: to.id, corridorId: route.corridorIds[d.routeIndex], startMs: state.run.clockMs, endMs: state.run.clockMs + Math.ceil(lengthM / speed * 1000), lengthM, loaded: d.loaded };
  d.leg = leg; d.status = d.loaded ? 'loaded_flight' : 'empty_flight';
  emit(state, { type: 'LEG_STARTED', taskId: d.taskId, droneId: d.id, leg: { ...leg } });
  schedule(state, { timeMs: leg.endMs, phase: 1, kind: 'arrive', taskId: d.taskId!, droneId: d.id });
}
function assignTasks(state: EngineState) {
  const { run } = state, { scenarioSnapshot: scenario, taskSet } = run.input;
  if (run.clockMs >= run.input.parameters.horizonMs) return;
  const queue = run.taskStates.filter(t => t.status === 'queued').sort((a, b) => taskOffset(taskSet, taskSet.tasks[a.order]) - taskOffset(taskSet, taskSet.tasks[b.order]) || a.order - b.order);
  for (const taskState of queue) {
    const task = taskSet.tasks[taskState.order], delivery = shortestPath(scenario, task.fromStationId, task.toStationId);
    const loadCompatible = run.droneStates.filter(d => scenario.drones.find(x => x.id === d.id)!.maxPayloadKg >= task.weightKg);
    // 运行中图不变，处于同一连通分量的忙碌无人机将来仍有机会取货。
    const candidates = loadCompatible.filter(d => shortestPath(scenario, d.stationId, task.fromStationId));
    const fail = !delivery ? '无可达配送路径' : !loadCompatible.length ? '无满足载重的无人机' : !candidates.length ? '无人机无法到达取货点' : null;
    if (fail) { taskState.status = 'failed'; taskState.failure = fail; emit(state, { type: 'TASK_FAILED', taskId: task.id, reason: fail }); continue; }
    const drone = candidates.find(d => d.status === 'idle');
    if (!drone) break; // 严格FCFS：等待队首，不跳过可执行但暂无空闲机的任务。
    const pickup = shortestPath(scenario, drone.stationId, task.fromStationId)!;
    taskState.status = 'assigned'; taskState.droneId = drone.id; taskState.assignedAtMs = run.clockMs; taskState.pickupRoute = pickup; taskState.deliveryRoute = delivery!;
    drone.taskId = task.id; drone.loaded = false; drone.route = pickup; drone.routeIndex = 0;
    emit(state, { type: 'TASK_ASSIGNED', taskId: task.id, droneId: drone.id });
    if (pickup.corridorIds.length) { taskState.status = 'pickup'; fly(state, drone); } else queueService(state, drone, 'loading');
  }
}
function pumpServices(state: EngineState) {
  const { run } = state;
  for (const station of [...run.stationStates].sort((a, b) => a.id.localeCompare(b.id))) {
    const capacity = run.input.scenarioSnapshot.stations.find(s => s.id === station.id)!.capacity;
    station.queue.sort((a, b) => a.requestedAtMs - b.requestedAtMs || a.seq - b.seq);
    while (station.occupied < capacity && station.queue.length) {
      const request = station.queue.shift()!, d = run.droneStates.find(x => x.id === request.droneId)!;
      station.occupied++; d.status = request.kind;
      const duration = request.kind === 'loading' ? run.input.parameters.loadMs : request.kind === 'unloading' ? run.input.parameters.unloadMs : run.input.parameters.transitMs;
      emit(state, { type: 'SERVICE_STARTED', taskId: request.taskId, droneId: d.id, stationId: station.id, service: request.kind, occupied: station.occupied });
      schedule(state, { timeMs: run.clockMs + duration, phase: 0, kind: 'service_end', taskId: request.taskId, droneId: d.id, stationId: station.id, service: request.kind });
    }
  }
}
function processEvent(state: EngineState, event: ScheduledEvent) {
  const { run } = state, task = run.taskStates.find(t => t.id === event.taskId)!;
  if (event.kind === 'release') { task.status = 'queued'; emit(state, { type: 'TASK_RELEASED', taskId: task.id }); return; }
  if (event.kind === 'complete') { task.status = 'completed'; task.completedAtMs = run.clockMs; emit(state, { type: 'TASK_COMPLETED', taskId: task.id }); return; }
  const d = run.droneStates.find(d => d.id === event.droneId)!;
  if (event.kind === 'arrive') {
    d.stationId = d.leg!.toId; emit(state, { type: 'LEG_ARRIVED', taskId: task.id, droneId: d.id, stationId: d.stationId }); delete d.leg; d.routeIndex++;
    queueService(state, d, d.routeIndex < d.route!.corridorIds.length ? 'transit' : d.loaded ? 'unloading' : 'loading'); return;
  }
  const station = run.stationStates.find(s => s.id === event.stationId)!; station.occupied--;
  emit(state, { type: 'SERVICE_ENDED', taskId: task.id, droneId: d.id, stationId: station.id, service: event.service, occupied: station.occupied });
  if (event.service === 'loading') { d.loaded = true; d.route = task.deliveryRoute as RoutePlan; d.routeIndex = 0; task.status = 'transporting'; fly(state, d); }
  else if (event.service === 'transit') fly(state, d);
  else {
    d.status = 'idle'; d.loaded = false; delete d.route; delete d.taskId;
    emit(state, { type: 'DRONE_IDLE', taskId: task.id, droneId: d.id }); task.status = 'handover'; emit(state, { type: 'HANDOVER_STARTED', taskId: task.id, stationId: d.stationId });
    schedule(state, { timeMs: run.clockMs + run.input.parameters.handoverMs, phase: 0, kind: 'complete', taskId: task.id });
  }
}
export function advanceEngine(state: EngineState, targetMs: number): SimulationRun {
  const run = state.run; if (run.status !== 'running') return run;
  const limit = Math.min(run.input.parameters.horizonMs, Math.max(run.clockMs, Math.floor(targetMs)));
  if (!Number.isFinite(limit)) throw new Error('模拟时钟无效');
  const sortEvents = () => state.pending.sort((a, b) => a.timeMs - b.timeMs || a.phase - b.phase || a.seq - b.seq);
  sortEvents();
  while (state.pending.length && state.pending[0].timeMs <= limit) {
    const time = state.pending[0].timeMs; run.clockMs = time;
    do { const event = state.pending.shift()!; processEvent(state, event); sortEvents(); } while (state.pending[0]?.timeMs === time);
    if (time < run.input.parameters.horizonMs) { assignTasks(state); pumpServices(state); }
    sortEvents();
  }
  run.clockMs = limit;
  if (limit === run.input.parameters.horizonMs) { run.status = 'ended'; emit(state, { type: 'RUN_ENDED', reason: '达到统一运行时长' }); run.result = calculateMetrics(run.input, run.eventLog, limit); }
  return run;
}
export function abortEngine(state: EngineState): SimulationRun {
  if (['ended', 'aborted'].includes(state.run.status)) return state.run;
  state.run.status = 'aborted'; emit(state, { type: 'RUN_ENDED', reason: '用户中止' }); state.run.result = calculateMetrics(state.run.input, state.run.eventLog, state.run.clockMs); return state.run;
}
export function runToEnd(input: RunInput): SimulationRun { const engine = createEngine(input); engine.run.status = 'running'; return advanceEngine(engine, input.parameters.horizonMs); }
