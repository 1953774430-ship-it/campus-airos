'use client';
import { useEffect, useId, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import BasemapControls, { useBasemap } from './BasemapControls';
import { CAMPUS_IMAGE, DEFAULT_BASEMAP, INITIAL_VIEW, basemapTransform, coverImageView, zoomView, type MapView } from '@/lib/basemap';
import {insideFrame} from '@/lib/registration';
import { campusBoundary, constrainToCampus, isInCampus } from '@/lib/geometry';
import type { PlanningScenario, Position, Stage } from '@/lib/types';
import type { SimulationRun } from '@/lib/simulation/types';
export interface Layers { buildings: boolean; roads: boolean; stations: boolean; corridors: boolean }
export type ToolMode = 'select' | 'add' | 'move' | 'connect';
interface Props {
  presentation?: boolean; planningObjects?: ReactNode; onControlPoint?: (p: Position) => void; immersive?: boolean; scenario: PlanningScenario; selectedId?: string; onSelect: (id: string) => void; layers?: Layers; stage?: Stage; showAllStages?: boolean;
  mode?: ToolMode; onPlace?: (position: Position) => void; onMove?: (id: string, position: Position) => void;
  showRanges?: boolean; warningIds?: string[]; savedScenario?: PlanningScenario; connectionStartId?: string;
  run?: SimulationRun; focusedTaskId?: string;
}
export default function CampusSpace({ presentation=false, planningObjects, onControlPoint, immersive = false, scenario, selectedId, onSelect, layers = { buildings: true, roads: true, stations: true, corridors: true }, stage = 'future', showAllStages = false, mode = 'select', onPlace, onMove, showRanges = false, warningIds = [], savedScenario, connectionStartId, run, focusedTaskId }: Props) {
  const gisNetwork=!!scenario.coordinateReference&&!presentation;
  const points=scenario.stations.map(s=>s.position),minX=Math.min(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxX=Math.max(...points.map(p=>p.x)),maxY=Math.max(...points.map(p=>p.y));
  const initialView = gisNetwork&&points.length?{x:minX-80,y:minY-80,width:Math.max(160,maxX-minX+160),height:Math.max(160,maxY-minY+160)}: immersive && !planningObjects ? { x: DEFAULT_BASEMAP.xM, y: DEFAULT_BASEMAP.yM, width: CAMPUS_IMAGE.widthPx * DEFAULT_BASEMAP.metersPerPixel, height: CAMPUS_IMAGE.heightPx * DEFAULT_BASEMAP.metersPerPixel } : INITIAL_VIEW;
  const svgRef = useRef<SVGSVGElement>(null), suppressClick = useRef(false);
  const basemap = useBasemap(), [imageFailed, setImageFailed] = useState(false), [view, setView] = useState<MapView>({ ...initialView }), [panning, setPanning] = useState(false);
  const cameraDrag = useRef<{ pointerId: number; start: Position; inverse: DOMMatrix; view: MapView; moved: boolean } | null>(null);
  const showImage = !imageFailed&&!gisNetwork;
  const [dimensions,setDimensions]=useState({width:CAMPUS_IMAGE.widthPx,height:CAMPUS_IMAGE.heightPx});
  function resetPresentation(image=dimensions){const rect=svgRef.current?.getBoundingClientRect();setView(coverImageView(basemap.transform,image,{width:rect?.width||900,height:rect?.height||550}));setPanning(false);}
  useEffect(()=>{if(!presentation)return;let live=true;const image=new Image();image.onload=()=>{if(!live)return;const d={width:image.naturalWidth,height:image.naturalHeight};setDimensions(d);const rect=svgRef.current?.getBoundingClientRect();setView(coverImageView(basemap.transform,d,{width:rect?.width||900,height:rect?.height||550}));};image.src=CAMPUS_IMAGE.href;return()=>{live=false;};},[presentation,basemap.transform]);
  const drag = useRef<{ id: string; pointerId: number; offset: Position; startClient: Position; moved: boolean } | null>(null);
  const uid = useId().replaceAll(':', ''), clipId = `clip-${uid}`;
  const stations = showAllStages ? scenario.stations : stage === 'future' ? scenario.stations.filter(s => s.stage === 'future') : [];
  const boundaryPoints = campusBoundary.map(p => `${p.x},${p.y}`).join(' ');
  function localPoint(clientX: number, clientY: number): Position | null {
    const svg = svgRef.current, matrix = svg?.getScreenCTM(); if (!svg || !matrix) return null;
    const point = svg.createSVGPoint(); point.x = clientX; point.y = clientY;
    if(planningObjects&&!insideFrame({x:clientX,y:clientY},svg.getBoundingClientRect()))return null;
    const local = point.matrixTransform(matrix.inverse()); return { x: local.x, y: local.y };
  }
  function beginDrag(e: ReactPointerEvent<SVGGElement>, id: string, position: Position) {
    if (panning || mode !== 'move' || !onMove || e.button !== 0) return;
    const point = localPoint(e.clientX, e.clientY); if (!point) return;
    e.stopPropagation(); e.preventDefault(); suppressClick.current = false;
    drag.current = { id, pointerId: e.pointerId, offset: { x: position.x - point.x, y: position.y - point.y }, startClient: { x: e.clientX, y: e.clientY }, moved: false };
    svgRef.current?.setPointerCapture(e.pointerId);
  }
  function move(e: ReactPointerEvent<SVGSVGElement>) {
    const camera = cameraDrag.current;
    if (camera && camera.pointerId === e.pointerId) {
      const point = e.currentTarget.createSVGPoint(); point.x = e.clientX; point.y = e.clientY;
      const local = point.matrixTransform(camera.inverse), dx = local.x - camera.start.x, dy = local.y - camera.start.y;
      camera.moved ||= Math.hypot(dx, dy) > .5;
      setView({ ...camera.view, x: camera.view.x - dx, y: camera.view.y - dy }); return;
    }
    const current = drag.current; if (mode !== 'move' || !current || current.pointerId !== e.pointerId) return;
    const point = localPoint(e.clientX, e.clientY); if (!point) return;
    if (!current.moved && Math.hypot(e.clientX - current.startClient.x, e.clientY - current.startClient.y) < 3) return;
    current.moved = true;
    onMove?.(current.id, constrainToCampus({ x: point.x + current.offset.x, y: point.y + current.offset.y }));
  }
  function finish(e: ReactPointerEvent<SVGSVGElement>) {
    if (cameraDrag.current?.pointerId === e.pointerId) { suppressClick.current = cameraDrag.current.moved; cameraDrag.current = null; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); return; }
    const current = drag.current; if (!current || current.pointerId !== e.pointerId) return;
    suppressClick.current = current.moved; drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
  function selectObject(id: string) { if (!panning && !suppressClick.current && mode !== 'add') onSelect(id); }
  function keyboardSelect(e: React.KeyboardEvent<SVGGElement>, id: string) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!panning && mode !== 'add') onSelect(id); } }
  return <div className={`space tool-${mode}${panning ? ' view-panning' : ''}`}><div className="space-top"><span>{gisNetwork?'GIS局部米制网络视图（不叠加PNG）':'校园规划效果图 / 示意位置，未经GIS配准'}</span><span>本地坐标 XY / m · {onPlace || onMove ? '草稿编辑' : '只读空间'}</span></div>
    {!presentation&&!gisNetwork&&<BasemapControls failed={imageFailed} onRetry={() => setImageFailed(false)}/>}
    <div className="map-view-controls"><button aria-label="放大地图" onClick={() => setView(v => zoomView(v, .8))}>放大 ＋</button><button aria-label="缩小地图" onClick={() => setView(v => zoomView(v, 1.25))}>缩小 −</button><button aria-pressed={panning} onClick={() => setPanning(!panning)}>{panning ? '退出平移' : '平移视图'}</button><button onClick={() => { if(presentation)resetPresentation();else{setView({ ...initialView });setPanning(false);} }}>复位视图</button><span>{panning ? '视图平移模式 · 拖动地图，不编辑设施' : '对象选择 / 编辑模式 · 中键可平移'}</span></div>
    <svg ref={svgRef} preserveAspectRatio={presentation || (immersive && !planningObjects) ? "xMidYMid slice" : "xMidYMid meet"} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} role="group" aria-label="可交互校园规划图" className="campus-svg" onPointerDown={e => {
      suppressClick.current = false;
      if ((panning && e.button === 0) || e.button === 1) { const point = localPoint(e.clientX, e.clientY), matrix = e.currentTarget.getScreenCTM(); if (!point || !matrix) return; e.preventDefault(); cameraDrag.current = { pointerId: e.pointerId, start: point, inverse: matrix.inverse(), view: { ...view }, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }
    }} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onClick={e => {
      if (!panning && onControlPoint && !suppressClick.current) { const point = localPoint(e.clientX,e.clientY); if(point) onControlPoint(point); return; }
      if (!panning && mode === 'add' && onPlace && !suppressClick.current) { const point = localPoint(e.clientX, e.clientY); if (point) onPlace(point); }
    }}>
      <defs><clipPath id={clipId}><polygon points={boundaryPoints}/></clipPath></defs>
      <rect width="900" height="550" fill="#071525" pointerEvents="none"/>
      {showImage && <image data-layer="basemap" href={CAMPUS_IMAGE.href} width={dimensions.width} height={dimensions.height} transform={basemapTransform(basemap.transform)} opacity={basemap.transform.opacity} preserveAspectRatio="xMidYMid meet" pointerEvents="none" onError={() => setImageFailed(true)}><title>用户提供校园图像，未配准，非实测比例</title></image>}
      {!presentation&&!gisNetwork&&basemap.boundary && <polygon data-layer="model-boundary" points={boundaryPoints} fill="none" fillOpacity=".3" stroke="#ffdf97" strokeDasharray="5 8" pointerEvents="none"><title>模型编辑约束范围，未与底图配准</title></polygon>}
      {!presentation&&showRanges && layers.stations && <g data-layer="ranges" clipPath={gisNetwork?undefined:`url(#${clipId})`} pointerEvents="none">{stations.filter(s => s.type !== 'delivery' && Number.isFinite(s.serviceRadiusM) && s.serviceRadiusM > 0).map(s => <circle key={s.id} cx={s.position.x} cy={s.position.y} r={s.serviceRadiusM} fill="#5bddd4" fillOpacity=".06" stroke="#5bddd4" strokeOpacity=".4" strokeDasharray="4 5"><title>{s.name}：示意范围 {s.serviceRadiusM} m</title></circle>)}</g>}
      {run && layers.stations && focusedTaskId && <g data-layer="task-endpoints" pointerEvents="none">{run.input.taskSet.tasks.filter(t=>t.id===focusedTaskId).flatMap(t=>[t.fromStationId,t.toStationId]).map((id,i)=>{const p=scenario.stations.find(s=>s.id===id)?.position;return p&&<circle key={`${id}-${i}`} cx={p.x} cy={p.y} r="25" fill="none" stroke={i?'#35D6F5':'#F59E0B'} strokeWidth="2"><title>{i?'当前任务交付点':'当前任务取货点'}</title></circle>;})}</g>}
      {planningObjects&&<g style={{pointerEvents:panning?'none':undefined}}>{planningObjects}</g>}
      {!planningObjects && layers.corridors && <g data-layer="corridors">{scenario.corridors.map(c => {
        const from = stations.find(s => s.id === c.fromStationId), to = stations.find(s => s.id === c.toStationId); if (!from || !to) return null;
        const isNew = savedScenario && !savedScenario.corridors.some(x => x.id === c.id);
        return <g key={c.id} role="button" tabIndex={0} aria-label={`航路 ${from.name} 至 ${to.name} ${run?.dynamicState?.closedCorridorIds.includes(c.id) ? '临时关闭' : c.available ? '可用' : '关闭'}`} className="map-target" onClick={e => { e.stopPropagation(); selectObject(c.id); }} onKeyDown={e => keyboardSelect(e, c.id)}>
          <line x1={from.position.x} y1={from.position.y} x2={to.position.x} y2={to.position.y} stroke="transparent" strokeWidth="16"/>
          <line x1={from.position.x} y1={from.position.y} x2={to.position.x} y2={to.position.y} stroke={run?.dynamicState?.closedCorridorIds.includes(c.id) ? '#ef88ff' : selectedId === c.id ? '#fff' : c.available ? '#42c9cb' : '#ef9876'} strokeWidth={selectedId === c.id ? 4 : 2.5} strokeDasharray={run?.dynamicState?.closedCorridorIds.includes(c.id) ? '12 5 2 5' : c.available ? '7 6' : '2 7'} pointerEvents="none"/>
          {isNew && <text x={(from.position.x + to.position.x) / 2} y={(from.position.y + to.position.y) / 2 - 8} fill="#ebd08b" fontSize="11" pointerEvents="none">新航路 · 未保存</text>}
        </g>;
      })}</g>}
      {!planningObjects && layers.stations && <g data-layer="stations">{stations.map((s, i) => {
        const isNew = savedScenario && !savedScenario.stations.some(x => x.id === s.id), warning = warningIds.includes(s.id) || (!scenario.coordinateReference&&!isInCampus(s.position));
        return <g key={s.id} className="map-target station-target" role="button" tabIndex={0} aria-label={`设施 ${s.name || '未命名设施'}`} onPointerDown={e => beginDrag(e, s.id, s.position)} onClick={e => { e.stopPropagation(); selectObject(s.id); }} onKeyDown={e => keyboardSelect(e, s.id)}>
          {(warning || isNew || connectionStartId === s.id) && <circle cx={s.position.x} cy={s.position.y} r="27" fill="none" stroke={warning ? '#ff977d' : '#ebd08b'} strokeWidth="2" strokeDasharray="4 4" pointerEvents="none"/>}
          <circle cx={s.position.x} cy={s.position.y} r={selectedId === s.id ? 22 : 17} fill="#0c2635" stroke={selectedId === s.id ? '#fff' : '#4ee1d8'} strokeWidth="2"/><circle cx={s.position.x} cy={s.position.y} r="10" fill={s.type === 'hub' ? '#53e3d5' : s.type === 'transfer' ? '#3aa8f5' : '#d7bd7c'}/>
          <text x={s.position.x} y={s.position.y + 4} textAnchor="middle" fill="#072331" fontSize="10" fontWeight="bold">{i + 1}</text><text x={s.position.x} y={s.position.y + 39} textAnchor="middle" fill={isNew ? '#ebd08b' : '#bde6e8'} fontSize="11" pointerEvents="none">{s.name || '未命名设施'}{isNew ? ' · 未保存' : ''}</text>
        </g>;
      })}</g>}
      {run && <g data-layer="run-paths">
        {[run.taskStates.find(t => t.id === focusedTaskId)?.pickupRoute, run.taskStates.find(t => t.id === focusedTaskId)?.deliveryRoute].map((route, i) => route && <polyline key={i} points={route.stationIds.map(id => { const p = scenario.stations.find(s => s.id === id)!.position; return `${p.x},${p.y}`; }).join(' ')} fill="none" stroke={run.eventLog.some(e=>e.type==='REPLAN_SUCCEEDED'&&e.taskId===focusedTaskId)?'#ef88ff':i ? '#8cf8ed' : '#ffc36c'} strokeDasharray={run.eventLog.some(e=>e.type==='REPLAN_SUCCEEDED'&&e.taskId===focusedTaskId)?'9 3':undefined} strokeWidth="5" strokeOpacity=".85" pointerEvents="none"/>)}
        {run.droneStates.map((d, i) => {
          let p = scenario.stations.find(s => s.id === d.stationId)?.position; if (!p) return null;
          if (d.leg) { const from = scenario.stations.find(s => s.id === d.leg!.fromId)!.position, to = scenario.stations.find(s => s.id === d.leg!.toId)!.position; const fraction = d.leg.endMs === d.leg.startMs ? 1 : Math.max(0, Math.min(1, (run.clockMs - d.leg.startMs) / (d.leg.endMs - d.leg.startMs))); p = { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction }; }
          return <g key={d.id} transform={`translate(${p.x},${p.y})`} pointerEvents="none"><path d="M0 -9 L9 0 L0 9 L-9 0 Z" fill={d.loaded ? '#5ffff0' : '#ffcb79'} stroke="#08151e" strokeWidth="2"/><text x="12" y={-12 - (i % 3) * 12} fontSize="10" fill="#fff">{d.id}</text></g>;
        })}
      </g>}
      {!presentation&&<>
      <g transform="translate(825 405)" pointerEvents="none"><path d="M0 0 L-7 25 L0 18 L7 25 Z" fill="#cce3eb"/><text x="0" y="-8" textAnchor="middle" fill="#cce3eb" fontSize="12">{'模型方向'}</text></g>
      <path d="M70 510 v-5 M70 510 h100 M170 510 v-5" stroke="#aec3ce"/><text x="120" y="532" textAnchor="middle" fontSize="11" fill="#aec3ce">100 m（示意）</text>
      </>}
    </svg><div className="space-bottom"><span><i className="dot hub"/>集散中心 <i className="dot transfer"/>接驳站 <i className="dot delivery"/>末端节点</span><span className="route-legend"><i/>可用 <i className="closed"/>关闭 {run && ' / 紫色点划：临时关闭；紫色虚线：重规划路径'} {showRanges && ' / 服务范围：示意范围'}</span></div>
  </div>;
}

