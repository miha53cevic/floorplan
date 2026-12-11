// The page's keyboard shortcuts (shared/keys.ts lists them): pressed on the page, or in the plan's
// frame and passed up by the SDK.
import { PAGE_KEYS } from '../shared/keys.ts';
import {
  cancelEdit,
  cancelPick,
  closeDrawer,
  focusMessage,
  toggleDock,
  resizeDrawer,
  sendNow,
  setCommenting,
  showKeys,
  stepChange,
  toggleDrawer,
} from './actions.ts';
import { getState } from './store.ts';

/** [ and ] move the drawer's edge this far */
const DRAWER_STEP = 40;

/** Does what a key does. `mod`: with ⌘ or Ctrl. */
export function runKey(key: string, mod: boolean): void {
  const state = getState();
  if (mod) {
    if (key === 'Enter') void sendNow();
    return;
  }
  if (key === 'Escape') {
    // what's being written lets go first; then the drawer closes
    if (state.pick) cancelPick();
    else if (state.editing) cancelEdit();
    else if (state.settings.railOpen && !state.confirm && !state.keysOpen) closeDrawer();
    return;
  }
  // an open dialog takes its own keys
  if (state.confirm || state.keysOpen) return;
  if (key === '1') toggleDrawer('chat');
  else if (key === '2') toggleDrawer('decisions');
  else if (key === '[') resizeDrawer(-DRAWER_STEP);
  else if (key === ']') resizeDrawer(DRAWER_STEP);
  else if (key === 'c') setCommenting(!state.commenting);
  else if (key === 'n') stepChange(1);
  else if (key === 'N') stepChange(-1);
  else if (key === 'm') focusMessage();
  else if (key === 'h') toggleDock();
  else if (key === '?') showKeys(true);
}

const typingIn = (target: EventTarget | null): boolean =>
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLInputElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLElement && target.isContentEditable);

export function onKeyDown(event: KeyboardEvent): void {
  const mod = event.metaKey || event.ctrlKey;
  if (mod && !event.altKey && !event.shiftKey && event.key === 'Enter') {
    event.preventDefault();
    return runKey('Enter', true);
  }
  if (mod || event.altKey || event.isComposing) return;
  if (document.querySelector('dialog[open]')) return; // Esc closes it natively
  const typing = typingIn(event.target);
  if (event.key === 'Escape') {
    // the comment boxes take their own Esc (Composer.tsx); the message box lets go of the keys
    if (typing && (event.target as HTMLElement).getAttribute('name') === 'message') {
      (event.target as HTMLElement).blur();
    } else if (!typing) runKey('Escape', false);
    return;
  }
  if (typing || !PAGE_KEYS.includes(event.key)) return;
  event.preventDefault();
  // a shortcut acts on the page, not on what was clicked last (as lens)
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  runKey(event.key, false);
}
