'use client';
import { useState } from 'react';
import { comparisonExport, runExport, type ExportFile, type RunExportKind } from '@/lib/simulation/export';
import { downloadFile } from '@/lib/simulation/download';
import type { SimulationRun } from '@/lib/simulation/types';
export function ExportButton({ label, build, disabled = false }: { label: string; build: () => ExportFile; disabled?: boolean }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [failed, setFailed] = useState(false);
  return <div className="export-action"><button disabled={disabled || busy} aria-busy={busy} onClick={async () => { setBusy(true); setMessage(''); setFailed(false); try { await new Promise<void>(resolve => window.setTimeout(resolve, 0)); const file = build(); await downloadFile(file); setMessage('已发起下载：' + file.filename); } catch (error) { setFailed(true); setMessage('导出失败：' + (error instanceof Error ? error.message : '浏览器下载不可用')); } finally { setBusy(false); } }}>{busy ? '正在准备导出…' : label}</button>{message && <small role={failed ? 'alert' : 'status'} className={failed ? 'field-error' : 'muted'}>{message}</small>}</div>;
}
export default function RunExports({ run }: { run: SimulationRun }) {
  return <div className="export-controls"><p className="muted">导出本次快照与实际日志；均为仿真数据。CSV 比例为 0–1、时间字段带单位，空值表示无样本。</p><div className="actions">{([['json', '导出完整 JSON'], ['metrics', '导出指标 CSV'], ['tasks', '导出任务 CSV'], ['events', '导出日志 CSV']] as [RunExportKind, string][]).map(([kind,label]) => <ExportButton key={kind} label={label} disabled={!['ended','aborted'].includes(run.status)} build={() => runExport(run,kind)}/>)}</div></div>;
}
export function ComparisonExports({ a, b, valid }: { a: SimulationRun; b: SimulationRun; valid: boolean }) { return <div className="export-controls"><p className="note">{valid ? '导出包含输入检查和 B−A 差值。' : '当前不可比，只导出无效检查报告和各自指标；差值为 null，不产生有效结论。'}</p><div className="actions"><ExportButton label="导出 A/B JSON" build={() => comparisonExport(a,b,'json')}/><ExportButton label="导出 A/B CSV" build={() => comparisonExport(a,b,'csv')}/></div></div>; }
