// The chat: each send with what it carried, the agent's replies, what the agent is doing now (as
// lens's Ask thread shows an answer on its way), then the comments not sent yet.
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { CopyCommand } from '../../../ui/CopyCommand.tsx';
import { Skeleton } from '../../../ui/Skeleton.tsx';
import { Spinner } from '../../../ui/Spinner.tsx';
import { cn } from '../../../ui/cn.ts';
import { riseIn } from '../../../ui/motion.ts';
import { agentState, formatSeconds, workingFor } from '../../../shared/agent.ts';
import type { ConversationEntry } from '../../../shared/types.ts';
import { reveal } from '../../actions.ts';
import { useNow } from '../../hooks/useNow.ts';
import { usePlanner } from '../../store.ts';
import { Drafts } from './Drafts.tsx';

const Label = ({ children }: { children: ReactNode }) => <div className='text-xs text-faint'>{children}</div>;
const Part = ({ children }: { children: ReactNode }) => (
  <span className='text-xs font-semibold text-muted'>{children}</span>
);

function Sent({ entry }: { entry: Extract<ConversationEntry, { from: 'user' }> }) {
  const what = entry.kind === 'build' ? ' · Build it' : entry.kind === 'end' ? ' · ended the plan' : '';
  const detailed = entry.decided !== undefined;
  return (
    <div
      ref={riseIn}
      data-part='user-send'
      className={cn(
        'ml-4 flex flex-col gap-2 rounded-md border border-line px-3 py-2 text-sm',
        entry.kind === 'build' && 'border-accent',
        entry.kind === 'end' && 'border-danger',
      )}
    >
      <Label>
        you{entry.revision ? ` · rev ${entry.revision}` : ''}
        {what}
      </Label>
      {!detailed && <span>{entry.summary || 'Sent'}</span>}
      {entry.decided && entry.decided.length > 0 && (
        <div data-part='sent-decided' className='flex flex-col gap-0.5'>
          <Part>Decided</Part>
          {entry.decided.map((decided) => (
            <span key={decided.id} className='flex items-start gap-1'>
              <Check size={12} className='mt-1 flex-none text-add' />
              <span>
                {decided.title}: <b>{decided.answer}</b>
              </span>
            </span>
          ))}
        </div>
      )}
      {entry.comments?.map((comment) => (
        <div key={comment.id} data-part='sent-comment' className='flex flex-col gap-0.5'>
          <button
            type='button'
            className='truncate text-left text-xs font-semibold text-muted hover:underline'
            onClick={() => reveal(comment.target.selector)}
          >
            On “{comment.target.label}”
          </button>
          <span className='whitespace-pre-wrap'>{comment.text}</span>
        </div>
      ))}
      {entry.message && <span className='whitespace-pre-wrap'>{entry.message}</span>}
    </div>
  );
}

function Agent() {
  const view = usePlanner((state) => state.view);
  const working = Boolean(view?.state.taken) && !view?.listening;
  const now = useNow(working);
  const agent = agentState(view, now);
  const unread = (view?.state.outbox.length ?? 0) > 0;
  if (agent === 'working') {
    const building = view?.state.status === 'built';
    return (
      <div key='working' ref={riseIn} data-part='agent' data-state='working'>
        <div className='flex items-center gap-2 text-xs text-faint [&_.spin]:flex-none [&_.spin]:text-accent'>
          <Spinner size={11} />
          {`agent ${building ? 'building' : 'working'} · ${formatSeconds(workingFor(view, now))}`}
        </div>
        <div className='mt-2 grid [&_.skeleton]:my-[0.45em]'>
          <Skeleton />
          <Skeleton width='92%' />
          <Skeleton width='58%' />
        </div>
      </div>
    );
  }
  if (view?.state.status === 'ended' || view?.state.status === 'built') {
    return (
      <div data-part='agent' data-state={view.state.status} className='text-xs text-faint'>
        {view.state.status === 'built' ? 'Built: this plan is closed.' : 'Plan ended: the agent stopped listening.'}
      </div>
    );
  }
  if (agent === 'listening') {
    return (
      <div data-part='agent' data-state='listening' className='flex items-center gap-2 text-xs text-faint'>
        <span className='dot [--dot:var(--add)]' />
        agent listening: send when you're ready
      </div>
    );
  }
  // nobody will pick it up: no spinner and no wait time, only what to run
  return (
    <div data-part='agent' data-state='none' className='text-sm leading-[1.55] text-muted'>
      {unread ? 'Sent, but no agent is listening. ' : 'No agent is listening. '}
      Run <CopyCommand command={`lens-plan listen ${view?.name ?? '<plan>'}`} /> in your agent, or ask it to.
    </div>
  );
}

export function Conversation() {
  const conversation = usePlanner((state) => state.view?.state.conversation ?? []);
  return (
    <section data-part='conversation' className='flex flex-col gap-3'>
      {conversation.slice(-30).map((entry) =>
        entry.from === 'agent' ? (
          <div key={entry.at} ref={riseIn} data-part='agent-reply' className='rounded-md bg-raised px-3 py-2'>
            <Label>agent · rev {entry.revision}</Label>
            <div className='text-sm whitespace-pre-wrap'>{entry.text}</div>
          </div>
        ) : (
          <Sent key={entry.at} entry={entry} />
        ),
      )}
      <Agent />
      <Drafts />
    </section>
  );
}
