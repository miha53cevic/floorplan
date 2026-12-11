// A reply the chat didn't show as it came peeks over the composer: its first lines, a way to the changes
// and to the chat, and ×. It takes the agent's tab's place: it grows out of the tab, sits on the card's edge as the
// tab does, wears the tab's mark (so it still says whether the agent listens), and folds back into the tab when it's
// dismissed or the chat is opened. It stays until then; the chat has no count.
import { X } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { Button } from '../../../ui/Button.tsx';
import { IconButton } from '../../../ui/IconButton.tsx';
import { Roll } from '../../../ui/Roll.tsx';
import { flash, foldInto, growFrom, popIn, riseIn } from '../../../ui/motion.ts';
import { dismissPeek, showDrawer, stepChange } from '../../actions.ts';
import { usePlanner } from '../../store.ts';
import { AgentMark, tabPlace, useAgentKind } from './AgentTab.tsx';

/** Markdown's marks off, for a two-line preview */
const plain = (text: string): string =>
  text
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The card folds back into the tab, then `then` runs (the chat opens, or it's dismissed) */
const leave = (then: () => void) => {
  const card = document.querySelector('[data-part="reply-peek"]');
  const box = tabPlace.box;
  if (!box) return then();
  foldInto(card, box, () => {
    tabPlace.folded = true;
    then();
  });
};

export function ReplyPeek() {
  const unseen = usePlanner((state) => state.unseenReplies);
  const last = usePlanner((state) => state.view?.state.conversation.findLast((entry) => entry.from === 'agent'));
  const changes = usePlanner((state) => state.changes?.count ?? 0);
  const { kind, dot } = useAgentKind();
  const inner = useRef<HTMLSpanElement>(null);
  // when it mounts: out of the tab's box (or rising in, with no tab to grow from), and the card flashes as it lands
  const arrive = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    if (tabPlace.box) growFrom(element, inner.current, tabPlace.box);
    else riseIn(element);
    flash(document.querySelector('[data-part="composer"]'));
  }, []);
  if (!unseen || !last || last.from !== 'agent') return null;
  return (
    <div ref={arrive} data-part='reply-peek' role='status' className='agent-tab mx-4 flex bg-surface p-3'>
      <span ref={inner} className='flex min-w-0 flex-1 items-start gap-3'>
        <AgentMark kind={kind} dot={dot} />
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
                <span className='dot [--dot:var(--risk)]' /> Show what changed · <Roll value={changes} />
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
      </span>
    </div>
  );
}
