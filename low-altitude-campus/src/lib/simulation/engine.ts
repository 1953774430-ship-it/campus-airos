import * as legacy from './engine-v1';
import * as current from './engine-v2';
import type { EngineState, RunInput, SimulationRun } from './types';
import { LEGACY_ENGINE_VERSION } from './types';
const implementation = (version: string) => version === LEGACY_ENGINE_VERSION ? legacy : current;
export const createEngine = (input: RunInput, id?: string) => implementation(input.engineVersion).createEngine(input, id);
export const advanceEngine = (state: EngineState, targetMs: number) => implementation(state.run.input.engineVersion).advanceEngine(state, targetMs);
export const abortEngine = (state: EngineState) => implementation(state.run.input.engineVersion).abortEngine(state);
export const runToEnd = (input: RunInput): SimulationRun => implementation(input.engineVersion).runToEnd(input);
