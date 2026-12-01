/** GIS-only coordinates. Never maps into the 900 x 550 planning model. */
export const GIS_LAYERS = { buildings: '建筑', roads: '道路', green_spaces: '绿地', water: '水体', pois: 'POI', planning_boundary: '规划范围' } as const;
export type GisLayer = keyof typeof GIS_LAYERS;
export const GIS_KEYS = Object.keys(GIS_LAYERS) as GisLayer[];
export type LonLat = [number, number];
export type Bounds = [number, number, number, number];
export interface XY { x: number; y: number }
export interface View { x: number; y: number; width: number; height: number }
export type Geometry =
  | { type: 'Point'; coordinates: LonLat }
  | { type: 'LineString'; coordinates: LonLat[] }
  | { type: 'MultiLineString' | 'Polygon'; coordinates: LonLat[][] }
  | { type: 'MultiPolygon'; coordinates: LonLat[][][] };
export interface GisFeature { key: string; layer: GisLayer; geometry: Geometry; properties: Record<string, unknown>; bounds: Bounds }
export interface ParsedLayer { features: GisFeature[]; inputCount: number; warnings: string[]; error?: string }
export interface PreparedFeature extends GisFeature { path: string; point?: XY }
export interface GisDataset { layers: Record<GisLayer, ParsedLayer & { prepared: PreparedFeature[] }>; bounds: Bounds | null; view: View | null; projection: Projection | null }
function record(x: unknown): x is Record<string, unknown> { return !!x && typeof x === 'object' && !Array.isArray(x); }
function coordinate(x: unknown): x is LonLat {
  return Array.isArray(x) && x.length >= 2 && typeof x[0] === 'number' && typeof x[1] === 'number' && Number.isFinite(x[0]) && Number.isFinite(x[1]) && Math.abs(x[0]) <= 180 && Math.abs(x[1]) <= 90;
}
function line(x: unknown): x is LonLat[] { return Array.isArray(x) && x.length >= 2 && x.every(coordinate); }
function ring(x: unknown): x is LonLat[] {
  if (!line(x) || x.length < 4 || x[0][0] !== x.at(-1)![0] || x[0][1] !== x.at(-1)![1]) return false;
  const [ox, oy] = x[0];
  return Math.abs(x.slice(1).reduce((a, p, i) => a + (x[i][0]-ox)*(p[1]-oy)-(p[0]-ox)*(x[i][1]-oy), 0)) > 1e-16;
}
function polygon(x: unknown): x is LonLat[][] { return Array.isArray(x) && x.length > 0 && x.every(ring); }
export function validGeometry(x: unknown): x is Geometry {
  if (!record(x)) return false;
  const c = x.coordinates;
  switch (x.type) {
    case 'Point': return coordinate(c);
    case 'LineString': return line(c);
    case 'MultiLineString': return Array.isArray(c) && c.length > 0 && c.every(line);
    case 'Polygon': return polygon(c);
    case 'MultiPolygon': return Array.isArray(c) && c.length > 0 && c.every(polygon);
    default: return false;
  }
}
export function positions(g: Geometry): LonLat[] {
  switch(g.type) {
    case 'Point': return [g.coordinates];
    case 'LineString': return g.coordinates;
    case 'MultiLineString': case 'Polygon': return g.coordinates.flat();
    case 'MultiPolygon': return g.coordinates.flat(2);
  }
}
export function boundsOf(points: LonLat[]): Bounds {
  return points.reduce<Bounds>((b,p)=>[Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[2],p[0]),Math.max(b[3],p[1])], [Infinity,Infinity,-Infinity,-Infinity]);
}
export function parseCollection(input: unknown, layer: GisLayer): ParsedLayer {
  if(layer==='planning_boundary' && record(input) && input.geometryType) throw new Error('规划范围实际为 ArcGIS JSON（'+String(input.geometryType)+'），请重新导出为 WGS84 GeoJSON 面图层（Polygon / MultiPolygon），不自动将线转换为面。');
  if (!record(input) || input.type !== 'FeatureCollection' || !Array.isArray(input.features)) throw new Error('文件不是有效 FeatureCollection');
  const features: GisFeature[] = [], warnings: string[] = [];
  input.features.forEach((f,i)=>{
    if (!record(f) || f.type !== 'Feature' || !validGeometry(f.geometry)) { warnings.push('第 '+(i+1)+' 个要素：无效、未闭合或不支持的几何，已跳过'); return; }
    if(layer==='planning_boundary' && f.geometry.type!=='Polygon' && f.geometry.type!=='MultiPolygon') { warnings.push('第 '+(i+1)+' 个规划范围不是 Polygon / MultiPolygon，已跳过；请使用面图层。'); return; }
    const properties = record(f.properties) ? f.properties : {};
    features.push({ key: layer+':'+String(properties.osm_kind ?? '')+'/'+String(properties.osm_id ?? f.id ?? i)+':'+i, layer, geometry: f.geometry, properties, bounds: boundsOf(positions(f.geometry)) });
  });
  return { features, inputCount: input.features.length, warnings };
}
// WGS84 ellipsoid -> geocentric ECEF (assumed height 0) -> local East/North.
// SVG y points south. This is a campus-scale tangent-plane preview, not a survey CRS.
const A = 6378137, E2 = 6.6943799901413165e-3, RAD = Math.PI/180;
function ecef([lon,lat]: LonLat): [number,number,number] {
  const l=lon*RAD, p=lat*RAD, n=A/Math.sqrt(1-E2*Math.sin(p)**2);
  return [n*Math.cos(p)*Math.cos(l),n*Math.cos(p)*Math.sin(l),n*(1-E2)*Math.sin(p)];
}
export interface Projection { origin: LonLat; project: (p: LonLat)=>XY }
export function localProjection(origin: LonLat): Projection {
  if(!coordinate(origin)) throw new Error('投影原点无效');
  const center=ecef(origin), l=origin[0]*RAD, p=origin[1]*RAD;
  return { origin:[...origin], project:point=>{
    if(!coordinate(point)) throw new Error('经纬度无效');
    const xyz=ecef(point), dx=xyz[0]-center[0],dy=xyz[1]-center[1],dz=xyz[2]-center[2];
    return {x:-Math.sin(l)*dx+Math.cos(l)*dy,y:Math.sin(p)*Math.cos(l)*dx+Math.sin(p)*Math.sin(l)*dy-Math.cos(p)*dz};
  }};
}
function pathLine(coords: LonLat[], p: Projection, closed=false) {
  return coords.map((c,i)=>{const xy=p.project(c);return (i?'L':'M')+xy.x.toFixed(3)+' '+xy.y.toFixed(3);}).join(' ')+(closed?' Z':'');
}
export function prepareFeature(f: GisFeature, p: Projection): PreparedFeature {
  const g=f.geometry;
  let path='',point:XY|undefined;
  switch(g.type) {
    case 'Point': point=p.project(g.coordinates); break;
    case 'LineString': path=pathLine(g.coordinates,p); break;
    case 'MultiLineString': path=g.coordinates.map(c=>pathLine(c,p)).join(' '); break;
    case 'Polygon': path=g.coordinates.map(c=>pathLine(c,p,true)).join(' '); break;
    case 'MultiPolygon': path=g.coordinates.flatMap(poly=>poly.map(c=>pathLine(c,p,true))).join(' '); break;
  }
  return {...f,path,point};
}
export function fitBounds(b: Bounds,p:Projection): View {
  const pts:XY[] = [[b[0],b[1]],[b[0],b[3]],[b[2],b[1]],[b[2],b[3]]].map(c=>p.project(c as LonLat));
  const minX=Math.min(...pts.map(p=>p.x)),maxX=Math.max(...pts.map(p=>p.x)),minY=Math.min(...pts.map(p=>p.y)),maxY=Math.max(...pts.map(p=>p.y));
  const pad=Math.max(10,Math.max(maxX-minX,maxY-minY)*.04);
  return {x:minX-pad,y:minY-pad,width:Math.max(1,maxX-minX)+2*pad,height:Math.max(1,maxY-minY)+2*pad};
}
export function zoomGis(v:View, factor:number):View {
  const width=Math.max(10,Math.min(100000,v.width*factor)),height=width*v.height/v.width;
  return {x:v.x+(v.width-width)/2,y:v.y+(v.height-height)/2,width,height};
}
export function intersects(a:Bounds,b:Bounds) { return a[0]<=b[2] && a[2]>=b[0] && a[1]<=b[3] && a[3]>=b[1]; }
export function researchBounds(values:string[], extent:Bounds):Bounds {
  if(values.length!==4 || values.some(s=>!s.trim())) throw new Error('请填写四个经纬度范围值');
  const b=values.map(Number) as Bounds;
  if(!b.every(Number.isFinite)||b[0]<-180||b[2]>180||b[1]<-90||b[3]>90||b[0]>=b[2]||b[1]>=b[3]) throw new Error('经度须在 ±180、纬度须在 ±90 范围内，且最小值小于最大值');
  if(!intersects(b,extent)) throw new Error('研究范围未与已加载数据相交');
  if(b[2]-b[0]>2||b[3]-b[1]>2) throw new Error('此局部预览仅适用于小范围，请将范围跨度限制在 2° 以内');
  return b;
}
export function buildDataset(parsed:Record<GisLayer,ParsedLayer>):GisDataset {
  // The optional boundary never changes the projection used by existing layers.
  const base=GIS_KEYS.filter(k=>k!=='planning_boundary').flatMap(k=>parsed[k].features);
  const boundary=parsed.planning_boundary;
  const all=base.length?base:boundary.features;
  if(!all.length) return {layers:Object.fromEntries(GIS_KEYS.map(k=>[k,{...parsed[k],prepared:[] as PreparedFeature[]}])) as GisDataset['layers'], bounds:null,projection:null,view:null};
  const bounds=boundsOf(all.flatMap(f=>positions(f.geometry)));
  if(bounds[2]-bounds[0]>2||bounds[3]-bounds[1]>2) throw new Error('数据范围过大或跨日期变更线，不适合校园局部投影');
  let boundaryError=boundary.error;
  const usableBoundary=boundary.features.filter(f=>{
    const b=f.bounds;
    const near=b[2]-b[0]<=2&&b[3]-b[1]<=2&&Math.max(Math.abs(b[0]-bounds[0]),Math.abs(b[2]-bounds[2]),Math.abs(b[1]-bounds[1]),Math.abs(b[3]-bounds[3]))<=2;
    if(!near) boundaryError='规划范围不在当前校园局部投影适用范围内，已停止显示该要素；其他图层保留。';
    return near;
  });
  parsed={...parsed,planning_boundary:{...boundary,features:usableBoundary,error:boundaryError}};
  const projection=localProjection([(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2]);
  const layers=Object.fromEntries(GIS_KEYS.map(k=>[k,{...parsed[k],prepared:parsed[k].features.map(f=>prepareFeature(f,projection))}])) as GisDataset['layers'];
  return {layers,bounds,projection,view:fitBounds(bounds,projection)};
}
export function tagValue(f:GisFeature,key:string):string {
  const tags=f.properties.tags;
  return String(record(tags)?tags[key]??f.properties[key]??'':f.properties[key]??'');
}
export function roadWidth(f:GisFeature) {
  const type=tagValue(f,'highway');
  return ['motorway','trunk'].includes(type)?5:['primary','secondary'].includes(type)?3.5:['tertiary','residential','unclassified'].includes(type)?2.5:1.5;
}

