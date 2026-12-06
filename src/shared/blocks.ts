// Which blocks of a plan changed since its previous revision. Pure: the SDK reads the blocks out of
// both documents and passes them here, so the rule is tested without a DOM.

export type Block = {
  /** what identifies the block across revisions: its id, else its first heading, else its place */
  key: string;
  /** its text with whitespace collapsed */
  text: string;
  /** the index of the nearest enclosing block, or -1 at the top */
  parent: number;
};

/**
 * The indexes of `now`'s blocks that are new or whose text changed, innermost only: a section
 * isn't marked when what changed is one of its own blocks, so the mark lands where the edit is.
 * With no previous revision nothing is marked (the first revision is all new).
 */
export function changedBlocks(now: Block[], before: Block[] | null): number[] {
  if (!before) return [];
  const old = new Map<string, string>();
  for (const block of before) if (!old.has(block.key)) old.set(block.key, block.text);
  const changed = now.map((block) => old.get(block.key) !== block.text);
  const hasChangedChild = new Set<number>();
  now.forEach((block, index) => {
    if (changed[index] && block.parent >= 0) hasChangedChild.add(block.parent);
  });
  // a parent's text includes its children's, so it can't tell its own edit from theirs: the
  // innermost changed blocks are marked, and an edit in a parent's own text between changed
  // children goes unmarked
  return now.flatMap((_, index) => (changed[index] && !hasChangedChild.has(index) ? [index] : []));
}

export const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
