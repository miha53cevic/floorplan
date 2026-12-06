// Small pieces of wording the CLI, the server and the page all say. Pure.

/** "1 comment", "2 comments" */
export const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/** "a", "a and b", "a, b and c" */
export function listing(parts: string[]): string {
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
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
