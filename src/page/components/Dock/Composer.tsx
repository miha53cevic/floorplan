// All typing is here. Three modes, a chip on top saying which: the message (no chip: chips for what goes
// with it), a new comment on what was picked in the plan (Enter adds it), or a queued comment being edited
// from its pin or the tray (Enter saves). Esc or × goes back to the message, which was kept as typed.
import { ArrowUp, MessageSquare, Pencil, SquareCheck, Trash2, X } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Button } from '../../../ui/Button.tsx';
import { TextArea } from '../../../ui/TextArea.tsx';
import { cn } from '../../../ui/cn.ts';
import { tipAttrs } from '../../../ui/Tip.tsx';
import { changedAnswers } from '../../../shared/answers.ts';
import { plural } from '../../../shared/text.ts';
import {
  addComment,
  cancelEdit,
  cancelPick,
  removeComment,
  saveEdit,
  send,
  setEditText,
  setMessage,
  setPickText,
  setTrayOpen,
  showDrawer,
} from '../../actions.ts';
import { usePlanner } from '../../store.ts';

const BOX =
  'flex flex-col gap-2 rounded-lg border bg-surface py-2 pr-2 pl-3 shadow-3 [transition:border-color_var(--motion)]';

/** As lens's Ask composer: Enter does the box's job, Shift+Enter is a new line, Esc lets go. */
const keys = (enter: () => void, escape?: () => void) => (event: KeyboardEvent<HTMLTextAreaElement>) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
    enter();
  }
  if (event.key === 'Escape' && escape) escape();
};

/** What goes with the message, in the kind's color; a click shows it. */
const Chip = ({
  part,
  className,
  onClick,
  children,
}: {
  part: string;
  className: string;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type='button'
    data-part={part}
    className={cn(
      'inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 text-xs leading-[1.6] motion-colors hover:bg-hover-bg',
      className,
    )}
    onClick={onClick}
  >
    {children}
  </button>
);

/** The mode's chip: what the box is for, × back to the message. */
const ModeChip = ({ onBack, children }: { onBack: () => void; children: ReactNode }) => (
  <span className='flex min-w-0 items-center gap-2'>
    <span
      data-part='composer-mode'
      className='inline-flex min-w-0 items-center gap-1 rounded-full bg-selected-bg px-2 text-xs leading-[1.6] text-accent'
    >
      <span className='min-w-0 truncate'>{children}</span>
      <button
        type='button'
        data-part='composer-back'
        aria-label='Back to the message'
        className='flex-none text-muted hover:text-text'
        onClick={onBack}
      >
        <X size={11} />
      </button>
    </span>
    <KeptMessage />
  </span>
);

/** The message waits while a comment is written: said only when there is one. */
function KeptMessage() {
  const kept = usePlanner((state) => Boolean(state.message.trim()));
  return kept ? <span className='flex-none text-2xs text-faint'>Your message is kept</span> : null;
}

const Hint = ({ children }: { children: ReactNode }) => <span className='flex-1 text-2xs text-faint'>{children}</span>;

function EditMode() {
  const editing = usePlanner((state) => state.editing)!;
  const queue = usePlanner((state) => state.view?.state.queue ?? []);
  const at = queue.findIndex((comment) => comment.id === editing.id);
  const comment = queue[at];
  return (
    <div data-part='composer' data-mode='edit' className={cn(BOX, 'border-field-focus')}>
      <ModeChip onBack={cancelEdit}>
        <Pencil size={11} className='mr-1 inline' />
        Editing comment {at + 1} · “{comment?.target.label}”
      </ModeChip>
      <TextArea
        name='edit-text'
        rows={2}
        bare
        autoFocus
        value={editing.text}
        onChange={(event) => setEditText(event.target.value)}
        onKeyDown={keys(() => void saveEdit(), cancelEdit)}
      />
      <span className='flex items-center gap-2'>
        <Hint>Enter saves · Esc cancels</Hint>
        <Button
          size='xs'
          variant='ghost'
          data-part='delete-comment'
          onClick={() => {
            void removeComment(editing.id);
            cancelEdit();
          }}
        >
          <Trash2 size={12} /> Delete
        </Button>
        <Button size='xs' variant='primary' data-part='save-comment' onClick={() => void saveEdit()}>
          Save
        </Button>
      </span>
    </div>
  );
}

function PickMode() {
  const pick = usePlanner((state) => state.pick)!;
  const next = usePlanner((state) => (state.view?.state.queue.length ?? 0) + 1);
  return (
    <div data-part='composer' data-mode='comment' className={cn(BOX, 'border-field-focus')}>
      <ModeChip onBack={cancelPick}>
        <MessageSquare size={11} className='mr-1 inline' />
        New comment {next} · “{pick.target.label}”
      </ModeChip>
      {pick.target.quote && (
        <blockquote className='m-0 line-clamp-2 border-l-2 border-line-strong pl-2 text-xs text-muted'>
          {pick.target.quote}
        </blockquote>
      )}
      <TextArea
        name='pick-text'
        rows={2}
        bare
        autoFocus
        placeholder='What should change here?'
        value={pick.text}
        onChange={(event) => setPickText(event.target.value)}
        onKeyDown={keys(() => void addComment(), cancelPick)}
      />
      <span className='flex items-center gap-2'>
        <Hint>Enter adds · Esc cancels</Hint>
        <Button
          size='xs'
          variant='primary'
          data-part='add-comment'
          disabled={!pick.text.trim()}
          onClick={() => void addComment()}
        >
          Add comment
        </Button>
      </span>
    </div>
  );
}

function MessageMode() {
  const message = usePlanner((state) => state.message);
  const busy = usePlanner((state) => state.busy);
  const comments = usePlanner((state) => state.view?.state.queue.length ?? 0);
  // only what changed since the last send counts: the rest went already (and goes again, unchanged)
  const answers = usePlanner(
    (state) => changedAnswers(state.decisions, state.answers, state.view?.state.sentAnswers ?? {}).length,
  );
  const sentBefore = usePlanner((state) => Object.keys(state.view?.state.sentAnswers ?? {}).length > 0);
  const something = comments > 0 || answers > 0 || Boolean(message.trim());
  return (
    <div
      data-part='composer'
      data-mode='message'
      className={cn(BOX, 'border-line-strong focus-within:border-field-focus')}
    >
      <TextArea
        name='message'
        rows={2}
        bare
        placeholder='Message the agent · comments and answers go along'
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        // Enter sends, Shift+Enter is a new line. Enter never builds.
        onKeyDown={keys(() => void send('feedback'))}
      />
      {/* the toolbar: what goes along, then Send; the text above takes the full width */}
      <div className='flex items-center gap-2'>
        <div data-part='send-chips' className='flex min-w-0 flex-1 flex-wrap gap-2'>
          {answers > 0 && (
            <Chip part='chip-decisions' className='text-add' onClick={() => showDrawer('decisions')}>
              <SquareCheck size={12} />
              {plural(answers, sentBefore ? 'changed decision' : 'decision')}
            </Chip>
          )}
          {comments > 0 && (
            <Chip part='chip-comments' className='text-accent' onClick={() => setTrayOpen(true)}>
              <MessageSquare size={12} />
              {plural(comments, 'comment')}
            </Chip>
          )}
        </div>
        <button
          type='button'
          data-part='send'
          aria-label='Send'
          {...tipAttrs('Send (Enter in the box)', { shortcut: '⌘↵', side: 'end' })}
          disabled={busy || !something}
          className='inline-grid size-control-sm flex-none place-items-center rounded-full bg-accent text-accent-fg motion-colors not-disabled:hover:bg-[color-mix(in_oklab,var(--accent)_88%,var(--text))] disabled:bg-surface-2 disabled:text-faint'
          onClick={() => void send('feedback')}
        >
          <ArrowUp size={15} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}

export function Composer() {
  const editing = usePlanner((state) => state.editing !== null);
  const picking = usePlanner((state) => state.pick !== null);
  if (editing) return <EditMode />;
  if (picking) return <PickMode />;
  return <MessageMode />;
}
