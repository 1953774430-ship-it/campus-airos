'use client';
import ExperimentDashboard from './simulation/ExperimentDashboard';
import './Operations.css';
import { useState } from 'react';
import Link from 'next/link';
import { useStore } from '@/lib/store';
import { useSimulationStore } from '@/lib/simulation/store';
import { compareInputs, compareRuns } from '@/lib/simulation/comparison';
import { Empty, PageHeading, Stats } from './Common';
import { configurationDifferences } from '@/lib/comparison';
import NetworkStatus from './NetworkStatus';
import SharedAnalysis from './simulation/SharedAnalysis';
import ResultOverview from './simulation/ResultOverview';
import OperationalComparison from './simulation/OperationalComparison';
import { TaskSetPicker } from './simulation/TaskBuilder';
import StrategyComparison from './simulation/StrategyComparison';
import HistoryManager from './simulation/HistoryManager';
import RunExports, { ComparisonExports } from './simulation/RunExports';
import RunMetrics, { formatMetric } from './simulation/RunMetrics';
export default function Evaluation() {
  const s = useStore(), simulation = useSimulationStore();
  const [aId, setA] = useState(''), [bId, setB] = useState(''), [aRunId, setARun] = useState(''), [bRunId, setBRun] = useState('');
  const a = s.scenarios.find(x => x.id === aId) ?? s.scenarios.find(x => x.id === s.selectedId)!;
  const b = s.scenarios.find(x => x.id === bId && x.id !== a.id) ?? s.scenarios.find(x => x.id !== a.id);
  const diff = b ? configurationDifferences(a, b) : [];
  const taskSet = simulation.taskSets.find(x => x.id === simulation.selectedTaskSetId);
  const inputErrors = b && taskSet ? compareInputs(a, b, taskSet, simulation.parameters) : ['需要两个不同方案和有效任务集'];
  const busy = ['running', 'paused'].includes(simulation.currentRun?.status ?? '');
  const aRuns = simulation.runs.filter(r => r.input.scenarioSnapshot.id === a.id), bRuns = simulation.runs.filter(r => r.input.scenarioSnapshot.id === b?.id);
  const ar = aRuns.find(r => r.id === aRunId) ?? aRuns.at(-1), br = bRuns.find(r => r.id === bRunId) ?? bRuns.at(-1);
  const runErrors = ar && br ? compareRuns(ar, br) : ['请选择或生成两个完整实验'];
  const comparable = ar && br && !runErrors.length;
  return <div className="ops-page evaluation-page"><PageHeading index="04 / EVALUATION" title="方案评价" subtitle="保留配置比较，以真实事件日志计算实验指标，严格检查输入可比性。"><span className="tag">多策略 · 模拟实验</span></PageHeading><ExperimentDashboard/><details className="panel evaluation-tools"><summary>单次实验成果与共享运营分析</summary><ResultOverview/></details><details className="panel evaluation-tools"><summary>同图跨策略实验 / 场景管理</summary><StrategyComparison/></details><details className="panel evaluation-tools"><summary>规划方案比较与配对实验</summary>
    <div className="compare-grid">{[{ label: '方案 A', value: a }, { label: '方案 B', value: b }].map(({ label, value }, i) => <section className="panel" key={label}><div className="panel-title">{label}<span>{i ? 'CANDIDATE' : 'BASELINE'}</span></div>{value ? <><label className="field">比较方案<select aria-label={label} value={value.id} onChange={e => i ? setB(e.target.value) : setA(e.target.value)}>{s.scenarios.filter(x => i === 0 || x.id !== a.id).map(x => <option key={x.id} value={x.id}>{x.name} · v{x.version}</option>)}</select></label><Stats scenario={value}/><NetworkStatus scenario={value}/></> : <><Empty title="先创建方案 B" detail="目前只有一个方案。请在规划设计中复制创建独立候选方案。"/><Link className="button" href="/planning">前往规划设计</Link></>}</section>)}</div>
    <section className="panel simulation-note"><div className="panel-title">配置差异摘要 <span>A → B</span></div>{b ? diff.length ? <ul className="diff-list">{diff.map((x, i) => <li key={i}>{x}</li>)}</ul> : <Empty title="当前配置一致" detail="两个独立方案配置相同，仍可用相同任务输入验证一致性。"/> : <p className="note">需要两个不同方案才能比较。</p>}</section>
    <section className="panel simulation-note"><div className="panel-title">生成严格配对实验 <span>SAME INPUT</span></div><TaskSetPicker disabled={busy}/><p className="note">使用当前两个已保存方案，复制同一任务集、顺序、时间原点和种子，使用同一模拟参数及引擎版本。机队 ID、载重、速度和初始设施引用必须一致；不自动映射或删除任务。规划草稿不参与实验。</p><p className="tool-notice">模拟假设：运行 {simulation.parameters.horizonMs / 1000} s；装货 {simulation.parameters.loadMs / 1000} s；卸货 {simulation.parameters.unloadMs / 1000} s；接驳 {simulation.parameters.transitMs / 1000} s；末端交付 {simulation.parameters.handoverMs / 1000} s。参数在调度页修改并应用。</p>{inputErrors.length > 0 && <ul className="network-issues">{inputErrors.map(e => <li key={e}>{e}</li>)}</ul>}<div className="actions"><button className="primary" disabled={busy || !simulation.hydrated || simulation.taskStorageError || inputErrors.length > 0} onClick={() => { if (!b) return; const ids = simulation.runPair(a, b); if (ids) { setARun(ids.a); setBRun(ids.b); } }}>按相同输入运行 A / B</button><Link className="button" href="/simulation">前往创建任务 / 设置参数</Link></div>{busy && <p className="tool-notice">当前运行尚未结束，请先完成或中止，再生成配对实验。</p>}{simulation.unsavedRunIds.length > 0 && <p className="field-error">有 {simulation.unsavedRunIds.length} 个实验尚未持久化，当前可在内存查看，刷新可能丢失。到调度页重试保存。</p>}</section>
    <div className="compare-grid">{[{ label: 'A', list: aRuns, run: ar, change: setARun }, { label: 'B', list: bRuns, run: br, change: setBRun }].map(({ label, list, run, change }) => <section className="panel" key={label}><div className="panel-title">方案 {label} · 实验指标</div>{list.length ? <><label className="field">实验<select aria-label={`方案${label}实验`} value={run?.id ?? ''} onChange={e => change(e.target.value)}>{list.map(r => <option key={r.id} value={r.id}>v{r.input.scenarioSnapshot.version} · {r.input.taskSet.name} · {r.status === 'ended' ? '完整' : '中止'} · {r.id.slice(-8)}</option>)}</select></label>{run && <><p className="note">快照：{run.input.scenarioSnapshot.name} v{run.input.scenarioSnapshot.version} · 输入 {run.input.fingerprint}。历史实验不随当前配置改变。</p><RunMetrics run={run}/><RunExports run={run}/><SharedAnalysis run={run}/></>}</> : <><Empty title="尚无仿真实验" detail="生成配对实验，或在调度页实际运行保存。"/>{['任务完成率', '平均交付时间', '等待时间', '资源利用率'].map(x => <div className="metric-row" key={x}><span>{x}</span><span>待运行仿真</span></div>)}</>}</section>)}</div>
    <section className="panel"><div className="panel-title">严格可比性检查 / B − A <span>{comparable ? 'COMPARABLE' : 'BLOCKED'}</span></div>{!comparable ? <ul className="network-issues">{runErrors.map(e => <li key={e}>{e}</li>)}</ul> : <><p className="note">输入检查通过。以下差值由所选两个实验日志计算，均为模拟结果；不作为真实运营表现。无样本时不计算差值。</p>{([
      ['任务完成率', ar.result!.completionRate, br.result!.completionRate, true, ''],
      ['平均交付时间', ar.result!.meanDeliverySeconds, br.result!.meanDeliverySeconds, false, ' s'],
      ['平均等待时间', ar.result!.meanWaitSeconds, br.result!.meanWaitSeconds, false, ' s'],
      ['无人机利用率', ar.result!.utilization, br.result!.utilization, true, ''],
    ] as const).map(([label, av, bv, percent, unit]) => <div className="metric-row" key={label}><span>{label}</span><strong>{av === null || bv === null ? '无可计算样本' : percent ? `${((bv - av) * 100).toFixed(2)} 个百分点` : formatMetric(bv - av, unit)}</strong></div>)}</>}</section>
    {ar && br && <OperationalComparison a={ar} b={br}/>}
    {ar && br && <ComparisonExports a={ar} b={br} valid={Boolean(comparable)}/>}</details><HistoryManager/>
  </div>;
}
