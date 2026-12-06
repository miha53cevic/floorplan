// Motion that only script can start: an element that just mounted (not one shown again after
// display: none), a panel the reader just opened, a mark they just made, a theme switch. CSS does
// the rest (transitions, @starting-style). Nothing here runs before the page has settled, with less
// motion asked for, or where the browser can't animate (the page tests' happy-dom).

/** The tokens' numbers (tokens.css: --motion-enter, --motion-exit, --motion-move, --ease-out, --ease-in). */
const MOTION = {
  enter: 180,
  exit: 110,
  move: 220,
  easeOut: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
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
