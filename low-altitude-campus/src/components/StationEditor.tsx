'use client';
import { useStore } from '@/lib/store';
import { stationFieldErrors } from '@/lib/scenarios';
import { stationTypes } from '@/lib/seed';
import { dataStatusLabels, stageLabels } from '@/lib/labels';
import type { Station } from '@/lib/types';
export default function StationEditor({ station, onDelete }: { station: Station; onDelete: () => void }) {
  const s = useStore(), errors = stationFieldErrors(station,s.draft?.coordinateReference);
  const errorFor = (key: keyof Station) => errors[key] ? <span className="field-error" role="alert">{errors[key]}</span> : null;
  return <><h2>{station.name || '新建设施 · 待填写'}</h2>
    <label className="field">设施名称<input aria-label="设施名称" aria-invalid={!!errors.name} value={station.name} onChange={e => s.updateStation(station.id, { name: e.target.value })}/>{errorFor('name')}</label>
    <label className="field">设施类型<select aria-label="设施类型" value={station.type} onChange={e => s.updateStation(station.id, { type: e.target.value as Station['type'] })}>{Object.entries(stationTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>{errorFor('type')}</label>
    <label className="field">容量 / 最大同时占用数<input aria-label="容量" type="number" min="1" step="1" aria-invalid={!!errors.capacity} value={Number.isFinite(station.capacity) ? station.capacity : ''} onChange={e => s.updateStation(station.id, { capacity: e.target.value === '' ? NaN : Number(e.target.value) })}/>{errorFor('capacity')}</label>
    <label className="field">规划阶段<select aria-label="规划阶段" value={station.stage} onChange={e => s.updateStation(station.id, { stage: e.target.value as Station['stage'] })}>{Object.entries(stageLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>{errorFor('stage')}</label>
    <label className="field">服务半径 / 米<input aria-label="服务半径" type="number" min="0.01" step="any" aria-invalid={!!errors.serviceRadiusM} value={Number.isFinite(station.serviceRadiusM) ? station.serviceRadiusM : ''} onChange={e => s.updateStation(station.id, { serviceRadiusM: e.target.value === '' ? NaN : Number(e.target.value) })}/>{errorFor('serviceRadiusM')}</label>
    <label className="field">数据状态<select aria-label="数据状态" value={station.dataStatus} onChange={e => s.updateStation(station.id, { dataStatus: e.target.value as Station['dataStatus'] })}>{Object.entries(dataStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>{errorFor('dataStatus')}</label>
    <p className="muted">示意范围用于规划模拟。数据状态是人工标记，不改变设施模型的规划假设属性。</p>
    <dl><dt>{s.draft?.coordinateReference?'GIS局部米制位置':'本地示意位置 / 米'}</dt><dd>X {station.position.x.toFixed(1)} · Y {station.position.y.toFixed(1)}</dd>{errorFor('position')}<dt>设施 ID</dt><dd>{station.id}</dd></dl>
    <div className="actions"><button className="primary" disabled={!s.dirty} onClick={() => s.save()}>保存修改</button><button className="danger" onClick={onDelete}>删除设施</button></div>
  </>;
}
