import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../src/lib/seed';
import { useStore } from '../src/lib/store';
import { useSimulationStore } from '../src/lib/simulation/store';
import { createTask, emptyTaskSet } from '../src/lib/simulation/tasks';
import { createRunInput } from '../src/lib/simulation/snapshot';
import { runToEnd } from '../src/lib/simulation/engine';
import { DEFAULT_PARAMETERS } from '../src/lib/simulation/types';
import { RUN_STORAGE_KEY, TASK_STORAGE_KEY, readRuns, readTaskLibrary } from '../src/lib/simulation/persistence';
let memory: Map<string, string>;
beforeEach(() => {
  memory = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) } });
  useSimulationStore.setState({ hydrated: false, taskSets: [], selectedTaskSetId: '', currentRun: null, runs: [], unsavedRunIds: [], taskStorageError: false, runStorageError: false, parameters: { ...DEFAULT_PARAMETERS }, error: null }); useSimulationStore.getState().reset();
  useStore.setState({ status: 'loading', scenarios: [], selectedId: '', draft: null, dirty: false, error: null, warningRequested: false, pendingId: null });
});
function prepare() { useStore.getState().hydrate(); useSimulationStore.getState().hydrate(); const s = useStore.getState().scenarios[0], sim = useSimulationStore.getState(), set = sim.taskSets[0]; assert.ok(sim.addTask(createTask(set, 's-hub', 's-d1', 2, 0, 600, 1), s)); return s; }
test('规划草稿、运行中规划保存及全局选择不修改当前快照', () => {
  const scenario = prepare(); useSimulationStore.getState().start(scenario); const run = useSimulationStore.getState().currentRun!;
  useStore.getState().editStation('s-hub', 'capacity', 99); assert.equal(run.input.scenarioSnapshot.stations[0].capacity, 3); assert.ok(useStore.getState().save()); useStore.getState().copy('B');
  assert.equal(useSimulationStore.getState().currentRun!.input.scenarioSnapshot.id, 'scenario-a'); assert.equal(useSimulationStore.getState().currentRun!.input.scenarioSnapshot.version, 1);
  const oldSet = useSimulationStore.getState().taskSets[0]; assert.equal(useSimulationStore.getState().addTask(createTask(oldSet, 's-hub', 's-d2', 1, 0, 600, 1), scenario), false);
});
test('运行控制暂停、单步、倍速无数据耦合，终态独立持久化并可重算恢复', () => {
  const scenario = prepare(); useSimulationStore.getState().start(scenario); useSimulationStore.getState().pause(); useSimulationStore.getState().advanceBy(1000); assert.equal(useSimulationStore.getState().currentRun!.clockMs, 0);
  useSimulationStore.getState().step(); assert.ok(useSimulationStore.getState().currentRun!.clockMs > 0); useSimulationStore.getState().setSpeed(60); useSimulationStore.getState().finish();
  const run = useSimulationStore.getState().currentRun!; assert.equal(run.status, 'ended'); assert.ok(memory.has(TASK_STORAGE_KEY)); assert.ok(memory.has(RUN_STORAGE_KEY)); assert.deepEqual(readRuns(memory.get(RUN_STORAGE_KEY)!)[0].result, run.result);
  assert.equal(readTaskLibrary(memory.get(TASK_STORAGE_KEY)!).taskSets[0].tasks.length, 1);
  useSimulationStore.setState({ hydrated: false, runs: [], taskSets: [], currentRun: null }); useSimulationStore.getState().hydrate(); assert.equal(useSimulationStore.getState().runs.length, 1); assert.equal(useSimulationStore.getState().taskSets[0].tasks.length, 1);
});
test('保存失败保留实验内存结果并可重试，不影响规划存储', () => {
  const scenario = prepare(); useSimulationStore.getState().start(scenario);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem: () => { throw new Error('quota'); } } });
  useSimulationStore.getState().finish(); assert.equal(useSimulationStore.getState().runs.length, 1); assert.ok(useSimulationStore.getState().unsavedRunIds.length); assert.match(useSimulationStore.getState().error!, /保存失败/);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem: (key: string, value: string) => memory.set(key, value) } }); assert.ok(useSimulationStore.getState().saveCurrent()); assert.equal(useSimulationStore.getState().unsavedRunIds.length, 0);
});
test('损坏实验不被覆盖，健康任务库与规划仍正常；显式恢复后可写', () => {
  const scenario = prepare(); memory.set(RUN_STORAGE_KEY, '{bad'); useSimulationStore.setState({ hydrated: false }); useSimulationStore.getState().hydrate(); assert.equal(useSimulationStore.getState().runStorageError, true);
  useSimulationStore.getState().start(scenario); useSimulationStore.getState().finish(); assert.equal(memory.get(RUN_STORAGE_KEY), '{bad'); assert.equal(useStore.getState().scenarios.length, 1); assert.equal(useSimulationStore.getState().taskSets[0].tasks.length, 1);
  useSimulationStore.getState().recover('runs'); assert.equal(useSimulationStore.getState().runStorageError, false); assert.ok(useSimulationStore.getState().saveCurrent());
});
test('读取实验拒绝篡改日志；不信任结果缓存；任务端点删除不损坏任务库', () => {
  const s = createSeed(), set = emptyTaskSet(); set.tasks.push(createTask(set, 's-hub', 's-d1', 1, 0, 600, 1)); const run = runToEnd(createRunInput(s, set, DEFAULT_PARAMETERS));
  const data = JSON.parse(JSON.stringify({ schemaVersion: 1, runs: [run] })); data.runs[0].result.completedTasks = 999; assert.equal(readRuns(JSON.stringify(data))[0].result!.completedTasks, 1);
  data.runs[0].eventLog[0].timeMs = 123; assert.throws(() => readRuns(JSON.stringify(data)));
  assert.equal(readTaskLibrary(JSON.stringify({ schemaVersion: 1, taskSets: [set], selectedTaskSetId: set.id })).taskSets[0].tasks[0].toStationId, 's-d1');
});
test('成对运行严格检查，保存失败时两份结果均保留内存', () => {
  const a = prepare(), b = structuredClone(a); b.id = 'b'; b.stations[3].position.x += 20;
  assert.ok(useSimulationStore.getState().runPair(a, b)); assert.equal(useSimulationStore.getState().runs.length, 2);
  b.drones[0].speedMps = 9; assert.equal(useSimulationStore.getState().runPair(a, b), null); assert.equal(useSimulationStore.getState().runs.length, 2);
  b.drones[0].speedMps = 12; Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem: () => { throw new Error('quota'); } } }); assert.equal(useSimulationStore.getState().runPair(a, b), null); assert.equal(useSimulationStore.getState().runs.length, 4); assert.equal(useSimulationStore.getState().unsavedRunIds.length, 2);
});
