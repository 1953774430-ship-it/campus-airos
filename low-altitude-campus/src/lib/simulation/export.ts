import { commonParameters, compareRuns } from './comparison';
import { canonical } from './snapshot';
import { calculateMetrics } from './metrics';
import { sharedMetrics } from './shared';
import { experimentName, experimentKind } from './history';
import type { SimulationRun } from './types';
export const EXPORT_SCHEMA_VERSION = 1;
export interface ExportFile { filename: string; mime: string; text: string }
export type RunExportKind = 'json' | 'metrics' | 'tasks' | 'events';
function terminal(run: SimulationRun) { if (!['ended', 'aborted'].includes(run.status)) throw new Error('请先结束或中止实验，再导出终态结果。'); }
function safeName(value: string) { return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100); }
function stamp(date: string) { if (!Number.isFinite(Date.parse(date))) throw new Error('导出日期无效'); return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(date)).replace(/[^0-9]/g, ''); }
/** UTF-8 BOM + CRLF，字符串防 Excel 公式执行，数值保持数值（包括负差值）。 */
export function csv(rows: readonly (readonly unknown[])[]): string {
  const cell = (value: unknown) => { if (value === null || value === undefined) return '""'; const text = String(value); const safe = typeof value === 'string' && /^\s*[=+\-@\t\r]/.test(text) ? "'" + text : text; return '"' + safe.replace(/"/g, '""') + '"'; };
  return '\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function experimentDocument(run: SimulationRun, exportedAt = new Date().toISOString()) {
  terminal(run);
  const copy = structuredClone(run), metrics = calculateMetrics(run.input, run.eventLog, run.clockMs); copy.result = metrics;
  return { schemaVersion: EXPORT_SCHEMA_VERSION, product: 'Campus AirOS', dataNature: '示意校园 / 合成输入 / 仿真计算结果，非真实运营数据', exportedAt, timeZone: 'Asia/Shanghai', experimentName: experimentName(run), experimentType: experimentKind(run), createdAt: run.createdAt, simulatedRuntimeMs: run.clockMs, engineVersion: run.input.engineVersion, metricVersion: run.input.metricVersion, strategy: run.input.parameters.strategy, randomSeed: run.input.taskSet.seed, run: copy, sharedOperations: sharedMetrics(run),
    droneExecution: run.input.scenarioSnapshot.drones.map(d => ({ droneId: d.id, initialStationId: d.initialStationId, assignedTaskIds: run.eventLog.filter(e => e.type === 'TASK_ASSIGNED' && e.droneId === d.id).map(e => e.taskId), flightLegs: run.eventLog.filter(e => e.type === 'LEG_STARTED' && e.droneId === d.id).map(e => ({ taskId: e.taskId, leg: e.leg })) })) };
}
export function runExport(run: SimulationRun, kind: RunExportKind, exportedAt = new Date().toISOString()): ExportFile {
  const document = experimentDocument(run, exportedAt), prefix = `CampusAirOS_Experiment_${stamp(exportedAt)}_${safeName(run.id)}`;
  if (kind === 'json') return { filename: prefix + '.json', mime: 'application/json;charset=utf-8', text: JSON.stringify(document, null, 2) };
  const base = Date.parse(run.input.taskSet.baseTimeISO), name = (id: string) => run.input.scenarioSnapshot.stations.find(s => s.id === id)?.name ?? id;
  let rows: unknown[][];
  if (kind === 'metrics') {
    const m = document.run.result!, keys = Object.keys(m).filter(k => k !== 'stationUtilization') as (keyof typeof m)[];
    rows = [['实验ID', '实验名称', '创建时间ISO', '状态', '策略', '模拟输入种子', '引擎版本', '指标版本', ...keys, ...Object.keys(m.stationUtilization).map(id => `stationUtilization_${id}`)], [run.id, document.experimentName, run.createdAt, run.status, run.input.parameters.strategy, run.input.taskSet.seed, run.input.engineVersion, run.input.metricVersion, ...keys.map(k => m[k]), ...Object.values(m.stationUtilization)]];
  } else if (kind === 'tasks') {
    rows = [['实验ID', '任务ID', '取货设施ID', '取货设施', '交付设施ID', '交付设施', '重量kg', '优先级', '提交时刻ms', '截止时间ISO', '状态', '无人机ID', '分配时刻ms', '完成时刻ms', '等待秒', '交付秒', '空驶计划长度m', '配送计划长度m', '失败原因', '匿名需求方ID', '需求方类别', '校园服务类型'], ...run.input.taskSet.tasks.map(t => { const state = run.taskStates.find(s => s.id === t.id)!; const submitted = Date.parse(t.submittedAt) - base; return [run.id, t.id, t.fromStationId, name(t.fromStationId), t.toStationId, name(t.toStationId), t.weightKg, t.priority, submitted, t.deadlineAt, state.status, state.droneId, state.assignedAtMs, state.completedAtMs, state.assignedAtMs === undefined ? null : (state.assignedAtMs - submitted) / 1000, state.completedAtMs === undefined ? null : (state.completedAtMs - submitted) / 1000, state.pickupRoute?.lengthM, state.deliveryRoute?.lengthM, state.failure, t.requesterId, t.requesterCategory, t.serviceType]; })];
  } else rows = [['实验ID', '序号', '模拟时刻ms', '事件', '任务ID', '无人机ID', '设施ID', '服务类型', '处理位占用', '原因', '起点ID', '终点ID', '航路ID', '航段长度m', '载货', '航段开始ms', '预计航段结束ms','异常事件ID','动态容量','分配决策JSON','原路径JSON','新路径JSON'], ...run.eventLog.map(e => [run.id, e.seq, e.timeMs, e.type, e.taskId, e.droneId, e.stationId, e.service, e.occupied, e.reason, e.leg?.fromId, e.leg?.toId, e.leg?.corridorId, e.leg?.lengthM, e.leg?.loaded, e.leg?.startMs, e.leg?.endMs, e.dynamicId, e.capacity, e.decision ? JSON.stringify(e.decision) : '', e.oldRoute ? JSON.stringify(e.oldRoute) : '', e.newRoute ? JSON.stringify(e.newRoute) : ''])];
  return { filename: prefix + '_' + kind + '.csv', mime: 'text/csv;charset=utf-8', text: csv(rows) };
}
export function comparisonDocument(a: SimulationRun, b: SimulationRun, exportedAt = new Date().toISOString()) {
  terminal(a); terminal(b);
  const errors = compareRuns(a, b), valid = !errors.length, ai = a.input, bi = b.input;
  const strategyMode=ai.comparisonMode==='strategy' && bi.comparisonMode==='strategy';
  const checks = { comparisonModeEqual:ai.comparisonMode===bi.comparisonMode, scenarioEqualForStrategy:strategyMode ? canonical(ai.scenarioSnapshot)===canonical(bi.scenarioSnapshot) : true, strategyPairAllowed:strategyMode ? ai.parameters.strategy==='fcfs' && bi.parameters.strategy==='priority-eta' : ai.parameters.strategy===bi.parameters.strategy, taskDataAndOrderEqual: canonical(ai.taskSet.tasks) === canonical(bi.taskSet.tasks), timeOriginEqual: ai.taskSet.baseTimeISO === bi.taskSet.baseTimeISO, randomSeedEqual: ai.taskSet.seed === bi.taskSet.seed, parametersEqual: canonical(strategyMode ? commonParameters(ai.parameters) : ai.parameters) === canonical(strategyMode ? commonParameters(bi.parameters) : bi.parameters), fleetEqual: canonical([...ai.scenarioSnapshot.drones].sort((x,y) => x.id.localeCompare(y.id))) === canonical([...bi.scenarioSnapshot.drones].sort((x,y) => x.id.localeCompare(y.id))), engineVersionEqual: ai.engineVersion === bi.engineVersion, metricVersionEqual: ai.metricVersion === bi.metricVersion, completeWindows: a.status === 'ended' && b.status === 'ended', scenarioConditionSatisfied: strategyMode || ai.scenarioSnapshot.id !== bi.scenarioSnapshot.id };
  const am = calculateMetrics(ai, a.eventLog, a.clockMs), bm = calculateMetrics(bi, b.eventLog, b.clockMs);
  const keys = ['completionRate', 'meanDeliverySeconds', 'meanWaitSeconds', 'utilization', 'completedTasks', 'failedTasks', 'onTimeTasks', 'lateTasks', 'emptyDistanceM', 'loadedDistanceM', 'totalCompletionSeconds', 'timeoutRate', 'replanSuccessRate'] as const;
  const metrics = keys.map(key => ({ key, a: am[key] ?? null, b: bm[key] ?? null, deltaBMinusA: valid && am[key] != null && bm[key] != null ? bm[key]! - am[key]! : null, unit: key.endsWith('Seconds') ? 'seconds' : key.endsWith('M') ? 'meters' : key === 'completionRate' || key === 'utilization' || key.endsWith('Rate') ? 'ratio' : 'count' }));
  return { schemaVersion: EXPORT_SCHEMA_VERSION, product: 'Campus AirOS', exportedAt, dataNature: '仿真计算结果，非真实运营数据', valid, comparisonMode:strategyMode?'strategy':'configuration', declaredStrategyDifferences:strategyMode?['strategy','strategyParameters']:[], checks, errors, a: { id: a.id, name: experimentName(a), input: structuredClone(ai) }, b: { id: b.id, name: experimentName(b), input: structuredClone(bi) }, metrics };
}
export function comparisonExport(a: SimulationRun, b: SimulationRun, kind: 'json' | 'csv', exportedAt = new Date().toISOString()): ExportFile {
  const report = comparisonDocument(a,b,exportedAt), prefix = `CampusAirOS_Comparison_${stamp(exportedAt)}_${safeName(a.id)}_${safeName(b.id)}`;
  if (kind === 'json') return { filename: prefix + '.json', mime: 'application/json;charset=utf-8', text: JSON.stringify(report, null, 2) };
  return { filename: prefix + '.csv', mime: 'text/csv;charset=utf-8', text: csv([['A实验ID','B实验ID','对比有效','检查项目','检查结果','错误说明','指标','A值','B值','B减A','单位'], ...Object.entries(report.checks).map(([key,value]) => [a.id,b.id,report.valid,key,value,report.errors.join('；'),'','','','','']), ...report.metrics.map(m => [a.id,b.id,report.valid,'','',report.errors.join('；'),m.key,m.a,m.b,m.deltaBMinusA,m.unit])]) };
}
