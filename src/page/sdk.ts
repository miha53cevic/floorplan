// Runs inside the plan's frame (sandboxed, no same origin), injected by the server. It reads the
// plan's decisions, lets the reader pick what to comment on, and marks what changed since the
// previous revision. It talks only to the planner page, by postMessage, and only when framed: a
// plan opened on its own is left alone.
import { asList } from '../shared/answers.ts';
import { changedBlocks, collapse, type Block } from '../shared/blocks.ts';
import { PAGE_KEYS } from '../shared/keys.ts';
import { applyTheme, isLightColor, type ThemeSwatch } from '../shared/theme.ts';
import type { Answers, Decision, FromSdk, Pin, Target, ToSdk } from '../shared/types.ts';

const PREFIX = '__lp';
/** On a recommended option's label (markRecommended) */
const RECOMMENDED = 'data-lp-recommended';

/**
 * A plan on planner.css wears the reader's theme, as the planner does. One that brings its own
 * styles is left as it is: its colors are its own.
 */
export function paintTheme(theme: ThemeSwatch): void {
  pinTheme = theme;
  paintPins();
  if (document.querySelector('link[rel="stylesheet"][href$="planner.css"]'))
    applyTheme(document.documentElement, theme);
}

function post(message: FromSdk): void {
  window.parent.postMessage(message, '*');
}

// ---- decisions ----

function labelText(input: HTMLInputElement): string {
  const label = input.closest('label');
  if (!label) return input.value;
  const copy = label.cloneNode(true) as HTMLElement;
  // a label's <small> is the option's description, .recommended its badge, and a picture (a visual
  // option) its look: none of them is its name
  copy.querySelectorAll('small, .recommended, figure, img, svg, picture, .app-mock').forEach((part) => part.remove());
  return collapse(copy.textContent ?? '') || input.value;
}

/** An option's description, its <small>, for the drawer to show under it. */
function hintText(input: HTMLInputElement): string {
  return collapse(input.closest('label')?.querySelector('small')?.textContent ?? '');
}

export function readDecisions(): Decision[] {
  return [...document.querySelectorAll<HTMLElement>('[data-decision]')].flatMap((box): Decision[] => {
    const id = box.dataset.decision?.trim();
    if (!id) return [];
    const legend = box.querySelector('legend');
    const title = box.dataset.title?.trim() || collapse(legend?.textContent ?? '') || id;
    const required = box.hasAttribute('data-required') ? { required: true as const } : {};
    const choices = [...box.querySelectorAll<HTMLInputElement>('input[type=radio], input[type=checkbox]')];
    if (choices.length) {
      const kind = choices.some((input) => input.type === 'checkbox') ? 'multi' : 'choice';
      const options = choices.map((input) => {
        const hint = hintText(input);
        return { value: input.value, label: labelText(input), ...(hint ? { hint } : {}) };
      });
      return [{ id, title, kind, options, ...required }];
    }
    if (box.querySelector('textarea, input')) return [{ id, title, kind: 'text', options: [], ...required }];
    return [];
  });
}

function decisionBox(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-decision="${CSS.escape(id)}"]`);
}

export function readAnswers(decisions: Decision[]): Answers {
  const answers: Answers = {};
  for (const decision of decisions) {
    const box = decisionBox(decision.id);
    if (!box) continue;
    if (decision.kind === 'text') {
      const field = box.querySelector<HTMLTextAreaElement | HTMLInputElement>('textarea, input');
      const value = field?.value.trim() ?? '';
      if (value) answers[decision.id] = value;
      continue;
    }
    const picked = [...box.querySelectorAll<HTMLInputElement>('input:checked')].map((input) => input.value);
    if (decision.kind === 'multi') answers[decision.id] = picked;
    else if (picked[0] !== undefined) answers[decision.id] = picked[0];
  }
  return answers;
}

/**
 * Puts the answers on the plan's inputs. `clear`: a decision with no answer is emptied too (the
 * reader cleared it in the drawer); without it, such a decision is left as it is.
 */
export function applyAnswers(decisions: Decision[], answers: Answers, clear = false): void {
  for (const decision of decisions) {
    const answer = answers[decision.id];
    const box = decisionBox(decision.id);
    if ((answer === undefined && !clear) || !box) continue;
    if (decision.kind === 'text') {
      const field = box.querySelector<HTMLTextAreaElement | HTMLInputElement>('textarea, input');
      if (field) field.value = typeof answer === 'string' ? answer : '';
      continue;
    }
    const values = asList(answer);
    box.querySelectorAll<HTMLInputElement>('input[type=radio], input[type=checkbox]').forEach((input) => {
      input.checked = values.includes(input.value);
    });
  }
}

/**
 * The plan's pre-checked options are its recommendations, not the reader's picks: they're
 * unchecked and their labels marked, so the plan shows what the drawer shows and a click on one is a
 * real pick. Free text keeps what the plan wrote in it.
 */
export function markRecommended(decisions: Decision[]): void {
  for (const decision of decisions) {
    if (decision.kind === 'text') continue;
    decisionBox(decision.id)
      ?.querySelectorAll<HTMLInputElement>('input[type=radio]:checked, input[type=checkbox]:checked')
      .forEach((input) => {
        input.closest('label')?.setAttribute(RECOMMENDED, '');
        input.checked = false;
      });
  }
}

// ---- where a comment points ----

export function selectorFor(element: Element): string {
  const parts: string[] = [];
  let at: Element | null = element;
  while (at && at !== document.body && at !== document.documentElement) {
    if (at.id) {
      parts.unshift(`#${CSS.escape(at.id)}`);
      break;
    }
    const tag = at.tagName.toLowerCase();
    const same = at.parentElement
      ? [...at.parentElement.children].filter((child) => child.tagName === at!.tagName)
      : [];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(at) + 1})` : tag);
    at = at.parentElement;
  }
  return parts.join(' > ') || 'body';
}

const HEADING = 'h1, h2, h3, h4, h5, h6, legend';

export function labelFor(element: Element): string {
  if (element.matches(HEADING)) return collapse(element.textContent ?? '');
  const own = collapse(element.textContent ?? '');
  const box = element.closest('section, article, fieldset, header, aside, details, li, td');
  const heading = box?.querySelector(HEADING) ?? box?.querySelector('summary');
  const named = heading ? collapse(heading.textContent ?? '') : '';
  const short = own.length > 60 ? `${own.slice(0, 60)}…` : own;
  if (named && short && named !== short) return `${named} › ${short}`;
  return named || short || element.tagName.toLowerCase();
}

function targetFor(element: Element, quote: string | null): Target {
  return { selector: selectorFor(element), label: labelFor(element), quote };
}

// ---- revision marks ----

const CONTAINER = 'section, article, header, footer, aside, fieldset, details, [data-block]';
const LEAF = 'p, li, h1, h2, h3, h4, h5, h6, pre, table, blockquote, figure, svg';

/**
 * The plan's blocks in document order, keyed so a block is found again in another revision:
 * a container by its id or first heading, a leaf by its own text under its container (so an
 * inserted paragraph doesn't shift the ones after it).
 */
export function readBlocks(root: Document): { blocks: Block[]; elements: Element[] } {
  const elements = [...root.body.querySelectorAll(`${CONTAINER}, ${LEAF}`)].filter(
    // a leaf inside another leaf (a <p> in an <li>, a cell's list) is part of that leaf
    (element) => !(element.matches(LEAF) && element.parentElement?.closest(LEAF)),
  );
  const index = new Map(elements.map((element, at) => [element, at]));
  const keys: string[] = [];
  const blocks = elements.map((element, at): Block => {
    const container = element.parentElement?.closest(CONTAINER) ?? null;
    const parent = container ? (index.get(container) ?? -1) : -1;
    const text = collapse(element.textContent ?? '');
    const under = parent >= 0 ? keys[parent] : '';
    let key: string;
    if (element.id) key = `#${element.id}`;
    else if (element.matches(CONTAINER)) {
      const heading = element.querySelector(HEADING);
      key = `${under}/${heading ? collapse(heading.textContent ?? '') : `${element.tagName}@${at}`}`;
    } else key = `${under}/${element.tagName}:${text}`;
    keys.push(key);
    return { key, text, parent };
  });
  return { blocks, elements };
}

/** The blocks marked as changed, in document order, for the top bar's stepper. */
let changedElements: Element[] = [];

/**
 * Marks what changed between two files of the plan (the previous revision's and the current one),
 * on the live page by the blocks' keys: what a plan's script mounts isn't in either file, so it is
 * never marked. A change inside a mock marks the mock's frame, once.
 */
export function markChanged(previous: string, current: string): Element[] {
  const start = performance.now();
  const parse = (html: string) => readBlocks(new DOMParser().parseFromString(html, 'text/html')).blocks;
  const file = parse(current);
  const changedKeys = new Set(changedBlocks(file, parse(previous)).map((at) => file[at]!.key));
  const now = readBlocks(document);
  const marked = new Set<Element>();
  now.blocks.forEach((block, at) => {
    if (!changedKeys.has(block.key)) return;
    changedKeys.delete(block.key);
    const element = now.elements[at]!;
    marked.add(element.closest('.app-mock') ?? element);
  });
  changedElements = [...marked];
  for (const element of changedElements) element.classList.add(`${PREFIX}-changed`);
  post({ type: 'changes', count: changedElements.length });
  post({
    type: 'timing',
    name: 'mark changes',
    ms: performance.now() - start,
    detail: `${now.blocks.length} blocks, ${changedElements.length} changed`,
  });
  return changedElements;
}

// ---- the reader's picks ----

const INTERACTIVE = 'input, textarea, select, button, label, summary, a[href], [contenteditable], [role=button]';

let commenting = false;
let readOnly = true;
let hovered: Element | null = null;

function setHovered(element: Element | null): void {
  hovered?.classList.remove(`${PREFIX}-hover`);
  hovered = element;
  hovered?.classList.add(`${PREFIX}-hover`);
}

function onMove(event: MouseEvent): void {
  if (!commenting || readOnly) return setHovered(null);
  const element = event.target instanceof Element ? event.target : null;
  setHovered(
    element && !element.closest(INTERACTIVE) && !element.closest(`.${PREFIX}-ui`) && element !== document.body
      ? element
      : null,
  );
}

function onClick(event: MouseEvent): void {
  if (!commenting || readOnly) return;
  const element = event.target instanceof Element ? event.target : null;
  if (!element || element.closest(INTERACTIVE) || element.closest(`.${PREFIX}-ui`)) return;
  if (!document.getSelection()?.isCollapsed) return;
  event.preventDefault();
  event.stopPropagation();
  post({ type: 'pick', target: targetFor(element, null) });
}

let selectionButton: HTMLButtonElement | null = null;

function hideSelectionButton(): void {
  selectionButton?.remove();
  selectionButton = null;
}

function onSelectionEnd(): void {
  if (readOnly) return;
  // after the click that ended the selection has settled
  setTimeout(() => {
    const selection = document.getSelection();
    const quote = selection?.toString().trim() ?? '';
    if (!selection || selection.isCollapsed || quote.length < 2 || selection.rangeCount === 0) {
      return hideSelectionButton();
    }
    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const element = node instanceof Element ? node : node.parentElement;
    if (!element || element.closest(`.${PREFIX}-ui`)) return;
    const box = range.getBoundingClientRect();
    hideSelectionButton();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `${PREFIX}-ui ${PREFIX}-quote`;
    button.textContent = 'Comment';
    button.style.top = `${window.scrollY + box.bottom + 6}px`;
    button.style.left = `${window.scrollX + Math.max(4, box.left)}px`;
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      post({ type: 'pick', target: targetFor(element, quote.slice(0, 500)) });
      hideSelectionButton();
      selection.removeAllRanges();
    });
    document.body.append(button);
    selectionButton = button;
  }, 0);
}

// ---- the queued comments' pins ----

/** Hover opens a pin's card after this long (passing over doesn't); leaving closes it after CLOSE_MS */
const OPEN_MS = 120;
const CLOSE_MS = 220;
/** A pin's size, and the gap to its block */
const PIN = 20;
const PIN_GAP = 6;

let pinLayer: HTMLElement | null = null;
/** The reader's theme, as the page last sent it: the pins wear it on any plan, planner.css or not */
let pinTheme: ThemeSwatch | null = null;

/** lucide's pencil and trash-2, as the planner's own buttons draw them */
const svg = (body: string) =>
  `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const PENCIL = svg(
  '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
);
const TRASH = svg(
  '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
);

/** The theme's colours on the pins' layer, as the variables their styles read */
function paintPins(): void {
  if (!pinLayer || !pinTheme) return;
  pinLayer.style.setProperty('--lp-accent', pinTheme.accent);
  pinLayer.style.setProperty('--lp-on-accent', isLightColor(pinTheme.accent) ? '#1b1e24' : '#ffffff');
  pinLayer.style.setProperty('--lp-bg', pinTheme.bg);
  pinLayer.style.setProperty('--lp-fg', pinTheme.fg);
}
let pinsShown: Pin[] = [];
let pinEditing: string | null = null;
/** The pin a click holds open, until a click elsewhere or Esc */
let pinHeld: HTMLElement | null = null;

function pinElement(selector: string): Element | null {
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

function setPinOpen(pin: HTMLElement, open: boolean): void {
  if (!open && pin === pinHeld) return;
  pin.classList.toggle(`${PREFIX}-open`, open);
  pin.querySelector('button')?.setAttribute('aria-expanded', String(open));
}

function closeHeldPin(): boolean {
  const held = pinHeld;
  if (!held) return false;
  pinHeld = null;
  setPinOpen(held, false);
  return true;
}

/**
 * A pin: its number, and a card that opens beside it (hover after OPEN_MS, focus, or a click that holds
 * it) with where it's on, its text, Edit (the page's composer takes it) and Delete. The badge never moves
 * or resizes: the card is its own layer and only fades and scales, so nothing shifts under the pointer.
 */
function makePin(pin: Pin): HTMLElement {
  const box = document.createElement('div');
  box.className = `${PREFIX}-ui ${PREFIX}-pin`;
  box.dataset.pin = pin.id;
  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = `${PREFIX}-pin-badge`;
  badge.textContent = String(pin.n);
  badge.setAttribute('aria-label', `Comment ${pin.n}: ${pin.text}`);
  badge.setAttribute('aria-expanded', 'false');
  const card = document.createElement('div');
  card.className = `${PREFIX}-pin-card`;
  card.setAttribute('role', 'dialog');
  const head = document.createElement('div');
  head.className = `${PREFIX}-pin-head`;
  const where = document.createElement('span');
  where.textContent = `On “${pin.label}”`;
  const action = (label: string, icon: string, then: () => void): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `${PREFIX}-pin-act`;
    button.title = label;
    button.setAttribute('aria-label', label);
    // a constant of ours, never the plan's or the reader's text
    button.innerHTML = icon;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      then();
    });
    return button;
  };
  head.append(
    where,
    action('Edit in the message box', PENCIL, () => {
      closeHeldPin();
      setPinOpen(box, false);
      post({ type: 'comment-edit', id: pin.id });
    }),
    action('Delete', TRASH, () => post({ type: 'comment-delete', id: pin.id })),
  );
  const text = document.createElement('div');
  text.className = `${PREFIX}-pin-text`;
  text.textContent = pin.text;
  card.append(head, text);
  box.append(badge, card);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = (open: boolean, ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => setPinOpen(box, open), ms);
  };
  box.addEventListener('mouseenter', () => later(true, OPEN_MS));
  box.addEventListener('mouseleave', () => later(false, CLOSE_MS));
  badge.addEventListener('focus', () => setPinOpen(box, true));
  box.addEventListener('focusout', (event) => {
    if (!box.contains(event.relatedTarget as Node | null)) setPinOpen(box, false);
  });
  badge.addEventListener('click', (event) => {
    event.stopPropagation();
    if (pinHeld === box) return void closeHeldPin();
    closeHeldPin();
    pinHeld = box;
    setPinOpen(box, true);
  });
  return box;
}

/** Puts each pin at its block's right edge: just outside it when there's room, else just inside. */
function placePins(): void {
  if (!pinLayer) return;
  const right = document.documentElement.clientWidth;
  const onBlock = new Map<Element, number>();
  for (const box of pinLayer.querySelectorAll<HTMLElement>(`.${PREFIX}-pin`)) {
    const pin = pinsShown.find((shown) => shown.id === box.dataset.pin);
    const element = pin ? pinElement(pin.selector) : null;
    if (!element) {
      box.hidden = true;
      continue;
    }
    const rect = element.getBoundingClientRect();
    const stacked = onBlock.get(element) ?? 0;
    onBlock.set(element, stacked + 1);
    const outside = rect.right + PIN_GAP + PIN <= right;
    const x = outside ? rect.right + PIN_GAP : Math.max(0, rect.right - PIN - PIN_GAP);
    box.hidden = false;
    box.style.left = `${x + window.scrollX}px`;
    box.style.top = `${rect.top + window.scrollY + stacked * (PIN + 4)}px`;
    // the card opens toward the side with room
    box.classList.toggle(`${PREFIX}-right`, x < 280);
  }
}

/** The page's queued comments, drawn as pins; the one being edited in the composer is ringed. */
export function drawPins(pins: Pin[], editing: string | null): void {
  pinsShown = pins;
  pinEditing = editing;
  const open = new Set(
    [...(pinLayer?.querySelectorAll<HTMLElement>(`.${PREFIX}-pin.${PREFIX}-open`) ?? [])].map((box) => box.dataset.pin),
  );
  const held = pinHeld?.dataset.pin;
  pinHeld = null;
  pinLayer?.remove();
  pinLayer = null;
  if (!pinsShown.length) return;
  pinLayer = document.createElement('div');
  pinLayer.className = `${PREFIX}-ui ${PREFIX}-pins`;
  for (const pin of pinsShown) {
    const box = makePin(pin);
    box.classList.toggle(`${PREFIX}-editing`, pin.id === pinEditing);
    // a redraw (a pin's text edited, another added) keeps what was open
    if (pin.id === held) pinHeld = box;
    if (open.has(pin.id) && pin.id !== pinEditing) box.classList.add(`${PREFIX}-open`);
    pinLayer.append(box);
  }
  paintPins();
  document.body.append(pinLayer);
  placePins();
}

// ---- the page's keys ----

/**
 * The planner's keys, pressed while the plan has focus: passed up, as the page would take them
 * (page/keys.ts). Not while the plan's own field has focus, nor a key the plan already used.
 */
function onKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || event.isComposing) return;
  // a held pin's card closes first; the page's Esc waits for the next one
  if (event.key === 'Escape' && closeHeldPin()) return event.preventDefault();
  const mod = event.metaKey || event.ctrlKey;
  if (mod) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      post({ type: 'key', key: 'Enter', mod: true });
    }
    return;
  }
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('input, textarea, select, [contenteditable]')) return;
  if (event.key !== 'Escape' && !PAGE_KEYS.includes(event.key)) return;
  event.preventDefault();
  post({ type: 'key', key: event.key, mod: false });
}

function reveal(selector: string): void {
  let element: Element | null = null;
  try {
    element = document.querySelector(selector);
  } catch {
    return;
  }
  if (element) flash(element);
}

/** Scrolls an element's top to just below the frame's top, and rings it for a moment. */
export function flash(element: Element): void {
  // not scrollIntoView's `start`: flush to the edge, it cuts off the ring (outline-offset 4px)
  const top = element.getBoundingClientRect().top + window.scrollY - FLASH_GAP;
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  element.classList.remove(`${PREFIX}-flash`);
  void (element as HTMLElement).offsetWidth;
  element.classList.add(`${PREFIX}-flash`);
}

/** Room under the plan, so its last lines scroll clear of the planner's dock (the composer over the pane's bottom) */
const DOCK_ROOM = 200;

/** The room left above a block flash() scrolls to */
export const FLASH_GAP = 16;

const STYLE = `
html { padding-bottom: ${DOCK_ROOM}px !important; }
.${PREFIX}-pins { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 2147483646; }
.${PREFIX}-pin { position: absolute; width: ${PIN}px; height: ${PIN}px; }
.${PREFIX}-pins { --lp-raised: color-mix(in oklab, var(--lp-bg, #23262e), var(--lp-fg, #d5ced9) 5%); }
.${PREFIX}-pin-badge { all: unset; box-sizing: border-box; display: grid; place-items: center; width: ${PIN}px; height: ${PIN}px;
  border-radius: 999px 999px 999px 0; background: var(--lp-accent, #8fb3ff); color: var(--lp-on-accent, #1b1e24);
  font: 700 10px/1 ui-sans-serif, system-ui, sans-serif; cursor: pointer; box-shadow: 0 1px 3px -1px #0006; }
.${PREFIX}-pin-badge:focus-visible, .${PREFIX}-pin.${PREFIX}-open .${PREFIX}-pin-badge, .${PREFIX}-pin.${PREFIX}-editing .${PREFIX}-pin-badge {
  outline: 2px solid color-mix(in oklab, var(--lp-accent, #8fb3ff) 60%, transparent); outline-offset: 1px; }
.${PREFIX}-pin-card { position: absolute; top: 0; right: calc(100% + 8px); width: 260px; box-sizing: border-box; padding: 8px;
  display: flex; flex-direction: column; gap: 8px; border-radius: 6px;
  border: 1px solid color-mix(in oklab, var(--lp-fg, #d5ced9) 22%, transparent);
  background: var(--lp-raised); color: var(--lp-fg, #d5ced9); font: 13px/1.5 ui-sans-serif, system-ui, sans-serif;
  text-align: left; box-shadow: 0 12px 32px -12px #000a; opacity: 0; scale: 0.96; transform-origin: top right; pointer-events: none;
  transition: opacity 110ms ease-in, scale 110ms ease-in; }
.${PREFIX}-pin.${PREFIX}-right .${PREFIX}-pin-card { right: auto; left: calc(100% + 8px); transform-origin: top left; }
.${PREFIX}-pin.${PREFIX}-open .${PREFIX}-pin-card { opacity: 1; scale: 1; pointer-events: auto;
  transition: opacity 180ms cubic-bezier(0.2, 0.8, 0.2, 1), scale 180ms cubic-bezier(0.2, 0.8, 0.2, 1); }
.${PREFIX}-pin-head { display: flex; align-items: center; gap: 4px; }
.${PREFIX}-pin-head span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px;
  color: color-mix(in oklab, var(--lp-fg, #d5ced9) 65%, transparent); }
.${PREFIX}-pin-act { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 4px;
  cursor: pointer; color: color-mix(in oklab, var(--lp-fg, #d5ced9) 65%, transparent); }
.${PREFIX}-pin-act svg { display: block; }
.${PREFIX}-pin-act:hover, .${PREFIX}-pin-act:focus-visible { color: var(--lp-fg, #d5ced9);
  background: color-mix(in oklab, var(--lp-fg, #d5ced9) 10%, transparent); }
.${PREFIX}-pin-act:focus-visible { outline: 2px solid var(--lp-accent, #8fb3ff); outline-offset: -2px; }
.${PREFIX}-pin-text { white-space: pre-wrap; overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .${PREFIX}-pin-card { transition: none !important; } }
.${PREFIX}-hover { outline: 2px dashed #8fb3ff !important; outline-offset: 2px; cursor: crosshair !important; }
.${PREFIX}-changed:not(.app-mock) { box-shadow: inset 3px 0 0 #e0b45c !important; padding-left: 12px; }
.app-mock.${PREFIX}-changed { box-shadow: -4px 0 0 0 #e0b45c !important; }
.${PREFIX}-flash { animation: ${PREFIX}-flash 1.2s ease-out; }
@keyframes ${PREFIX}-flash { 0%, 40% { outline: 3px solid #8fb3ff; outline-offset: 4px; } 100% { outline: 3px solid transparent; outline-offset: 4px; } }
.${PREFIX}-quote { position: absolute; z-index: 2147483647; height: 26px; padding: 0 10px; border-radius: 5px;
  border: 0; background: #8fb3ff; color: #1b1e24; font: 600 12px ui-sans-serif, system-ui, sans-serif;
  box-shadow: 0 8px 20px -8px #000a; cursor: pointer; }
`;

/** A recommendation's outline on a plan with its own styles; planner.css draws its own in tokens. */
const OWN_STYLE = `
label[${RECOMMENDED}]:not(:has(input:checked)) { outline: 1.5px dashed #5cb87a; outline-offset: 2px; }
fieldset[data-required] legend::after { content: 'required'; margin-left: 8px; padding: 0 8px; border: 1px solid currentColor;
  border-radius: 999px; font: 600 11px ui-sans-serif, system-ui, sans-serif; color: #e06c75; vertical-align: middle; }
`;

/**
 * A visual option's radio is hidden at its card's top corner (plan-base.css): the focus a click on the
 * card gives it would scroll the page up to it. Focused here without scrolling, the click still picks.
 */
export function focusCard(event: PointerEvent): void {
  const label = event.target instanceof Element ? event.target.closest('fieldset[data-decision] label') : null;
  const input = label?.querySelector(':scope > input');
  if (!label?.querySelector(':scope > figure') || !(input instanceof HTMLInputElement)) return;
  event.preventDefault();
  input.focus({ preventScroll: true });
}

function start(): void {
  if (window.parent === window) return;
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);

  const decisions = readDecisions();
  if (!document.querySelector('link[rel="stylesheet"][href$="planner.css"]')) style.textContent += OWN_STYLE;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  // what the reader changed since the last post: only those count as answered (the rest are defaults)
  const changed = new Set<string>();
  // each radio decision's picked value, as of before the click being handled: a click on it unpicks
  const picked = new Map<string, string>();
  const notePicked = (): void => {
    picked.clear();
    for (const [id, answer] of Object.entries(readAnswers(decisions)))
      if (typeof answer === 'string') picked.set(id, answer);
  };
  const schedule = (id: string): void => {
    changed.add(id);
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      notePicked();
      post({ type: 'answers', answers: readAnswers(decisions), changed: [...changed] });
      changed.clear();
    }, 250);
  };
  const decisionOf = (event: Event): string | undefined => {
    const box = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-decision]') : null;
    return box?.dataset.decision?.trim() || undefined;
  };
  const onDecisionEvent = (event: Event): void => {
    const id = decisionOf(event);
    if (!readOnly && id) schedule(id);
  };
  // a click on the picked radio takes the pick back; any other click on a radio counts as a pick,
  // even on one the plan's own script checked (that fires no change)
  const onRadioClick = (event: MouseEvent): void => {
    const input = event.target;
    const id = decisionOf(event);
    if (readOnly || !id || !(input instanceof HTMLInputElement) || input.type !== 'radio') return;
    if (picked.get(id) === input.value) {
      input.checked = false;
      picked.delete(id);
    } else if (input.checked) picked.set(id, input.value);
    schedule(id);
  };

  window.addEventListener('message', (event: MessageEvent<ToSdk>) => {
    if (event.source !== window.parent) return;
    const message = event.data;
    if (message.type === 'init') {
      try {
        readOnly = message.readOnly;
        commenting = message.commenting;
        paintTheme(message.theme);
        markRecommended(decisions);
        applyAnswers(decisions, message.answers);
        notePicked();
        if (message.previous && message.current) markChanged(message.previous, message.current);
        if (message.scrollY) window.scrollTo(0, message.scrollY);
      } finally {
        // the page shows this frame only now, so the reader never sees it half set up (PlanFrame); after
        // the next frame, or a moment, should a browser hold back frames of a frame it isn't showing
        let said = false;
        const painted = () => {
          if (said) return;
          said = true;
          post({ type: 'painted' });
        };
        requestAnimationFrame(painted);
        setTimeout(painted, 50);
      }
    } else if (message.type === 'commenting') {
      commenting = message.on;
      if (!commenting) setHovered(null);
    } else if (message.type === 'reveal') reveal(message.selector);
    else if (message.type === 'step') {
      const element = changedElements[message.index];
      if (element) flash(element);
    } else if (message.type === 'theme') paintTheme(message.theme);
    else if (message.type === 'answers' && !readOnly) {
      applyAnswers(decisions, message.answers, true);
      notePicked();
    } else if (message.type === 'comments') drawPins(message.pins, message.editing);
  });

  document.addEventListener('change', onDecisionEvent);
  document.addEventListener('input', onDecisionEvent);
  document.addEventListener('click', onRadioClick);
  document.addEventListener('pointerdown', focusCard);
  document.addEventListener('mousemove', onMove, { passive: true });
  document.addEventListener('click', onClick, true);
  document.addEventListener('mouseup', onSelectionEnd);
  document.addEventListener('keydown', onKey);
  // a held pin's card lets go on a click anywhere else
  document.addEventListener('pointerdown', (event) => {
    if (pinHeld && !(event.target instanceof Node && pinHeld.contains(event.target))) closeHeldPin();
  });
  // the pins follow their blocks as the plan's layout changes (the window, a mock mounting, a font)
  window.addEventListener('resize', placePins);
  new ResizeObserver(placePins).observe(document.body);
  // a plan's own form must not navigate the frame away; its answers are read from the inputs
  document.addEventListener('submit', (event) => event.preventDefault());

  let scrollTimer: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener(
    'scroll',
    () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => post({ type: 'scroll', y: window.scrollY }), 150);
    },
    { passive: true },
  );

  post({ type: 'ready', decisions, answers: readAnswers(decisions) });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
