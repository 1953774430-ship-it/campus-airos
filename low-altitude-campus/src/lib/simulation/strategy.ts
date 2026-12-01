import type { Task } from '../types';
import { DEFAULT_ETA, type Decision, type SimulationParameters } from './types';
export const STRATEGIES = { fcfs: 'FCFS：先到先服务', 'priority-eta': 'Priority-ETA：优先级与预计时间协同' };
export interface AssignmentCandidate { taskId: string; droneId: string; order: number; submittedMs: number; decision: Decision }
/** ETA 为当前图的确定性估计，不是未来排队的精确预测。等待项不封顶，以防优先级永久压制。 */
export function scoreTask(task: Task, submittedMs: number, deadlineMs: number | null, nowMs: number, etaMs: number, parameters: SimulationParameters): Decision {
  const p = parameters.strategyParameters ?? DEFAULT_ETA;
  const priority = (task.priority - 1) / 2, waiting = Math.max(0, nowMs - submittedMs) / p.agingMs;
  const cost = etaMs / (etaMs + p.costScaleMs);
  const urgency = deadlineMs === null ? 0 : Math.max(0, Math.min(1, 1 - (deadlineMs - nowMs - etaMs) / p.costScaleMs));
  return { strategy: parameters.strategy, score: p.priorityWeight * priority + p.waitWeight * waiting - p.costWeight * cost + p.urgencyWeight * urgency, priority, waiting, cost, urgency, etaMs };
}
export function chooseAssignment(candidates: AssignmentCandidate[], strategy: SimulationParameters['strategy']): AssignmentCandidate | undefined {
  return [...candidates].sort((a,b) => (strategy === 'priority-eta' ? b.decision.score - a.decision.score : 0) || a.submittedMs - b.submittedMs || a.order - b.order || a.droneId.localeCompare(b.droneId))[0];
}
