// The little markdown an agent's reply may use: `code`, **bold**, [links](https://…) and `-` lists.
// Returned as React elements, never as HTML, so a reply can't add markup of its own.
import type { ReactNode } from 'react';

const INLINE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g;

/** One line's text with its inline marks. */
export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const at = match.index;
    if (at > last) out.push(text.slice(last, at));
    const [, code, bold, label, href] = match;
    if (code !== undefined) out.push(<code key={at}>{code}</code>);
    else if (bold !== undefined) out.push(<b key={at}>{bold}</b>);
    else
      out.push(
        <a key={at} href={href} target='_blank' rel='noreferrer' className='text-accent underline'>
          {label}
        </a>,
      );
    last = at + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const ITEM = /^\s*[-*] /;

/** A reply as paragraphs and lists: a blank line or a list ends a paragraph; its lines keep their breaks. */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (paragraph.length) {
      const lines = paragraph;
      blocks.push(
        <p key={blocks.length} className='m-0'>
          {lines.flatMap((line, index) => (index ? [<br key={`br${index}`} />, ...inline(line)] : inline(line)))}
        </p>,
      );
    }
    if (list.length) {
      blocks.push(
        <ul key={blocks.length} className='m-0 flex flex-col gap-1 pl-5'>
          {list.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </ul>,
      );
    }
    paragraph = [];
    list = [];
  };
  for (const line of text.split('\n')) {
    if (ITEM.test(line)) {
      if (paragraph.length) flush();
      list.push(line.replace(ITEM, ''));
    } else if (!line.trim()) flush();
    else {
      if (list.length) flush();
      paragraph.push(line);
    }
  }
  flush();
  return <div className='flex flex-col gap-2'>{blocks}</div>;
}
