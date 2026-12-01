import type {SimulationRun} from '@/lib/simulation/types';
import {compareRuns} from '@/lib/simulation/comparison';
import {sharedMetrics} from '@/lib/simulation/shared';
import {calculateMetrics} from '@/lib/simulation/metrics';
export default function OperationalComparison({a,b}:{a:SimulationRun;b:SimulationRun}){
  if(compareRuns(a,b).length)return null;
  const am=calculateMetrics(a.input,a.eventLog,a.clockMs),bm=calculateMetrics(b.input,b.eventLog,b.clockMs),sa=sharedMetrics(a),sb=sharedMetrics(b);
  const metrics=[['完成率',am.completionRate,bm.completionRate,'%'],['平均交付时间',am.meanDeliverySeconds,bm.meanDeliverySeconds,'s'],['平均等待时间',am.meanWaitSeconds,bm.meanWaitSeconds,'s'],['实际总航程',am.emptyDistanceM+am.loadedDistanceM,bm.emptyDistanceM+bm.loadedDistanceM,'m'],...sa.drones.map(d=>[`${d.id} 利用率`,d.utilization,sb.drones.find(x=>x.id===d.id)?.utilization??null,'%'])] as [string,number|null,number|null,string][];
  const format=(v:number|null,u:string)=>v===null?'不适用':`${(u==='%'?v*100:v).toFixed(2)} ${u}`;
  return <section className="panel"><div className="panel-title">规划 A/B 指标与单机利用率对比 <span>输入检查通过</span></div>{metrics.map(([label,av,bv,unit])=>{const max=Math.max(av??0,bv??0);return <div className="strategy-metric" key={label}><strong>{label}</strong>{([['A',av],['B',bv]] as const).map(([id,value])=><div className="strategy-bar-row" key={id}><span>{id}</span><div className="strategy-bar"><i style={{width:`${value!==null&&max?value/max*100:0}%`,background:id==='A'?'var(--accent)':'var(--cyan)'}}/></div><span>{format(value,unit)}</span></div>)}<p className="muted">B−A：{av===null||bv===null?'不适用':`${((bv-av)*(unit==='%'?100:1)).toFixed(2)} ${unit==='%'?'个百分点':unit}`}</p></div>;})}<p className="note">完成率较高、时间较低通常更好；航程需结合实际完成任务量解释，不能单独判断整体优劣。利用率需结合等待和完成情况解释，较高利用率不必然表示更好的运营。没有专属机队公平基线，不计算共享优势。</p></section>;
}
