import type { PlanningScenario } from './types';
import { checkNetwork } from './network';
export function configurationDifferences(a: PlanningScenario, b: PlanningScenario): string[] {
  const result: string[] = [], aIds = new Set(a.stations.map(x => x.id));
  if (a.stations.length !== b.stations.length) result.push(`设施数量：${a.stations.length} → ${b.stations.length}`);
  for (const x of a.stations) {
    const y = b.stations.find(y => y.id === x.id);
    if (!y) result.push(`B 中移除设施：${x.name}`);
    else {
      if (x.name !== y.name) result.push(`设施名称：${x.name} → ${y.name}`);
      if (x.capacity !== y.capacity) result.push(`${y.name} 容量：${x.capacity} → ${y.capacity}`);
      if (x.position.x !== y.position.x || x.position.y !== y.position.y) result.push(`${y.name} 位置：( ${x.position.x.toFixed(1)}, ${x.position.y.toFixed(1)} ) → ( ${y.position.x.toFixed(1)}, ${y.position.y.toFixed(1)} ) m`);
      if (x.serviceRadiusM !== y.serviceRadiusM) result.push(`${y.name} 服务半径：${x.serviceRadiusM} → ${y.serviceRadiusM} m`);
      if (x.type !== y.type || x.stage !== y.stage || x.dataStatus !== y.dataStatus) result.push(`${y.name} 的类型、阶段或数据状态不同`);
    }
  }
  for (const y of b.stations) if (!aIds.has(y.id)) result.push(`B 新增设施：${y.name}，位置 (${y.position.x.toFixed(1)}, ${y.position.y.toFixed(1)}) m`);
  const aNet = checkNetwork(a), bNet = checkNetwork(b);
  if (a.corridors.length !== b.corridors.length) result.push(`航路总数：${a.corridors.length} → ${b.corridors.length}`);
  if (aNet.availableCount !== bNet.availableCount) result.push(`可用航路：${aNet.availableCount} → ${bNet.availableCount}`);
  if (aNet.closedCount !== bNet.closedCount) result.push(`关闭航路：${aNet.closedCount} → ${bNet.closedCount}`);
  if (aNet.status !== bNet.status) result.push(`网络状态：${aNet.status} → ${bNet.status}`);
  if (JSON.stringify(a.corridors) !== JSON.stringify(b.corridors)) result.push('航路连接或可用状态不同');
  if (JSON.stringify(a.drones) !== JSON.stringify(b.drones)) result.push('机队配置不同');
  return result;
}
