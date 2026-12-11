// The dock, floating at the bottom of the pane over the plan: the agent's state as a tab on the composer (or a
// reply's peek in its place), and the composer, where everything is typed and the comments queued for the next send are listed. A
// closed plan has none of it: one line says so and how to reopen it, with the tab on it while the agent builds it.
import { CopyCommand } from '../../../ui/CopyCommand.tsx';
import { cn } from '../../../ui/cn.ts';
import { closed } from '../../actions.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { usePlanner } from '../../store.ts';
import { AgentTab } from './AgentTab.tsx';
import { Composer } from './Composer.tsx';
import { ReplyPeek } from './ReplyPeek.tsx';

/** The dock's column: centred, never wider than the pane leaves */
const COLUMN = 'pointer-events-auto flex w-[min(560px,100%)] flex-col gap-2';

function Closed({ agent }: { agent: string }) {
  const view = usePlanner((state) => state.view);
  if (!view) return null;
  const built = view.state.status === 'built';
  return (
    <div
      data-part='dock-closed'
      data-agent={agent}
      className='orbit flex flex-wrap items-center gap-2 rounded-lg border border-line bg-raised px-3 py-2 text-xs text-muted shadow-2'
    >
      <span className={cn('dot', built ? '[--dot:var(--add)]' : '[--dot:var(--faint)]')} />
      <span className='flex-1'>
        {built ? 'Built' : 'Ended'} at rev {view.state.revision}. Reopen with
      </span>
      <CopyCommand command={`floorplan open ${view.name}`} />
    </div>
  );
}

export function Dock() {
  const hasPlan = usePlanner((state) => state.view !== null);
  const isClosed = usePlanner((state) => closed(state.view));
  const peeking = usePlanner((state) => state.unseenReplies > 0);
  const { agent } = useAgent();
  if (!hasPlan) return null;
  return (
    <div
      data-part='dock'
      data-agent={agent}
      className='pointer-events-none absolute inset-x-0 bottom-4 z-(--z-sticky) flex justify-center px-4'
    >
      <div className={COLUMN}>
        {isClosed ? (
          <>
            {agent === 'working' && <AgentTab closed />}
            <Closed agent={agent} />
          </>
        ) : (
          <>
            {/* a reply takes the tab's place: it grows out of it, and folds back into it */}
            {peeking ? <ReplyPeek /> : <AgentTab />}
            <Composer />
          </>
        )}
      </div>
    </div>
  );
}
