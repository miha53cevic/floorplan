// Small pieces of wording the CLI, the server and the page all say. Pure.

/** "1 comment", "2 comments" */
export const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/** "a", "a and b", "a, b and c" */
export function listing(parts: string[]): string {
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/**
 * What goes with Build it, for its confirm: only what there is. "With it go 2 of 3 decisions and
 * 1 comment.", "With it goes your message.", or "The plan goes as it stands." when nothing does.
 */
export function buildCarries(answered: number, decisions: number, comments: number, message: boolean): string {
  const parts = [
    decisions ? `${answered} of ${plural(decisions, 'decision')}` : '',
    comments ? plural(comments, 'comment') : '',
    message ? 'your message' : '',
  ].filter(Boolean);
  if (!parts.length) return 'The plan goes as it stands.';
  const one = parts.length === 1 && (!decisions || decisions === 1) && comments <= 1;
  return `With it ${one ? 'goes' : 'go'} ${listing(parts)}.`;
}

/** What a failed response from the server says: its `{ error }`, else its text, else its status. */
export async function errorOf(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const { error } = JSON.parse(text) as { error?: unknown };
    if (typeof error === 'string' && error) return error;
  } catch {}
  return text || `the server answered ${response.status}`;
}
