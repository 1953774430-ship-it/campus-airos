import type { SimulationRun } from './types';
export function experimentName(run: SimulationRun): string { return run.name ?? `${run.input.scenarioSnapshot.name} · ${run.input.parameters.strategy.toUpperCase()} · ${run.createdAt}`; }
export function experimentKind(run: SimulationRun): string { return run.kind === 'paired' ? '配对仿真实验' : run.kind === 'single' ? '单次仿真实验' : '历史仿真实验（类型未记录）'; }
export function namedExperiment(run: SimulationRun, kind: 'single' | 'paired', pairId?: string): SimulationRun { return { ...run, name: experimentName(run), kind, ...(pairId ? { pairId } : {}) }; }
export function storageFailure(error: unknown): string {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' ? '浏览器本地存储容量不足。请先导出实验，再明确选择删除历史记录释放空间。' : '本地存储写入失败，请检查浏览器存储权限；未自动删除实验。';
}
