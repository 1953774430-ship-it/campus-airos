'use client';
import { useEffect } from 'react';
import { ExportButton } from './RunExports';
import { RUN_STORAGE_KEY } from '@/lib/simulation/persistence';
import { useSimulationStore } from '@/lib/simulation/store';
export function SimulationClock() {
  const status = useSimulationStore(s => s.currentRun?.status), speed = useSimulationStore(s => s.speed);
  useEffect(() => { if (status !== 'running') return; const timer = window.setInterval(() => useSimulationStore.getState().advanceBy(100 * speed), 100); return () => window.clearInterval(timer); }, [status, speed]);
  return null;
}
export function SimulationNotice() {
  const error = useSimulationStore(s => s.error), taskError = useSimulationStore(s => s.taskStorageError), runError = useSimulationStore(s => s.runStorageError);
  return error || taskError || runError ? <div className="error-banner" role="alert"><span>{error || '仿真存储需要恢复，原始数据未覆盖。'}</span><div className="actions">{taskError && <button onClick={() => { if (confirm('重建空任务库将替换损坏的任务存储。规划方案不受影响。确认恢复？')) useSimulationStore.getState().recover('tasks'); }}>恢复空任务库</button>}{runError && <ExportButton label="备份原始实验存储" build={() => { const raw = localStorage.getItem(RUN_STORAGE_KEY); if (raw === null) throw new Error("没有原始实验存储"); return { filename: "CampusAirOS_StorageBackup_" + Date.now() + ".txt", mime: "text/plain;charset=utf-8", text: raw }; }}/>} {runError && <button onClick={() => { if (confirm('恢复将保留已验证的健康实验和当前内存结果，移除无法读取的坏记录。建议先备份原始存储。规划方案与任务库不受影响。确认恢复？')) useSimulationStore.getState().recover('runs'); }}>恢复实验存储</button>}<button onClick={() => useSimulationStore.getState().clearError()}>关闭提示</button></div></div> : null;
}
