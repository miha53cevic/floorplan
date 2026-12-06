import { agentState, formatSeconds, workingFor, type AgentState } from '../../shared/agent.ts';
import { usePlanner } from '../store.ts';
import { useNow } from './useNow.ts';

/** What the open plan's agent is doing, and for how long it's been working ("14s"), ticking while it is. */
export function useAgent(): { agent: AgentState; working: string } {
  const view = usePlanner((state) => state.view);
  const now = useNow(Boolean(view?.state.taken) && !view?.listening);
  return { agent: agentState(view, now), working: formatSeconds(workingFor(view, now)) };
}
