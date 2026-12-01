import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GIS_KEYS, buildDataset, fitBounds, intersects, localProjection, parseCollection, prepareFeature, researchBounds, validGeometry, zoomGis, type ParsedLayer, type GisLayer } from '../src/lib/gis';
const square=[[113,28],[113.001,28],[113.001,28.001],[113,28.001],[113,28]];
const hole=[[113.0002,28.0002],[113.0004,28.0002],[113.0004,28.0004],[113.0002,28.0002]];
const feature=(geometry:unknown,osm_id='w1')=>({type:'Feature',properties:{osm_id,name:'测试楼',tags:{building:'yes',note:'<script>unsafe</script>'}},geometry});
const collection=(features:unknown[])=>({type:'FeatureCollection',features});
test('GIS validates five geometry types, closed rings and lon/lat; reports every unsupported or invalid feature',()=>{
  const geometries=[{type:'Point',coordinates:[113,28]},{type:'LineString',coordinates:[[113,28],[113.001,28]]},{type:'MultiLineString',coordinates:[[[113,28],[113.001,28]]]},{type:'Polygon',coordinates:[square,hole]},{type:'MultiPolygon',coordinates:[[square,hole],[square]]}];
  geometries.forEach(g=>assert.ok(validGeometry(g)));
  const bad=[null,{type:'GeometryCollection',geometries:[]},{type:'Point',coordinates:[NaN,28]},{type:'Point',coordinates:[113,91]},{type:'LineString',coordinates:[[113,28]]},{type:'Polygon',coordinates:[square.slice(0,-1)]},{type:'Polygon',coordinates:[[[113,28],[113,28],[113,28],[113,28]]]}];
  const result=parseCollection(collection([...geometries,...bad].map(g=>feature(g))),'buildings');
  assert.equal(result.features.length,5);assert.equal(result.warnings.length,bad.length);assert.equal(result.inputCount,12);
  assert.equal(result.features[0].properties.osm_id,'w1');assert.deepEqual(result.features[0].properties.tags,{building:'yes',note:'<script>unsafe</script>'});
  assert.throws(()=>parseCollection({type:'Polygon'},'roads'),/FeatureCollection/);
});
test('WGS84 ECEF to ENU uses meters, north is negative SVG y; projection does not modify geographic input',()=>{
  const p=localProjection([0,0]),origin=p.project([0,0]),east=p.project([.001,0]),north=p.project([0,.001]);
  assert.deepEqual(origin,{x:0,y:0});
  assert.ok(Math.abs(east.x-111.31949)<.001);assert.ok(Math.abs(north.y+110.57428)<.001);
  const campus=localProjection([113,28]);assert.ok(campus.project([113.001,28]).x>98&&campus.project([113.001,28]).x<99);
  assert.ok(campus.project([113,28.001]).y<0);assert.throws(()=>campus.project([200,28]),/经纬度/);
});
test('Polygon holes and MultiPolygon parts remain closed SVG subpaths, source is unchanged',()=>{
  const raw=collection([feature({type:'MultiPolygon',coordinates:[[square,hole],[square]]})]);
  const before=JSON.stringify(raw),f=parseCollection(raw,'buildings').features[0],prepared=prepareFeature(f,localProjection([113,28]));
  assert.equal((prepared.path.match(/Z/g)||[]).length,3);assert.ok(!prepared.path.includes('NaN'));
  assert.equal(JSON.stringify(raw),before);assert.ok(f.geometry.type==='MultiPolygon'); if(f.geometry.type==='MultiPolygon')assert.equal(f.geometry.coordinates[0][0][0][0],113);
});
test('User research bounds filter intersecting bounding boxes without inventing campus boundary; reject empty or out-of-range input',()=>{
  const extent:[number,number,number,number]=[113,28,113.02,28.02],area=researchBounds(['113.005','28.005','113.015','28.015'],extent);
  assert.ok(intersects(area,[113.01,28.01,113.03,28.03]));assert.ok(!intersects(area,[113,28,113.001,28.001]));
  for(const v of [['','28','113.01','28.01'],['113','28','112','28.01'],['114','29','114.01','29.01'],['-181','28','113','28.01']]) assert.throws(()=>researchBounds(v,extent));
});
test('Dataset uses one projection for all layers; fit and zoom preserve geography and center; empty/oversized datasets handled',()=>{
  const parsed=Object.fromEntries(GIS_KEYS.map(k=>[k,parseCollection(collection([feature({type:'Polygon',coordinates:[square]})]),k)])) as Record<GisLayer,ParsedLayer>;
  const data=buildDataset(parsed);
  assert.deepEqual(data.layers.buildings.prepared[0].path,data.layers.green_spaces.prepared[0].path);
  const fit=fitBounds(data.bounds!,data.projection!),z=zoomGis(fit,.5);
  assert.ok(Math.abs((z.x+z.width/2)-(fit.x+fit.width/2))<1e-9);
  assert.equal(z.width/z.height,fit.width/fit.height);
  const empty=Object.fromEntries(GIS_KEYS.map(k=>[k,parseCollection(collection([]),k)])) as Record<GisLayer,ParsedLayer>;
  assert.equal(buildDataset(empty).view,null);
  const huge=parseCollection(collection([feature({type:'LineString',coordinates:[[0,0],[113,28]]})]),'roads');
  assert.throws(()=>buildDataset({...empty,roads:huge}),/范围过大/);
});
test('All five actual GeoJSON datasets load with finite projected paths and preserve feature counts/OSM tags',()=>{
  const parsed=Object.fromEntries(GIS_KEYS.map(k=>[k,k==='planning_boundary'?parseCollection(collection([]),k):parseCollection(JSON.parse(readFileSync(new URL('../public/gis/'+k+'.geojson',import.meta.url),'utf8')),k)])) as Record<GisLayer,ParsedLayer>;
  const data=buildDataset(parsed);
  for(const key of GIS_KEYS){assert.equal(parsed[key].warnings.length,0);assert.equal(parsed[key].features.length,parsed[key].inputCount);assert.ok(data.layers[key].prepared.every(f=>f.point?Number.isFinite(f.point.x)&&Number.isFinite(f.point.y):!f.path.includes('NaN')));}
});
test('GIS loader caches successful parsing, exposes partial file failure, retries only missing layer',async()=>{
  const {loadGisData}=await import('../src/components/useGisData');
  const originalFetch=globalThis.fetch,counts:Record<string,number>={};
  globalThis.fetch=async input=>{
    const key=String(input);counts[key]=(counts[key]||0)+1;
    if(key.includes('/water')&&counts[key]===1) return new Response('failed',{status:500});
    return new Response(JSON.stringify(collection([feature({type:'Point',coordinates:[113,28]})])),{status:200,headers:{'Content-Type':'application/json'}});
  };
  try{
    const a=await loadGisData();assert.match(a.layers.water.error!,/HTTP 500/);assert.equal(a.layers.buildings.features.length,1);
    const b=await loadGisData();assert.equal(b.layers.water.error,undefined);assert.equal(counts['/gis/water.geojson'],2);assert.equal(counts['/gis/buildings.geojson'],1);
    assert.strictEqual(await loadGisData(),b);
  }finally{globalThis.fetch=originalFetch;}
});


test('Planning boundary accepts only Polygon/MultiPolygon, preserves source coordinates and existing projection',()=>{
  const raw=collection([feature({type:'Polygon',coordinates:[square,hole]}),feature({type:'MultiPolygon',coordinates:[[square],[square,hole]]})]);
  const before=JSON.stringify(raw),boundary=parseCollection(raw,'planning_boundary');
  assert.equal(boundary.features.length,2);
  const parsed=Object.fromEntries(GIS_KEYS.map(k=>[k,parseCollection(collection(k==='buildings'?[feature({type:'Polygon',coordinates:[square]})]:[]),k)])) as Record<GisLayer,ParsedLayer>;
  const original=buildDataset(parsed),updated=buildDataset({...parsed,planning_boundary:boundary});
  assert.deepEqual(updated.projection!.origin,original.projection!.origin);
  assert.equal(updated.layers.buildings.prepared[0].path,original.layers.buildings.prepared[0].path);
  assert.equal((updated.layers.planning_boundary.prepared[1].path.match(/Z/g)||[]).length,3);
  assert.equal(JSON.stringify(raw),before);
  const fit=fitBounds(updated.layers.planning_boundary.features[0].bounds,updated.projection!);
  assert.ok(fit.width>0&&fit.height>0);
  const rejected=parseCollection(collection([feature({type:'LineString',coordinates:square})]),'planning_boundary');
  assert.equal(rejected.features.length,0);assert.equal(rejected.warnings.length,1);
});
test('Actual boundary is ArcGIS polyline JSON: explicit error, no guessed polygon, other layers remain available',()=>{
  const raw=JSON.parse(readFileSync(new URL('../public/gis/planning_boundary.geojson',import.meta.url),'utf8'));
  // Handle both the current incompatible export and a future correctly exported GeoJSON.
  if(raw.geometryType)assert.throws(()=>parseCollection(raw,'planning_boundary'),/ArcGIS JSON/);
  else assert.ok(parseCollection(raw,'planning_boundary').features.length>0);
  const parsed=Object.fromEntries(GIS_KEYS.map(k=>[k,parseCollection(collection(k==='buildings'?[feature({type:'Polygon',coordinates:[square]})]:[]),k)])) as Record<GisLayer,ParsedLayer>;
  const result=buildDataset({...parsed,planning_boundary:{features:[],inputCount:0,warnings:[],error:'文件不存在或格式错误'}});
  assert.equal(result.layers.buildings.prepared.length,1);assert.ok(result.view);assert.ok(result.layers.planning_boundary.error);
  const far=parseCollection(collection([feature({type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,0]]]})]),'planning_boundary');
  const distant=buildDataset({...parsed,planning_boundary:far});
  assert.equal(distant.layers.buildings.prepared.length,1);assert.equal(distant.layers.planning_boundary.prepared.length,0);assert.ok(distant.layers.planning_boundary.error);
});