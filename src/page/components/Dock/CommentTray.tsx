// The comments queued for the next send, numbered as their pins in the plan are: a list inside the
// composer's card, folded until its comments chip unfolds it. A row opens its comment in the composer to
// edit, × removes it. The one being edited has none: the composer has Delete for that, and its mode chip's
// × (back to the message) sits just below, where a second × would read as the same thing.
import { Paperclip, X } from 'lucide-react';
import { IconButton } from '../../../ui/IconButton.tsx';
import { cn } from '../../../ui/cn.ts';
import { removeComment, startEdit } from '../../actions.ts';
import { usePlanner } from '../../store.ts';

/** A comment's number, as its pin shows it */
const PinNumber = ({ n, className }: { n: number; className?: string }) => (
  <span
    className={cn(
      'grid size-4 flex-none place-items-center rounded-full rounded-bl-none bg-accent text-2xs font-bold text-accent-fg',
      className,
    )}
  >
    {n}
  </span>
);

/** The queued comments, at the top of the composer's card while its comments chip has them unfolded */
export function CommentList() {
  const queue = usePlanner((state) => state.view?.state.queue);
  const open = usePlanner((state) => state.trayOpen);
  const editing = usePlanner((state) => state.editing?.id);
  if (!open || !queue?.length) return null;
  return (
    <div
      data-part='tray'
      aria-label='Comments that go with your next send'
      className='relative flex max-h-[160px] flex-none flex-col overflow-y-auto border-b border-line py-1'
    >
      {queue.map((comment, at) => (
        <div
          key={comment.id}
          data-part='queued-comment'
          data-comment-id={comment.id}
          data-editing={editing === comment.id || undefined}
          className='flex items-center gap-2 py-1 pr-3 pl-4 text-sm data-editing:bg-selected-bg'
        >
          <PinNumber n={at + 1} />
          <span className='max-w-[30%] flex-none truncate text-muted'>{comment.target.label}</span>
          <button
            type='button'
            data-part='edit-comment'
            className='min-w-0 flex-1 truncate text-left hover:underline'
            onClick={() => startEdit(comment.id)}
          >
            {comment.text}
          </button>
          {comment.attachments?.length ? (
            <span
              data-part='comment-attachments'
              aria-label={`${comment.attachments.length} attached`}
              className='inline-flex flex-none items-center gap-1 text-xs text-muted'
            >
              <Paperclip size={12} />
              {comment.attachments.length}
            </span>
          ) : null}
          {editing === comment.id ? (
            <span aria-hidden className='size-control-xs flex-none' />
          ) : (
            <IconButton
              size='sm'
              label='Remove comment'
              data-part='remove-comment'
              onClick={() => void removeComment(comment.id)}
            >
              <X size={12} />
            </IconButton>
          )}
        </div>
      ))}
      {/* a removed comment's ghost drops away here, over where it stood (removeComment) */}
      <div data-part='comment-ghosts' aria-hidden className='pointer-events-none absolute inset-0' />
    </div>
  );
}
