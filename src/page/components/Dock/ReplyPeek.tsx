// A reply the chat didn't show as it came peeks over the composer: its first lines, a way to the changes
// and to the chat, and ×. It stays until the chat is opened or it's dismissed; the chat has no count.
import { X } from 'lucide-react';
import { Button } from '../../../ui/Button.tsx';
import { IconButton } from '../../../ui/IconButton.tsx';
import { arriveIn, popIn, riseIn, sinkOut } from '../../../ui/motion.ts';
import { dismissPeek, showDrawer, stepChange } from '../../actions.ts';
import { usePlanner } from '../../store.ts';

/** Markdown's marks off, for a two-line preview */
const plain = (text: string): string =>
  text
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The card leaves the way it came, then `then` runs (the chat opens, or it's dismissed) */
const leave = (then: () => void) => sinkOut(document.querySelector('[data-part="reply-peek"]'), then);

export function ReplyPeek() {
  const unseen = usePlanner((state) => state.unseenReplies);
  const last = usePlanner((state) => state.view?.state.conversation.findLast((entry) => entry.from === 'agent'));
  const changes = usePlanner((state) => state.changes?.count ?? 0);
  if (!unseen || !last || last.from !== 'agent') return null;
  return (
    <div
      ref={arriveIn}
      data-part='reply-peek'
      role='status'
      className='flex items-start gap-3 rounded-lg border border-selected-ring bg-raised p-3 shadow-3'
    >
      <span data-part='ping' className='mt-1 dot [--dot:var(--accent)]' />
      <span className='flex min-w-0 flex-1 flex-col gap-1'>
        <span className='text-2xs font-semibold tracking-caps text-accent uppercase'>
          Agent replied
          {unseen > 1 && (
            <span key={unseen} ref={popIn} className='inline-block'>
              &nbsp;· {unseen} new
            </span>
          )}
        </span>
        {/* a newer reply's text rises in over the last one's */}
        <span key={last.at} ref={riseIn} data-part='reply-peek-text' className='line-clamp-2 text-md'>
          {plain(last.text)}
        </span>
        <span className='flex gap-2 pt-1'>
          {changes > 0 && (
            <Button size='xs' data-part='peek-changes' onClick={() => stepChange(0)}>
              <span className='dot [--dot:var(--risk)]' /> Show what changed
            </Button>
          )}
          <Button size='xs' variant='ghost' data-part='peek-open' onClick={() => leave(() => showDrawer('chat'))}>
            Open chat
          </Button>
        </span>
      </span>
      <IconButton size='sm' label='Dismiss' data-part='peek-dismiss' onClick={() => leave(dismissPeek)}>
        <X size={14} />
      </IconButton>
    </div>
  );
}
