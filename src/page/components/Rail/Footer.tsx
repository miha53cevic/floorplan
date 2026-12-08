// Under both tabs: one box for the message, with what goes along with it as chips above the text and
// the send arrow in its corner; under it, Build it…, which ends the plan (End plan is in the ⋯ menu).
// A closed plan has none of it: one line says so and how to reopen it.
import { ArrowUp, Hammer, MessageSquare, SquareCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '../../../ui/Button.tsx';
import { CopyCommand } from '../../../ui/CopyCommand.tsx';
import { TextArea } from '../../../ui/TextArea.tsx';
import { cn } from '../../../ui/cn.ts';
import { tipAttrs } from '../../../ui/Tip.tsx';
import { changedAnswers } from '../../../shared/answers.ts';
import { plural } from '../../../shared/text.ts';
import { askConfirm, closed, send, setMessage, showRailTab } from '../../actions.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { usePlanner, type RailTab } from '../../store.ts';

/** What goes with the message, in the kind's color; a click shows where it's from. */
const Chip = ({
  part,
  tab,
  className,
  children,
}: {
  part: string;
  tab: RailTab;
  className: string;
  children: ReactNode;
}) => (
  <button
    type='button'
    data-part={part}
    className={cn(
      'inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 text-xs leading-[1.6] motion-colors hover:bg-hover-bg',
      className,
    )}
    onClick={() => showRailTab(tab)}
  >
    {children}
  </button>
);

function Closed() {
  const view = usePlanner((state) => state.view);
  if (!view) return null;
  const built = view.state.status === 'built';
  return (
    <div
      data-part='rail-foot'
      data-closed=''
      className='flex flex-none flex-wrap items-center gap-2 border-t border-line p-3 text-xs text-muted'
    >
      <span className={cn('dot', built ? '[--dot:var(--add)]' : '[--dot:var(--faint)]')} />
      <span className='flex-1'>
        {built ? 'Built' : 'Ended'} at rev {view.state.revision}. Reopen with
      </span>
      <CopyCommand command={`floorplan open ${view.name}`} />
    </div>
  );
}

export function Footer() {
  const message = usePlanner((state) => state.message);
  const busy = usePlanner((state) => state.busy);
  const isClosed = usePlanner((state) => closed(state.view));
  const comments = usePlanner((state) => state.view?.state.queue.length ?? 0);
  // only what changed since the last send counts: the rest went already (and goes again, unchanged)
  const answers = usePlanner(
    (state) => changedAnswers(state.decisions, state.answers, state.view?.state.sentAnswers ?? {}).length,
  );
  const sentBefore = usePlanner((state) => Object.keys(state.view?.state.sentAnswers ?? {}).length > 0);
  const { agent } = useAgent();
  if (isClosed) return <Closed />;
  const something = comments > 0 || answers > 0 || Boolean(message.trim());
  return (
    <div data-part='rail-foot' className='flex flex-none flex-col gap-2 border-t border-line p-3'>
      {agent === 'working' && (
        <div data-part='agent-busy' className='flex items-center gap-2 text-xs text-muted'>
          <span className='dot [--dot:var(--accent)]' />
          The agent is on your last message. What you send now waits in line.
        </div>
      )}
      <div className='flex flex-col gap-2 rounded-lg border border-line-strong bg-surface py-2 pr-2 pl-3 [transition:border-color_var(--motion)] focus-within:border-field-focus'>
        {(answers > 0 || comments > 0) && (
          <div data-part='send-chips' className='flex flex-wrap gap-2'>
            {answers > 0 && (
              <Chip part='chip-decisions' tab='decisions' className='text-add'>
                <SquareCheck size={12} />
                {plural(answers, sentBefore ? 'changed decision' : 'decision')}
              </Chip>
            )}
            {comments > 0 && (
              <Chip part='chip-comments' tab='chat' className='text-accent'>
                <MessageSquare size={12} />
                {plural(comments, 'comment')}
              </Chip>
            )}
          </div>
        )}
        <div className='flex items-end gap-2'>
          <TextArea
            name='message'
            rows={2}
            bare
            className='min-w-0 flex-1'
            placeholder='Message the agent'
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => {
              // as lens's Ask composer: Enter sends, Shift+Enter is a new line. Enter never builds.
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send('feedback');
              }
            }}
          />
          <button
            type='button'
            data-part='send'
            aria-label='Send'
            {...tipAttrs('Send (Enter in the box)', { shortcut: '⌘↵', side: 'end' })}
            disabled={busy || !something}
            className='inline-grid size-control-sm place-items-center rounded-full bg-accent text-accent-fg motion-colors not-disabled:hover:bg-[color-mix(in_oklab,var(--accent)_88%,var(--text))] disabled:bg-surface-2 disabled:text-faint'
            onClick={() => void send('feedback')}
          >
            <ArrowUp size={15} strokeWidth={2.5} />
          </button>
        </div>
      </div>
      <div className='flex items-center gap-2'>
        <span className='flex-1 text-xs text-muted'>Done planning?</span>
        <Button size='sm' data-part='build' disabled={busy} onClick={() => askConfirm('build')}>
          <Hammer size={13} /> Build it…
        </Button>
      </div>
    </div>
  );
}
