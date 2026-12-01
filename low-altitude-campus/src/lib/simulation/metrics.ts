import { LEGACY_ENGINE_VERSION, type RunInput, type SimulationEvent, type SimulationMetrics } from './types';
function calculateBaseMetrics(input: RunInput, events: readonly SimulationEvent[], observedMs: number): SimulationMetrics {
  const limit = Math.max(0, Math.min(observedMs, input.parameters.horizonMs));
  const assigned = new Map<string, number>(), completed = new Map<string, number>(), failed = new Set<string>(), busy = new Map<string, number>();
  const occupancy = new Map(input.scenarioSnapshot.stations.map(s => [s.id, { value: 0, at: 0, integral: 0 }]));
  let busyMs = 0, emptyDistanceM = 0, loadedDistanceM = 0;
  for (const event of events) {
    if (event.timeMs > limit) continue;
    if (event.type === 'TASK_ASSIGNED' && event.taskId && event.droneId) { assigned.set(event.taskId, event.timeMs); busy.set(event.droneId, event.timeMs); }
    if (event.type === 'TASK_COMPLETED' && event.taskId) completed.set(event.taskId, event.timeMs);
    if (event.type === 'TASK_FAILED' && event.taskId) failed.add(event.taskId);
    if (event.type === 'DRONE_IDLE' && event.droneId && busy.has(event.droneId)) { busyMs += event.timeMs - busy.get(event.droneId)!; busy.delete(event.droneId); }
    if ((event.type === 'SERVICE_STARTED' || event.type === 'SERVICE_ENDED') && event.stationId && event.occupied !== undefined) {
      const s = occupancy.get(event.stationId)!; s.integral += s.value * (event.timeMs - s.at); s.value = event.occupied; s.at = event.timeMs;
    }
    if (event.type === 'LEG_STARTED' && event.leg) {
      const leg = event.leg, fraction = leg.endMs === leg.startMs ? 1 : Math.max(0, Math.min(1, (limit - leg.startMs) / (leg.endMs - leg.startMs)));
      if (leg.loaded) loadedDistanceM += leg.lengthM * fraction; else emptyDistanceM += leg.lengthM * fraction;
    }
  }
  for (const start of busy.values()) busyMs += limit - start;
  let deliveryMs = 0, waitMs = 0, onTimeTasks = 0;
  const base = Date.parse(input.taskSet.baseTimeISO);
  for (const task of input.taskSet.tasks) {
    const submitted = Date.parse(task.submittedAt) - base;
    if (assigned.has(task.id)) waitMs += assigned.get(task.id)! - submitted;
    if (completed.has(task.id)) { const end = completed.get(task.id)!; deliveryMs += end - submitted; if (base + end <= Date.parse(task.deadlineAt)) onTimeTasks++; }
  }
  const totalTasks = input.taskSet.tasks.length, droneCount = input.scenarioSnapshot.drones.length;
  return { totalTasks, completedTasks: completed.size, failedTasks: failed.size, unfinishedTasks: totalTasks - completed.size - failed.size, assignedTasks: assigned.size, unassignedTasks: totalTasks - assigned.size, onTimeTasks, lateTasks: completed.size - onTimeTasks,
    completionRate: totalTasks ? completed.size / totalTasks : null, meanDeliverySeconds: completed.size ? deliveryMs / completed.size / 1000 : null, meanWaitSeconds: assigned.size ? waitMs / assigned.size / 1000 : null,
    utilization: droneCount && limit ? busyMs / (droneCount * limit) : null,
    stationUtilization: Object.fromEntries(input.scenarioSnapshot.stations.map(s => { const o = occupancy.get(s.id)!; return [s.id, limit ? (o.integral + o.value * (limit - o.at)) / (s.capacity * limit) : null]; })), emptyDistanceM, loadedDistanceM, observedMs: limit };
}

export function calculateMetrics(input: RunInput, events: readonly SimulationEvent[], observedMs: number): SimulationMetrics {
  const m=calculateBaseMetrics(input,events,observedMs); if(input.engineVersion===LEGACY_ENGINE_VERSION) return m;
  const log=events.filter(e=>e.timeMs<=m.observedMs), completed=new Map(log.filter(e=>e.type==='TASK_COMPLETED').map(e=>[e.taskId!,e.timeMs]));
  const base=Date.parse(input.taskSet.baseTimeISO), eligible=input.taskSet.tasks.filter(t=>Number.isFinite(Date.parse(t.deadlineAt)) && (Date.parse(t.deadlineAt)-base<=m.observedMs || completed.has(t.id)));
  const missed=eligible.filter(t=>!completed.has(t.id) || completed.get(t.id)!>Date.parse(t.deadlineAt)-base).length;
  const attempts=log.filter(e=>e.type==='REPLAN_SUCCEEDED'||e.type==='REPLAN_WAITING').length, successes=log.filter(e=>e.type==='REPLAN_SUCCEEDED').length;
  const utilization={...m.stationUtilization};
  for(const st of input.scenarioSnapshot.stations) {
    let cap=st.capacity, occupied=0,at=0,capacityMs=0,occupiedMs=0;
    for(const e of log) if(e.stationId===st.id && (e.capacity!==undefined || e.occupied!==undefined)) { capacityMs+=cap*(e.timeMs-at);occupiedMs+=occupied*(e.timeMs-at);at=e.timeMs;if(e.capacity!==undefined) cap=e.capacity;if(e.occupied!==undefined) occupied=e.occupied; }
    capacityMs+=cap*(m.observedMs-at);occupiedMs+=occupied*(m.observedMs-at);utilization[st.id]=capacityMs?occupiedMs/capacityMs:null;
  }
  return {...m,stationUtilization:utilization,totalCompletionSeconds:input.taskSet.tasks.length && completed.size===input.taskSet.tasks.length ? (Math.max(...completed.values())-Math.min(...input.taskSet.tasks.map(t=>Date.parse(t.submittedAt)-base)))/1000:null,timeoutRate:eligible.length?missed/eligible.length:null,replanAttempts:attempts,replanSuccesses:successes,replanSuccessRate:attempts?successes/attempts:null};
}
