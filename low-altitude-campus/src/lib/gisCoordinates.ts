import type {PlanningScenario,Position} from './types';
import {localProjection,type LonLat} from './gis';
export interface GisReference {kind:'gis-local';version:1;projection:'WGS84-ECEF-ENU';origin:LonLat;source:string}
export function validReference(r:GisReference){return !!r&&r.kind==='gis-local'&&r.version===1&&r.projection==='WGS84-ECEF-ENU'&&Array.isArray(r.origin)&&r.origin.length===2&&r.origin.every(Number.isFinite)&&Math.abs(r.origin[0])<=180&&Math.abs(r.origin[1])<=85&&typeof r.source==='string'&&!!r.source.trim();}
export function validGisPosition(p:Position){return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.hypot(p.x,p.y)<=100000;}
/** Numerical inversion of the same ellipsoidal ECEF/ENU projection; local surface only. */
export function geographic(p:Position,r:GisReference):LonLat{
 if(!validReference(r)||!validGisPosition(p))throw Error('GIS 坐标基准或位置无效');
 const projection=localProjection(r.origin);let lon=r.origin[0],lat=r.origin[1];
 for(let i=0;i<12;i++){const q=projection.project([lon,lat]),dx=p.x-q.x,dy=p.y-q.y;if(Math.hypot(dx,dy)<1e-6)return [lon,lat];
 const e=1e-5,a=projection.project([lon+e,lat]),b=projection.project([lon,lat+e]),ax=(a.x-q.x)/e,ay=(a.y-q.y)/e,bx=(b.x-q.x)/e,by=(b.y-q.y)/e,d=ax*by-ay*bx;
 if(Math.abs(d)<1e-9)break;lon+=(dx*by-dy*bx)/d;lat+=(ax*dy-ay*dx)/d;
 }throw Error('局部 GIS 投影逆算未收敛');
}
export function createGisScenario(name:string,reference:GisReference):PlanningScenario {
 if(!name.trim()||!validReference(reference))throw Error('方案名称或 GIS 坐标基准无效');
 return {id:'scenario-'+crypto.randomUUID(),name:name.trim(),version:1,stations:[],corridors:[],drones:[],coordinateReference:structuredClone(reference),updatedAt:new Date().toISOString()};
}

