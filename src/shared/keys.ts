// The planner's keyboard shortcuts, as lens's viewer has them: single keys while no text field has
// focus. The page takes them (page/keys.ts), the SDK passes them up from the plan's frame, and the
// ? dialog lists them. A new key goes here and in page/keys.ts.

/** The single keys the page takes when no text field has focus */
export const PAGE_KEYS = ['\\', 'd', 'c', 'n', 'N', 'm', '?'];

export type KeyHelp = { action: string; keys: string[]; hint?: string };

/** The ? dialog's rows */
export const KEY_HELP: KeyHelp[] = [
  { action: 'Show or hide the rail', keys: ['\\'] },
  { action: 'Chat ↔ Decisions', keys: ['d'], hint: 'opens the rail if it is hidden' },
  { action: 'Comment on or off', keys: ['c'] },
  { action: 'Next change', keys: ['n'], hint: 'since the last revision' },
  { action: 'Previous change', keys: ['⇧N'] },
  { action: 'Write to the agent', keys: ['m'] },
  { action: 'Send', keys: ['⌘↵', 'Ctrl ↵'], hint: 'from anywhere, a comment being written included' },
  { action: 'Leave a box, drop a new comment', keys: ['Esc'] },
  { action: 'These keys', keys: ['?'] },
];
