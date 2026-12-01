import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../src/lib/seed';
import { addCorridor, createStation, moveStation, removeStation } from '../src/lib/editing';
import { checkNetwork, corridorLength } from '../src/lib/network';
import { isInCampus, constrainToCampus, distance } from '../src/lib/geometry';
import { parseSavedData, STORAGE_KEY } from '../src/lib/persistence';
import { copyScenario, saveRevision, stationFieldErrors, validateScenario } from '../src/lib/scenarios';
import { configurationDifferences } from '../src/lib/comparison';
import { useStore } from '../src/lib/store';
let memory: Map<string, string>;
beforeEach(() => {
  memory = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) } });
  useStore.setState({ status: 'loading', error: null, scenarios: [], selectedId: '', draft: null, dirty: false, pendingId: null, warningRequested: false });
});
test('新建设施ID唯一、稳定且不共享位置对象', () => {
  const point = { x: 500, y: 300 }, stations = Array.from({ length: 100 }, () => createStation('transfer', point));
  assert.equal(new Set(stations.map(s => s.id)).size, 100);
  const id = stations[0].id; point.x = 600;
  assert.equal(stations[0].position.x, 500); assert.equal(stations[0].id, id); assert.equal(stations[0].stage, 'future');
  assert.throws(() => createStation('hub', { x: 0, y: 0 }));
});
test('删除设施级联删除航路，取消未调用操作时源方案不变', () => {
  const a = createSeed(), b = removeStation(a, 's-north');
  assert.equal(b.stations.length, 5); assert.equal(b.corridors.length, 2);
  assert.ok(b.corridors.every(c => c.fromStationId !== 's-north' && c.toStationId !== 's-north'));
  assert.equal(a.stations.length, 6); assert.equal(a.corridors.length, 5);
});
test('删除机队初始点后改派至有效设施，最后设施删除无悬空引用', () => {
  const b = removeStation(createSeed(), 's-hub');
  assert.ok(b.drones.every(d => b.stations.some(s => s.id === d.initialStationId)));
  assert.equal(validateScenario(b), null);
  let empty = b; for (const s of b.stations) empty = removeStation(empty, s.id);
  assert.equal(empty.stations.length, 0); assert.equal(empty.drones.length, 0); assert.equal(empty.corridors.length, 0);
});
test('航路拒绝自连接、同向及反向重复、不存在及未完成端点', () => {
  const a = createSeed();
  for (const [from, to] of [['s-hub', 's-hub'], ['s-hub', 's-north'], ['s-north', 's-hub'], ['missing', 's-hub'], ['s-hub', '']]) assert.throws(() => addCorridor(a, from, to));
  a.corridors[0].available = false; assert.throws(() => addCorridor(a, 's-north', 's-hub'));
  const b = addCorridor(a, 's-hub', 's-d1'); assert.equal(b.corridors.at(-1)!.available, true); assert.equal(a.corridors.length, 5);
});
test('移动设施后航路距离实时更新、复制方案及运行快照独立', () => {
  const a = createSeed(), snapshot = structuredClone(a), b = copyScenario(a, 'B', 'b');
  const moved = moveStation(b, 's-north', { x: 300, y: 300 }); moved.stations[1].serviceRadiusM = 90; moved.stations[1].dataStatus = 'unverified';
  const c = moved.corridors[0];
  assert.equal(corridorLength(moved, c), distance(moved.stations[0].position, moved.stations[1].position));
  assert.notEqual(corridorLength(a, c), corridorLength(moved, c));
  assert.ok(configurationDifferences(a, moved).some(x => x.includes('位置：')));
  assert.ok(configurationDifferences(a, moved).some(x => x.includes('服务半径：')));
  assert.equal(a.stations[1].position.x, 550); assert.equal(a.stations[1].serviceRadiusM, 120); assert.deepEqual(snapshot, a);
  assert.throws(() => moveStation(a, 's-north', { x: 900, y: 500 }));
});
test('关闭航路改变BFS可达性，重新启用恢复；孤立节点正确识别', () => {
  const a = createSeed(); assert.equal(checkNetwork(a).status, '网络可用');
  a.corridors[0].available = false;
  const closed = checkNetwork(a); assert.deepEqual(new Set(closed.unreachableIds), new Set(['s-north', 's-d1', 's-d2'])); assert.equal(closed.availableCount, 4); assert.equal(closed.closedCount, 1);
  a.corridors[0].available = true; assert.equal(checkNetwork(a).status, '网络可用');
  a.stations.push({ ...createStation('delivery', { x: 800, y: 450 }), name: '孤立末端' });
  const report = checkNetwork(a); assert.ok(report.isolatedIds.includes(a.stations.at(-1)!.id)); assert.ok(report.unreachableIds.includes(a.stations.at(-1)!.id));
});
test('BFS支持多hub及反向遍历；检测无效、自连接、重复和缺少hub', () => {
  const a = createSeed(); a.corridors.forEach(c => { [c.fromStationId, c.toStationId] = [c.toStationId, c.fromStationId]; });
  assert.equal(checkNetwork(a).status, '网络可用');
  a.stations[1].type = 'hub'; a.corridors[0].available = false; assert.equal(checkNetwork(a).status, '网络可用');
  const missing = createSeed(); missing.stations[0].type = 'transfer'; assert.equal(checkNetwork(missing).status, '缺少物流集散中心');
  const bad = createSeed(); bad.corridors.push({ id: 'duplicate', fromStationId: 's-north', toStationId: 's-hub', available: true }, { id: 'self', fromStationId: 's-hub', toStationId: 's-hub', available: true }, { id: 'invalid', fromStationId: 's-hub', toStationId: 'nope', available: true });
  assert.equal(checkNetwork(bad).issues.filter(x => x.kind === 'error').length, 3); assert.ok(checkNetwork(bad).invalidStationIds.includes('s-hub')); assert.throws(() => saveRevision(bad, createSeed()));
});
test('v1迁移保留方案A/B、ID、版本、编辑值和选中方案；v2缺字段不掩盖损坏', () => {
  const a = createSeed(), b = copyScenario(a, '我的B', 'b'); b.version = 8; b.stations[0].capacity = 9;
  const legacy = JSON.parse(JSON.stringify({ schemaVersion: 1, scenarios: [a, b], selectedId: 'b' }));
  for (const s of legacy.scenarios) for (const station of s.stations) { delete station.serviceRadiusM; delete station.dataStatus; }
  const raw = JSON.stringify(legacy), migrated = parseSavedData(raw);
  assert.equal(migrated.schemaVersion, 2); assert.equal(migrated.selectedId, 'b'); assert.equal(migrated.scenarios[1].name, '我的B'); assert.equal(migrated.scenarios[1].version, 8); assert.equal(migrated.scenarios[1].stations[0].capacity, 9);
  assert.equal(migrated.scenarios[0].stations[0].serviceRadiusM, 180); assert.equal(migrated.scenarios[0].stations[1].serviceRadiusM, 120); assert.equal(migrated.scenarios[0].stations[3].serviceRadiusM, 30); assert.equal(migrated.scenarios[0].stations[0].dataStatus, 'demo');
  memory.set(STORAGE_KEY, raw); useStore.getState().hydrate(); assert.equal(useStore.getState().selectedId, 'b'); assert.equal(memory.get(STORAGE_KEY), raw);
  useStore.getState().editStation('s-hub', 'capacity', 10); assert.equal(useStore.getState().save(), true); assert.equal(JSON.parse(memory.get(STORAGE_KEY)!).schemaVersion, 2);
  legacy.schemaVersion = 2; assert.throws(() => parseSavedData(JSON.stringify(legacy)));
});
test('字段校验拒绝非法半径、容量、类型、阶段、状态与坐标', () => {
  const a = createSeed();
  for (const patch of [{ serviceRadiusM: 0 }, { serviceRadiusM: -1 }, { serviceRadiusM: NaN }, { serviceRadiusM: Infinity }, { capacity: 1.5 }, { name: ' ' }, { position: { x: 0, y: 0 } }]) { const s = { ...a.stations[0], ...patch }; assert.ok(Object.keys(stationFieldErrors(s)).length); }
  for (const patch of [{ type: 'invalid' }, { stage: 'invalid' }, { dataStatus: 'invalid' }]) { const bad = structuredClone(a); Object.assign(bad.stations[0], patch); assert.ok(validateScenario(bad)); }
});
test('校园多边形边界内外及拖动约束一致', () => {
  assert.equal(isInCampus({ x: 45, y: 55 }), true); assert.equal(isInCampus({ x: 49, y: 490 }), false); assert.equal(isInCampus({ x: 869, y: 490 }), false);
  for (const p of [{ x: -100, y: 300 }, { x: 900, y: 600 }, { x: 500, y: 10 }]) assert.ok(isInCampus(constrainToCampus(p)));
});
test('草稿网络编辑不影响已保存方案，保存同步且A不变、刷新保留B', () => {
  useStore.getState().hydrate(); const a = structuredClone(useStore.getState().scenarios[0]); useStore.getState().copy('方案B');
  const bId = useStore.getState().selectedId, stationId = useStore.getState().addStation('transfer', { x: 700, y: 340 })!;
  useStore.getState().updateStation(stationId, { name: 'B新增接驳站', capacity: 2 }); useStore.getState().moveStation(stationId, { x: 720, y: 360 });
  const corridorId = useStore.getState().connect('s-hub', stationId)!;
  assert.equal(useStore.getState().scenarios.find(s => s.id === bId)!.stations.length, 6);
  useStore.getState().setCorridorAvailable(corridorId, false); assert.equal(checkNetwork(useStore.getState().draft!).status, '存在未连通设施');
  assert.equal(useStore.getState().save(), false); assert.equal(useStore.getState().warningRequested, true); assert.equal(useStore.getState().scenarios.find(s => s.id === bId)!.version, 1);
  useStore.getState().setCorridorAvailable(corridorId, true); assert.equal(useStore.getState().save(), true);
  const b = useStore.getState().scenarios.find(s => s.id === bId)!; assert.equal(b.stations.length, 7); assert.equal(b.stations.at(-1)!.position.x, 720); assert.equal(b.version, 2); assert.deepEqual(useStore.getState().scenarios[0], a);
  assert.ok(configurationDifferences(a, b).some(x => x.startsWith('设施数量'))); assert.ok(configurationDifferences(a, b).some(x => x.startsWith('可用航路')));
  useStore.setState({ status: 'loading', scenarios: [], draft: null }); useStore.getState().hydrate(); assert.equal(useStore.getState().selectedId, bId); assert.equal(useStore.getState().draft!.stations.length, 7);
});
test('网络警告可明确确认保存；切换时需处理警告；非法结构仍禁止保存', () => {
  useStore.getState().hydrate(); useStore.getState().copy('B'); const bId = useStore.getState().selectedId;
  useStore.getState().setCorridorAvailable('c-1', false); useStore.getState().select('scenario-a'); useStore.getState().resolveSwitch('save');
  assert.equal(useStore.getState().selectedId, bId); assert.equal(useStore.getState().warningRequested, true);
  useStore.getState().resolveSwitch('save', true); assert.equal(useStore.getState().selectedId, 'scenario-a'); assert.equal(useStore.getState().scenarios.find(s => s.id === bId)!.corridors[0].available, false);
  useStore.getState().updateStation('s-hub', { serviceRadiusM: 0 }); assert.equal(useStore.getState().save(true), false); assert.equal(useStore.getState().scenarios[0].version, 1);
});
