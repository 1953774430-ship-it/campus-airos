import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../src/lib/seed';
import type { PlanningScenario } from '../src/lib/types';
import { shortestPath } from '../src/lib/simulation/routing';
import { createTask, emptyTaskSet, generateTasks, validateTaskSet } from '../src/lib/simulation/tasks';
import { createRunInput } from '../src/lib/simulation/snapshot';
import { createEngine, advanceEngine, runToEnd, abortEngine } from '../src/lib/simulation/engine';
import { calculateMetrics } from '../src/lib/simulation/metrics';
import { compareInputs, compareRuns } from '../src/lib/simulation/comparison';
import { DEFAULT_PARAMETERS, type TaskSet } from '../src/lib/simulation/types';
const params = { ...DEFAULT_PARAMETERS, horizonMs: 100_000, loadMs: 1000, unloadMs: 1000, transitMs: 3000, handoverMs: 2000 };
function fixture(): PlanningScenario {
  const s = createSeed(); s.stations = [s.stations[0], s.stations[3]];
  s.stations[0].position = { x: 100, y: 100 }; s.stations[0].capacity = 1; s.stations[1].position = { x: 220, y: 100 };
  s.corridors = [{ id: 'edge', fromStationId: 's-hub', toStationId: 's-d1', available: true }]; s.drones = [s.drones[0]];
  return s;
}
function taskSet(count = 1, weight = 5): TaskSet {
  const set = emptyTaskSet(); for (let i = 0; i < count; i++) { const task = createTask(set, 's-hub', 's-d1', weight, 0, 90, 1); task.id = `task-${i}`; set.tasks.push(task); } return set;
}
test('任务字段、时间及端点校验；优先级合法但不影响FCFS', () => {
  const s = fixture(), set = taskSet(); assert.equal(validateTaskSet(set, s, params), null);
  for (const patch of [{ weightKg: 0 }, { weightKg: Infinity }, { priority: 4 }, { toStationId: 'missing' }, { toStationId: 's-hub' }, { submittedAt: 'bad' }, { deadlineAt: set.tasks[0].submittedAt }]) {
    const copy = structuredClone(set); Object.assign(copy.tasks[0], patch); assert.ok(validateTaskSet(copy, s, params));
  }
  set.tasks[0].submittedAt = new Date(Date.parse(set.baseTimeISO) + params.horizonMs).toISOString(); assert.ok(validateTaskSet(set, s, params));
});
test('同种子批量合成内容一致，ID及任务顺序稳定', () => {
  const a = generateTasks(createSeed(), 20, 42, 2), b = generateTasks(createSeed(), 20, 42, 2);
  assert.deepEqual(a.tasks, b.tasks); assert.notDeepEqual(a.tasks, generateTasks(createSeed(), 20, 43, 2).tasks);
});
test('Dijkstra加权最短路径、双向、关闭边、等长及零长度边', () => {
  const s = fixture(); const middle = structuredClone(s.stations[0]); middle.id = 'middle'; middle.position = { x: 100, y: 200 }; s.stations.push(middle);
  s.corridors.push({ id: 'm1', fromStationId: 's-hub', toStationId: 'middle', available: true }, { id: 'm2', fromStationId: 'middle', toStationId: 's-d1', available: true });
  assert.deepEqual(shortestPath(s, 's-hub', 's-d1')!.corridorIds, ['edge']); assert.equal(shortestPath(s, 's-d1', 's-hub')!.lengthM, 120);
  s.corridors[0].available = false; assert.deepEqual(shortestPath(s, 's-hub', 's-d1')!.corridorIds, ['m1', 'm2']);
  middle.position = { x: 100, y: 100 }; assert.equal(shortestPath(s, 's-hub', 's-d1')!.lengthM, 120);
  assert.deepEqual(shortestPath(s, 's-hub', 's-d1'), shortestPath({ ...s, corridors: [...s.corridors].reverse(), stations: [...s.stations].reverse() }, 's-hub', 's-d1'));
  assert.equal(shortestPath(s, 'missing', 's-d1'), null);
});
test('快照递归冻结，与规划、任务集及参数不共享对象', () => {
  const s = fixture(), set = taskSet(), p = { ...params }, input = createRunInput(s, set, p);
  s.stations[0].position.x = 500; set.tasks[0].weightKg = 1; p.loadMs = 9000;
  assert.equal(input.scenarioSnapshot.stations[0].position.x, 100); assert.equal(input.taskSet.tasks[0].weightKg, 5); assert.equal(input.parameters.loadMs, 1000);
  assert.ok(Object.isFrozen(input.scenarioSnapshot.stations[0].position)); assert.throws(() => { input.taskSet.tasks[0].weightKg = 99; });
});
test('手算单任务：14秒端到端，12秒无人机忙碌，容量积分和载重上限', () => {
  const input = createRunInput(fixture(), taskSet(), params), run = runToEnd(input), m = run.result!;
  assert.equal(run.taskStates[0].completedAtMs, 14_000); assert.equal(m.completionRate, 1); assert.equal(m.meanDeliverySeconds, 14); assert.equal(m.meanWaitSeconds, 0);
  assert.equal(m.utilization, .12); assert.equal(m.stationUtilization['s-hub'], .01); assert.equal(m.stationUtilization['s-d1'], .01); assert.equal(m.loadedDistanceM, 120); assert.equal(m.emptyDistanceM, 0);
  assert.equal(m.onTimeTasks, 1); assert.deepEqual(m, calculateMetrics(input, run.eventLog, 100_000));
});
test('第二任务从交付点空驶取货，不自动返回或瞬移；末端交付与机队释放分离', () => {
  const run = runToEnd(createRunInput(fixture(), taskSet(2), params));
  assert.equal(run.taskStates[1].assignedAtMs, 12_000); assert.equal(run.taskStates[1].completedAtMs, 36_000);
  assert.equal(run.result!.emptyDistanceM, 120); assert.equal(run.result!.loadedDistanceM, 240); assert.equal(run.result!.meanWaitSeconds, 6); assert.equal(run.result!.meanDeliverySeconds, 25);
  const empty = run.eventLog.find(e => e.type === 'LEG_STARTED' && !e.leg!.loaded)!; assert.equal(empty.leg!.fromId, 's-d1'); assert.equal(empty.leg!.toId, 's-hub');
});
test('超载和不可达明确失败；不隐式地面运输，保留任务分母', () => {
  const s = fixture(), set = taskSet(2); set.tasks[0].weightKg = 6;
  const run = runToEnd(createRunInput(s, set, params)); assert.equal(run.result!.totalTasks, 2); assert.equal(run.result!.failedTasks, 1); assert.equal(run.result!.completionRate, .5); assert.match(run.taskStates[0].failure!, /载重/);
  s.corridors[0].available = false; const failed = runToEnd(createRunInput(s, taskSet(), params)); assert.equal(failed.result!.completedTasks, 0); assert.equal(failed.result!.meanDeliverySeconds, null); assert.match(failed.taskStates[0].failure!, /配送路径/);
});
test('空机取货不可达失败；错误初始设施阻止运行', () => {
  const s = fixture(), isolated = structuredClone(s.stations[0]); isolated.id = 'isolated'; s.stations.push(isolated); s.drones[0].initialStationId = isolated.id;
  const run = runToEnd(createRunInput(s, taskSet(), params)); assert.match(run.taskStates[0].failure!, /取货点/);
  s.drones[0].initialStationId = 'missing'; assert.throws(() => createRunInput(s, taskSet(), params));
});
test('严格FCFS队首阻塞：忙碌重载机等待，不允许后续轻任务超越', () => {
  const s = fixture(); s.drones = [{ id: 'a', initialStationId: 's-hub', maxPayloadKg: 5, speedMps: 12 }, { id: 'b', initialStationId: 's-hub', maxPayloadKg: 1, speedMps: 12 }];
  const set = taskSet(3); set.tasks[2].weightKg = 1; set.tasks[2].priority = 3;
  const run = runToEnd(createRunInput(s, set, params));
  const assignments = run.eventLog.filter(e => e.type === 'TASK_ASSIGNED'); assert.equal(assignments[0].droneId, 'a'); assert.equal(assignments[1].taskId, 'task-1'); assert.equal(assignments[1].timeMs, 12_000); assert.equal(assignments[2].timeMs, 12_000);
});
test('提交时间优先，等时按任务集序号，与priority无关', () => {
  const set = taskSet(2); set.tasks[0].submittedAt = new Date(Date.parse(set.baseTimeISO) + 10_000).toISOString(); set.tasks[0].priority = 3;
  const run = runToEnd(createRunInput(fixture(), set, params)); assert.equal(run.eventLog.find(e => e.type === 'TASK_ASSIGNED')!.taskId, 'task-1');
});
test('多无人机共享队列，服务占用不超过容量，候场FIFO', () => {
  const s = fixture(); s.drones.push({ ...s.drones[0], id: 'drone-2' }); const run = runToEnd(createRunInput(s, taskSet(3), params));
  const starts = run.eventLog.filter(e => e.type === 'SERVICE_STARTED' && e.stationId === 's-hub'); assert.equal(starts[0].timeMs, 0); assert.equal(starts[1].timeMs, 1000);
  assert.ok(run.eventLog.filter(e => e.occupied !== undefined).every(e => e.occupied! >= 0 && e.occupied! <= 1)); assert.equal(run.result!.completedTasks, 3);
});
test('中间接驳站参与容量与耗时计算', () => {
  const s = fixture(), mid = structuredClone(s.stations[0]); mid.id = 'mid'; mid.type = 'transfer'; mid.position = { x: 160, y: 100 }; s.stations.push(mid); s.corridors = [{ id: 'e1', fromStationId: 's-hub', toStationId: 'mid', available: true }, { id: 'e2', fromStationId: 'mid', toStationId: 's-d1', available: true }];
  const run = runToEnd(createRunInput(s, taskSet(), params)); assert.equal(run.result!.meanDeliverySeconds, 17); assert.equal(run.result!.stationUtilization.mid, .03);
});
test('软截止逾期继续交付；截止H恰好完成计入，之后完成不伪装', () => {
  const set = taskSet(); set.tasks[0].deadlineAt = new Date(Date.parse(set.baseTimeISO) + 5000).toISOString();
  const input = createRunInput(fixture(), set, { ...params, horizonMs: 14_000 }); const run = runToEnd(input); assert.equal(run.result!.completedTasks, 1); assert.equal(run.result!.lateTasks, 1);
  const partial = runToEnd(createRunInput(fixture(), set, { ...params, horizonMs: 13_000 })); assert.equal(partial.taskStates[0].status, 'handover'); assert.equal(partial.result!.unfinishedTasks, 1); assert.equal(partial.result!.meanDeliverySeconds, null);
});
test('暂停不推进，单步/不同推进分片结果一致，无时间积累误差', () => {
  const input = createRunInput(fixture(), taskSet(3), params), engine = createEngine(input); engine.run.status = 'running'; advanceEngine(engine, 1000); engine.run.status = 'paused'; advanceEngine(engine, 5000); assert.equal(engine.run.clockMs, 1000);
  engine.run.status = 'running'; for (let t = 2000; t <= 100_000; t += 1000) advanceEngine(engine, t);
  const single = runToEnd(input); assert.deepEqual(engine.run.eventLog, single.eventLog); assert.deepEqual(engine.run.result, single.result);
});
test('运行中修改原始布局不改变运行；输入为空时无虚构样本', () => {
  const s = fixture(), input = createRunInput(s, taskSet(), params), engine = createEngine(input); engine.run.status = 'running'; advanceEngine(engine, 5000);
  s.stations[1].position.x = 800; s.corridors[0].available = false; advanceEngine(engine, 100_000); assert.equal(engine.run.result!.meanDeliverySeconds, 14);
  const empty = fixture(); empty.drones = []; const run = runToEnd(createRunInput(empty, emptyTaskSet(), params)); assert.equal(run.result!.completionRate, null); assert.equal(run.result!.utilization, null); assert.equal(run.result!.meanWaitSeconds, null);
});
test('运行截断统计实际航程，不将未飞完航段计为全程', () => {
  const run = runToEnd(createRunInput(fixture(), taskSet(), { ...params, horizonMs: 6000 })); assert.equal(run.result!.loadedDistanceM, 60); assert.equal(run.result!.utilization, 1); assert.equal(run.result!.completedTasks, 0);
});
test('A/B严格比较：不同机队、缺少端点、参数和任务以及中止实验均拒绝', () => {
  const a = fixture(), b = structuredClone(a); b.id = 'b'; const set = taskSet(); assert.deepEqual(compareInputs(a, b, set, params), []);
  const ar = runToEnd(createRunInput(a, set, params)), br = runToEnd(createRunInput(b, set, params)); assert.deepEqual(compareRuns(ar, br), []);
  b.drones[0].speedMps = 10; assert.ok(compareInputs(a, b, set, params).length); b.drones[0].speedMps = 12;
  b.stations = b.stations.filter(s => s.id !== 's-d1'); assert.ok(compareInputs(a, b, set, params).length);
  const modified = structuredClone(br); modified.input.parameters.loadMs = 2000; assert.ok(compareRuns(ar, modified).length);
  const differentTasks = structuredClone(br); differentTasks.input.taskSet.tasks[0].priority = 2; assert.ok(compareRuns(ar, differentTasks).length);
  const aborted = createEngine(createRunInput(fixture(), set, params)); aborted.run.status = 'running'; advanceEngine(aborted, 5000); abortEngine(aborted); assert.ok(compareRuns(ar, aborted.run).length);
});
test('规划B的真实位置变化影响结果；同输入日志与指标可复现', () => {
  const a = fixture(), b = structuredClone(a); b.id = 'b'; b.stations[1].position.x = 340; const set = taskSet();
  const aRun = runToEnd(createRunInput(a, set, params)), bRun = runToEnd(createRunInput(b, set, params)); assert.deepEqual(compareRuns(aRun, bRun), []); assert.equal(aRun.result!.meanDeliverySeconds, 14); assert.equal(bRun.result!.meanDeliverySeconds, 24);
  assert.deepEqual(aRun.eventLog, runToEnd(aRun.input).eventLog);
});

test('结束边界释放机队但不再分配队首，零末端交付与零长度航段可终止', () => {
  const run = runToEnd(createRunInput(fixture(), taskSet(2), { ...params, horizonMs: 12_000, handoverMs: 0 }));
  assert.equal(run.taskStates[0].status, 'completed'); assert.equal(run.taskStates[1].status, 'queued');
  assert.equal(run.taskStates[1].assignedAtMs, undefined); assert.equal(run.result!.completionRate, .5);
  const s = fixture(); s.stations[1].position = { ...s.stations[0].position };
  const zero = runToEnd(createRunInput(s, taskSet(), { ...params, handoverMs: 0 }));
  assert.equal(zero.taskStates[0].completedAtMs, 2000); assert.equal(zero.result!.loadedDistanceM, 0);
});

test('无效处理参数、坏端点、自连接和结构损坏阻止快照创建', () => {
  for (const patch of [{ loadMs: 0 }, { unloadMs: -1 }, { transitMs: .5 }, { horizonMs: Infinity }, { handoverMs: -1 }]) {
    assert.throws(() => createRunInput(fixture(), taskSet(), { ...params, ...patch }));
  }
  const s = fixture(); s.corridors[0].toStationId = 'missing'; assert.throws(() => createRunInput(s, taskSet(), params));
  s.corridors[0].toStationId = 's-hub'; assert.throws(() => createRunInput(s, taskSet(), params));
});
