import { StatusBar, type BarStatus } from '../../ui/StatusBar.tsx';
import { isClosed } from '../../shared/status.ts';
import { plural } from '../../shared/text.ts';
import { useAgent } from '../hooks/useAgent.ts';
import { usePlanner } from '../store.ts';

export function Status() {
  const error = usePlanner((state) => state.error);
  const gone = usePlanner((state) => state.gone);
  const view = usePlanner((state) => state.view);
  const loaded = usePlanner((state) => state.loaded);
  const { agent, working } = useAgent();
  const queued = view?.state.queue.length ?? 0;
  const status: BarStatus = gone
    ? { kind: 'gone', label: 'The planner stopped', detail: 'Run floorplan open to start it again.' }
    : error
      ? { kind: 'failed', label: 'Not saved', detail: error }
      : !loaded
        ? { kind: 'working', label: 'Opening the plan' }
        : !view
          ? { kind: 'idle', label: 'No plan' }
          : agent === 'working'
            ? {
                kind: 'working',
                label: view.state.status === 'built' ? 'Agent building' : 'Agent working',
                detail: working,
              }
            : isClosed(view.state.status)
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
        notices={view ? [{ id: 'queued', text: `${plural(queued, 'comment')} queued`, tone: 'plain' }] : []}
      />
    </div>
  );
}
