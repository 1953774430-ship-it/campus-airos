'use client';
import {useState} from 'react';
import Link from 'next/link';
import {useStore} from '@/lib/store';
import {useSimulationStore} from '@/lib/simulation/store';
import {requesterName,serviceLabels} from '@/lib/simulation/shared';
import type {SimulationRun} from '@/lib/simulation/types';
import {droneLabels} from '@/lib/simulation/presentation';
import {taskOffset} from '@/lib/simulation/tasks';
import {Empty,PageHeading} from './Common';
import TaskBuilder from './simulation/TaskBuilder';
import {StatusTag} from './simulation/Display';
import './Operations.css';
export default function Tasks(){
 const p=useStore(),s=useSimulationStore(),[selected,setSelected]=useState('');
 const scenario=p.scenarios.find(x=>x.id===p.selectedId)!,busy=['running','paused'].includes(s.currentRun?.status??'');
 const set=s.taskSets.find(x=>x.id===s.selectedTaskSetId);
 const matching=(r:SimulationRun)=>r.input.scenarioSnapshot.id===scenario.id&&r.input.scenarioSnapshot.version===scenario.version&&r.input.taskSet.id===set?.id&&r.input.taskSet.baseTimeISO===set?.baseTimeISO&&JSON.stringify(r.input.taskSet.tasks)===JSON.stringify(set?.tasks);
 const run=s.currentRun&&matching(s.currentRun)?s.currentRun:[...s.runs].reverse().find(matching);
 if(!s.hydrated)return <Empty title="正在读取共享任务池" detail="原任务库与实验记录保留。"/>;
 const name=(id:string)=>scenario.stations.find(x=>x.id===id)?.name??id+'（当前方案无此点）';
 const state=(id:string)=>{const task=set?.tasks.find(t=>t.id===id),frozen=run?.input.taskSet.tasks.find(t=>t.id===id);return frozen&&JSON.stringify(task)===JSON.stringify(frozen)?run?.taskStates.find(t=>t.id===id):undefined;};
 const queue=(set?.tasks??[]).map((task,order)=>({task,order})).sort((a,b)=>taskOffset(set!,a.task)-taskOffset(set!,b.task)||a.order-b.order);
 return <div className="ops-page tasks-page"><PageHeading index="02 / SHARED TASKS" title="任务调度" subtitle="多用户需求 · 统一任务池 · 共享机队"><Link className="button" href="/simulation">进入仿真运行 →</Link></PageHeading>
 <div className="tasks-columns"><div className="ops-stack">{run&&<p className="note">状态来自匹配实验 {run.id.slice(-8)} · {run.input.parameters.strategy.toUpperCase()} · 观察 {run.clockMs/1000}s；不回写任务输入。</p>}<TaskBuilder key={scenario.id} scenario={scenario} disabled={busy} compact/>
 <section className="panel task-pool"><div className="panel-title">共享任务集 <span>{set?.name} · {set?.tasks.length??0}项</span></div>
 {set?.tasks.length?<div className="table-wrap"><table><thead><tr><th>#</th><th>任务 / 需求方</th><th>起点 → 终点</th><th>重量</th><th>优先级</th><th>状态 / 操作</th></tr></thead><tbody>{set.tasks.map((t,i)=><tr key={t.id} className={selected===t.id?'row-selected':''} onClick={()=>setSelected(t.id)}><td>{i+1}</td><td><button className="text-button" onClick={()=>setSelected(t.id)}>{t.id.slice(-8)}</button><small className="table-sub">{requesterName(t)} · {serviceLabels[t.serviceType??'unknown']}</small></td><td>{name(t.fromStationId)} → {name(t.toStationId)}</td><td>{t.weightKg} kg</td><td>{t.priority}</td><td><StatusTag status={state(t.id)?.status??'scheduled'} label={state(t.id)?undefined:'待运行'}/><button className="text-button" disabled={busy} onClick={e=>{e.stopPropagation();s.deleteTask(t.id,scenario);}}>移除</button></td></tr>)}</tbody></table></div>:<Empty title="尚无共享服务需求" detail="创建单任务或切换到批量生成。"/>}
 {selected&&set?.tasks.filter(t=>t.id===selected).map(t=><p className="note" key={t.id}>所选任务 {t.id} · 提交 {taskOffset(set,t)/1000}s · 截止 {(Date.parse(t.deadlineAt)-Date.parse(set.baseTimeISO))/1000}s · {state(t.id)?.failure??'状态来自匹配的运行快照；未运行时不虚构排队进度。'}</p>)}</section></div>
 <div className="ops-stack"><section className="panel fleet-table"><div className="panel-title">共享机队管理 <span>{scenario.drones.length}架</span><Link className="button" href="/planning">机队配置 ↗</Link></div><p className="muted">读取已保存方案 v{scenario.version} · 载荷与速度均为模拟设定；机队配置沿用规划入口。</p><div className="table-wrap"><table><thead><tr><th>编号</th><th>初始 / 当前站点</th><th>载重</th><th>速度</th><th>状态</th></tr></thead><tbody>{scenario.drones.map((d,i)=>{const ds=run?.droneStates.find(x=>x.id===d.id);return <tr key={d.id}><td title={d.id}>D-{String(i+1).padStart(2,'0')}</td><td>{name(d.initialStationId)}<small className="table-sub">{ds?.leg?name(ds.leg.fromId)+' → '+name(ds.leg.toId):name(ds?.stationId??d.initialStationId)}</small></td><td>{d.maxPayloadKg} kg</td><td>{d.speedMps} m/s</td><td><StatusTag status={ds?.status??'idle'} label={ds?droneLabels[ds.status]:'初始待命'}/><small className="table-sub">{ds?.taskId?.slice(-8)}</small></td></tr>;})}</tbody></table></div>{!scenario.drones.length&&<Empty title="尚无共享机队" detail="在规划页面配置模拟机队并保存。"/>}</section>
 <section className="panel queue-panel"><div className="panel-title">任务队列 / FCFS <span>{queue.length}项输入</span></div>{run&&run.input.parameters.strategy!=='fcfs'&&<p className="note">当前实验为 Priority-ETA；下表仅预览 FCFS 输入顺序，不代表该实验的分配顺序。</p>}<div className="table-wrap"><table><thead><tr><th>顺序</th><th>任务 / 起终点</th><th>提交</th><th>重量</th><th>状态</th></tr></thead><tbody>{queue.map(({task:t},i)=><tr key={t.id} className={selected===t.id?'row-selected':''} onClick={()=>setSelected(t.id)}><td>{i+1}</td><td><button className="text-button" onClick={()=>setSelected(t.id)}>{name(t.fromStationId)} → {name(t.toStationId)}</button><small className="table-sub">{t.id.slice(-8)}</small></td><td>{taskOffset(set!,t)/1000}s</td><td>{t.weightKg}kg</td><td><StatusTag status={state(t.id)?.status??'scheduled'} label={state(t.id)?undefined:'待运行'}/></td></tr>)}</tbody></table></div>{!queue.length&&<Empty title="任务队列为空" detail="添加任务后显示真实输入顺序。"/>}<p className="muted queue-explanation">FCFS 按提交时间执行，同刻按任务集原序；优先级不参与排序。候场影响实际完成时间，因此不填充未经计算的 ETA。</p></section></div></div></div>;
}

