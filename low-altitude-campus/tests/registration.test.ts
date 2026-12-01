import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {fitRegistration,transform,invert,readRegistration,contextHash,insideFrame,type ControlPair,type Affine} from '../src/lib/registration';
import {useStore} from '../src/lib/store';
import {corridorLength} from '../src/lib/network';
const matrix:Affine=[.8,.1,-.05,.9,420,230];
const points:ControlPair[]=[{x:-300,y:-150},{x:300,y:-150},{x:300,y:200},{x:-300,y:200}].map(gis=>({gis,model:transform(matrix,gis)}));
test('GIS/model 往返精度，仿射平移旋转剪切及多点残差',()=>{
 const f=fitRegistration(points);assert.ok(f.rms<1e-10);
 for(const p of [{x:132,y:-32},{x:-212,y:146}]){const q=transform(invert(f.matrix),transform(f.matrix,p));assert.ok(Math.hypot(q.x-p.x,q.y-p.y)<1e-9);}
});
test('控制点不足、重复、共线、畸变、错误对应和非法坐标均拒绝',()=>{
 assert.throws(()=>fitRegistration(points.slice(0,2)));
 assert.throws(()=>fitRegistration(Array(3).fill(points[0])));
 assert.throws(()=>fitRegistration([0,1,2].map(v=>({gis:{x:v,y:v},model:{x:v,y:v}}))));
 assert.throws(()=>fitRegistration(points.map(p=>({...p,model:{x:p.model.x*100,y:p.model.y*100}}))));
 const bad=structuredClone(points);bad[3].model.x+=100;assert.throws(()=>fitRegistration(bad));
 bad[3].gis.y=NaN;assert.throws(()=>fitRegistration(bad));
 assert.throws(()=>invert([0,0,0,0,0,0]));
});
test('独立配准存储重新计算变换，不信任缓存矩阵；异常版本或记录不静默恢复',()=>{
 const r={schemaVersion:1,context:'map',points,matrix:[0,0,0,0,0,0],savedAt:'now'};
 const parsed=readRegistration(JSON.stringify(r))!;assert.ok(parsed.rms<1e-10);assert.notDeepEqual(parsed.matrix,r.matrix);
 assert.equal(readRegistration(null),null);assert.throws(()=>readRegistration('{broken'));
 assert.throws(()=>readRegistration(JSON.stringify({...r,schemaVersion:2})));
 assert.notEqual(contextHash({image:'A'}),contextHash({image:'B'}));
});
let memory:Map<string,string>;
beforeEach(()=>{memory=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}});useStore.setState({status:'loading',scenarios:[],selectedId:'',draft:null,dirty:false,error:null,pendingId:null,warningRequested:false});useStore.getState().hydrate();});
test('GIS 新增、PNG 移动与连接使用同一草稿；保存刷新保持 ID/端点及坐标',()=>{
 const m=fitRegistration(points).matrix;
 const id=useStore.getState().addStation('transfer',transform(m,{x:0,y:0}))!;
 useStore.getState().updateStation(id,{name:'合成配准回归站'});
 const beforeSaved=structuredClone(useStore.getState().scenarios[0]);
 const png=useStore.getState().draft!;assert.ok(png.stations.some(s=>s.id===id));
 useStore.getState().moveStation(id,{x:460,y:300});
 const gis=transform(invert(m),useStore.getState().draft!.stations.find(s=>s.id===id)!.position);
 assert.ok(Math.abs(transform(m,gis).x-460)<1e-9);
 const edge=useStore.getState().connect('s-hub',id)!;const a=useStore.getState().draft!;
 assert.equal(a.corridors.at(-1)!.id,edge);const old=corridorLength(a,a.corridors.at(-1)!);
 useStore.getState().moveStation(id,{x:500,y:300});const b=useStore.getState().draft!;
 assert.notEqual(corridorLength(b,b.corridors.at(-1)!),old);assert.equal(b.corridors.at(-1)!.toStationId,id);
 // Map switching only changes view state; reading both projections never mutates the store.
 const serialized=JSON.stringify(b);transform(invert(m),b.stations.at(-1)!.position);assert.equal(JSON.stringify(useStore.getState().draft),serialized);
 assert.deepEqual(useStore.getState().scenarios[0],beforeSaved);assert.equal(useStore.getState().dirty,true);
 assert.equal(useStore.getState().save(true),true);
 useStore.setState({status:'loading',scenarios:[],draft:null});useStore.getState().hydrate();
 assert.equal(useStore.getState().draft!.stations.find(s=>s.id===id)!.position.x,500);
 assert.equal(useStore.getState().draft!.corridors.at(-1)!.id,edge);
});
test('编辑框外指针拒绝，边界点接受，与地理或模型数值无关',()=>{
 const frame={left:300,right:1600,top:100,bottom:900};
 assert.equal(insideFrame({x:299,y:500},frame),false);assert.equal(insideFrame({x:700,y:901},frame),false);
 assert.equal(insideFrame({x:300,y:100},frame),true);
});


test('共享 SVG 层以单个父变换保持站点、名称和航路端点一致',async()=>{
 const {createElement}=await import('react'),{renderToStaticMarkup}=await import('react-dom/server'),{default:Objects}=await import('../src/components/PlanningObjects');
 const scenario=useStore.getState().draft!,props={scenario,saved:scenario,selected:'',mode:'select' as const,onSelect:()=>{},onMove:()=>{},layers:{buildings:false,roads:false,stations:true,corridors:true},ranges:false,startId:''};
 const png=renderToStaticMarkup(createElement(Objects,props)),m=invert(fitRegistration(points).matrix);
 const gis=renderToStaticMarkup(createElement(Objects,{...props,matrix:m}));
 assert.equal(gis,png.replace('data-layer="shared-planning"','data-layer="shared-planning" transform="matrix('+m.join(' ')+')"'));

});

