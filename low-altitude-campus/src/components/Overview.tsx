'use client';
import { useState } from 'react';
import { useStore } from '@/lib/store';
import { stationTypes } from '@/lib/seed';
import { dataStatusLabels, stageLabels } from '@/lib/labels';
import type { Stage } from '@/lib/types';
import CampusSpace, { type Layers } from './CampusSpace';
import { Empty, PageHeading, Stats } from './Common';
import CorridorInspector from './CorridorInspector';
export default function Overview() {
  const s = useStore(), scenario = s.scenarios.find(x => x.id === s.selectedId)!;
  const [stage, setStage] = useState<Stage>('future'), [selected, setSelected] = useState(''), [ranges, setRanges] = useState(false);
  const [layers, setLayers] = useState<Layers>({ buildings: true, roads: true, stations: true, corridors: true });
  const station = stage === 'future' && layers.stations ? scenario.stations.find(x => x.id === selected && x.stage === 'future') : undefined;
  const corridor = stage === 'future' && layers.corridors ? scenario.corridors.find(x => x.id === selected && [x.fromStationId, x.toStationId].every(id => scenario.stations.some(station => station.id === id && station.stage === 'future'))) : undefined;
  return <><PageHeading index="01 / OVERVIEW" title="校园总览" subtitle="从校园空间出发，构建未来低空运力网络。"><span className="tag">规划配置 · v{scenario.version}</span></PageHeading>
    <div className="workbench"><aside className="panel"><div className="panel-title">空间图层 <span>LAYERS</span></div><p className="muted">控制候选设施与航路可见性；校园图尚未配准</p>{([['stations', '候选低空设施'], ['corridors', '规划航路']] as const).map(([key, label]) => <label key={key} className="layer"><span>{label}</span><input type="checkbox" checked={layers[key]} onChange={e => setLayers({ ...layers, [key]: e.target.checked })}/></label>)}<label className="layer"><span>服务范围 / 示意范围</span><input type="checkbox" checked={ranges} onChange={e => setRanges(e.target.checked)}/></label><div className="divider"/><div className="panel-title">规划阶段</div><div className="stage-options">{Object.entries(stageLabels).map(([key, label]) => <button className={stage === key ? 'selected' : ''} key={key} onClick={() => { setStage(key as Stage); setSelected(''); }}>{label}<span>{stage === key ? '●' : '○'}</span></button>)}</div><p className="note">{stage === 'future' ? '显示未来阶段候选设施。设施与运行条件仍为规划假设，人工核实标记不代表已建资产。其他阶段配置可在规划设计查看。' : stage === 'existing' ? '现状仅展示用户提供的校园规划图。未取得真实调查，不声明已有起降设施。' : '近期改造仅展示校园规划图；改造内容待场地调查确认。'}</p></aside>
      <section className="map-column"><Stats scenario={scenario}/><CampusSpace scenario={scenario} selectedId={selected} onSelect={setSelected} layers={layers} stage={stage} showRanges={ranges}/></section>
      <aside className="panel"><div className="panel-title">对象属性 <span>INSPECTOR</span></div>{station ? <><span className="tag">候选设施 · {dataStatusLabels[station.dataStatus]}</span><h2>{station.name}</h2><dl><dt>类型</dt><dd>{stationTypes[station.type]}</dd><dt>容量 / 最大同时占用数</dt><dd>{station.capacity}</dd><dt>规划阶段</dt><dd>{stageLabels[station.stage]}</dd><dt>服务半径 / 示意范围</dt><dd>{station.serviceRadiusM} m</dd><dt>本地位置 / 米</dt><dd>X {station.position.x.toFixed(1)} · Y {station.position.y.toFixed(1)}</dd><dt>设施 ID</dt><dd>{station.id}</dd></dl></> : corridor ? <CorridorInspector scenario={scenario} corridor={corridor}/> : <Empty title="尚未选择对象" detail="点击候选设施或航路查看其属性。总览空间仅可查看。"/>}<div className="divider"/><p className="note">统计来自已保存方案。阶段与图层开关只影响显示，地图编辑仅在规划设计启用。</p></aside>
    </div></>;
}
