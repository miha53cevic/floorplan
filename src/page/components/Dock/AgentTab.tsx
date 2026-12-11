// The agent's state, as a tab on the top edge of the dock's card where the reader acts: listening, working (and for
// how long), or nobody there. A new state morphs in: the tab glides to its new width, the words roll, the mark changes
// shape; the card's border has a light running round it while the agent works (Composer). A send flies into the tab
// (flyInto), and a reply grows out of it (ReplyPeek takes its place) and folds back into it. On a closed plan the
// tab shows only while the agent works (building it).
import { useCallback, useLayoutEffect, useRef } from 'react';
import { cn } from '../../../ui/cn.ts';
import { morphWidth, riseIn, rollLabel } from '../../../ui/motion.ts';
import { useAgent } from '../../hooks/useAgent.ts';
import { usePlanner } from '../../store.ts';

/** What the mark and the words say: the agent's state, and "sent" for a send nobody is there to take */
export function useAgentKind() {
  const outbox = usePlanner((state) => state.view?.state.outbox.length ?? 0);
  const { agent, working } = useAgent();
  const kind = agent === 'none' && outbox > 0 ? 'sent' : agent;
  const dot =
    kind === 'working'
      ? 'var(--accent)'
      : kind === 'listening'
        ? 'var(--add)'
        : kind === 'sent'
          ? 'var(--risk)'
          : 'var(--faint)';
  return { agent, kind, dot, working };
}

/** One element that changes shape with the agent's state (base.css .agent-mark) */
export const AgentMark = ({ kind, dot, className }: { kind: string; dot: string; className?: string }) => (
  <span className={cn('agent-mark', className)} data-agent={kind} style={{ ['--dot' as string]: dot }}>
    <span />
  </span>
);

/**
 * Where the tab last stood, on screen: what a reply grows out of and folds back into. And whether the tab
 * that mounts next is a reply folding back (it's in place already, so it doesn't rise in).
 */
export const tabPlace: { box: { left: number; width: number; height: number } | null; folded: boolean } = {
  box: null,
  folded: false,
};

export function AgentTab({ closed = false }: { closed?: boolean }) {
  const status = usePlanner((state) => state.view?.state.status);
  const { agent, kind, dot, working } = useAgentKind();
  const tab = useRef<HTMLSpanElement | null>(null);
  const label = useRef<HTMLSpanElement>(null);
  /** What the tab said last, and how wide it was: what the next state morphs from */
  const last = useRef<{ kind: string; width: number; text: string } | null>(null);
  // stable, so it runs when the tab mounts and not on every render (a new callback is called again)
  const mount = useCallback((element: HTMLSpanElement | null) => {
    tab.current = element;
    if (!element) return;
    if (tabPlace.folded) tabPlace.folded = false;
    else riseIn(element);
  }, []);
  useLayoutEffect(() => {
    const element = tab.current;
    const text = label.current;
    if (!element || !text) return;
    const was = last.current;
    if (was && was.kind !== kind) {
      morphWidth(element, was.width);
      rollLabel(text, was.text);
    }
    last.current = { kind, width: element.offsetWidth, text: text.textContent ?? '' };
    const box = element.getBoundingClientRect();
    if (!closed) tabPlace.box = { left: box.left, width: box.width, height: box.height };
  });
  if (!status) return null;
  const words =
    kind === 'working'
      ? status === 'built'
        ? 'Agent building'
        : 'Agent working'
      : kind === 'listening'
        ? 'Agent listening'
        : kind === 'sent'
          ? 'Sent · no agent is listening'
          : 'No agent listening';
  return (
    <span
      ref={mount}
      data-part='status'
      data-agent={agent}
      className={cn(
        'agent-tab ml-4 inline-flex h-control-xs flex-none items-center gap-2 self-start overflow-hidden pr-3 pl-2 text-xs whitespace-nowrap',
        closed ? 'bg-raised' : 'bg-surface',
        agent === 'working' ? 'text-text' : 'text-muted',
      )}
    >
      <AgentMark kind={kind} dot={dot} />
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
