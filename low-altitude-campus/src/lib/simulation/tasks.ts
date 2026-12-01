import type { PlanningScenario, Task } from '../types';
import { DEFAULT_ETA, type SimulationParameters, type TaskSet } from './types';
import { sharedTaskError } from './shared';
export const TASK_EPOCH = '2000-01-01T00:00:00.000Z'; // 固定模拟时间原点，不是运营日期。
export function emptyTaskSet(name = '校园配送任务集'): TaskSet { return { id: `taskset-${crypto.randomUUID()}`, name, baseTimeISO: TASK_EPOCH, tasks: [], seed: null }; }
export function taskOffset(set: TaskSet, task: Task): number { return Date.parse(task.submittedAt) - Date.parse(set.baseTimeISO); }
export function validateParameters(p: SimulationParameters): string | null {
  if (!p || p.direction !== 'undirected' || !['fcfs','priority-eta'].includes(p.strategy)) return '仅支持双向航路与已注册策略';
  const scoring = p.strategyParameters ?? DEFAULT_ETA;
  if (['priorityWeight','costWeight','urgencyWeight'].some(k => !Number.isFinite(scoring[k as keyof typeof scoring]) || scoring[k as keyof typeof scoring] < 0) || !Number.isFinite(scoring.waitWeight) || scoring.waitWeight <= 0 || ![scoring.agingMs,scoring.costScaleMs].every(x=>Number.isSafeInteger(x) && x>0)) return '评分权重须非负、等待权重须大于零，归一化时间须为正整数毫秒';
  if (p.events !== undefined && !Array.isArray(p.events)) return '异常事件应为数组';
  for (const key of ['horizonMs', 'loadMs', 'unloadMs', 'transitMs'] as const) if (!Number.isSafeInteger(p[key]) || p[key] <= 0) return '时长和处理时间必须为正整数毫秒';
  if (!Number.isSafeInteger(p.handoverMs) || p.handoverMs < 0) return '末端交付时间必须为非负整数毫秒';
  return null;
}
export function validateTaskSet(set: TaskSet, scenario: PlanningScenario, parameters: SimulationParameters): string | null {
  if (!set || typeof set.id !== 'string' || !set.id || typeof set.name !== 'string' || !set.name.trim() || !Number.isFinite(Date.parse(set.baseTimeISO)) || !Array.isArray(set.tasks)) return '任务集结构或时间原点无效';
  if (set.seed !== null && (!Number.isSafeInteger(set.seed) || set.seed < 0 || set.seed > 0xffffffff)) return '随机种子必须是 0 至 4294967295 的整数';
  const ids = new Set<string>();
  for (const task of set.tasks) {
    if (!task || typeof task.id !== 'string' || !task.id || ids.has(task.id)) return '任务 ID 缺失或重复'; ids.add(task.id);
    const sharedError = sharedTaskError(task); if (sharedError) return `${task.id}：${sharedError}`;
    if (!scenario.stations.some(s => s.id === task.fromStationId) || !scenario.stations.some(s => s.id === task.toStationId)) return `${task.id}：端点设施不存在`;
    if (task.fromStationId === task.toStationId) return `${task.id}：起终点不能相同`;
    if (!Number.isFinite(task.weightKg) || task.weightKg <= 0) return `${task.id}：重量必须为正数`;
    if (!Number.isInteger(task.priority) || task.priority < 1 || task.priority > 3) return `${task.id}：优先级必须为 1 至 3`;
    const offset = taskOffset(set, task), deadline = Date.parse(task.deadlineAt);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset >= parameters.horizonMs || !Number.isFinite(deadline) || deadline <= Date.parse(task.submittedAt)) return `${task.id}：提交时间需在运行时长内，截止时间需晚于提交时间`;
  }
  return null;
}
export function createTask(set: TaskSet, fromStationId: string, toStationId: string, weightKg: number, submitSeconds: number, deadlineSeconds: number, priority: number): Task {
  const base = Date.parse(set.baseTimeISO);
  if (![submitSeconds, deadlineSeconds].every(Number.isFinite)) throw new Error('时间必须为有效秒数');
  return { id: `task-${crypto.randomUUID()}`, fromStationId, toStationId, weightKg, submittedAt: new Date(base + Math.round(submitSeconds * 1000)).toISOString(), deadlineAt: new Date(base + Math.round(deadlineSeconds * 1000)).toISOString(), priority };
}
export function generateTasks(scenario: PlanningScenario, count: number, seed: number, intervalSeconds: number): TaskSet {
  if (!Number.isInteger(count) || count < 1 || count > 200 || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Number.isFinite(intervalSeconds) || intervalSeconds < 0) throw new Error('批量数量为 1–200，种子为无符号整数，间隔不得为负');
  const hubs = scenario.stations.filter(s => s.type === 'hub').sort((a, b) => a.id.localeCompare(b.id)), targets = scenario.stations.filter(s => s.type === 'delivery').sort((a, b) => a.id.localeCompare(b.id));
  if (!hubs.length || !targets.length) throw new Error('批量场景需要物流中心和建筑末端交付节点');
  let value = seed >>> 0; const random = () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
  const set: TaskSet = { id: `taskset-${crypto.randomUUID()}`, name: `合成配送 · seed ${seed}`, baseTimeISO: TASK_EPOCH, tasks: [], seed };
  for (let i = 0; i < count; i++) { const from = hubs[Math.floor(random() * hubs.length)], to = targets[Math.floor(random() * targets.length)]; const task = createTask(set, from.id, to.id, Math.round((.5 + random() * 4.5) * 100) / 100, i * intervalSeconds, i * intervalSeconds + 600, 1); task.id = `synthetic-${seed}-${i + 1}`; set.tasks.push(task); }
  return set;
}
