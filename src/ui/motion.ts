// Motion that only script can start: an element that just mounted (not one shown again after
// display: none), a panel the reader just opened, a mark they just made, a theme switch. CSS does
// the rest (transitions, @starting-style). Nothing here runs before the page has settled, with less
// motion asked for, or where the browser can't animate.

import { cssPx } from './zoom.ts';

/** The tokens' numbers (tokens.css: --motion-enter, --motion-exit, --motion-move, --ease-out, --ease-in). */
const MOTION = {
  enter: 180,
  exit: 110,
  move: 220,
  easeOut: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
  /** past the end and back: a box finding its new size */
  spring: 'cubic-bezier(0.34, 1.36, 0.64, 1)',
} as const;

/** The class on <html> once the page has settled: CSS's entrances wait for it too. */
const READY_CLASS = 'motion';

/**
 * The page has drawn what it opened with: from the next frames on, what appears may animate.
 * What the page arrives with never does.
 */
export function motionReady(): void {
  const root = document.documentElement;
  if (root.classList.contains(READY_CLASS)) return;
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add(READY_CLASS)));
}

function motionAllowed(): boolean {
  if (!document.documentElement.classList.contains(READY_CLASS)) return false;
  return typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function animate(
  element: Element | null,
  keyframes: Keyframe[],
  duration: number,
  easing: string = MOTION.easeOut,
  delay = 0,
) {
  if (!(element instanceof HTMLElement || element instanceof SVGElement)) return null;
  if (typeof element.animate !== 'function' || !motionAllowed()) return null;
  // a delayed entrance holds its first frame while it waits, or it would show, then vanish, then rise
  return element.animate(keyframes, { duration, easing, delay, fill: delay ? 'backwards' : 'none' });
}

/** A ref callback: what just mounted rises into place (a message, a status). */
export function riseIn(element: Element | null): void {
  animate(
    element,
    [
      { opacity: 0, translate: '0 6px' },
      { opacity: 1, translate: '0 0' },
    ],
    MOTION.enter,
  );
}

/** A ref callback: what just mounted pops into place (a chip, a count that changed). */
export function popIn(element: Element | null): void {
  animate(
    element,
    [
      { opacity: 0, scale: '0.85' },
      { opacity: 1, scale: '1' },
    ],
    MOTION.enter,
  );
}

/** A box whose content just changed glides from the height it had (`from`) to the one it has now. */
export function morphHeight(element: Element | null, from: number): void {
  if (!(element instanceof HTMLElement)) return;
  const to = element.offsetHeight;
  if (Math.abs(to - from) < 2) return;
  animate(element, [{ height: from + 'px' }, { height: to + 'px' }], MOTION.move);
}

/** A box whose content just changed glides from the width it had (`from`) to the one it has now, overshooting a little. */
export function morphWidth(element: Element | null, from: number): void {
  if (!(element instanceof HTMLElement)) return;
  // one still gliding stops where it is (`from` was taken there), so the new width is the one it rests at
  widths.get(element)?.cancel();
  const to = element.offsetWidth;
  if (Math.abs(to - from) < 2) return;
  const glide = animate(element, [{ width: from + 'px' }, { width: to + 'px' }], 420, MOTION.spring);
  if (glide) widths.set(element, glide);
}
const widths = new WeakMap<Element, Animation>();

/**
 * A label that now says something else rolls: what it said (`was`, its old HTML) lifts out blurred over
 * it, and the new words rise in. Its parent is the stage: positioned, so the old words can stand over it.
 */
export function rollLabel(label: Element | null, was: string): void {
  if (!(label instanceof HTMLElement) || !was || !label.parentElement || !motionAllowed()) return;
  const ghost = document.createElement('span');
  ghost.innerHTML = was;
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  });
  label.parentElement.appendChild(ghost);
  const out = animate(
    ghost,
    [
      { opacity: 1, translate: '0 0', filter: 'blur(0)' },
      { opacity: 0, translate: '0 -70%', filter: 'blur(4px)' },
    ],
    220,
    MOTION.easeIn,
  );
  const gone = () => ghost.remove();
  if (!out) gone();
  else void out.finished.then(gone, gone);
  animate(
    label,
    [
      { opacity: 0, translate: '0 70%', filter: 'blur(4px)' },
      { opacity: 1, translate: '0 0', filter: 'blur(0)' },
    ],
    320,
    MOTION.easeOut,
    60,
  );
}

/** A ref callback for a card that arrives over others (the agent's reply): it rises, and its dot pings once. */
export function arriveIn(element: Element | null): void {
  animate(
    element,
    [
      { opacity: 0, translate: '0 12px', scale: '0.98' },
      { opacity: 1, translate: '0 0', scale: '1' },
    ],
    MOTION.move,
  );
  if (!(element instanceof HTMLElement)) return;
  animate(
    element.querySelector('[data-part~="ping"]'),
    [
      { boxShadow: '0 0 0 0 color-mix(in oklab, var(--accent) 60%, transparent)' },
      { boxShadow: '0 0 0 6px color-mix(in oklab, var(--accent) 0%, transparent)' },
    ],
    700,
    MOTION.easeOut,
    120,
  );
}

/**
 * A send leaving the box: its text lifts out (and stays hidden), the arrow flies up and comes back.
 * Returns what puts the text back once the send is through, emptied or not.
 */
export function launch(text: Element | null, arrow: Element | null): () => void {
  if (!(text instanceof HTMLElement) || typeof text.animate !== 'function' || !motionAllowed()) return () => {};
  const lift = text.animate(
    [
      { opacity: 1, translate: '0 0' },
      { opacity: 0, translate: '0 -8px' },
    ],
    { duration: 160, easing: MOTION.easeIn, fill: 'forwards' },
  );
  // cancelled when the send is through: its `finished` rejects, which is expected
  lift.finished.catch(() => {});
  animate(
    arrow,
    [
      { translate: '0 0', opacity: 1 },
      { translate: '0 -16px', opacity: 0, offset: 0.4 },
      { translate: '0 12px', opacity: 0, offset: 0.41 },
      { translate: '0 0', opacity: 1 },
    ],
    420,
  );
  return () => {
    lift.cancel();
    animate(text, [{ opacity: 0 }, { opacity: 1 }], MOTION.enter);
  };
}

/** Fades in where it stands (a plan that takes another's place); null when nothing plays. */
export function fadeIn(element: Element | null): Animation | null {
  return animate(element, [{ opacity: 0 }, { opacity: 1 }], MOTION.move);
}

/** Where keyed elements stand now, and how each looked: what `flip` moves them from. */
export interface Places {
  rects: Map<string, DOMRect>;
  html: Map<string, string>;
}

/** Where each element stands now, by its key: taken before a change moves them. */
export function places(elements: Iterable<HTMLElement>, key: (element: HTMLElement) => string | undefined): Places {
  const found: Places = { rects: new Map(), html: new Map() };
  for (const element of elements) {
    const id = key(element);
    if (id === undefined) continue;
    found.rects.set(id, element.getBoundingClientRect());
    found.html.set(id, element.outerHTML);
  }
  return found;
}

/**
 * After a change: each element slides from where it stood (`before`) to where it stands now, so a
 * list closes its gaps instead of jumping. One that left drops away from its old place, drawn in
 * `ghosts`: an element of its own the page leaves empty, positioned, over the list.
 */
export function flip(
  elements: Iterable<HTMLElement>,
  key: (element: HTMLElement) => string | undefined,
  before: Places,
  ghosts: HTMLElement | null,
): void {
  if (!motionAllowed()) return;
  const now = new Set<string>();
  for (const element of elements) {
    const id = key(element);
    const was = id === undefined ? undefined : before.rects.get(id);
    if (id === undefined || !was) continue;
    now.add(id);
    const shift = cssPx(was.top - element.getBoundingClientRect().top);
    if (Math.abs(shift) > 1) animate(element, [{ translate: `0 ${shift}px` }, { translate: '0 0' }], MOTION.move);
  }
  if (!ghosts) return;
  const origin = ghosts.getBoundingClientRect();
  for (const [id, rect] of before.rects) {
    if (now.has(id)) continue;
    const holder = document.createElement('div');
    holder.innerHTML = before.html.get(id) ?? '';
    const ghost = holder.firstElementChild;
    if (!(ghost instanceof HTMLElement)) continue;
    // a copy to look at only: nothing finds it, focuses it or reads it out as the real one
    for (const copy of [ghost, ...ghost.querySelectorAll('[id], [data-part]')]) {
      copy.removeAttribute('id');
      copy.removeAttribute('data-part');
    }
    ghost.inert = true;
    Object.assign(ghost.style, {
      position: 'absolute',
      left: cssPx(rect.left - origin.left) + 'px',
      top: cssPx(rect.top - origin.top) + 'px',
      width: cssPx(rect.width) + 'px',
      margin: '0',
      pointerEvents: 'none',
    });
    ghosts.appendChild(ghost);
    const drop = animate(
      ghost,
      [
        { opacity: 1, translate: '0 0', scale: '1' },
        { opacity: 0, translate: '0 24px', scale: '0.96' },
      ],
      MOTION.move,
      MOTION.easeIn,
    );
    const gone = () => ghost.remove();
    if (!drop) gone();
    else void drop.finished.then(gone, gone);
  }
}

/** Changes the page in `change` (synchronously), cross-fading from how it looked before. */
export function crossFade(change: () => void): void {
  if (typeof document.startViewTransition !== 'function' || !motionAllowed()) {
    change();
    return;
  }
  document.startViewTransition(change);
}

/** A panel that was just shown slides in from its edge of the page, and what is beside it makes room. */
export function slideIn(element: Element | null, edge: 'left' | 'right'): void {
  if (!(element instanceof HTMLElement)) return;
  const margin = edge === 'left' ? 'marginLeft' : 'marginRight';
  animate(element, [{ [margin]: -element.offsetWidth + 'px' }, { [margin]: '0px' }], MOTION.move);
}

// What leaves plays out first, and the change that takes it away runs after: React removes or hides
// an element in the same frame its state changes, which leaves nothing to animate. With no motion the
// change runs at once, so the page tests see the end state.

/** The exits still playing, and the change each runs at its end. */
interface Exit {
  animation: Animation;
  then: () => void;
}
const leaving = new WeakMap<Element, Exit>();

/**
 * Plays `keyframes` out on `element`, then runs `then`. Called again while it plays, `then` runs at
 * once (a second press doesn't wait).
 */
function leave(element: Element | null, keyframes: Keyframe[], then: () => void): void {
  const running = element && leaving.get(element);
  if (running) return finish(element, running);
  const animation = animate(element, keyframes, MOTION.exit, MOTION.easeIn);
  if (!element || !animation) return then();
  const exit = { animation, then };
  leaving.set(element, exit);
  if (element instanceof HTMLElement) element.style.pointerEvents = 'none';
  void animation.finished.then(
    () => finish(element, exit),
    () => {},
  );
}

function finish(element: Element, exit: Exit): void {
  if (leaving.get(element) !== exit) return;
  leaving.delete(element);
  exit.then();
  if (element instanceof HTMLElement) element.style.pointerEvents = '';
  exit.animation.cancel();
}

/** An exit still playing on `element` is called off, and it stays where it was. True when there was one. */
export function stay(element: Element | null): boolean {
  const running = element && leaving.get(element);
  if (!element || !running) return false;
  leaving.delete(element);
  running.animation.cancel();
  if (element instanceof HTMLElement) element.style.pointerEvents = '';
  return true;
}

/** `slideIn` played back: a panel slides out past its edge, and what is beside it takes the room, then `then` hides it. */
export function slideOut(element: Element | null, edge: 'left' | 'right', then: () => void): void {
  if (!(element instanceof HTMLElement) || !element.offsetWidth) return then();
  const margin = edge === 'left' ? 'marginLeft' : 'marginRight';
  leave(element, [{ [margin]: '0px' }, { [margin]: -element.offsetWidth + 'px' }], then);
}

/** A card that arrived over others (`arriveIn`) sinks back where it came from, then `then` takes it away. */
export function sinkOut(element: Element | null, then: () => void): void {
  leave(
    element,
    [
      { opacity: 1, translate: '0 0', scale: '1' },
      { opacity: 0, translate: '0 10px', scale: '0.97' },
    ],
    then,
  );
}
