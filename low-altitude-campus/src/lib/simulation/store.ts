'use client';
import { create } from 'zustand';
import type { PlanningScenario, Task } from '../types';
import { createEngine, advanceEngine, abortEngine, runToEnd } from './engine';
import { createRunInput, deepFreeze } from './snapshot';
import { compareInputs } from './comparison';
import { emptyTaskSet, validateParameters, validateTaskSet } from './tasks';
import { initialTaskLibrary, readRunLibrary, readTaskLibrary, RUN_STORAGE_KEY, TASK_STORAGE_KEY, writeRuns, writeTaskLibrary } from './persistence';
import { namedExperiment, storageFailure } from './history';
import { DEFAULT_ETA, DEFAULT_PARAMETERS, type EngineState, type SimulationParameters, type SimulationRun, type TaskSet } from './types';
interface SimulationState {
  hydrated: boolean; taskSets: TaskSet[]; selectedTaskSetId: string; parameters: SimulationParameters; currentRun: SimulationRun | null; runs: SimulationRun[]; unsavedRunIds: string[]; speed: number; error: string | null; taskStorageError: boolean; runStorageError: boolean;
  hydrate: () => void; recover: (target: 'tasks' | 'runs') => void; clearError: () => void; selectTaskSet: (id: string) => void; createTaskSet: (name: string) => boolean; replaceTaskSet: (set: TaskSet, scenario: PlanningScenario) => boolean; addTask: (task: Task, scenario: PlanningScenario) => boolean; deleteTask: (id: string, scenario: PlanningScenario) => void;
  setParameters: (p: SimulationParameters) => void; setSpeed: (speed: number) => void; start: (scenario: PlanningScenario) => void; pause: () => void; resume: () => void; advanceBy: (ms: number) => void; step: () => void; finish: () => void; abort: () => void; reset: () => void; saveCurrent: () => boolean; viewRun: (id: string) => void; deleteRuns: (ids: string[]) => boolean; renameRun: (id: string, name: string) => boolean; runStrategyPair: (a: PlanningScenario) => { a: string; b: string } | null; runPair: (a: PlanningScenario, b: PlanningScenario) => { a: string; b: string } | null;
}
let engine: EngineState | null = null;
export const useSimulationStore = create<SimulationState>((set, get) => {
  const busy = () => ['running', 'paused'].includes(get().currentRun?.status ?? '');
  const publish = () => { if (engine) { const copy = structuredClone(engine.run); copy.input = deepFreeze(copy.input); set({ currentRun: copy }); } };
  const selectedSet = () => get().taskSets.find(x => x.id === get().selectedTaskSetId)!;
  function persistTasks(taskSets: TaskSet[], selectedTaskSetId: string) {
    if (get().taskStorageError) { set({ error: '任务存储损坏尚未恢复，原数据不会被覆盖。' }); return false; }
    try { writeTaskLibrary(taskSets, selectedTaskSetId); set({ taskSets, selectedTaskSetId, error: null }); return true; } catch { set({ error: '任务集保存失败，请检查存储权限；原任务集保留。' }); return false; }
  }
  function saveRuns(runs: SimulationRun[]) {
    const unsavedRunIds = [...new Set([...get().unsavedRunIds, ...runs.filter(r => !get().runs.some(old => old.id === r.id)).map(r => r.id)])];
    if (get().runStorageError) { set({ runs, unsavedRunIds, error: '实验存储损坏尚未恢复，原数据不会被覆盖。新结果仍在内存中。' }); return false; }
    try { writeRuns(runs); set({ runs, unsavedRunIds: [], error: null }); return true; } catch (error) { set({ runs, unsavedRunIds, error: '实验保存失败，结果仍在当前内存中，可重试保存。' + storageFailure(error) }); return false; }
  }
  return {
    hydrated: false, taskSets: [], selectedTaskSetId: '', parameters: { ...DEFAULT_PARAMETERS }, currentRun: null, runs: [], unsavedRunIds: [], speed: 10, error: null, taskStorageError: false, runStorageError: false,
    hydrate: () => { if (get().hydrated) return; const errors: string[] = []; try { const raw = localStorage.getItem(TASK_STORAGE_KEY); set(raw === null ? initialTaskLibrary() : readTaskLibrary(raw)); } catch { set({ taskStorageError: true }); errors.push('任务集读取失败或损坏，原数据保留。'); } try { const raw = localStorage.getItem(RUN_STORAGE_KEY); const library = raw === null ? { runs: [], rejectedCount: 0 } : readRunLibrary(raw); set({ runs: library.runs }); if (library.rejectedCount) { set({ runStorageError: true }); errors.push('有 ' + library.rejectedCount + ' 条实验损坏；健康记录可查看导出，原存储保留，写入暂停。'); } } catch { set({ runStorageError: true }); errors.push('实验记录读取失败或损坏，原数据保留。'); } set({ hydrated: true, error: errors.join(' ') || null }); },
    recover: target => { try { if (target === 'tasks') { const library = initialTaskLibrary(); writeTaskLibrary(library.taskSets, library.selectedTaskSetId); set({ ...library, taskStorageError: false, error: null }); } else { const runs = get().runs; writeRuns(runs); set({ runs, unsavedRunIds: [], runStorageError: false, error: null }); } } catch { set({ error: '恢复写入失败，原存储未清除。' }); } },
    clearError: () => set({ error: null }),
    selectTaskSet: id => { if (busy()) { set({ error: '运行期间任务集固定，结束或中止后再选择。' }); return; } if (get().taskSets.some(x => x.id === id)) persistTasks(get().taskSets, id); },
    createTaskSet: name => { if (busy()) return false; if (!name.trim()) { set({ error: '任务集名称不能为空' }); return false; } const taskSet = emptyTaskSet(name.trim()); return persistTasks([...get().taskSets, taskSet], taskSet.id); },
    replaceTaskSet: (taskSet, scenario) => { if (busy()) return false; const error = validateTaskSet(taskSet, scenario, get().parameters); if (error) { set({ error }); return false; } const list = get().taskSets.some(s => s.id === taskSet.id) ? get().taskSets.map(s => s.id === taskSet.id ? structuredClone(taskSet) : s) : [...get().taskSets, structuredClone(taskSet)]; return persistTasks(list, taskSet.id); },
    addTask: (task, scenario) => { if (!selectedSet()) return false; return get().replaceTaskSet({ ...structuredClone(selectedSet()), tasks: [...selectedSet().tasks, structuredClone(task)], seed: null }, scenario); },
    deleteTask: (id, scenario) => { if (selectedSet()) get().replaceTaskSet({ ...structuredClone(selectedSet()), tasks: selectedSet().tasks.filter(t => t.id !== id), seed: null }, scenario); },
    setParameters: parameters => { if (busy()) return; const error = validateParameters(parameters); if (error) { set({ error }); return; } set({ parameters: { ...parameters }, error: null }); },
    setSpeed: speed => { if ([1, 10, 60, 300].includes(speed)) set({ speed }); },
    start: scenario => { if (busy()) return; try { if (!selectedSet()) throw new Error('请先创建有效任务集'); engine = createEngine(createRunInput(scenario, selectedSet(), get().parameters)); engine.run = namedExperiment(engine.run, 'single'); engine.run.status = 'running'; advanceEngine(engine, 0); set({ error: null }); publish(); } catch (e) { set({ error: (e as Error).message }); } },
    pause: () => { if (engine?.run.status === 'running') { engine.run.status = 'paused'; publish(); } },
    resume: () => { if (engine?.run.status === 'paused') { engine.run.status = 'running'; publish(); } },
    advanceBy: ms => { if (!engine || engine.run.status !== 'running') return; const updated = advanceEngine(engine, engine.run.clockMs + ms); publish(); if (updated.status === 'ended') get().saveCurrent(); },
    step: () => { if (!engine || engine.run.status !== 'paused') return; engine.run.status = 'running'; const next = engine.pending.reduce((time, e) => Math.min(time, e.timeMs), engine.run.input.parameters.horizonMs); const updated = advanceEngine(engine, next); const ended = updated.status === 'ended'; if (!ended) engine.run.status = 'paused'; publish(); if (ended) get().saveCurrent(); },
    finish: () => { if (!engine || !busy()) return; engine.run.status = 'running'; advanceEngine(engine, engine.run.input.parameters.horizonMs); publish(); get().saveCurrent(); },
    abort: () => { if (engine && busy()) { abortEngine(engine); publish(); get().saveCurrent(); } },
    reset: () => { if (busy()) { set({ error: '请先中止当前运行，再重置工作区。' }); return; } engine = null; set({ currentRun: null, error: null }); },
    saveCurrent: () => { const current = get().currentRun; if (!current || !['ended', 'aborted'].includes(current.status)) return false; return saveRuns([...get().runs.filter(r => r.id !== current.id), current]); },
    viewRun: id => { if (busy()) { set({ error: '请先结束或中止当前运行' }); return; } const run = get().runs.find(r => r.id === id); if (run) { engine = null; set({ currentRun: run, error: null }); } },
    deleteRuns: ids => {
      const chosen = new Set(ids), state = get();
      if (state.runStorageError) { set({ error: '实验存储损坏，先备份并恢复，再删除。原记录保留。' }); return false; }
      const runs = state.runs.filter(r => !chosen.has(r.id));
      try { writeRuns(runs); } catch (error) { set({ error: '删除失败，历史记录未改变。' + storageFailure(error) }); return false; }
      const removeViewed = state.currentRun && chosen.has(state.currentRun.id) && !busy();
      if (removeViewed) engine = null;
      set({ runs, unsavedRunIds: [], ...(removeViewed ? { currentRun: null } : {}), error: null }); return true;
    },
    renameRun: (id, name) => {
      if (!name.trim()) { set({ error: '实验名称不能为空' }); return false; }
      if (get().runStorageError) { set({ error: '存储损坏时不能重命名，请先恢复。' }); return false; }
      const original = get().runs.find(r => r.id === id); if (!original) return false;
      const renamed = { ...original, name: name.trim() }, runs = get().runs.map(r => r.id === id ? renamed : r);
      try { writeRuns(runs); } catch (error) { set({ error: '重命名保存失败，原名称保留。' + storageFailure(error) }); return false; }
      set({ runs, unsavedRunIds: [], ...(get().currentRun?.id === id && !busy() ? { currentRun: renamed } : {}), error: null }); return true;
    },
    runStrategyPair: a => { if(busy()) {set({error:'当前实验尚未结束'});return null;} try { const taskSet=selectedSet(); if(!taskSet) throw new Error('请先选择任务集'); const {strategy,strategyParameters,...common}=get().parameters; void strategy; const pairId='pair-'+crypto.randomUUID(); const ar=namedExperiment(runToEnd(createRunInput(a,taskSet,{...common,strategy:'fcfs'},undefined,'strategy')),'paired',pairId),br=namedExperiment(runToEnd(createRunInput(a,taskSet,{...common,strategy:'priority-eta',strategyParameters:strategyParameters ?? {...DEFAULT_ETA}},undefined,'strategy')),'paired',pairId); if(!saveRuns([...get().runs,ar,br])) return null;return {a:ar.id,b:br.id}; } catch(e) {set({error:(e as Error).message});return null;} },
    runPair: (a, b) => { if (busy()) { set({ error: '当前实验尚未结束，不能启动对比。' }); return null; } try { const taskSet = selectedSet(); if (!taskSet) throw new Error('请先创建任务集'); const errors = compareInputs(a, b, taskSet, get().parameters); if (errors.length) throw new Error(errors.join('；')); const pairId = 'pair-' + crypto.randomUUID(); const ar = namedExperiment(runToEnd(createRunInput(a, taskSet, get().parameters)), 'paired', pairId), br = namedExperiment(runToEnd(createRunInput(b, taskSet, get().parameters)), 'paired', pairId); if (!saveRuns([...get().runs, ar, br])) { engine = null; set({ currentRun: br }); return null; } return { a: ar.id, b: br.id }; } catch (e) { set({ error: (e as Error).message }); return null; } },
  };
});

