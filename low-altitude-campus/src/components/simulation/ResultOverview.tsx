'use client';
import { useState } from 'react';
import { useSimulationStore } from '@/lib/simulation/store';
import { calculateMetrics } from '@/lib/simulation/metrics';
import SharedAnalysis from './SharedAnalysis';
export default function ResultOverview(){
  const s=useSimulationStore(),[id,setId]=useState(''),run=s.runs.find(r=>r.id===id)??s.runs.at(-1);
  if(!run)return <section className="panel"><div className="panel-title">运营评价</div><p className="note">尚无实验，完成仿真后查看真实计算指标与共享运营分析。</p></section>;
  const m=calculateMetrics(run.input,run.eventLog,run.clockMs),stations=Object.values(m.stationUtilization).filter((x):x is number=>x!==null),stationMean=stations.length?stations.reduce((a,b)=>a+b,0)/stations.length:null;
  const value=(x:number|null,unit:string,percent=false)=>x===null?'不适用':`${(percent?x*100:x).toFixed(1)}${unit}`;
  const cards=[['任务完成率',value(m.completionRate,'%',true)],['平均交付时间',value(m.meanDeliverySeconds,' s')],['平均等待时间',value(m.meanWaitSeconds,' s')],['无人机利用率',value(m.utilization,'%',true)],['站点利用率（有效站均值）',value(stationMean,'%',true)],['实际总航程',value(m.emptyDistanceM+m.loadedDistanceM,' m')]];
  return <><section className="panel result-overview"><div className="panel-title">实验成果总览 <span>仿真结果，非真实运营</span></div><label className="field">运营分析实验<select aria-label="运营分析实验" value={run.id} onChange={e=>setId(e.target.value)}>{[...s.runs].reverse().map(r=><option key={r.id} value={r.id}>{r.name??r.id} · {r.input.scenarioSnapshot.name} v{r.input.scenarioSnapshot.version}</option>)}</select></label><div className="result-cards">{cards.map(([label,v])=><div key={label}><span>{label}</span><strong>{v}</strong></div>)}</div><p className="muted">输入 {run.input.fingerprint} · {run.status==='aborted'?'已中止，不能正式比较':'完整运行窗口'} · 截至 {m.observedMs/1000} s。站点卡片为有效站点容量时间利用率的算术均值，详细站点值在实验详情；动态降容量可能超过100%。</p></section><SharedAnalysis run={run}/></>;
}
