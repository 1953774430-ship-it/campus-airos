'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
export default function MapToolbar({children}:{children:ReactNode}){
 const ref=useRef<HTMLDivElement>(null),drag=useRef<{id:number;x:number;y:number;left:number;top:number}|null>(null),[p,setP]=useState({x:12,y:12});
 function bounded(x:number,y:number){const el=ref.current,parent=el?.parentElement;return {x:Math.max(0,Math.min(x,(parent?.clientWidth??0)-(el?.offsetWidth??0))),y:Math.max(0,Math.min(y,(parent?.clientHeight??0)-(el?.offsetHeight??0)))};}
 useEffect(()=>{const el=ref.current;if(!el?.parentElement)return;const observer=new ResizeObserver(()=>setP(v=>bounded(v.x,v.y)));observer.observe(el);observer.observe(el.parentElement);return()=>observer.disconnect();},[]);
 return <div className="toolbox" ref={ref} style={{left:p.x,top:p.y}}><div className="toolbar-handle" onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:p.x,top:p.y};}} onPointerMove={e=>{const d=drag.current;if(d?.id===e.pointerId)setP(bounded(d.left+e.clientX-d.x,d.top+e.clientY-d.y));}} onPointerUp={e=>{drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}} onPointerCancel={()=>{drag.current=null;}}>⠿ 规划编辑工具 · 拖动此处</div>{children}</div>;
}

