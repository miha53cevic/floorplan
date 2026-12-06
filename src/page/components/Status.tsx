import { StatusBar, type BarStatus } from '../../ui/StatusBar.tsx';
import { agentState, formatSeconds, workingFor } from '../../shared/agent.ts';
import { useNow } from '../hooks/useNow.ts';
import { usePlanner } from '../store.ts';

export function Status() {
  const error = usePlanner((state) => state.error);
  const gone = usePlanner((state) => state.gone);
  const view = usePlanner((state) => state.view);
  const now = useNow(Boolean(view?.state.taken) && !view?.listening);
  const agent = agentState(view, now);
  const queued = view?.state.queue.length ?? 0;
  const status: BarStatus = gone
    ? { kind: 'gone', label: 'The planner stopped', detail: 'Run lens-plan open to start it again.' }
    : error
      ? { kind: 'failed', label: 'Not saved', detail: error }
      : !view
        ? { kind: 'idle', label: 'No plan' }
        : agent === 'working'
          ? {
              kind: 'working',
              label: view.state.status === 'built' ? 'Agent building' : 'Agent working',
              detail: formatSeconds(workingFor(view, now)),
            }
          : view.state.status === 'ended' || view.state.status === 'built'
            ? { kind: 'idle', label: view.state.status === 'built' ? 'Built' : 'Ended' }
            : agent === 'listening'
              ? { kind: 'done', label: 'Agent listening' }
              : view.state.outbox.length > 0
                ? { kind: 'waiting', label: 'Sent', detail: 'no agent is listening' }
                : { kind: 'idle', label: 'No agent listening' };
  return (
    <div data-part='status' data-agent={agent} data-error={error ?? undefined} className='contents'>
      <StatusBar
        status={status}
        notices={
          view ? [{ id: 'queued', text: `${queued} comment${queued === 1 ? '' : 's'} queued`, tone: 'plain' }] : []
        }
      />
    </div>
  );
}
