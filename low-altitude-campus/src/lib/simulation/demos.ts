import type { PlanningScenario } from '../types';
import { shortestPath } from './routing';
import { generateTasks } from './tasks';
import type { DynamicEvent } from './types';
export const DEMO_NAMES = { normal:'常规任务', peak:'高峰任务', urgent:'高优先级紧急任务', closure:'航路临时关闭' };
export function createDemo(scenario: PlanningScenario, kind: keyof typeof DEMO_NAMES) {
  const set=generateTasks(scenario,kind==='normal'?8:20,42,kind==='normal'?20:0);
  set.name=`合成演示 · ${DEMO_NAMES[kind]} · seed 42`;
  if(kind==='urgent') set.tasks.forEach((t,i)=>{t.priority=i%4===3?3:1;t.deadlineAt=new Date(Date.parse(t.submittedAt)+(t.priority===3?120000:600000)).toISOString();});
  // 异常演示集中配送到同一合成末端，保证关闭事件会影响已分配路径。
  if(kind==='closure') set.tasks.forEach(t=>{t.fromStationId=set.tasks[0].fromStationId;t.toStationId=set.tasks[0].toStationId;});
  const affected=shortestPath(scenario,set.tasks[0].fromStationId,set.tasks[0].toStationId)?.corridorIds.at(-1);
  const events: DynamicEvent[]=kind==='closure' && affected ? [{id:'demo-close',type:'corridor-close',targetId:affected,startMs:45000,endMs:180000}] : [];
  return {set,events};
}
