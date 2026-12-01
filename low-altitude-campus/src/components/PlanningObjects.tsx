'use client';
import {useRef,type PointerEvent as PE} from 'react';
import {constrainToCampus} from '@/lib/geometry';
import {insideFrame,type Affine} from '@/lib/registration';
import type {PlanningScenario,Position} from '@/lib/types';
import type {ToolMode,Layers} from './CampusSpace';
export default function PlanningObjects({scenario,saved,selected,mode,onSelect,onMove,matrix,layers,ranges,startId,warnings=[]}:{scenario:PlanningScenario;saved:PlanningScenario;selected:string;mode:ToolMode;onSelect:(id:string)=>void;onMove:(id:string,p:Position)=>void;matrix?:Affine;layers:Layers;ranges:boolean;startId:string;warnings?:string[]}){
 const ref=useRef<SVGGElement>(null),drag=useRef<{id:string;pointer:number;offset:Position;x:number;y:number;moved:boolean}|null>(null),suppressed=useRef(false);
 function point(e:PE<SVGGElement>){const g=ref.current,svg=g?.ownerSVGElement,m=g?.getScreenCTM();if(!svg||!m||!insideFrame({x:e.clientX,y:e.clientY},svg.getBoundingClientRect()))return null;const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(m.inverse());}
 function down(e:PE<SVGGElement>,id:string,p:Position){suppressed.current=false;if(mode!=='move'||e.button!==0)return;const q=point(e);if(!q)return;e.stopPropagation();e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={id,pointer:e.pointerId,offset:{x:p.x-q.x,y:p.y-q.y},x:e.clientX,y:e.clientY,moved:false};}
 function move(e:PE<SVGGElement>){if(mode!=='move'){drag.current=null;return;}const d=drag.current;if(!d||d.pointer!==e.pointerId)return;e.stopPropagation();const q=point(e);if(!q||Math.hypot(e.clientX-d.x,e.clientY-d.y)<3)return;d.moved=true;const next={x:q.x+d.offset.x,y:q.y+d.offset.y};onMove(d.id,scenario.coordinateReference?next:constrainToCampus(next));}
 function end(e:PE<SVGGElement>){if(!drag.current)return;e.stopPropagation();suppressed.current=drag.current.moved;drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}
 function keyboard(e:React.KeyboardEvent<SVGGElement>,id:string){if(e.key!=='Enter')return;const svg=ref.current?.ownerSVGElement;if(!svg)return;const target=e.currentTarget.querySelector('circle,line')?.getBoundingClientRect();if(!target||!insideFrame({x:target.x+target.width/2,y:target.y+target.height/2},svg.getBoundingClientRect()))return;e.preventDefault();pick(id);}
 function pick(id:string){if(!suppressed.current&&mode!=='add')onSelect(id);suppressed.current=false;}
 return <g ref={ref} data-layer="shared-planning" transform={matrix?'matrix('+matrix.join(' ')+')':undefined}>
 {ranges&&layers.stations&&scenario.stations.filter(s=>s.type!=='delivery').map(s=><circle key={s.id} cx={s.position.x} cy={s.position.y} r={s.serviceRadiusM} fill="#35D6F5" fillOpacity=".06" stroke="#35D6F5" strokeOpacity=".35" strokeDasharray="4 5" pointerEvents="none"/>)}
 {layers.corridors&&scenario.corridors.map(c=>{const a=scenario.stations.find(s=>s.id===c.fromStationId),b=scenario.stations.find(s=>s.id===c.toStationId);if(!a||!b)return null;return <g key={c.id} role="button" tabIndex={0} aria-label={'航路 '+a.name+' 至 '+b.name} onClick={e=>{e.stopPropagation();pick(c.id);}} onKeyDown={e=>keyboard(e,c.id)}><line x1={a.position.x} y1={a.position.y} x2={b.position.x} y2={b.position.y} stroke="transparent" strokeWidth="16"/><line x1={a.position.x} y1={a.position.y} x2={b.position.x} y2={b.position.y} stroke={selected===c.id?'#fff':c.available?'#35D6F5':'#F59E0B'} strokeWidth="3" strokeDasharray={c.available?'7 6':'2 7'} pointerEvents="none"/>{!saved.corridors.some(x=>x.id===c.id)&&<text x={(a.position.x+b.position.x)/2} y={(a.position.y+b.position.y)/2-8} fill="#F59E0B" fontSize="11" pointerEvents="none">未保存航路</text>}</g>;})}
 {layers.stations&&scenario.stations.map(s=>{const p=s.position,color=s.type==='hub'?'#168BFF':s.type==='transfer'?'#35D6F5':'#168BFF',fresh=!saved.stations.some(x=>x.id===s.id),label=s.name||'未命名设施',width=Math.min(210,Math.max(90,label.length*11+18));return <g key={s.id} role="button" tabIndex={0} aria-label={'设施 '+label} onPointerDown={e=>down(e,s.id,p)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onClick={e=>{e.stopPropagation();pick(s.id);}} onKeyDown={e=>keyboard(e,s.id)}>
 <circle cx={p.x} cy={p.y} r={selected===s.id?23:19} fill="#0B2038" stroke={selected===s.id?'#fff':color} strokeWidth="2"/>
 {(fresh||warnings.includes(s.id)||startId===s.id)&&<circle cx={p.x} cy={p.y} r="27" fill="none" stroke="#F59E0B" strokeDasharray="4 4"/>}
 <g transform={'translate('+p.x+' '+p.y+')'} fill="none" stroke={color} strokeWidth="1.7" pointerEvents="none">{s.type==='hub'?<path d="M-8 -5 L0 -9 L8 -5 V5 L0 9 L-8 5 Z M-8 -5 L0 -1 L8 -5 M0 -1 V9"/>:s.type==='transfer'?<path d="M-9 -4 H8 L4 -8 M8 -4 L4 0 M9 5 H-8 L-4 1 M-8 5 L-4 9"/>:<path d="M-7 8 V-8 H7 V8 Z M-3 -4 H3 M-3 0 H3 M-3 4 H3"/>}</g>
 <text x={p.x+20} y={p.y-16} fill="#F1F7FF" fontSize="10" pointerEvents="none">{s.id.slice(-4).toUpperCase()}</text>
 <rect x={p.x-width/2} y={p.y+28} width={width} height="21" rx="4" fill="#071525" fillOpacity=".88" pointerEvents="none"/>
 <text x={p.x} y={p.y+42} textAnchor="middle" fill={fresh?'#F59E0B':'#F1F7FF'} fontSize="11" pointerEvents="none">{label.slice(0,17)}{fresh?' *':''}</text>
 </g>;})}
 </g>;
}

