'use client';
import { useEffect, useState } from 'react';
import { buildDataset, GIS_KEYS, parseCollection, type GisDataset, type GisLayer, type ParsedLayer } from '@/lib/gis';
const cache = new Map<GisLayer, Promise<ParsedLayer>>();
let datasetCache: Promise<GisDataset> | undefined;
function layerData(key:GisLayer) {
  let result=cache.get(key);
  if(!result) {
    result=fetch('/gis/'+key+'.geojson').then(async r=>{
      if(!r.ok) throw new Error('HTTP '+r.status);
      return parseCollection(await r.json(),key);
    }).catch(e=>{cache.delete(key); return {features:[],inputCount:0,warnings:[],error:key+'.geojson 加载失败：'+String(e instanceof Error?e.message:e)};});
    cache.set(key,result);
  }
  return result;
}
export function loadGisData():Promise<GisDataset> {
  if(!datasetCache) datasetCache=Promise.all(GIS_KEYS.map(layerData)).then(results=>{
    const data=buildDataset(Object.fromEntries(GIS_KEYS.map((key,i)=>[key,results[i]])) as Record<GisLayer,ParsedLayer>);
    if(results.some(x=>x.error)) datasetCache=undefined;
    return data;
  }).catch(e=>{datasetCache=undefined;throw e;});
  return datasetCache;
}
export function useGisData(enabled:boolean) {
  const [data,setData]=useState<GisDataset|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!enabled) return;
    let cancelled=false;
    loadGisData().then(d=>{if(!cancelled){setData(d);setError('');}}).catch(e=>{if(!cancelled)setError('GIS 数据无法预览：'+String(e.message));});
    return ()=>{cancelled=true;};
  },[enabled,attempt]);
  return {data,error,retry:()=>{setError('');setData(null);setAttempt(a=>a+1);}};
}

