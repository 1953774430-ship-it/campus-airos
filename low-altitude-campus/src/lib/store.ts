'use client';
import {createGisScenario,type GisReference} from './gisCoordinates';
import { create } from 'zustand';
import type { PlanningScenario, Station, Position } from './types';
import { createSeed } from './seed';
import { copyScenario, saveRevision } from './scenarios';
import { parseSavedData, STORAGE_KEY, writeSavedData } from './persistence';
import { addCorridor, createStation, moveStation, removeStation } from './editing';
import { checkNetwork } from './network';
import { validateScenario } from './scenarios';
interface State {
  createGis:(name:string,reference:GisReference)=>boolean;
  configureFleet:(stationId:string)=>void;
  status: 'loading' | 'ready' | 'error'; error: string | null; scenarios: PlanningScenario[]; selectedId: string; draft: PlanningScenario | null; dirty: boolean; pendingId: string | null;
  warningRequested: boolean;
  hydrate: () => void; recover: () => void; editStation: (id: string, field: 'name' | 'capacity', value: string | number) => void;
  updateStation: (id: string, patch: Partial<Omit<Station, 'id'>>) => void; addStation: (type: Station['type'], position: Position) => string | null; moveStation: (id: string, position: Position) => void; deleteStation: (id: string) => void;
  connect: (fromId: string, toId: string) => string | null; setCorridorAvailable: (id: string, available: boolean) => void; deleteCorridor: (id: string) => void;
  save: (acceptWarnings?: boolean) => boolean; copy: (name: string) => boolean; select: (id: string) => void; resolveSwitch: (action: 'save' | 'discard' | 'cancel', acceptWarnings?: boolean) => void;
}
export const useStore = create<State>((set, get) => {
  function persist(scenarios: PlanningScenario[], selectedId: string) {
    try { writeSavedData({ schemaVersion: scenarios.some(x=>x.coordinateReference)?3:2, scenarios, selectedId }); set({ error: null }); return true; }
    catch { set({ error: '本地保存失败，请检查浏览器存储权限或可用空间。修改仍保留在草稿中。' }); return false; }
  }
  function activate(id: string) { const s = get(); if (!s.scenarios.some(x => x.id === id)) return; if (persist(s.scenarios, id)) set({ selectedId: id, draft: structuredClone(s.scenarios.find(x => x.id === id)!), dirty: false, pendingId: null, warningRequested: false }); }
  function mutate(operation: (draft: PlanningScenario) => PlanningScenario) {
    const s = get(); if (!s.draft) return false;
    try { const draft = operation(structuredClone(s.draft)); set({ draft, dirty: JSON.stringify(draft) !== JSON.stringify(s.scenarios.find(x => x.id === s.selectedId)), error: null, warningRequested: false }); return true; }
    catch (e) { set({ error: (e as Error).message }); return false; }
  }
  return {
    createGis:(name,reference)=>{try{const s=get(),copy=createGisScenario(name,reference),scenarios=[...s.scenarios,copy];if(!persist(scenarios,s.dirty?s.selectedId:copy.id))return false;if(s.dirty)set({scenarios,pendingId:copy.id});else set({scenarios,selectedId:copy.id,draft:structuredClone(copy),dirty:false});return true;}catch(e){set({error:(e as Error).message});return false;}},
    configureFleet:stationId=>{mutate(draft=>{if(!draft.stations.some(x=>x.id===stationId))throw Error('请先选择有效初始设施');if(draft.drones.length)throw Error('已有机队不会被覆盖');draft.drones=Array.from({length:3},()=>({id:'drone-'+crypto.randomUUID(),initialStationId:stationId,maxPayloadKg:3,speedMps:12}));return draft;});},
    status: 'loading', error: null, scenarios: [], selectedId: '', draft: null, dirty: false, pendingId: null, warningRequested: false,
    hydrate: () => { if (get().status !== 'loading') return; try { const raw = localStorage.getItem(STORAGE_KEY); const data = raw === null ? { scenarios: [createSeed()], selectedId: 'scenario-a' } : parseSavedData(raw); set({ scenarios: data.scenarios, selectedId: data.selectedId, status: 'ready', error: null, draft: structuredClone(data.scenarios.find(s => s.id === data.selectedId)!) }); } catch { set({ status: 'error', error: '本地数据无法读取或已损坏。原始数据未被覆盖，可重试读取或主动恢复示例。' }); } },
    recover: () => { const seed = createSeed(); if (persist([seed], seed.id)) set({ status: 'ready', scenarios: [seed], selectedId: seed.id, draft: structuredClone(seed), dirty: false, pendingId: null, warningRequested: false }); },
    editStation: (id, field, value) => get().updateStation(id, field === 'name' ? { name: String(value) } : { capacity: Number(value) }),
    updateStation: (id, patch) => { mutate(draft => { const station = draft.stations.find(s => s.id === id); if (!station) throw new Error('设施不存在'); Object.assign(station, patch); return draft; }); },
    addStation: (type, position) => { let id: string | null = null; mutate(draft => { const station = createStation(type, position,draft.coordinateReference); draft.stations.push(station); id = station.id; return draft; }); return id; },
    moveStation: (id, position) => { mutate(draft => moveStation(draft, id, position)); },
    deleteStation: id => { mutate(draft => removeStation(draft, id)); },
    connect: (fromId, toId) => { let id: string | null = null; mutate(draft => { const next = addCorridor(draft, fromId, toId); id = next.corridors.at(-1)!.id; return next; }); return id; },
    setCorridorAvailable: (id, available) => { mutate(draft => { const corridor = draft.corridors.find(c => c.id === id); if (!corridor) throw new Error('航路不存在'); corridor.available = available; return draft; }); },
    deleteCorridor: id => { mutate(draft => { draft.corridors = draft.corridors.filter(c => c.id !== id); return draft; }); },
    save: acceptWarnings => { const s = get(); if (!s.draft) return false; try { const error = validateScenario(s.draft); if (error) throw new Error(error); if (!acceptWarnings && checkNetwork(s.draft).issues.some(x => x.kind === 'warning')) { set({ warningRequested: true, error: null }); return false; } const revision = saveRevision(s.draft, s.scenarios.find(x => x.id === s.selectedId)!); const scenarios = s.scenarios.map(x => x.id === revision.id ? revision : x); if (!persist(scenarios, revision.id)) return false; set({ scenarios, draft: structuredClone(revision), dirty: false, warningRequested: false }); return true; } catch (e) { set({ error: (e as Error).message, warningRequested: false }); return false; } },
    copy: name => { const s = get(); try { const copy = copyScenario(s.scenarios.find(x => x.id === s.selectedId)!, name, `scenario-${crypto.randomUUID()}`); const scenarios = [...s.scenarios, copy]; if (!persist(scenarios, s.dirty ? s.selectedId : copy.id)) return false; if (s.dirty) set({ scenarios, pendingId: copy.id }); else set({ scenarios, selectedId: copy.id, draft: structuredClone(copy), dirty: false }); return true; } catch (e) { set({ error: (e as Error).message }); return false; } },
    select: id => { if (id === get().selectedId || !get().scenarios.some(x => x.id === id)) return; if (get().dirty) set({ pendingId: id }); else activate(id); },
    resolveSwitch: (action, acceptWarnings) => { const id = get().pendingId; if (action === 'cancel') { set({ pendingId: null, warningRequested: false }); return; } if (action === 'save' && !get().save(acceptWarnings)) return; if (id) activate(id); },
  };
});
