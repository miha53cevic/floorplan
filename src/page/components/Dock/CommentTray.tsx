// The comments queued for the next send, numbered as their pins in the plan are. Folded to one line until
// the reader expands it; a row opens its comment in the composer to edit, × removes it.
import { ChevronDown, ChevronUp, MessageSquare, X } from 'lucide-react';
import { IconButton } from '../../../ui/IconButton.tsx';
import { cn } from '../../../ui/cn.ts';
import { plural } from '../../../shared/text.ts';
import { removeComment, setTrayOpen, startEdit } from '../../actions.ts';
import { usePlanner } from '../../store.ts';

/** A comment's number, as its pin shows it */
export const PinNumber = ({ n, className }: { n: number; className?: string }) => (
  <span
    className={cn(
      'grid size-4 flex-none place-items-center rounded-full rounded-bl-none bg-accent text-2xs font-bold text-accent-fg',
      className,
    )}
  >
    {n}
  </span>
);

export function CommentTray() {
  const queue = usePlanner((state) => state.view?.state.queue);
  const open = usePlanner((state) => state.trayOpen);
  const editing = usePlanner((state) => state.editing?.id);
  if (!queue?.length) return null;
  return (
    <div
      data-part='tray'
      data-open={open || undefined}
      className='flex flex-col rounded-lg border border-line bg-raised shadow-2'
    >
      <button
        type='button'
        data-part='tray-toggle'
        aria-expanded={open}
        className='flex items-center gap-2 px-3 py-2 text-left text-xs text-accent'
        onClick={() => setTrayOpen(!open)}
      >
        <MessageSquare size={12} />
        <span className='flex-1 font-semibold'>
          {plural(queue.length, 'comment')} {queue.length === 1 ? 'goes' : 'go'} with your next send
        </span>
        {open ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
      </button>
      {open && (
        <div className='relative flex max-h-[160px] flex-col overflow-y-auto border-t border-line py-1'>
          {queue.map((comment, at) => (
            <div
              key={comment.id}
              data-part='queued-comment'
              data-comment-id={comment.id}
              data-editing={editing === comment.id || undefined}
              className='flex items-center gap-2 px-3 py-1 text-sm data-editing:bg-selected-bg'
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
              <IconButton
                size='sm'
                label='Remove comment'
                data-part='remove-comment'
                onClick={() => void removeComment(comment.id)}
              >
                <X size={12} />
              </IconButton>
            </div>
          ))}
          {/* a removed comment's ghost drops away here, over where it stood (removeComment) */}
          <div data-part='comment-ghosts' aria-hidden className='pointer-events-none absolute inset-0' />
        </div>
      )}
    </div>
  );
}
