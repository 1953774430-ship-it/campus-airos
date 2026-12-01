'use client';
import { useState } from 'react';
import { create } from 'zustand';
import { DEFAULT_BASEMAP, validBasemap, type BasemapTransform } from '@/lib/basemap';
// 纯显示设置；不写入规划、任务或历史实验。
export const useBasemap = create<{transform:BasemapTransform;boundary:boolean;setTransform:(t:BasemapTransform)=>void;setBoundary:(v:boolean)=>void}>(set=>({transform:{...DEFAULT_BASEMAP},boundary:false,setTransform:transform=>{if(validBasemap(transform))set({transform:{...transform}});},setBoundary:boundary=>set({boundary})}));
export default function BasemapControls({failed,onRetry}:{failed:boolean;onRetry:()=>void}){
  const s=useBasemap(),[error,setError]=useState('');
  return <div className="basemap-controls"><p className="basemap-notice">底图尚未完成空间配准 · 用户提供校园规划效果图；设施与航程使用原模型米制坐标，不从图片像素推算真实距离。</p>{failed&&<div role="alert" className="field-error">校园底图加载失败，请检查 public/maps/campus-base.png。<button onClick={onRetry}>重试加载</button></div>}<details><summary>底图配准与模型范围</summary><div className="basemap-fields">{([['xM','底图 X / 米',1],['yM','底图 Y / 米',1],['metersPerPixel','等比比例 / 米每像素',.0001],['rotationDeg','底图旋转 / 度',1],['opacity','底图不透明度',.05]] as const).map(([key,label,step])=><label className="field" key={key}>{label}<input aria-label={label} type="number" step={step} value={s.transform[key]} onChange={e=>{const t={...s.transform,[key]:e.target.value===''?NaN:Number(e.target.value)};if(!validBasemap(t)){setError('参数须为有限数值，比例大于0，不透明度为0–1。');return;}s.setTransform(t);setError('');}}/></label>)}</div>{error&&<p role="alert" className="field-error">{error}</p>}<label className="layer"><span>显示模型编辑约束范围（未配准）</span><input aria-label="模型编辑约束范围" type="checkbox" checked={s.boundary} onChange={e=>s.setBoundary(e.target.checked)}/></label><button onClick={()=>{s.setTransform(DEFAULT_BASEMAP);setError('');}}>恢复等比预览</button><p className="muted">图片左上角为旋转原点。默认比例仅适应视域，非测定比例；显示设置跨页面共享，刷新恢复默认。新增与移动仍受原模型范围约束。</p></details></div>;
}
