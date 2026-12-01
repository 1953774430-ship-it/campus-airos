'use client';
import {useEffect,useRef,useMemo,useState} from 'react';
import type {PlanningScenario} from '@/lib/types';
import type {SimulationRun} from '@/lib/simulation/types';
import {dronePosition} from '@/lib/simulation/viewData';
import {useGisData} from '../useGisData';
import GisMap,{type FeatureLayers} from '../GisMap';
import {GIS_KEYS,localProjection,prepareFeature,fitBounds,boundsOf,positions,type View,type PreparedFeature} from '@/lib/gis';
export default function RunGisSpace({scenario,run,taskId,onTask}:{scenario:PlanningScenario;run:SimulationRun|null;taskId?:string;onTask:(id:string)=>void}){
 const root=useRef<HTMLDivElement>(null),[pixels,setPixels]=useState({width:900,height:500});
 const {data,error,retry}=useGisData(true),[view,setView]=useState<View|null>(null),[selected,setSelected]=useState<PreparedFeature|null>(null);
 const x=Number(scenario.coordinateReference?.origin[0]),y=Number(scenario.coordinateReference?.origin[1]);
 const projection=useMemo(()=>localProjection([x,y]),[x,y]);
 const features=useMemo(()=>Object.fromEntries(GIS_KEYS.map(k=>[k,(data?.layers[k].features??[]).map(f=>prepareFeature(f,projection))])) as FeatureLayers,[data,projection]);
 const fit=useMemo(()=>{const boundary=features.planning_boundary;const bounds=boundary.length?boundsOf(boundary.flatMap(f=>positions(f.geometry))):data?.bounds;return bounds?fitBounds(bounds,projection):null;},[features,data,projection]);
 useEffect(()=>{const observer=new ResizeObserver(entries=>{const r=entries[0].contentRect;setPixels({width:Math.max(1,r.width),height:Math.max(1,r.height)});});if(root.current)observer.observe(root.current);return()=>observer.disconnect();},[fit]);
 const task=run?.taskStates.find(t=>t.id===taskId),lookup=(id:string)=>scenario.stations.find(s=>s.id===id)?.position;
 if(!fit)return <div className="run-map-loading"><p>{error||'正在读取GIS运行底图…'}</p><button onClick={retry}>重试GIS加载</button></div>;
 const camera=view??fit,symbolScale=Math.max(.6,Math.max(camera.width/pixels.width,camera.height/pixels.height));
 const routes=[task?.pickupRoute,task?.deliveryRoute],endpointIds=run?.input.taskSet.tasks.filter(t=>t.id===taskId).flatMap(t=>[t.fromStationId,t.toStationId])??[];
 const overlay=<g data-layer="run-overlay">
 {scenario.corridors.map(c=>{const a=lookup(c.fromStationId),b=lookup(c.toStationId);return a&&b&&<line key={c.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={run?.dynamicState?.closedCorridorIds.includes(c.id)?'#ef88ff':c.available?'#35D6F5':'#F59E0B'} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray={c.available?'7 6':'2 7'}/>;})}
 {routes.map((route,i)=>route&&<polyline key={i} points={route.stationIds.map(id=>{const p=lookup(id);return p?p.x+','+p.y:'';}).join(' ')} fill="none" stroke={i?'#35D6F5':'#F59E0B'} strokeWidth="5" vectorEffect="non-scaling-stroke" strokeDasharray={i?'':'9 5'} pointerEvents="none"/>)}
 {scenario.stations.map(s=><g key={s.id} transform={'translate('+s.position.x+' '+s.position.y+') scale('+symbolScale+')'} pointerEvents="none"><circle r={endpointIds.includes(s.id)?23:17} fill="#0B2038" stroke={endpointIds.includes(s.id)?'#fff':'#35D6F5'} strokeWidth="2"/><text y="4" textAnchor="middle" fontSize="11" fill="#fff">{s.type==='hub'?'H':s.type==='transfer'?'T':'D'}</text><rect x="-65" y="25" width="130" height="19" rx="3" fill="#071525" fillOpacity=".9"/><text y="38" textAnchor="middle" fontSize="10" fill="#d5eaf5">{s.name.slice(0,12)}</text></g>)}
 {run?.droneStates.map((d,i)=>{const p=dronePosition(run,d);return p&&<g key={d.id} role={d.taskId?"button":undefined} aria-label={'无人机 D-'+(i+1)} tabIndex={d.taskId?0:undefined} onClick={e=>{e.stopPropagation();if(d.taskId)onTask(d.taskId);}} onKeyDown={e=>{if(e.key==='Enter'&&d.taskId)onTask(d.taskId);}} transform={'translate('+p.x+' '+p.y+') scale('+symbolScale+')'}><circle r="13" fill={d.loaded?'#35D6F5':'#F59E0B'} stroke={d.taskId===taskId?'#fff':'#071525'} strokeWidth="3"/><path d="M-6 -6 L6 6 M-6 6 L6 -6" stroke="#071525" strokeWidth="2"/><text x="17" y={-16-i*11} fill="#fff" fontSize="11">D-{i+1} · {d.loaded?'载货':'空载'}</text><title>{d.id} · {d.taskId??'空闲'}</title></g>;})}
 </g>;
 return <div ref={root} className="run-gis-space"><GisMap features={features} visible={{buildings:true,roads:true,green_spaces:true,water:true,pois:true,planning_boundary:true}} selected={selected} onSelect={setSelected} view={view??fit} onView={setView} fit={fit} range={null} projection={projection} registrationReady editor={overlay}/><div className="run-map-caption">快照 v{scenario.version} · GIS固定原点 · 黄色虚线：空驶 / 青色：载货 · 位置来自仿真时钟{selected?' · 地物 '+String(selected.properties.name??selected.properties.osm_id??selected.key):''}</div></div>;
}

