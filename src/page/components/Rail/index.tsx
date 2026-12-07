// The rail: Chat (what was said, comments included) and Decisions (this revision's, answered here),
// and under both the message box and the send buttons.
import { useRef, useState, type RefObject } from 'react';
import { cn } from '../../../ui/cn.ts';
import { Segmented } from '../../../ui/Segmented.tsx';
import { answerLabel } from '../../../shared/answers.ts';
import { showRailTab } from '../../actions.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { useStickToBottom } from '../../hooks/useStickToBottom.ts';
import { usePlanner, type RailTab } from '../../store.ts';
import { Conversation } from './Conversation.tsx';
import { Decisions } from './Decisions.tsx';
import { Footer } from './Footer.tsx';

const count = (n: number) => (n > 0 ? <span className='text-2xs tabular-nums opacity-70'>{n}</span> : undefined);

/** The tabs; a rule under them once the panel is scrolled, so what scrolls away has an edge to go under. */
function Tabs({ scrolled }: { scrolled: boolean }) {
  const tab = usePlanner((state) => state.railTab);
  const unseen = usePlanner((state) => state.chatUnseen);
  const open = usePlanner(
    (state) => state.decisions.filter((decision) => !answerLabel(decision, state.answers[decision.id])).length,
  );
  const drafts = usePlanner((state) => state.view?.state.queue.length ?? 0);
  return (
    <div className={cn('flex-none border-b px-3 py-3 motion-colors', scrolled ? 'border-line' : 'border-transparent')}>
      <Segmented<RailTab>
        label='The rail'
        tabs
        fill
        value={tab}
        onChange={showRailTab}
        options={[
          {
            value: 'chat',
            id: 'rail-tab-chat',
            label: 'Chat',
            badge: unseen ? <span data-part='chat-unseen' className='dot [--dot:var(--accent)]' /> : count(drafts),
          },
          { value: 'decisions', id: 'rail-tab-decisions', label: 'Decisions', badge: count(open) },
        ]}
      />
    </div>
  );
}

/** The chat follows the conversation: to its end when shown, on a send or a pick; with what's new while at the end. */
function useChatScroll(panel: RefObject<HTMLDivElement | null>) {
  const tab = usePlanner((state) => state.railTab);
  const name = usePlanner((state) => state.view?.name);
  const sends = usePlanner((state) => state.view?.state.conversation.filter((entry) => entry.from === 'user').length);
  const entries = usePlanner((state) => state.view?.state.conversation.length);
  const queued = usePlanner((state) => state.view?.state.queue.length);
  const picking = usePlanner((state) => state.pick !== null);
  const editing = usePlanner((state) => state.editing?.id);
  const { agent } = useAgent();
  useStickToBottom(panel, tab === 'chat', [tab, name, sends, picking], [entries, queued, editing, agent]);
}

export function Rail({ width }: { width: number }) {
  const tab = usePlanner((state) => state.railTab);
  const panel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useChatScroll(panel);
  return (
    <aside id='rail' data-part='rail' data-tab={tab} style={{ width }} className='flex flex-none flex-col bg-bg'>
      <Tabs scrolled={scrolled} />
      <div
        ref={panel}
        role='tabpanel'
        className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-3'
        onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}
      >
        {tab === 'chat' ? <Conversation /> : <Decisions />}
      </div>
      <Footer />
    </aside>
  );
}
