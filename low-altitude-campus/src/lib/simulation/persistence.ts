import type { PlanningScenario } from '../types';
import { createRunInput, canonical } from './snapshot';
import { emptyTaskSet, validateTaskSet } from './tasks';
import { DEFAULT_PARAMETERS, ENGINE_VERSION, LEGACY_ENGINE_VERSION, LEGACY_METRIC_VERSION, METRIC_VERSION, type TaskSet, type SimulationRun } from './types';
import { abortEngine, advanceEngine, createEngine, runToEnd } from './engine';
export const TASK_STORAGE_KEY = 'campus-airos:tasksets:v1';
export const RUN_STORAGE_KEY = 'campus-airos:runs:v1';
export function readTaskLibrary(raw: string): { taskSets: TaskSet[]; selectedTaskSetId: string } {
  const data = JSON.parse(raw);
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.taskSets) || !data.taskSets.length) throw new Error('任务集存储结构损坏');
  const ids = new Set<string>();
  for (const set of data.taskSets as TaskSet[]) {
    if (!set || !Array.isArray(set.tasks) || set.tasks.some(t => !t || typeof t.fromStationId !== 'string' || typeof t.toStationId !== 'string')) throw new Error('任务数据损坏');
    const references = [...new Set(set.tasks.flatMap(t => [t.fromStationId, t.toStationId]))];
    // 任务库与当前规划独立：规划删除设施不应导致历史任务库被当作损坏数据覆盖。
    const scaffold = { stations: references.map(id => ({ id })) } as PlanningScenario;
    const error = validateTaskSet(set, scaffold, { ...DEFAULT_PARAMETERS, horizonMs: Number.MAX_SAFE_INTEGER });
    if (error || ids.has(set.id)) throw new Error(error || '任务集 ID 重复'); ids.add(set.id);
  }
  if (!ids.has(data.selectedTaskSetId)) throw new Error('选中任务集不存在');
  return { taskSets: data.taskSets, selectedTaskSetId: data.selectedTaskSetId };
}
export function writeTaskLibrary(taskSets: TaskSet[], selectedTaskSetId: string) { localStorage.setItem(TASK_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, taskSets, selectedTaskSetId })); }
export function initialTaskLibrary() { const set = emptyTaskSet(); return { taskSets: [set], selectedTaskSetId: set.id }; }
export function readRuns(raw: string): SimulationRun[] {
  const data = JSON.parse(raw); if (!data || ![1, 2].includes(data.schemaVersion) || !Array.isArray(data.runs)) throw new Error('实验存储结构损坏');
  const ids = new Set<string>();
  return data.runs.map((stored: SimulationRun) => {
    if (!stored || typeof stored.id !== "string" || !stored.id || typeof stored.createdAt !== "string" || ids.has(stored.id) || !Number.isFinite(Date.parse(stored.createdAt)) || !['ended', 'aborted'].includes(stored.status) || !Number.isSafeInteger(stored.clockMs) || stored.clockMs < 0 || !stored.input || ![ENGINE_VERSION, LEGACY_ENGINE_VERSION].includes(stored.input.engineVersion) || stored.input.metricVersion !== (stored.input.engineVersion === LEGACY_ENGINE_VERSION ? LEGACY_METRIC_VERSION : METRIC_VERSION) || !Number.isSafeInteger(stored.input.scenarioSnapshot?.version) || stored.input.scenarioSnapshot.version < 1) throw new Error('实验版本或状态损坏');
    ids.add(stored.id);
    const input = createRunInput(stored.input.scenarioSnapshot, stored.input.taskSet, stored.input.parameters, stored.input.engineVersion, stored.input.comparisonMode);
    if (input.fingerprint !== stored.input.fingerprint || stored.clockMs > input.parameters.horizonMs || (stored.status === 'ended' && stored.clockMs !== input.parameters.horizonMs)) throw new Error('实验输入或时钟损坏');
    let replay: SimulationRun;
    if (stored.status === 'ended') replay = runToEnd(input);
    else { const engine = createEngine(input); engine.run.status = 'running'; advanceEngine(engine, stored.clockMs); replay = abortEngine(engine); }
    if (replay.status !== stored.status || canonical(replay.eventLog) !== canonical(stored.eventLog)) throw new Error('实验日志无法复现，原数据未被覆盖');
    // 从可信输入与日志重算结果，不信任存储中的结果缓存或运行状态。
    if ((stored.name !== undefined && (typeof stored.name !== 'string' || !stored.name.trim())) || (stored.kind !== undefined && !['single', 'paired'].includes(stored.kind)) || (stored.pairId !== undefined && (typeof stored.pairId !== 'string' || !stored.pairId))) throw new Error('实验名称或类型损坏');
    return { ...replay, id: stored.id, createdAt: stored.createdAt, ...(stored.name ? { name: stored.name } : {}), ...(stored.kind ? { kind: stored.kind } : {}), ...(stored.pairId ? { pairId: stored.pairId } : {}) };
  });
}
export function writeRuns(runs: SimulationRun[]) { localStorage.setItem(RUN_STORAGE_KEY, JSON.stringify({ schemaVersion: 2, runs })); }

/** 分项验证：健康实验可查看/导出，任何坏记录存在时仍禁止覆盖原始存储。 */
export function readRunLibrary(raw: string): { runs: SimulationRun[]; rejectedCount: number } {
  const data = JSON.parse(raw);
  if (!data || ![1, 2].includes(data.schemaVersion) || !Array.isArray(data.runs)) throw new Error('实验存储结构或版本不可读取');
  const runs: SimulationRun[] = [], ids = new Set<string>(); let rejectedCount = 0;
  for (const candidate of data.runs) {
    try { const run = readRuns(JSON.stringify({ schemaVersion: data.schemaVersion, runs: [candidate] }))[0]; if (ids.has(run.id)) throw new Error('实验 ID 重复'); ids.add(run.id); runs.push(run); }
    catch { rejectedCount++; }
  }
  return { runs, rejectedCount };
}
