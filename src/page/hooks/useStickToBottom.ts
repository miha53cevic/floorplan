import { useEffect, useLayoutEffect, useRef, type DependencyList, type RefObject } from 'react';

/** How near the end still counts as being at the bottom */
const NEAR = 48;

/**
 * Keeps a scroller at its end, as a chat does. A change in `jump` (the reader opened it, sent, or
 * picked something to comment on) always goes to the end; a change in `follow` (new content) does
 * only while the reader is already there, so reading something older isn't pulled away. Off (`on`
 * false), it leaves the scroller alone.
 */
export function useStickToBottom(
  ref: RefObject<HTMLElement | null>,
  on: boolean,
  jump: DependencyList,
  follow: DependencyList,
) {
  const pinned = useRef(true);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onScroll = () => {
      pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR;
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => element.removeEventListener('scroll', onScroll);
  }, [ref]);

  useLayoutEffect(() => {
    pinned.current = true;
  }, jump);

  useLayoutEffect(() => {
    const element = ref.current;
    if (on && element && pinned.current) element.scrollTop = element.scrollHeight;
  }, [on, ...jump, ...follow]);
}
