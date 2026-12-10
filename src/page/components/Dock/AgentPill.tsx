// The agent's state, over the composer where the reader acts: listening, working (and for how long),
// or nobody there. On a closed plan the dock shows it only while the agent works (building it).
import { cn } from '../../../ui/cn.ts';
import { riseIn } from '../../../ui/motion.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { usePlanner } from '../../store.ts';

export function AgentPill() {
  const view = usePlanner((state) => state.view);
  const { agent, working } = useAgent();
  if (!view) return null;
  const [label, dot] =
    agent === 'working'
      ? [`${view.state.status === 'built' ? 'Agent building' : 'Agent working'} · ${working}`, 'var(--accent)']
      : agent === 'listening'
        ? ['Agent listening', 'var(--add)']
        : view.state.outbox.length > 0
          ? ['Sent · no agent is listening', 'var(--risk)']
          : ['No agent listening', 'var(--faint)'];
  return (
    <span
      ref={riseIn}
      data-part='status'
      data-agent={agent}
      className='inline-flex h-control-sm flex-none items-center gap-2 self-center rounded-full border border-line bg-bg px-3 text-sm text-muted shadow-1'
    >
      <span className={cn('dot', agent === 'working' && 'pulse')} style={{ ['--dot' as string]: dot }} />
      {/* a new state's label rises in; the seconds ticking don't */}
      <span key={agent} ref={riseIn}>
        {label}
      </span>
    </span>
  );
}
