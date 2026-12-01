import type { Task } from '../types';
import type { SimulationRun } from './types';
import { calculateMetrics } from './metrics';
export const requesterLabels = { student: '学生', teacher: '教师', staff: '校园服务人员', unknown: '未分类（旧任务）' };
export const serviceLabels = { item: '物品配送', document: '文件配送', supplies: '校园物资运输', unknown: '未分类（旧任务）' };
export function sharedTaskError(task: Task): string | null {
  if (task.requesterId !== undefined && (typeof task.requesterId !== 'string' || !/^anon-[a-zA-Z0-9_-]{1,40}$/.test(task.requesterId))) return '需求方须使用 anon- 开头的匿名测试标识，勿填写个人信息';
  if (task.requesterCategory !== undefined && !['student','teacher','staff'].includes(task.requesterCategory)) return '需求方类别无效';
  if (task.serviceType !== undefined && !['item','document','supplies'].includes(task.serviceType)) return '服务类型无效';
  return null;
}
export function requesterName(task?: Task) { return task ? `${task.requesterId ?? '未记录匿名身份'} · ${requesterLabels[task.requesterCategory ?? 'unknown']}` : '暂无服务任务'; }
/** 不回填旧输入、不使用结果缓存，只统计观察时刻以内的实际日志。 */
export function sharedMetrics(run: SimulationRun) {
  const metrics = calculateMetrics(run.input,run.eventLog,run.clockMs);
  const log = run.eventLog.filter(e=>e.timeMs<=metrics.observedMs);
  const assignments = new Map(log.filter(e=>e.type==='TASK_ASSIGNED'&&e.taskId&&e.droneId).map(e=>[e.taskId!,e.droneId!]));
  const completed = new Set(log.filter(e=>e.type==='TASK_COMPLETED'&&e.taskId).map(e=>e.taskId!));
  const tasks = run.input.taskSet.tasks;
  const grouped = <K extends 'requesterCategory' | 'serviceType'>(key: K, labels: Record<string,string>) => Object.entries(labels).map(([id,label])=>{const subset=tasks.filter(t=>(t[key]??'unknown')===id); return {id,label,total:subset.length,completed:subset.filter(t=>completed.has(t.id)).length};});
  const drones = run.input.scenarioSnapshot.drones.map(d=>{
    const assigned = tasks.filter(t=>assignments.get(t.id)===d.id), done=assigned.filter(t=>completed.has(t.id));
    let busyStart: number | null=null,busyMs=0;
    for(const e of log) if(e.droneId===d.id) { if(e.type==='TASK_ASSIGNED') busyStart=e.timeMs; if(e.type==='DRONE_IDLE'&&busyStart!==null){busyMs+=e.timeMs-busyStart;busyStart=null;} }
    if(busyStart!==null) busyMs+=metrics.observedMs-busyStart;
    return {id:d.id,assigned:assigned.length,completed:done.length,distinctRequesters:new Set(done.flatMap(t=>t.requesterId?[t.requesterId]:[])).size,unknownIdentityCompleted:done.filter(t=>!t.requesterId).length,utilization:metrics.observedMs?busyMs/metrics.observedMs:null};
  });
  return {total:tasks.length,assigned:assignments.size,completed:tasks.filter(t=>completed.has(t.id)).length,unfinished:metrics.unfinishedTasks,failed:metrics.failedTasks,utilization:metrics.utilization,requesters:grouped('requesterCategory',requesterLabels),services:grouped('serviceType',serviceLabels),drones};
}
