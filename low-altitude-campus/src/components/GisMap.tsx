'use client';
import { memo, useRef, type ReactNode, type PointerEvent as PE } from 'react';
import {insideFrame} from '@/lib/registration';
import { GIS_KEYS, GIS_LAYERS, boundsOf, fitBounds, positions, roadWidth, zoomGis, type GisLayer, type PreparedFeature, type Projection, type View, type Bounds } from '@/lib/gis';
export type LayerVisibility=Record<GisLayer,boolean>;
export type FeatureLayers=Record<GisLayer,PreparedFeature[]>;
interface Props {editor?:ReactNode;editing?:boolean;capturing?:boolean;onPoint?:(p:{x:number;y:number})=>void;registrationReady?:boolean;features:FeatureLayers;visible:LayerVisibility;selected:PreparedFeature|null;onSelect:(f:PreparedFeature)=>void;view:View;onView:(v:View)=>void;fit:View;range:Bounds|null;projection:Projection}
// Shared SVG attributes keep the map and legend on the same dash rhythm.
const planningBoundaryStroke = {
  stroke: '#FF4D4F', strokeWidth: 3, strokeDasharray: '8 4 2 4 2 4',
  strokeLinecap: 'butt' as const, strokeOpacity: 1, vectorEffect: 'non-scaling-stroke' as const,
};
const GeometryLayer=memo(function GeometryLayer({features,selected,onSelect,layer}:{features:PreparedFeature[];selected:string|undefined;onSelect:Props['onSelect'];layer:GisLayer}){
  return <g data-gis-layer={layer}>{features.map(f=>{
    if(layer==='planning_boundary') return <path key={f.key} d={f.path} fillRule="evenodd" fill="#FF4D4F" fillOpacity={0.08} {...planningBoundaryStroke} pointerEvents="none"/>;
    const active=f.key===selected;
    const props={tabIndex:0,role:'button' as const,'aria-label':GIS_LAYERS[layer]+' '+String(f.properties.name||f.properties.osm_id||f.key),onClick:()=>onSelect(f),onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(f);}}};
    if(f.point) return <circle {...props} key={f.key} cx={f.point.x} cy={f.point.y} r={5} className={'gis-feature gis-poi'+(active?' gis-selected':'')} />;
    return <path {...props} key={f.key} d={f.path} fillRule="evenodd" vectorEffect="non-scaling-stroke" strokeWidth={layer==='roads'?roadWidth(f):1} className={'gis-feature gis-'+layer+(active?' gis-selected':'')}/>;
  })}</g>;
});
export default function GisMap({editor,editing,capturing,onPoint,registrationReady,features,visible,selected,onSelect,view,onView,fit,range,projection}:Props){
  const ref=useRef<SVGSVGElement>(null),drag=useRef<{id:number;x:number;y:number;matrix:DOMMatrix;view:View;moved:boolean}|null>(null),suppress=useRef(false);
  function start(e:PE<SVGSVGElement>){
    if(e.button!==0&&e.button!==1)return;
    if(editing&&e.button===0)return;
    const matrix=e.currentTarget.getScreenCTM();if(!matrix)return;
    e.preventDefault();suppress.current=false;const p=e.currentTarget.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(matrix.inverse());
    drag.current={id:e.pointerId,x:q.x,y:q.y,matrix:matrix.inverse(),view:{...view},moved:false};
  }
  function move(e:PE<SVGSVGElement>){
    const d=drag.current;if(!d||d.id!==e.pointerId)return;
    const p=e.currentTarget.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(d.matrix),dx=q.x-d.x,dy=q.y-d.y;
    d.moved ||= Math.hypot(dx,dy)>1; if(d.moved){if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId);onView({...d.view,x:d.view.x-dx,y:d.view.y-dy});}
  }
  function end(e:PE<SVGSVGElement>){if(drag.current?.id!==e.pointerId)return;suppress.current=drag.current.moved;drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}
  const rangePath=range?[[range[0],range[1]],[range[2],range[1]],[range[2],range[3]],[range[0],range[3]]].map((c,i)=>{const p=projection.project(c as [number,number]);return (i?'L':'M')+p.x+' '+p.y;}).join(' ')+' Z':null;
  return <section className="gis-map">
    <svg ref={ref} className="gis-svg" role="group" aria-label="GIS 校园规划地图" viewBox={[view.x,view.y,view.width,view.height].join(' ')} preserveAspectRatio="xMidYMid meet" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onClickCapture={e=>{if(suppress.current){e.stopPropagation();suppress.current=false;return;}if(capturing&&onPoint&&insideFrame({x:e.clientX,y:e.clientY},e.currentTarget.getBoundingClientRect())){const m=e.currentTarget.getScreenCTM();if(m){const p=e.currentTarget.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse());onPoint({x:q.x,y:q.y});e.stopPropagation();}}}} onClick={e=>{if(!capturing&&onPoint&&insideFrame({x:e.clientX,y:e.clientY},e.currentTarget.getBoundingClientRect())){const m=e.currentTarget.getScreenCTM();if(m){const p=e.currentTarget.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(m.inverse());onPoint({x:q.x,y:q.y});}}}}>
      <g style={{pointerEvents:editing||capturing?"none":undefined}}>{(['green_spaces','water','buildings','roads','pois'] as GisLayer[]).map(k=>visible[k]&&<GeometryLayer key={k} features={features[k]} layer={k} selected={selected?.key} onSelect={onSelect}/>)}
      </g>
      {rangePath&&<path data-gis-range="user" d={rangePath} fill="none" stroke="#F59E0B" strokeWidth="2" strokeDasharray="8 5" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
      {visible.planning_boundary&&<GeometryLayer features={features.planning_boundary} layer="planning_boundary" selected={undefined} onSelect={onSelect}/>}
      {editor}
    </svg>
    <div className="gis-map-tools"><button aria-label="GIS 放大" onClick={()=>onView(zoomGis(view,.8))}>放大 ＋</button><button aria-label="GIS 缩小" onClick={()=>onView(zoomGis(view,1.25))}>缩小 −</button><button onClick={()=>onView({...fit})}>适配 GIS 视图</button><button disabled={!features.planning_boundary.length} onClick={()=>onView(fitBounds(boundsOf(features.planning_boundary.flatMap(f=>positions(f.geometry))),projection))}>定位规划范围</button><small>拖动平移 · 点击查看要素</small></div>
    <div className="gis-banner">{registrationReady?"GIS主规划 · WGS84局部米制航段；二维规划距离，不含高度/避障/气象/许可":"旧示意方案无地理坐标 · 请新建GIS方案；不需要PNG配准"}</div>
    <div className="gis-legend">{GIS_KEYS.filter(k=>visible[k]).map(k=><span key={k} style={k==='planning_boundary'?{color:"#FF4D4F"}:undefined}>{k==='planning_boundary'&&<svg width="76" height="12" viewBox="0 0 76 12" aria-hidden="true" style={{verticalAlign:"middle",marginRight:5}}><line x1="0" y1="6" x2="76" y2="6" {...planningBoundaryStroke}/></svg>}{GIS_LAYERS[k]} {features[k].length}</span>)}<span>WGS84 → 局部 East / North 米制投影；不代表原规划 XY</span></div>
  </section>;
}

