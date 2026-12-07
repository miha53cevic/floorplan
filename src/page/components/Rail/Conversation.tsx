// The chat, as a thread: your sends are bubbles on the right (the message, then the decisions and the
// comments under their own headers), the agent's replies open prose on the left, a rule where the plan
// moved to a new revision; then what the agent is doing now, and the comments not sent yet.
import { Hammer, MessageSquare, Power, SquareCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { CopyCommand } from '../../../ui/CopyCommand.tsx';
import { Skeleton } from '../../../ui/Skeleton.tsx';
import { cn } from '../../../ui/cn.ts';
import { riseIn } from '../../../ui/motion.ts';
import { isClosed } from '../../../shared/status.ts';
import { plural } from '../../../shared/text.ts';
import type { ConversationEntry } from '../../../shared/types.ts';
import { reveal, stepChange } from '../../actions.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { Markdown } from '../../markdown.tsx';
import { usePlanner } from '../../store.ts';
import { Drafts } from './Drafts.tsx';
import { Receipt } from './Receipt.tsx';

type UserEntry = Extract<ConversationEntry, { from: 'user' }>;
type AgentEntry = Extract<ConversationEntry, { from: 'agent' }>;

/** After this long, the placeholder says a wait is normal, so it doesn't look stuck. */
const SLOW_SECONDS = 20;

/** A section's header in a send: its icon and count, in the kind's own color. */
const Header = ({ icon, className, children }: { icon: ReactNode; className: string; children: ReactNode }) => (
  <div className={cn('flex items-center gap-2 text-2xs font-semibold tracking-caps uppercase', className)}>
    {icon}
    {children}
  </div>
);

function Decisions({ entry }: { entry: UserEntry }) {
  return (
    <div data-part='sent-decided' className='flex flex-col gap-2'>
      <Header icon={<SquareCheck size={13} />} className='text-add'>
        {plural(entry.decided.length, 'decision')}
      </Header>
      <Receipt decided={entry.decided} />
    </div>
  );
}

function Comments({ entry }: { entry: UserEntry }) {
  return (
    <div className='flex flex-col gap-2'>
      <Header icon={<MessageSquare size={13} />} className='text-accent'>
        {plural(entry.comments.length, 'comment')}
      </Header>
      {entry.comments.map((comment) => (
        <div key={comment.id} data-part='sent-comment' className='flex flex-col'>
          <button
            type='button'
            className='truncate text-left text-xs text-muted hover:underline'
            onClick={() => reveal(comment.target.selector)}
          >
            On “{comment.target.label}”
          </button>
          <span className='whitespace-pre-wrap'>{comment.text}</span>
        </div>
      ))}
    </div>
  );
}

/** What a Build it or an end says, on its own card above what it carried. */
function Action({ entry }: { entry: UserEntry }) {
  const build = entry.kind === 'build';
  return (
    <div
      className={cn(
        'flex items-center gap-2 self-end rounded-lg border bg-surface-2 px-3 py-2',
        build ? 'border-accent' : 'border-danger',
      )}
    >
      {build ? <Hammer size={13} className='text-accent' /> : <Power size={13} className='text-danger' />}
      <b>{build ? 'Build it' : 'Ended the plan'}</b>
      <span className='text-xs text-faint'>· rev {entry.revision}</span>
    </div>
  );
}

function Sent({ entry }: { entry: UserEntry }) {
  const parts = [
    entry.message && (
      <div key='message' data-part='sent-message' className='whitespace-pre-wrap'>
        {entry.message}
      </div>
    ),
    entry.decided.length > 0 && <Decisions key='decided' entry={entry} />,
    entry.comments.length > 0 && <Comments key='comments' entry={entry} />,
  ].filter(Boolean);
  return (
    <div ref={riseIn} data-part='user-send' data-kind={entry.kind} className='ml-7 flex flex-col gap-2'>
      {entry.kind !== 'feedback' && <Action entry={entry} />}
      {parts.length > 0 && (
        <div className='flex flex-col gap-3 rounded-lg bg-surface-2 px-3 py-2'>
          {parts.flatMap((part, index) =>
            index ? [<div key={`rule${index}`} className='h-px bg-line' />, part] : [part],
          )}
        </div>
      )}
    </div>
  );
}

/** The agent's name row: who, on which revision, and on the reply that made the revision on screen, its changes. */
function AgentReply({ entry, latest }: { entry: AgentEntry; latest: boolean }) {
  const changes = usePlanner((state) => state.changes);
  const revision = usePlanner((state) => state.view?.state.revision);
  const seeChanges = latest && entry.revision === revision && changes && changes.count > 0;
  return (
    <div ref={riseIn} data-part='agent-reply' className='flex flex-col gap-1'>
      <div className='flex items-center gap-2 text-xs text-muted'>
        <span className='dot [--dot:var(--accent)]' />
        agent
        <span className='text-faint'>· rev {entry.revision}</span>
        <span className='flex-1' />
        {seeChanges && (
          <button
            type='button'
            data-part='see-changes'
            className='text-accent hover:underline'
            onClick={() => stepChange(0)}
          >
            see {plural(changes.count, 'change')}
          </button>
        )}
      </div>
      <div className='text-base'>
        <Markdown text={entry.text} />
      </div>
    </div>
  );
}

const Divider = ({ revision }: { revision: number }) => (
  <div data-part='revision-divider' className='flex items-center gap-2 text-2xs text-faint'>
    <span className='h-px flex-1 bg-line' />
    rev {revision}
    <span className='h-px flex-1 bg-line' />
  </div>
);

/** The reply on its way, in the shape it will take: the name row, then lines of text (a short list while building). */
function Writing({ building, working, seconds }: { building: boolean; working: string; seconds: number }) {
  return (
    <div key='working' ref={riseIn} data-part='agent' data-state='working' className='flex flex-col gap-2'>
      <div className='flex items-center gap-2 text-xs text-muted'>
        <span className='dot pulse [--dot:var(--accent)]' />
        agent
        <span className='text-faint'>{`· ${building ? 'building' : 'writing'} · ${working}`}</span>
      </div>
      <div className='flex flex-col gap-3 py-1'>
        {building ? (
          <>
            <Skeleton width='64%' />
            {['78%', '62%', '70%'].map((width) => (
              <div key={width} className='flex items-center gap-2 pl-2'>
                <span className='dot [--dot:var(--skeleton)]' />
                <Skeleton width={width} />
              </div>
            ))}
          </>
        ) : (
          <>
            <Skeleton width='94%' />
            <Skeleton width='86%' />
            <Skeleton width='52%' />
          </>
        )}
      </div>
      {seconds >= SLOW_SECONDS && (
        <div data-part='agent-slow' className='text-2xs text-faint'>
          {building ? 'Building can take a few minutes.' : 'Still on it: a bigger edit takes a minute.'}
        </div>
      )}
    </div>
  );
}

function Agent() {
  const view = usePlanner((state) => state.view);
  const { agent, working, seconds } = useAgent();
  const unread = (view?.state.outbox.length ?? 0) > 0;
  if (agent === 'working')
    return <Writing building={view?.state.status === 'built'} working={working} seconds={seconds} />;
  if (view && isClosed(view.state.status)) {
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
  const shown = conversation.slice(-30);
  const lastReply = shown.findLast((entry) => entry.from === 'agent');
  let sentOn = -1;
  return (
    <section data-part='conversation' className='flex flex-col gap-4 text-md'>
      {shown.flatMap((entry) => {
        if (entry.from === 'user') {
          sentOn = entry.revision;
          return [<Sent key={entry.at} entry={entry} />];
        }
        const reply = <AgentReply key={entry.at} entry={entry} latest={entry === lastReply} />;
        // the reply came with a new revision: what follows is about that one
        return entry.revision > sentOn && sentOn >= 0
          ? [reply, <Divider key={`${entry.at}-rev`} revision={entry.revision} />]
          : [reply];
      })}
      <Agent />
      <Drafts />
    </section>
  );
}
