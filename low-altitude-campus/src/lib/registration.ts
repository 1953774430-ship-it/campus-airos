import type { Position } from './types';
export type Affine = [number,number,number,number,number,number];
export interface ControlPair { model:Position; gis:Position }
export interface Registration { schemaVersion:1; context:string; points:ControlPair[]; matrix:Affine; rms:number; maxError:number; savedAt:string }
export const REGISTRATION_KEY='campus-airos:registration:v1';
export function transform(m:Affine,p:Position):Position { return {x:m[0]*p.x+m[2]*p.y+m[4],y:m[1]*p.x+m[3]*p.y+m[5]}; }
export function invert(m:Affine):Affine {
 const d=m[0]*m[3]-m[1]*m[2];if(!Number.isFinite(d)||Math.abs(d)<1e-10)throw Error('变换不可逆');
 return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d];
}
export function fitRegistration(points:ControlPair[]) {
 if(points.length<3)throw Error('至少需要三个不共线的对应控制点');
 if(points.some(p=>![p.gis.x,p.gis.y,p.model.x,p.model.y].every(Number.isFinite)))throw Error('控制点坐标无效');
 const n=points.length,c={x:points.reduce((s,p)=>s+p.gis.x,0)/n,y:points.reduce((s,p)=>s+p.gis.y,0)/n};
 const scale=Math.max(...points.map(p=>Math.hypot(p.gis.x-c.x,p.gis.y-c.y)));
 if(scale<1e-6)throw Error('控制点重复');
 const rows=points.map(p=>[(p.gis.x-c.x)/scale,(p.gis.y-c.y)/scale,1]);
 function solve(axis:'x'|'y'){
 const a=Array.from({length:3},(_,i)=>[...Array.from({length:3},(_,j)=>rows.reduce((s,r)=>s+r[i]*r[j],0)),rows.reduce((s,r,k)=>s+r[i]*points[k].model[axis],0)]);
 for(let i=0;i<3;i++){let k=i;for(let j=i+1;j<3;j++)if(Math.abs(a[j][i])>Math.abs(a[k][i]))k=j;
 [a[i],a[k]]=[a[k],a[i]];if(Math.abs(a[i][i])<1e-8)throw Error('控制点共线或过于接近共线');
 const v=a[i][i];for(let j=i;j<4;j++)a[i][j]/=v;
 for(let k=0;k<3;k++)if(k!==i){const f=a[k][i];for(let j=i;j<4;j++)a[k][j]-=f*a[i][j];}}
 return a.map(r=>r[3]); }
 const x=solve('x'),y=solve('y');
 const matrix:Affine=[x[0]/scale,y[0]/scale,x[1]/scale,y[1]/scale,x[2]-(x[0]*c.x+x[1]*c.y)/scale,y[2]-(y[0]*c.x+y[1]*c.y)/scale];
 invert(matrix);
 const det=matrix[0]*matrix[3]-matrix[1]*matrix[2],t=matrix[0]**2+matrix[1]**2+matrix[2]**2+matrix[3]**2;
 const maxScale=Math.sqrt((t+Math.sqrt(Math.max(0,t*t-4*det*det)))/2),minScale=Math.abs(det)/maxScale;
 if(det<=0||minScale<.05||maxScale>20||maxScale/minScale>20)throw Error('比例、方向或畸变异常（允许比例 0.05–20，条件数 ≤20）');
 const residuals=points.map(p=>{const q=transform(matrix,p.gis);return Math.hypot(q.x-p.model.x,q.y-p.model.y);});
 const rms=Math.sqrt(residuals.reduce((s,v)=>s+v*v,0)/n),maxError=Math.max(...residuals);
 if(maxError>5)throw Error('控制点最大残差超过 5 模型米，请检查对应关系');
 return {matrix,rms,maxError,residuals};
}
export function readRegistration(raw:string|null):Registration|null {
 if(!raw)return null;const r=JSON.parse(raw);
 if(r.schemaVersion!==1||typeof r.context!=='string'||!Array.isArray(r.points)||typeof r.savedAt!=='string')throw Error('配准存储格式不兼容');
 const fit=fitRegistration(r.points);return {...r,...fit};
}
export function contextHash(value:unknown):string {const s=JSON.stringify(value);let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16);}
export function insideFrame(p:Position,r:{left:number;right:number;top:number;bottom:number}) {return p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom;}

