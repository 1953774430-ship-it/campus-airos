import type {SimulationRun,DroneRuntime} from './types';
import type {Position} from '../types';
export function dronePosition(run:SimulationRun,d:DroneRuntime):Position|null{
 const stations=run.input.scenarioSnapshot.stations,at=(id:string)=>stations.find(s=>s.id===id)?.position;
 const p=at(d.stationId);if(!d.leg)return p?{...p}:null;
 const a=at(d.leg.fromId),b=at(d.leg.toId);if(!a||!b)return null;
 const span=d.leg.endMs-d.leg.startMs,t=span<=0?1:Math.max(0,Math.min(1,(run.clockMs-d.leg.startMs)/span));
 return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}
export function deliverySamples(run:SimulationRun):number[]{
 const base=Date.parse(run.input.taskSet.baseTimeISO),samples:number[]=[];
 for(const task of run.input.taskSet.tasks){const event=run.eventLog.find(e=>e.type==='TASK_COMPLETED'&&e.taskId===task.id&&e.timeMs<=run.clockMs);if(event){const seconds=(event.timeMs-(Date.parse(task.submittedAt)-base))/1000;if(Number.isFinite(seconds)&&seconds>=0)samples.push(seconds);}}
 return samples;
}

