import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dronePosition,deliverySamples} from '../src/lib/simulation/viewData';
import {createSeed} from '../src/lib/seed';
import {emptyTaskSet,createTask} from '../src/lib/simulation/tasks';
import {createRunInput} from '../src/lib/simulation/snapshot';
import {runToEnd} from '../src/lib/simulation/engine';
import {DEFAULT_PARAMETERS} from '../src/lib/simulation/types';
import {calculateMetrics} from '../src/lib/simulation/metrics';
function fixture(){
 const scenario=createSeed(),set=emptyTaskSet();set.tasks=[createTask(set,'s-hub','s-d1',1,0,600,1)];
 return runToEnd(createRunInput(scenario,set,{...DEFAULT_PARAMETERS,horizonMs:1000000}));
}
test('运行地图航段插值精确使用冻结站点和模拟时钟，前后边界不越界',()=>{
 const run=fixture(),from=run.input.scenarioSnapshot.stations[0],to=run.input.scenarioSnapshot.stations[3],drone={...run.droneStates[0],stationId:from.id,leg:{fromId:from.id,toId:to.id,corridorId:'synthetic-view-test',startMs:1000,endMs:3000,lengthM:100,loaded:true}};
 const position=dronePosition({...run,clockMs:2000},drone)!;
 assert.equal(position.x,(from.position.x+to.position.x)/2);assert.equal(position.y,(from.position.y+to.position.y)/2);
 assert.deepEqual(dronePosition({...run,clockMs:0},drone),from.position);
 assert.deepEqual(dronePosition({...run,clockMs:4000},drone),to.position);
 assert.equal(dronePosition(run,{...drone,leg:{...drone.leg,toId:'missing'}}),null);
});
test('交付时间样本只计实际完成日志，与现有平均指标一致；未完成无虚构样本',()=>{
 const run=fixture(),samples=deliverySamples(run),m=calculateMetrics(run.input,run.eventLog,run.clockMs);
 assert.equal(samples.length,m.completedTasks);assert.ok(Math.abs(samples.reduce((a,b)=>a+b,0)/samples.length-m.meanDeliverySeconds!)<1e-9);
 assert.deepEqual(deliverySamples({...run,clockMs:0}),[]);
 assert.deepEqual(deliverySamples({...run,eventLog:run.eventLog.filter(e=>e.type!=='TASK_COMPLETED')}),[]);
});

