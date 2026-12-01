import { distance } from '../geometry';
import { shortestPath } from './routing';
import { calculateMetrics } from './metrics';
import { deepFreeze } from './snapshot';
import { taskOffset } from './tasks';
import { runtimeNetwork } from './dynamic';
import { chooseAssignment, scoreTask, type AssignmentCandidate } from './strategy';
import type { DroneRuntime, EngineState, RoutePlan, RunInput, ScheduledEvent, ServiceKind, SimulationEvent, SimulationRun } from './types';
export function createEngine(input: RunInput, id = `run-${crypto.randomUUID()}`): EngineState {
  // 再复制一次，调用方无法持有可变输入；运行状态与输入分离。
  const frozen = deepFreeze(structuredClone(input));
  const run: SimulationRun = { id, createdAt: new Date().toISOString(), input: frozen, status: 'ready', clockMs: 0, eventLog: [], result: null,
    taskStates: frozen.taskSet.tasks.map((t, order) => ({ id: t.id, order, status: 'scheduled' })),
    droneStates: frozen.scenarioSnapshot.drones.map(d => ({ id: d.id, stationId: d.initialStationId, status: 'idle' as const, routeIndex: 0, loaded: false })).sort((a, b) => a.id.localeCompare(b.id)),
    stationStates: frozen.scenarioSnapshot.stations.map(s => ({ id: s.id, occupied: 0, queue: [] })) };
  run.dynamicState = { closedCorridorIds: [], capacities: Object.fromEntries(frozen.scenarioSnapshot.stations.map(s=>[s.id,s.capacity])), activeEventIds: [] };
  const state: EngineState = { run, pending: frozen.taskSet.tasks.map((t, seq) => ({ timeMs: taskOffset(frozen.taskSet, t), phase: 2, seq, kind: 'release', taskId: t.id })), scheduleSeq: frozen.taskSet.tasks.length, requestSeq: 0 };
  // 半开区间：同一时刻先解除旧事件，再生效新事件，不依赖表单输入顺序。
  for (const e of frozen.parameters.events ?? []) { schedule(state,{timeMs:e.startMs,phase:-1,kind:'dynamic_start',taskId:'',dynamicId:e.id}); schedule(state,{timeMs:e.endMs,phase:-2,kind:'dynamic_end',taskId:'',dynamicId:e.id}); }
  return state;
}
function emit(state: EngineState, event: Omit<SimulationEvent, 'seq' | 'timeMs'>) { state.run.eventLog.push({ ...Object.fromEntries(Object.entries(event).filter(([,value])=>value!==undefined)), type:event.type, seq: state.run.eventLog.length, timeMs: state.run.clockMs }); }
function schedule(state: EngineState, event: Omit<ScheduledEvent, 'seq'>) { state.pending.push({ ...event, seq: state.scheduleSeq++ }); }
function queueService(state: EngineState, d: DroneRuntime, kind: ServiceKind) {
  d.status = 'waiting_service';
  state.run.stationStates.find(s => s.id === d.stationId)!.queue.push({ droneId: d.id, taskId: d.taskId!, kind, requestedAtMs: state.run.clockMs, seq: state.requestSeq++ });
  emit(state, { type: 'SERVICE_QUEUED', taskId: d.taskId, droneId: d.id, stationId: d.stationId, service: kind });
}
function fly(state: EngineState, d: DroneRuntime) {
  if (state.run.clockMs >= state.run.input.parameters.horizonMs) return;
  const remaining = d.route!.corridorIds.slice(d.routeIndex), closed = state.run.dynamicState!.closedCorridorIds;
  if (d.status === 'waiting_route' || remaining.some(id=>closed.includes(id))) {
    const oldRoute = structuredClone(d.route!), task = state.run.input.taskSet.tasks.find(t=>t.id===d.taskId)!;
    const route = shortestPath(runtimeNetwork(state.run),d.stationId,d.loaded ? task.toStationId : task.fromStationId);
    if (!route) { if(d.status==='waiting_route') return; d.status='waiting_route'; emit(state,{type:'REPLAN_WAITING',taskId:d.taskId,droneId:d.id,oldRoute,reason:'动态航路不可达，在实际节点等待恢复'}); return; }
    d.route=route; d.routeIndex=0;
    const runtime=state.run.taskStates.find(t=>t.id===d.taskId)!; if(d.loaded) runtime.deliveryRoute=route; else runtime.pickupRoute=route;
    emit(state,{type:'REPLAN_SUCCEEDED',taskId:d.taskId,droneId:d.id,oldRoute,newRoute:structuredClone(route),reason:'受影响路径按当前启用航路重规划'});
  }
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
  const { run }=state, {taskSet,parameters}=run.input, scenario=runtimeNetwork(run);
  if(run.clockMs>=parameters.horizonMs) return;
  const queue=run.taskStates.filter(t=>t.status==='queued').sort((a,b)=>taskOffset(taskSet,taskSet.tasks[a.order])-taskOffset(taskSet,taskSet.tasks[b.order])||a.order-b.order);
  const possibleRecovery=(parameters.events ?? []).some(e=>e.type==='corridor-close' && e.endMs>run.clockMs);
  const pool: AssignmentCandidate[]=[];
  for(const t of queue) {
    const task=taskSet.tasks[t.order], delivery=shortestPath(scenario,task.fromStationId,task.toStationId);
    const compatible=run.droneStates.filter(d=>scenario.drones.find(x=>x.id===d.id)!.maxPayloadKg>=task.weightKg);
    const reachable=compatible.filter(d=>shortestPath(scenario,d.stationId,task.fromStationId));
    const failure=!compatible.length?'无满足载重的无人机':!delivery?'无可达配送路径':!reachable.length?'无人机无法到达取货点':null;
    if(failure) { if(possibleRecovery && compatible.length && shortestPath(run.input.scenarioSnapshot,task.fromStationId,task.toStationId) && compatible.some(d=>shortestPath(run.input.scenarioSnapshot,d.stationId,task.fromStationId))) { if(parameters.strategy==='fcfs') break; continue; } t.status='failed';t.failure=failure;emit(state,{type:'TASK_FAILED',taskId:task.id,reason:failure});continue; }
    const idle=reachable.filter(d=>d.status==='idle');
    if(parameters.strategy==='fcfs' && !idle.length) break;
    for(const d of idle) {
      const pickup=shortestPath(scenario,d.stationId,task.fromStationId)!;
      const model=scenario.drones.find(x=>x.id===d.id)!;
      const routeStations=[...pickup.stationIds,...delivery!.stationIds];
      let queueMs=0;
      for(const id of routeStations) { const st=run.stationStates.find(s=>s.id===id)!;const cap=run.dynamicState!.capacities[id];queueMs+=cap===0?parameters.horizonMs:(st.queue.length+st.occupied)*Math.max(parameters.loadMs,parameters.transitMs,parameters.unloadMs)/cap; }
      const eta=Math.ceil((pickup.lengthM+delivery!.lengthM)/model.speedMps*1000)+parameters.loadMs+parameters.unloadMs+parameters.handoverMs+Math.max(0,pickup.corridorIds.length+delivery!.corridorIds.length-2)*parameters.transitMs+queueMs;
      pool.push({taskId:t.id,droneId:d.id,order:t.order,submittedMs:taskOffset(taskSet,task),decision:scoreTask(task,taskOffset(taskSet,task),Number.isFinite(Date.parse(task.deadlineAt))?Date.parse(task.deadlineAt)-Date.parse(taskSet.baseTimeISO):null,run.clockMs,eta,parameters)});
    }
    if(parameters.strategy==='fcfs' && pool.length) break;
  }
  const chosen=chooseAssignment(pool,parameters.strategy);if(!chosen) return;
  const t=run.taskStates.find(t=>t.id===chosen.taskId)!, task=taskSet.tasks[t.order],d=run.droneStates.find(d=>d.id===chosen.droneId)!;
  const pickup=shortestPath(scenario,d.stationId,task.fromStationId)!,delivery=shortestPath(scenario,task.fromStationId,task.toStationId)!;
  t.status='assigned';t.droneId=d.id;t.assignedAtMs=run.clockMs;t.pickupRoute=pickup;t.deliveryRoute=delivery;
  d.taskId=t.id;d.loaded=false;d.route=pickup;d.routeIndex=0;
  emit(state,{type:'TASK_ASSIGNED',taskId:t.id,droneId:d.id,...(parameters.strategy==='priority-eta'?{decision:chosen.decision}:{})});
  if(pickup.corridorIds.length) {t.status='pickup';fly(state,d);} else queueService(state,d,'loading');
  assignTasks(state);
}
function pumpServices(state: EngineState) {
  const { run } = state;
  for (const station of [...run.stationStates].sort((a, b) => a.id.localeCompare(b.id))) {
    const capacity = run.dynamicState!.capacities[station.id];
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
  if (event.kind === 'dynamic_start' || event.kind === 'dynamic_end') {
    const run=state.run, dynamic=run.dynamicState!, config=run.input.parameters.events!.find(e=>e.id===event.dynamicId)!, start=event.kind==='dynamic_start';
    dynamic.activeEventIds=start ? [...dynamic.activeEventIds,config.id] : dynamic.activeEventIds.filter(id=>id!==config.id);
    if(config.type==='corridor-close') dynamic.closedCorridorIds=start ? [...dynamic.closedCorridorIds,config.targetId] : dynamic.closedCorridorIds.filter(id=>id!==config.targetId);
    else dynamic.capacities[config.targetId]=start ? config.capacity! : run.input.scenarioSnapshot.stations.find(s=>s.id===config.targetId)!.capacity;
    emit(state,{type:start?'DYNAMIC_STARTED':'DYNAMIC_ENDED',dynamicId:config.id,stationId:config.type==='capacity'?config.targetId:undefined,capacity:config.type==='capacity'?dynamic.capacities[config.targetId]:undefined,reason:config.type==='capacity'?'容量变化：既有服务继续，新服务等待可用容量':`${config.targetId}：${start?'临时关闭；已进入航段继续至下一节点':'恢复规划可用状态'}`});
    return;
  }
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
    const time = state.pending[0].timeMs; run.clockMs = time; let graphChanged=false;
    do { const event = state.pending.shift()!; graphChanged ||= event.kind === 'dynamic_start' || event.kind === 'dynamic_end'; processEvent(state, event); sortEvents(); } while (state.pending[0]?.timeMs === time);
    if (time < run.input.parameters.horizonMs) { for(const d of run.droneStates) if(graphChanged && d.status==='waiting_route') fly(state,d); assignTasks(state); pumpServices(state); }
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
