'use client';
import {useEffect,useRef,useState,type ReactNode,type CSSProperties} from 'react';
import {limitPanels} from '@/lib/panelWidths';
const KEY='campus-airos:planning-ui:v1';
export default function PlanningWorkspaceFrame({left,center,right}:{left:ReactNode;center:ReactNode;right:ReactNode}){
 const root=useRef<HTMLDivElement>(null),[size,setSize]=useState({left:280,right:300}),[open,setOpen]=useState({left:true,right:true}),[error,setError]=useState('');
 const drag=useRef<{side:'left'|'right';x:number;size:typeof size}|null>(null);
 useEffect(()=>{let live=true;Promise.resolve().then(()=>{if(!live)return;try{const raw=localStorage.getItem(KEY);if(raw){const v=JSON.parse(raw);if(v.version!==1||!Number.isFinite(v.left)||!Number.isFinite(v.right))throw Error();setSize(limitPanels(v,root.current?.clientWidth??1920));}}catch{setError('面板偏好无法读取，已使用默认宽度；原记录保留。');}});const observer=new ResizeObserver(()=>setSize(v=>limitPanels(v,root.current?.clientWidth??1920)));if(root.current)observer.observe(root.current);return()=>{live=false;observer.disconnect();};},[]);
 function persist(v:typeof size){try{localStorage.setItem(KEY,JSON.stringify({version:1,...v}));setError('');}catch{setError('面板宽度已调整，但浏览器偏好保存失败。');}}
 return <div ref={root} className="floating-workspace planning-workbench" style={{'--floating-left':(open.left?size.left:0)+'px','--floating-right':(open.right?size.right:0)+'px'} as CSSProperties}>
 <div className="floating-map">{center}</div>
 <div className="floating-switches">{(['left','right'] as const).map(side=><button key={side} onClick={()=>setOpen(v=>({...v,[side]:!v[side]}))}>{open[side]?'收起':'展开'}{side==='left'?'左':'右'}侧面板</button>)}</div>
 {(['left','right'] as const).map(side=><div key={side} className={'floating-side floating-'+side} hidden={!open[side]}>
 <div className="panel-content">{side==='left'?left:right}</div>
 <div className={'panel-resizer '+side} role="separator" aria-label={side==='left'?'调整左面板宽度':'调整右面板宽度'} aria-orientation="vertical" aria-valuenow={size[side]} tabIndex={0}
 onPointerDown={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);drag.current={side,x:e.clientX,size};}}
 onPointerMove={e=>{const d=drag.current;if(!d)return;e.stopPropagation();const delta=(e.clientX-d.x)*(d.side==='left'?1:-1);setSize(limitPanels({...d.size,[d.side]:d.size[d.side]+delta},root.current?.clientWidth??1920,d.side));}}
 onPointerUp={e=>{e.stopPropagation();drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);persist(size);}}
 onPointerCancel={()=>{drag.current=null;}}
 onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const v=limitPanels({...size,[side]:size[side]+(e.key==='ArrowRight'?10:-10)*(side==='left'?1:-1)},root.current?.clientWidth??1920,side);setSize(v);persist(v);}}}/>
 </div>)}
 {error&&<div className="ui-preference-error" role="status">{error}</div>}
 </div>;
}

