'use client';
import { useState, type ReactNode } from 'react';
export default function Workspace({left,center,right,className='',floating=false}:{left:ReactNode;center:ReactNode;right:ReactNode;className?:string;floating?:boolean}) {
  const [leftOpen,setLeft]=useState(true),[rightOpen,setRight]=useState(true);
  if(floating) return <div className={`floating-workspace ${className}`}>
    <div className="floating-map">{center}</div>
    <div className="floating-switches"><button aria-expanded={leftOpen} onClick={()=>setLeft(!leftOpen)}>{leftOpen?'收起':'展开'}左侧面板</button><button aria-expanded={rightOpen} onClick={()=>setRight(!rightOpen)}>{rightOpen?'收起':'展开'}右侧面板</button></div>
    <div className="floating-side floating-left" style={{backdropFilter:"blur(12px)",WebkitBackdropFilter:"blur(12px)"}} hidden={!leftOpen}>{left}</div>
    <div className="floating-side floating-right" style={{backdropFilter:"blur(12px)",WebkitBackdropFilter:"blur(12px)"}} hidden={!rightOpen}>{right}</div>
  </div>;
  return <><div className="workspace-switches"><button aria-expanded={leftOpen} onClick={()=>setLeft(!leftOpen)}>{leftOpen?'收起':'展开'}左侧面板</button><button aria-expanded={rightOpen} onClick={()=>setRight(!rightOpen)}>{rightOpen?'收起':'展开'}右侧面板</button></div><div className={`workspace-grid ${className} ${!leftOpen?'left-closed':''} ${!rightOpen?'right-closed':''}`}><div className="workspace-side" hidden={!leftOpen}>{left}</div><div className="workspace-center">{center}</div><div className="workspace-side" hidden={!rightOpen}>{right}</div></div></>;
}
