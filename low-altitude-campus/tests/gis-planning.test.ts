import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {geographic,createGisScenario,validReference,type GisReference} from '../src/lib/gisCoordinates';
import {localProjection} from '../src/lib/gis';
import {createStation,moveStation,addCorridor} from '../src/lib/editing';
import {createSeed} from '../src/lib/seed';
import {validateScenario} from '../src/lib/scenarios';
import {parseSavedData,STORAGE_KEY} from '../src/lib/persistence';
import {useStore} from '../src/lib/store';
import {corridorLength} from '../src/lib/network';
import {shortestPath} from '../src/lib/simulation/routing';
import {createRunInput} from '../src/lib/simulation/snapshot';
import {createTask,emptyTaskSet} from '../src/lib/simulation/tasks';
import {runToEnd} from '../src/lib/simulation/engine';
import {compareInputs} from '../src/lib/simulation/comparison';
import {DEFAULT_PARAMETERS} from '../src/lib/simulation/types';
import {coverImageView,DEFAULT_BASEMAP} from '../src/lib/basemap';
import {limitPanels} from '../src/lib/panelWidths';
const ref:GisReference={kind:'gis-local',version:1,projection:'WGS84-ECEF-ENU',origin:[112.99,28.14],source:'/gis/*.geojson'};
test('WGS84局部投影逆算往返、米制二维距离与无效基准',()=>{
 const projection=localProjection(ref.origin);
 for(const g of [[112.985,28.135],[112.998,28.145]] as [number,number][]){const back=geographic(projection.project(g),ref);assert.ok(Math.hypot(back[0]-g[0],back[1]-g[1])<1e-10);}
 assert.equal(validReference({...ref,version:2 as 1}),false);
 assert.throws(()=>geographic({x:Infinity,y:0},ref));
});
test('旧位置保留示意语义；GIS方案可用负坐标；不自动转换旧数据',()=>{
 const old=createSeed(),raw=JSON.stringify({schemaVersion:2,scenarios:[old],selectedId:old.id});
 const parsed=parseSavedData(raw);assert.deepEqual(parsed.scenarios[0],old);assert.equal(parsed.scenarios[0].coordinateReference,undefined);
 const s=createGisScenario('GIS',ref),a=createStation('hub',{x:-500,y:-600},ref);a.name='GIS中心';s.stations.push(a);
 assert.equal(validateScenario(s),null);assert.ok(validateScenario({...s,coordinateReference:undefined}));
 assert.throws(()=>parseSavedData(JSON.stringify({schemaVersion:2,scenarios:[s],selectedId:s.id})));
 assert.deepEqual(parseSavedData(JSON.stringify({schemaVersion:3,scenarios:[s],selectedId:s.id})).scenarios[0],s);
});
test('GIS网络、Dijkstra、FCFS事件及指标统一使用真实投影米制口径；移动同步长度',()=>{
 let s=createGisScenario('GIS测试',ref);const a=createStation('hub',{x:-100,y:-100},ref),b=createStation('delivery',{x:20,y:-100},ref);a.name='A';b.name='B';s.stations=[a,b];s.drones=[{id:'D',initialStationId:a.id,maxPayloadKg:3,speedMps:10}];s=addCorridor(s,a.id,b.id);
 assert.equal(corridorLength(s,s.corridors[0]),120);assert.equal(shortestPath(s,a.id,b.id)!.lengthM,120);
 const tasks=emptyTaskSet();tasks.tasks=[createTask(tasks,a.id,b.id,1,0,60,1)];
 const parameters={...DEFAULT_PARAMETERS,horizonMs:100000,loadMs:1000,unloadMs:1000,handoverMs:0};
 const input=createRunInput(s,tasks,parameters),run=runToEnd(input);
 assert.equal(run.result!.loadedDistanceM,120);
 s=moveStation(s,b.id,{x:140,y:-100});assert.equal(corridorLength(s,s.corridors[0]),240);assert.equal(input.scenarioSnapshot.stations[1].position.x,20);
 assert.deepEqual(runToEnd(input).eventLog,run.eventLog);
 assert.ok(compareInputs(s,{...s,id:'B',coordinateReference:{...ref,origin:[113,28.14]}},tasks,parameters).some(x=>x.includes('坐标基准')));
});
let memory:Map<string,string>;
beforeEach(()=>{memory=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}});useStore.setState({status:'loading',scenarios:[],draft:null,selectedId:'',dirty:false,error:null,pendingId:null,warningRequested:false});useStore.getState().hydrate();});
test('新GIS方案不覆盖旧方案，草稿隔离，保存刷新恢复坐标基准和航线',()=>{
 const old=structuredClone(useStore.getState().scenarios);
 assert.equal(useStore.getState().createGis('GIS',ref),true);
 const a=useStore.getState().addStation('hub',{x:-1200,y:-350})!,b=useStore.getState().addStation('delivery',{x:-1000,y:-350})!;
 useStore.getState().updateStation(a,{name:'物流中心'});useStore.getState().updateStation(b,{name:'末端'});
 const edge=useStore.getState().connect(a,b)!;useStore.getState().configureFleet(a);
 assert.equal(useStore.getState().scenarios.at(-1)!.stations.length,0);assert.equal(useStore.getState().save(true),true);
 assert.equal(JSON.parse(memory.get(STORAGE_KEY)!).schemaVersion,3);
 assert.deepEqual(useStore.getState().scenarios[0],old[0]);
 useStore.setState({status:'loading',scenarios:[],draft:null});useStore.getState().hydrate();
 assert.deepEqual(useStore.getState().draft!.coordinateReference,ref);assert.equal(useStore.getState().draft!.corridors[0].id,edge);assert.equal(useStore.getState().draft!.stations[0].position.x,-1200);
});
test('图片cover适配容器且等比；复位不修改显示变换或模型；连续面板限制',()=>{
 const original=structuredClone(DEFAULT_BASEMAP),image={width:4724,height:3543};
 for(const container of [{width:1300,height:854},{width:820,height:674}]){const v=coverImageView(original,image,container);assert.ok(Math.abs(v.width/v.height-container.width/container.height)<1e-10);assert.ok(v.width<=image.width*original.metersPerPixel+1e-9);assert.ok(v.height<=image.height*original.metersPerPixel+1e-9);}
 assert.deepEqual(original,DEFAULT_BASEMAP);
 assert.deepEqual(limitPanels({left:900,right:900},1920),{left:420,right:460});
 const limited=limitPanels({left:420,right:460},1000);assert.ok(limited.left+limited.right<=1000-480-96);
 assert.deepEqual(limitPanels({left:315,right:345},1920),{left:315,right:345});
});

