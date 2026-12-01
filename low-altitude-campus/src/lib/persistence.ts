import type { SavedData, Station } from './types';
import { validateScenario } from './scenarios';
import { defaultRadius } from './editing';
// 保留旧存储键以兼容已有方案；键名不等于数据结构版本。
export const STORAGE_KEY = 'campus-airos:planning:v1';
export function parseSavedData(raw: string): SavedData {
  const parsed = JSON.parse(raw);
  if (!parsed || ![1, 2, 3].includes(parsed.schemaVersion) || !Array.isArray(parsed.scenarios) || !parsed.scenarios.length) throw new Error('数据结构版本不兼容或方案列表为空');
  const data = structuredClone(parsed);
  if (data.schemaVersion === 1) {
    for (const s of data.scenarios) {
      if (!s || !Array.isArray(s.stations)) throw new Error('旧版设施列表损坏');
      s.stations = s.stations.map((station: Station) => {
        if (!station || typeof station !== 'object') throw new Error('旧版设施损坏');
        return { ...station, serviceRadiusM: station.serviceRadiusM === undefined ? defaultRadius(station.type) : station.serviceRadiusM, dataStatus: station.dataStatus === undefined ? 'demo' : station.dataStatus };
      });
    }
    data.schemaVersion = 2;
  }
  if(data.schemaVersion!==3&&data.scenarios.some((s: {coordinateReference?:unknown})=>s.coordinateReference!==undefined))throw Error('GIS 坐标基准需要规划存储版本3');
  const ids = new Set<string>();
  for (const s of data.scenarios) {
    if (!s || typeof s.id !== 'string' || !s.id || ids.has(s.id) || !Number.isSafeInteger(s.version) || s.version < 1 || typeof s.updatedAt !== 'string' || !Number.isFinite(Date.parse(s.updatedAt)) || validateScenario(s)) throw new Error('方案数据损坏');
    ids.add(s.id);
  }
  if (!ids.has(data.selectedId)) throw new Error('当前方案不存在');
  return data as SavedData;
}
export function writeSavedData(data: SavedData) { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
