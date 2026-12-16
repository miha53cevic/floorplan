// What the page and the server agree on about attached files: how big one may be, which show as an image, and
// how the box says what it left out. Pure.
import type { Attachment } from './types.ts';

/** The biggest file the planner takes. The page checks before it uploads; the server checks again. */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

/** An image shows as a thumbnail (and opens in the lightbox); anything else as a chip with its name and size */
export const isImage = (attachment: Pick<Attachment, 'type'>): boolean => /^image\/[a-z0-9.+-]+$/.test(attachment.type);

/** "820 B", "18 KB", "46.1 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** What the box says when files were too big: one is named with its size, several are counted and named */
export function tooBig(files: { name: string; size: number }[]): string {
  const [one] = files;
  if (files.length === 1 && one) return `${one.name} is ${fileSize(one.size)}, over the 20 MB limit: not attached`;
  return `${files.length} files are over the 20 MB limit: not attached (${files.map((file) => file.name).join(', ')})`;
}
