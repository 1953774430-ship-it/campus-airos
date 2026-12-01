import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../src/lib/seed';
import { copyScenario, saveRevision, validateScenario } from '../src/lib/scenarios';
import { parseSavedData, STORAGE_KEY } from '../src/lib/persistence';
import { useStore } from '../src/lib/store';
let memory: Map<string, string>;
beforeEach(() => {
  memory = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) } });
  useStore.setState({ status: 'loading', error: null, scenarios: [], selectedId: '', draft: null, dirty: false, pendingId: null, warningRequested: false });
});
test('复制设施、航路与机队均为独立对象', () => {
  const a = createSeed(), b = copyScenario(a, 'B', 'scenario-b');
  b.stations[0].capacity = 9; b.stations[0].position.x = 123; b.corridors[0].available = false; b.drones[0].speedMps = 99;
  assert.equal(a.stations[0].capacity, 3); assert.equal(a.stations[0].position.x, 145); assert.equal(a.corridors[0].available, true); assert.equal(a.drones[0].speedMps, 12);
});
test('保存增加版本且快照不随后续草稿修改', () => {
  const a = createSeed(), draft = structuredClone(a); draft.stations[0].capacity = 7;
  const saved = saveRevision(draft, a); draft.stations[0].capacity = 8;
  assert.equal(saved.version, 2); assert.equal(saved.stations[0].capacity, 7); assert.equal(a.version, 1);
});
test('空名称和非正整数容量阻止保存', () => {
  const a = createSeed(); a.stations[0].name = ' '; assert.ok(validateScenario(a)); assert.throws(() => saveRevision(a, createSeed()));
  for (const capacity of [0, -1, 1.5, NaN, Infinity]) { const x = createSeed(); x.stations[0].capacity = capacity; assert.ok(validateScenario(x)); }
  assert.throws(() => copyScenario(createSeed(), ' ', 'b'));
});
test('持久化读取校验损坏结构、重复ID和无效连接', () => {
  const valid = { schemaVersion: 1, scenarios: [createSeed()], selectedId: 'scenario-a' };
  assert.equal(parseSavedData(JSON.stringify(valid)).scenarios.length, 1);
  assert.throws(() => parseSavedData('{broken'));
  assert.throws(() => parseSavedData(JSON.stringify({ ...valid, schemaVersion: 99 })));
  valid.scenarios[0].corridors[0].fromStationId = 'missing'; assert.throws(() => parseSavedData(JSON.stringify(valid)));
});
test('草稿保存、方案切换三种处理及刷新恢复', () => {
  useStore.getState().hydrate(); useStore.getState().copy('方案B');
  const bId = useStore.getState().selectedId;
  useStore.getState().editStation('s-hub', 'capacity', 8);
  assert.equal(useStore.getState().scenarios.find(x => x.id === bId)!.stations[0].capacity, 3);
  useStore.getState().select('scenario-a'); assert.equal(useStore.getState().pendingId, 'scenario-a');
  useStore.getState().resolveSwitch('cancel'); assert.equal(useStore.getState().selectedId, bId); assert.equal(useStore.getState().dirty, true);
  useStore.getState().select('scenario-a'); useStore.getState().resolveSwitch('save');
  assert.equal(useStore.getState().scenarios.find(x => x.id === bId)!.version, 2);
  assert.equal(useStore.getState().scenarios.find(x => x.id === 'scenario-a')!.stations[0].capacity, 3);
  useStore.getState().editStation('s-hub', 'capacity', 10); useStore.getState().select(bId); useStore.getState().resolveSwitch('discard');
  assert.equal(useStore.getState().scenarios[0].stations[0].capacity, 3);
  useStore.setState({ status: 'loading', scenarios: [], draft: null }); useStore.getState().hydrate();
  assert.equal(useStore.getState().selectedId, bId); assert.equal(useStore.getState().draft!.stations[0].capacity, 8);
});
test('存储失败不替换保存版本，不清空草稿', () => {
  useStore.getState().hydrate(); useStore.getState().editStation('s-hub', 'capacity', 6);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem: () => { throw new Error('quota'); } } });
  assert.equal(useStore.getState().save(), false); assert.equal(useStore.getState().dirty, true); assert.equal(useStore.getState().scenarios[0].version, 1); assert.ok(useStore.getState().error);
});
test('损坏数据不会被静默初始化覆盖', () => {
  memory.set(STORAGE_KEY, 'bad'); useStore.getState().hydrate(); assert.equal(useStore.getState().status, 'error'); assert.equal(memory.get(STORAGE_KEY), 'bad');
  useStore.getState().recover(); assert.equal(useStore.getState().status, 'ready'); assert.equal(parseSavedData(memory.get(STORAGE_KEY)!).scenarios.length, 1);
});
