'use client';
import {useMemo,useState} from 'react';
import {useSimulationStore} from '@/lib/simulation/store';
import {canonical} from '@/lib/simulation/snapshot';
import {comparisonDocument} from '@/lib/simulation/export';
import {calculateMetrics} from '@/lib/simulation/metrics';
import {sharedMetrics} from '@/lib/simulation/shared';
import {deliverySamples} from '@/lib/simulation/viewData';
import {ComparisonExports} from './RunExports';
import {Empty} from '../Common';
export default function ExperimentDashboard(){
 const s=useSimulationStore(),[aId,setA]=useState(''),[bId,setB]=useState(''),[revision,recheck]=useState(0);
 const list=[...s.runs].reverse(),a=s.runs.find(r=>r.id===aId)??list.find(r=>r.kind==='paired')??list[0],b=s.runs.find(r=>r.id===bId&&r.id!==a?.id)??list.find(r=>r.id!==a?.id&&r.pairId&&r.pairId===a?.pairId)??list.find(r=>r.id!==a?.id);
 const report=useMemo(()=>{void revision;return a&&b?comparisonDocument(a,b):null;},[a,b,revision]);
 const checks=report?{...report.checks,coordinateReferenceEqual:canonical(a!.input.scenarioSnapshot.coordinateReference??null)===canonical(b!.input.scenarioSnapshot.coordinateReference??null)}:null;
 const am=a?calculateMetrics(a.input,a.eventLog,a.clockMs):null,bm=b?calculateMetrics(b.input,b.eventLog,b.clockMs):null;
 const ad=a?deliverySamples(a):[],bd=b?deliverySamples(b):[],utilA=a?sharedMetrics(a).drones:[],utilB=b?sharedMetrics(b).drones:[];
 const stationMean=(m:typeof am)=>{const values=Object.values(m?.stationUtilization??{}).filter((v):v is number=>v!==null);return values.length?values.reduce((sum,v)=>sum+v,0)/values.length:null;};
 const values=[
 {label:'任务完成率',a:am?.completionRate??null,b:bm?.completionRate??null,percent:true,unit:'%',direction:'higher',scope:'已完成 / 全部输入任务'},
 {label:'平均交付时间',a:am?.meanDeliverySeconds??null,b:bm?.meanDeliverySeconds??null,percent:false,unit:'s',direction:'lower',scope:'完成样本 A '+(am?.completedTasks??0)+' / B '+(bm?.completedTasks??0)},
 {label:'平均等待时间',a:am?.meanWaitSeconds??null,b:bm?.meanWaitSeconds??null,percent:false,unit:'s',direction:'lower',scope:'已分配样本 A '+(am?.assignedTasks??0)+' / B '+(bm?.assignedTasks??0)},
 {label:'无人机利用率',a:am?.utilization??null,b:bm?.utilization??null,percent:true,unit:'%',direction:'neutral',scope:'忙碌时间 / 机数 / 观察时长'},
 {label:'站点利用率',a:stationMean(am),b:stationMean(bm),percent:true,unit:'%',direction:'neutral',scope:'有效站点容量时间利用率均值'},
 {label:'总航程',a:am?am.emptyDistanceM+am.loadedDistanceM:null,b:bm?bm.emptyDistanceM+bm.loadedDistanceM:null,percent:false,unit:'m',direction:'neutral',scope:'截至观察时刻空驶 + 载货'}
 ];
 const format=(v:number|null,percent:boolean,unit:string)=>v===null?'无可计算样本':(v*(percent?100:1)).toFixed(1)+' '+unit;
 const maxCount=Math.max(am?.totalTasks??0,bm?.totalTasks??0,1),end=Math.max(...ad,...bd,1),bin=end/5;
 const histogram=(samples:number[])=>Array.from({length:5},(_,i)=>samples.filter(v=>v>=i*bin&&(i===4?v<=end:v<(i+1)*bin)).length);
 const ah=histogram(ad),bh=histogram(bd),hMax=Math.max(...ah,...bh,1);
 return <section className="experiment-dashboard">
 <div className="experiment-top"><section className="panel"><div className="panel-title">实验选择 <span>冻结快照 / 仿真结果</span></div>{([{label:'A',run:a,value:aId,set:setA},{label:'B',run:b,value:bId,set:setB}]).map(({label,run,set})=><label className="field" key={label}>方案 {label} 运行记录<select aria-label={'对照实验'+label} value={run?.id??''} onChange={e=>set(e.target.value)}><option value="" disabled>请选择运行记录</option>{list.filter(r=>label==='A'||r.id!==a?.id).map(r=><option key={r.id} value={r.id}>{r.name??r.input.scenarioSnapshot.name} · v{r.input.scenarioSnapshot.version} · {r.input.parameters.strategy.toUpperCase()} · {r.id.slice(-6)}</option>)}</select></label>)}
 <button className="primary" disabled={!a||!b} onClick={()=>recheck(v=>v+1)}>对比分析 / 重新检查</button><span className="muted"> 已重新检查 {revision} 次</span><p className="muted">{a?'A 输入 '+a.input.fingerprint:''} {b?' / B 输入 '+b.input.fingerprint:''} · 历史快照不随规划修改</p></section>
 <section className="panel"><div className="panel-title">可比性检查 <span>{report?.valid?'检查通过':'待选择 / 不可比'}</span></div><div className="check-grid">{([['taskDataAndOrderEqual','任务内容与顺序'],['fleetEqual','机队与初始设施'],['parametersEqual','共同仿真参数'],['randomSeedEqual','随机种子'],['engineVersionEqual','引擎版本'],['metricVersionEqual','指标版本'],['completeWindows','完整运行窗口'],['strategyPairAllowed','策略条件'],['scenarioConditionSatisfied','方案条件'],['timeOriginEqual','时间基准'],['comparisonModeEqual','比较模式'],['coordinateReferenceEqual','坐标基准']] as const).map(([key,label])=><div className="check-row" key={key}><span>{label}</span><strong className={report?(checks![key]?'check-good':'check-bad'):''}>{report?(checks![key]?'✓ 通过':'× 不通过'):'待检查'}</strong></div>)}</div>{report&&!report.valid&&<ul className="comparison-errors">{report.errors.map(e=><li key={e}>{e}</li>)}</ul>}{!report&&<p className="note">需要两份实际运行记录。可在下方创建配置或策略配对实验。</p>}</section></div>
 <div className="comparison-kpis">{values.map(v=>{const delta=report?.valid&&v.a!==null&&v.b!==null?v.b-v.a:null,tone=delta===null||delta===0||v.direction==='neutral'?'':(v.direction==='higher'?delta>0:delta<0)?'check-good':'check-bad';return <section className="panel kpi-card" key={v.label}><span>{v.label}</span><strong>A {format(v.a,v.percent,v.unit)}</strong><small>B {format(v.b,v.percent,v.unit)}</small><p className={tone}>{delta===null?'不计算差值':(delta>0?'↑ 上升 ':delta<0?'↓ 下降 ':'无变化 ')+(delta*(v.percent?100:1)).toFixed(1)+(v.percent?' 个百分点':' '+v.unit)}</p><small>{v.scope}</small><small>{v.direction==='higher'?'较高通常更好':v.direction==='lower'?'较低通常更好':'结合完成率与服务质量解释'}</small></section>;})}</div>
 <div className="comparison-charts"><section className="panel"><div className="panel-title">任务完成情况对比</div>{report?.valid&&am&&bm?<svg viewBox="0 0 320 195" role="img" aria-label="完成任务数量柱状图"><line x1="35" y1="155" x2="295" y2="155" stroke="#A8BDD3"/>{[{label:'A',m:am,x:75},{label:'B',m:bm,x:195}].map(({label,m,x})=><g key={label}><rect x={x} y={155-m.completedTasks/maxCount*120} width="48" height={m.completedTasks/maxCount*120} fill={label==='A'?'#168BFF':'#A8BDD3'}/><text x={x+24} y={145-m.completedTasks/maxCount*120} textAnchor="middle" fill="#F1F7FF" fontSize="13">{m.completedTasks}/{m.totalTasks}</text><text x={x+24} y="178" textAnchor="middle" fill="#A8BDD3" fontSize="12">方案 {label}</text></g>)}</svg>:<Empty title="待有效对比" detail="不可比时不生成对比图表。"/>}</section>
 <section className="panel"><div className="panel-title">任务交付时间分布 <span>完成样本</span></div>{report?.valid&&(ad.length||bd.length)?<svg viewBox="0 0 340 195" role="img" aria-label="真实交付时间直方图"><line x1="24" y1="145" x2="330" y2="145" stroke="#A8BDD3"/>{ah.map((n,i)=><g key={i}><rect x={30+i*60} y={145-n/hMax*110} width="18" height={n/hMax*110} fill="#168BFF"/><rect x={49+i*60} y={145-bh[i]/hMax*110} width="18" height={bh[i]/hMax*110} fill="#A8BDD3"/><text x={48+i*60} y="163" textAnchor="middle" fontSize="9" fill="#A8BDD3">{(i*bin).toFixed(0)}–{((i+1)*bin).toFixed(0)}</text><text x={38+i*60} y={139-n/hMax*110} fill="#168BFF" fontSize="10">{n}</text><text x={55+i*60} y={139-bh[i]/hMax*110} fill="#A8BDD3" fontSize="10">{bh[i]}</text></g>)}<text x="120" y="188" fill="#A8BDD3" fontSize="11">交付时间 / 秒 · 柱高=样本数</text></svg>:<Empty title="无可计算样本" detail="只统计实际完成日志。"/>}</section>
 <section className="panel"><div className="panel-title">无人机利用率对比</div>{report?.valid?<div className="util-comparison">{utilA.map((d,i)=><div key={d.id} title={d.id}><strong>D-{String(i+1).padStart(2,'0')}</strong>{[['A',d.utilization],['B',utilB.find(x=>x.id===d.id)?.utilization??null]].map(([id,v])=><div className="util-row" key={String(id)}><span>{id}</span><div><i style={{width:Math.max(0,Math.min(100,Number(v)*100))+'%',background:id==='A'?'#168BFF':'#A8BDD3'}}/></div><span>{v===null?'无样本':(Number(v)*100).toFixed(1)+'%'}</span></div>)}</div>)}</div>:<Empty title="待有效对比" detail="需满足机队条件一致。"/>}</section></div>
 <p className="chart-legend"><i/>方案 A <i/>方案 B · 仿真结果，非真实运营数据；不预设优化策略更优</p>
 <details className="panel"><summary>指标定义与样本口径</summary><p className="note">交付时间=完成时刻−提交时刻，仅完成任务；等待时间=分配时刻−提交时刻，仅已分配任务；机队利用率=忙碌时间÷无人机数÷观察时长，含候场；总航程按真实飞行时长积分，未完成航段不计全程。站点卡为有效容量时间利用率均值，动态降容量可能超过100%。无可计算样本不填0；利用率/航程变化不能单独证明整体改善。</p></details>
 {a&&b&&<ComparisonExports a={a} b={b} valid={Boolean(report?.valid)}/>}
 </section>;
}

