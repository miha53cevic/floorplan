// Under both tabs: the message and the send button, which says what it sends; then, apart and last,
// Build it…, which ends the plan. (End plan is in the ⋯ menu.)
import { Hammer } from 'lucide-react';
import { Button } from '../../../ui/Button.tsx';
import { TextArea } from '../../../ui/TextArea.tsx';
import { changedAnswers } from '../../../shared/answers.ts';
import { plural } from '../../../shared/text.ts';
import { askConfirm, closed, send, setMessage } from '../../actions.ts';
import { usePlanner } from '../../store.ts';

/** What Send would send, in words: "1 comment · 2 decisions", "your message"; null when nothing. */
function sendLabel(comments: number, answers: number, message: boolean, sentBefore: boolean): string | null {
  const parts = [
    comments ? plural(comments, 'comment') : '',
    answers ? plural(answers, sentBefore ? 'changed decision' : 'decision') : '',
  ].filter(Boolean);
  if (parts.length) return parts.join(' · ') + (message ? ' · message' : '');
  return message ? 'your message' : null;
}

export function Footer() {
  const message = usePlanner((state) => state.message);
  const busy = usePlanner((state) => state.busy);
  const isClosed = usePlanner((state) => closed(state.view));
  const status = usePlanner((state) => state.view?.state.status);
  const comments = usePlanner((state) => state.view?.state.queue.length ?? 0);
  // only what changed since the last send counts: the rest went already (and goes again, unchanged)
  const answers = usePlanner(
    (state) => changedAnswers(state.decisions, state.answers, state.view?.state.sentAnswers ?? {}).length,
  );
  const sentBefore = usePlanner((state) => Object.keys(state.view?.state.sentAnswers ?? {}).length > 0);
  const what = sendLabel(comments, answers, Boolean(message.trim()), sentBefore);
  return (
    <div data-part='rail-foot' className='flex flex-none flex-col gap-2 border-t border-line p-3'>
      <TextArea
        name='message'
        rows={2}
        className='min-h-20'
        disabled={isClosed}
        placeholder={isClosed ? `This plan is ${status}` : 'Message the agent'}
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
      <span data-part='message-hint' className='-mt-1 text-2xs text-faint'>
        Enter sends · Shift+Enter new line
      </span>
      <Button
        variant='primary'
        data-part='send'
        className='w-full'
        shortcut='⌘↵'
        tip='Send'
        disabled={busy || isClosed || !what}
        onClick={() => void send('feedback')}
      >
        {what ? `Send ${what}` : sentBefore ? 'Nothing new to send' : 'Nothing to send yet'}
      </Button>
      <div className='mt-1 flex items-center gap-2 border-t border-line pt-3'>
        <span className='flex-1 text-xs text-muted'>
          {isClosed ? `This plan is ${status}.` : 'Done planning? This ends the plan.'}
        </span>
        <Button size='sm' data-part='build' disabled={busy || isClosed} onClick={() => askConfirm('build')}>
          <Hammer size={13} /> Build it…
        </Button>
      </div>
    </div>
  );
}
