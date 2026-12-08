// Comments not sent yet, at the bottom of the chat: dashed bubbles on your side of the thread, so a
// draft looks like what it will be once sent. Each can be rewritten or dropped until it goes. The box
// for a new one opens here too, when the reader picks something in the plan.
import { Pencil, X } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { Button } from '../../../ui/Button.tsx';
import { IconButton } from '../../../ui/IconButton.tsx';
import { riseIn } from '../../../ui/motion.ts';
import { TextArea } from '../../../ui/TextArea.tsx';
import {
  addComment,
  cancelEdit,
  cancelPick,
  removeComment,
  reveal,
  saveEdit,
  setEditText,
  setPickText,
  startEdit,
} from '../../actions.ts';
import { usePlanner } from '../../store.ts';

/** As lens's Ask composer: Enter saves, Shift+Enter is a new line, Esc lets go. */
const keys = (save: () => void, cancel: () => void) => (event: KeyboardEvent<HTMLTextAreaElement>) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
    save();
  }
  if (event.key === 'Escape') cancel();
};

const Where = ({ label, selector }: { label: string; selector: string | null }) => (
  <button
    type='button'
    className='truncate text-left text-xs text-accent hover:underline'
    onClick={() => reveal(selector)}
  >
    On “{label}”
  </button>
);

function Composer() {
  const pick = usePlanner((state) => state.pick);
  if (!pick) return null;
  return (
    <div
      data-part='composer'
      className='ml-7 flex flex-col gap-2 rounded-lg border border-dashed border-accent px-3 py-2'
    >
      <div className='text-xs text-faint'>new comment</div>
      <Where label={pick.target.label} selector={pick.target.selector} />
      {pick.target.quote && (
        <blockquote className='m-0 border-l-2 border-line-strong pl-2 text-xs text-muted'>
          {pick.target.quote}
        </blockquote>
      )}
      <TextArea
        name='pick-text'
        rows={2}
        placeholder='What should change here?'
        value={pick.text}
        autoFocus
        onChange={(event) => setPickText(event.target.value)}
        onKeyDown={keys(() => void addComment(), cancelPick)}
      />
      <div className='flex items-center gap-2'>
        <Button size='sm' data-part='add-comment' disabled={!pick.text.trim()} onClick={() => void addComment()}>
          Add comment
        </Button>
        <Button size='sm' variant='ghost' onClick={cancelPick}>
          Cancel
        </Button>
        <span className='ml-auto text-2xs text-faint'>Enter adds</span>
      </div>
    </div>
  );
}

export function Drafts() {
  const queue = usePlanner((state) => state.view?.state.queue ?? []);
  const editing = usePlanner((state) => state.editing);
  return (
    <>
      {queue.map((comment) =>
        editing?.id === comment.id ? (
          <div
            key={comment.id}
            data-part='queued-comment'
            data-comment-id={comment.id}
            data-editing=''
            className='ml-7 flex flex-col gap-1 rounded-lg border border-dashed border-accent px-3 py-2'
          >
            <div className='text-xs text-faint'>comment · editing</div>
            <Where label={comment.target.label} selector={comment.target.selector} />
            <TextArea
              name='edit-text'
              rows={2}
              autoFocus
              value={editing.text}
              onChange={(event) => setEditText(event.target.value)}
              onKeyDown={keys(() => void saveEdit(), cancelEdit)}
            />
            <span className='text-2xs text-faint'>Enter saves · Esc cancels</span>
          </div>
        ) : (
          <div
            key={comment.id}
            ref={riseIn}
            data-part='queued-comment'
            data-comment-id={comment.id}
            className='relative ml-7 flex flex-col gap-1 rounded-lg border border-dashed border-line-strong px-3 py-2 pr-14'
          >
            <div className='text-xs text-faint'>comment · not sent</div>
            <Where label={comment.target.label} selector={comment.target.selector} />
            <button
              type='button'
              className='text-left text-sm whitespace-pre-wrap'
              onClick={() => startEdit(comment.id)}
            >
              {comment.text}
            </button>
            <span className='absolute top-1 right-1 flex'>
              <IconButton size='sm' label='Edit comment' data-part='edit-comment' onClick={() => startEdit(comment.id)}>
                <Pencil size={13} />
              </IconButton>
              <IconButton
                size='sm'
                label='Remove comment'
                data-part='remove-comment'
                onClick={() => void removeComment(comment.id)}
              >
                <X size={13} />
              </IconButton>
            </span>
          </div>
        ),
      )}
      <Composer />
      {/* a removed draft's ghost drops away here, over where it stood (removeComment) */}
      <div data-part='comment-ghosts' aria-hidden className='pointer-events-none absolute inset-0' />
    </>
  );
}
