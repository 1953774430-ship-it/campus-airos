import { checkNetwork } from '@/lib/network';
import type { PlanningScenario } from '@/lib/types';
export default function NetworkStatus({ scenario, onSelect }: { scenario: PlanningScenario; onSelect?: (id: string) => void }) {
  const report = checkNetwork(scenario);
  return <section className="network-status"><div className="panel-title">规划网络检查 <span className={`tag ${report.issues.length ? 'warning' : ''}`}>{report.status}</span></div><p className="muted">可用 {report.availableCount} 条 · 关闭 {report.closedCount} 条 · 双向连通检查</p>{report.issues.length ? <ul className="network-issues">{report.issues.map((issue, i) => <li key={i} className={issue.kind}>{onSelect && (issue.stationIds[0] || issue.corridorId) ? <button onClick={() => onSelect(issue.corridorId ?? issue.stationIds[0])}>{issue.message}</button> : issue.message}</li>)}</ul> : <p className="muted">全部设施已连通。此检查不代表真实运营性能。</p>}</section>;
}
