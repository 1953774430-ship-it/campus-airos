'use client';
import type { PlanningScenario } from '@/lib/types';
import type { SimulationRun } from '@/lib/simulation/types';
import { requesterName, serviceLabels } from '@/lib/simulation/shared';
import { droneLabels } from '@/lib/simulation/presentation';
export default function SharedFleet({scenario,run}:{scenario:PlanningScenario;run?:SimulationRun|null}) {
  const name=(id:string)=>scenario.stations.find(s=>s.id===id)?.name??id;
  return <section className="panel"><div className="panel-title">共享机队运营 <span>{scenario.drones.length} 架 · 模拟设定</span></div><p className="muted">全部匿名需求方共用此机队，一机一任务，完成运输后继续服务下一需求方。</p>{scenario.drones.map(d=>{const state=run?.droneStates.find(x=>x.id===d.id),task=run?.input.taskSet.tasks.find(t=>t.id===state?.taskId);return <div className="drone-card" key={d.id}><div className="panel-title">{d.id}<span className="tag">{state?droneLabels[state.status]:'初始待命'}</span></div><small>载荷 {d.maxPayloadKg} kg · 速度 {d.speedMps} m/s（模拟）</small><small>初始站点：{name(d.initialStationId)}</small><strong>{requesterName(task)}</strong><small>当前任务：{task?.id??'无'} · {task?serviceLabels[task.serviceType??'unknown']:''}</small><small>位置：{state?.leg?`${name(state.leg.fromId)} → ${name(state.leg.toId)}`:name(state?.stationId??d.initialStationId)}</small><small>下次可用：{!run?'未运行':state?.status==='idle'?`当前可用（${(run.clockMs/1000).toFixed(1)} s）`:'尚不能确定，受候场与后续路径影响'}</small>{state?.leg&&<small>当前航段预计结束：{state.leg.endMs/1000} s（不等于可用时刻）</small>}</div>;})}{!scenario.drones.length&&<p className="note">尚未配置机队。</p>}</section>;
}
