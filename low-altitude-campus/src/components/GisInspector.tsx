'use client';
import { useState } from 'react';
import { GIS_KEYS, GIS_LAYERS, researchBounds, tagValue, type Bounds, type GisDataset, type PreparedFeature } from '@/lib/gis';
import type { FeatureLayers, LayerVisibility } from './GisMap';
interface Props {data:GisDataset|null;error:string;retry:()=>void;visible:LayerVisibility;onToggle:(key:keyof LayerVisibility)=>void;features:FeatureLayers;range:Bounds|null;onRange:(b:Bounds|null)=>void;selected:PreparedFeature|null}
export default function GisInspector({data,error,retry,visible,onToggle,features,range,onRange,selected}:Props){
  const [fields,setFields]=useState(['','','','']),[rangeError,setRangeError]=useState('');
  return <aside className="panel gis-inspector"><div className="panel-title">GIS 图层与属性 <span>源地物属性</span></div>
    <p className="note">当前数据包含周边城市区域；建筑总数不是校园建筑数。研究范围由用户定义，不是真实校界。</p>
    {error&&<p role="alert" className="field-error">{error}</p>}
    {!data&&!error&&<p role="status">正在加载 GIS 图层…</p>}
    {(error||data&&GIS_KEYS.some(k=>data.layers[k].error))&&<button onClick={retry}>重试 GIS 加载</button>}
    {GIS_KEYS.map(k=><label className="layer" key={k}>{GIS_LAYERS[k]}<span>{features[k].length} / {data?.layers[k].features.length??'…'}</span><input type="checkbox" aria-label={'GIS '+GIS_LAYERS[k]} checked={visible[k]} onChange={()=>onToggle(k)}/></label>)}
    <small className="muted">研究范围相交要素数 / 全数据有效数；开关仅控制显示。</small>
    {data&&GIS_KEYS.map(k=>{const l=data.layers[k];return (l.error||l.warnings.length>0)&&<details key={k} className="gis-errors"><summary>{GIS_LAYERS[k]}：{l.error?'加载失败':l.warnings.length+' 个异常要素'}</summary>{l.error&&<p role="alert">{l.error}</p>}<ul>{l.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>;})}
    <details className="gis-study"><summary>配置研究范围 / 非校界</summary><p className="muted">填写 WGS84 经纬度矩形。按要素包围盒相交筛选候选，保留完整几何，不裁切、不认定校园归属。</p><form onSubmit={e=>{e.preventDefault();if(!data?.bounds){setRangeError('尚无有效 GIS 数据');return;}try{onRange(researchBounds(fields,data.bounds));setRangeError('');}catch(e){setRangeError((e as Error).message);}}}>
      {['最小经度','最小纬度','最大经度','最大纬度'].map((label,i)=><label className="field" key={label}>{label}<input aria-label={'研究范围'+label} type="number" step="any" value={fields[i]} placeholder={data?.bounds?.[i].toFixed(6)} onChange={e=>setFields(v=>v.map((s,j)=>j===i?e.target.value:s))}/></label>)}
      {rangeError&&<p className="field-error" role="alert">{rangeError}</p>}<div className="actions"><button type="submit" disabled={!data?.bounds}>应用并适配范围</button><button type="button" onClick={()=>{onRange(null);setFields(['','','','']);setRangeError('');}}>显示全部数据</button></div></form>
    </details>
    {data?.bounds&&<p className="gis-extent">数据范围：{data.bounds.map(v=>v.toFixed(6)).join(' / ')}<br/>顺序：最小经度、最小纬度、最大经度、最大纬度</p>}
    {range&&<p className="note">黄色虚线：用户研究范围（非校界）</p>}
    <div className="divider"/><div className="panel-title">所选 GIS 要素</div>
    {selected?<><h3>{String(selected.properties.name||tagValue(selected,'name')||'未命名要素')}</h3><dl><dt>图层</dt><dd>{GIS_LAYERS[selected.layer]}</dd><dt>OSM ID</dt><dd>{String(selected.properties.osm_id??'未提供')}</dd><dt>OSM 类型</dt><dd>{String(selected.properties.osm_kind??'未提供')}</dd><dt>几何</dt><dd>{selected.geometry.type}</dd>{selected.layer==='roads'&&<><dt>道路类型 / highway</dt><dd>{tagValue(selected,'highway')||'未提供'}</dd></>}</dl><details open><summary>原始属性与标签</summary><pre>{JSON.stringify(selected.properties,null,2)}</pre></details></>:<p className="muted">点击建筑、道路或其他 GIS 要素查看 OSM ID、名称和标签。源地物不进入设施编辑；规划设施使用共用编辑层。</p>}
  </aside>;
}

