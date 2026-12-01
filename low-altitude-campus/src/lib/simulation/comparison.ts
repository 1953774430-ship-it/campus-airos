import type { PlanningScenario } from '../types';
import { canonical } from './snapshot';
import { validateTaskSet } from './tasks';
import type { SimulationRun, SimulationParameters, TaskSet } from './types';
const fleet = (s: PlanningScenario) => [...s.drones].sort((a, b) => a.id.localeCompare(b.id));
export function compareInputs(a: PlanningScenario, b: PlanningScenario, set: TaskSet, parameters: SimulationParameters): string[] {
  const errors: string[] = [];
  if(canonical(a.coordinateReference??null)!==canonical(b.coordinateReference??null))errors.push('坐标基准不一致，禁止比较示意航程与GIS航程');
  if (a.id === b.id) errors.push('请选择两个不同方案');
  if (canonical(fleet(a)) !== canonical(fleet(b))) errors.push('机队数量、ID、载荷、速度或初始设施引用不一致');
  const aError = validateTaskSet(set, a, parameters), bError = validateTaskSet(set, b, parameters);
  if (aError) errors.push(`A：${aError}`); if (bError) errors.push(`B：${bError}`);
  return errors;
}
export function compareRuns(a: SimulationRun, b: SimulationRun): string[] {
  const strategyMode=a.input.comparisonMode==='strategy' && b.input.comparisonMode==='strategy';
  const errors = strategyMode ? [] : compareInputs(a.input.scenarioSnapshot, b.input.scenarioSnapshot, a.input.taskSet, a.input.parameters);
  if(a.input.comparisonMode!==b.input.comparisonMode) errors.push('比较模式不一致');
  if(strategyMode) {
    if(canonical(a.input.scenarioSnapshot)!==canonical(b.input.scenarioSnapshot)) errors.push('策略对照必须使用完全相同设施、航路、机队和初始位置快照');
    if(a.input.parameters.strategy!=='fcfs'||b.input.parameters.strategy!=='priority-eta') errors.push('策略对照固定A=FCFS、B=Priority-ETA');
  }
  if (a.status !== 'ended' || b.status !== 'ended' || !a.result || !b.result) errors.push('正式对比需要两个达到完整运行时长的实验，中止实验不可比较');
  if (canonical(a.input.taskSet.tasks) !== canonical(b.input.taskSet.tasks) || a.input.taskSet.baseTimeISO !== b.input.taskSet.baseTimeISO || a.input.taskSet.seed !== b.input.taskSet.seed) errors.push('任务内容、顺序、时间原点或种子不一致');
  if (canonical(strategyMode ? commonParameters(a.input.parameters) : a.input.parameters) !== canonical(strategyMode ? commonParameters(b.input.parameters) : b.input.parameters)) errors.push('运行时长、处理时间、方向或策略不一致');
  if (a.input.engineVersion !== b.input.engineVersion || a.input.metricVersion !== b.input.metricVersion) errors.push('引擎或指标版本不一致');
  return [...new Set(errors)];
}

export function commonParameters(p: SimulationParameters) { const {strategy, strategyParameters, ...common}=p; void strategy; void strategyParameters; return common; }
