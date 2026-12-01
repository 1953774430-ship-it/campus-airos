import type { PlanningScenario } from '../types';
import { validateScenario } from '../scenarios';
import { validateParameters, validateTaskSet } from './tasks';
import { ENGINE_VERSION, LEGACY_ENGINE_VERSION, LEGACY_METRIC_VERSION, METRIC_VERSION, type RunInput, type SimulationParameters, type TaskSet } from './types';
import { validateEvents } from './dynamic';
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  return JSON.stringify(value);
}
export function fingerprint(value: unknown): string { let hash = 2166136261; for (const char of canonical(value)) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); } return (hash >>> 0).toString(16).padStart(8, '0'); }
export function deepFreeze<T>(value: T): T { if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value); } return value; }
export function createRunInput(scenario: PlanningScenario, set: TaskSet, parameters: SimulationParameters, engineVersion = ENGINE_VERSION, comparisonMode?: 'strategy'): RunInput {
  if(![ENGINE_VERSION,LEGACY_ENGINE_VERSION].includes(engineVersion) || (comparisonMode!==undefined && comparisonMode!=='strategy')) throw new Error('不支持的引擎或比较模式');
  if(engineVersion===LEGACY_ENGINE_VERSION && (parameters.strategy!=='fcfs' || parameters.events!==undefined || parameters.strategyParameters!==undefined || comparisonMode!==undefined)) throw new Error('旧版实验不支持新策略或事件字段');
  const error = validateScenario(scenario) || validateParameters(parameters) || validateTaskSet(set, scenario, parameters) || validateEvents(parameters.events ?? [], scenario, parameters.horizonMs); if (error) throw new Error(error);
  const data = structuredClone({ ...(comparisonMode ? {comparisonMode} : {}), scenarioSnapshot: scenario, taskSet: set, parameters, engineVersion, metricVersion: engineVersion === LEGACY_ENGINE_VERSION ? LEGACY_METRIC_VERSION : METRIC_VERSION });
  return deepFreeze({ ...data, fingerprint: fingerprint(data) });
}
