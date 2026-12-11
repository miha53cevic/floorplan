// The agent's state, as a tab on the top edge of the dock's card where the reader acts: listening, working (and for
// how long), or nobody there. A new state morphs in: the tab glides to its new width, the words roll, the mark changes
// shape; the card's border has a light running round it while the agent works (Composer). On a closed plan the
// tab shows only while the agent works (building it).
import { useLayoutEffect, useRef } from 'react';
import { cn } from '../../../ui/cn.ts';
import { morphWidth, riseIn, rollLabel } from '../../../ui/motion.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { usePlanner } from '../../store.ts';

export function AgentTab({ closed = false }: { closed?: boolean }) {
  const view = usePlanner((state) => state.view);
  const { agent, working } = useAgent();
  const tab = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  /** What the tab said last, and how wide it was: what the next state morphs from */
  const last = useRef<{ kind: string; width: number; html: string } | null>(null);
  const sent = agent === 'none' && (view?.state.outbox.length ?? 0) > 0;
  const kind = sent ? 'sent' : agent;
  useLayoutEffect(() => {
    const element = tab.current;
    const text = label.current;
    if (!element || !text) return;
    const was = last.current;
    if (was && was.kind !== kind) {
      morphWidth(element, was.width);
      rollLabel(text, was.html);
    }
    last.current = { kind, width: element.offsetWidth, html: text.innerHTML };
  });
  if (!view) return null;
  const [words, dot] =
    agent === 'working'
      ? [view.state.status === 'built' ? 'Agent building' : 'Agent working', 'var(--accent)']
      : agent === 'listening'
        ? ['Agent listening', 'var(--add)']
        : sent
          ? ['Sent · no agent is listening', 'var(--risk)']
          : ['No agent listening', 'var(--faint)'];
  return (
    <span
      ref={(element) => {
        tab.current = element;
        riseIn(element);
      }}
      data-part='status'
      data-agent={agent}
      className={cn(
        'agent-tab ml-4 inline-flex h-control-xs flex-none items-center gap-2 self-start overflow-hidden pr-3 pl-2 text-xs whitespace-nowrap',
        closed ? 'bg-raised' : 'bg-surface',
        agent === 'working' ? 'text-text' : 'text-muted',
      )}
    >
      <span className='agent-mark' data-agent={kind} style={{ ['--dot' as string]: dot }}>
        <span />
      </span>
      {/* the stage the old words roll out over */}
      <span className='relative inline-block'>
        <span ref={label} className='inline-block'>
          {words}
          {agent === 'working' && (
            <>
              {' · '}
              {/* each new second nudges up */}
              <span key={working} ref={riseIn} className='inline-block tabular-nums'>
                {working}
              </span>
            </>
          )}
        </span>
      </span>
    </span>
  );
}
