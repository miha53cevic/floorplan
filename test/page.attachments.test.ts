// Attaching files in the planner page: the paperclip, paste, the row per composer mode, the too-big line, the sent
// bubble and the lightbox. A real server; the page in happy-dom.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { fireEvent } from '@testing-library/dom';
import { MAX_ATTACHMENT_BYTES } from '../src/shared/attachments.ts';
import {
  $,
  $$,
  click,
  fromSdk,
  key,
  must,
  openPage,
  startPlanner,
  state,
  stopPlanner,
  text,
  type,
  until,
  type Planner,
} from './fixtures/page.ts';

let planner: Planner;

beforeAll(async () => {
  planner = await startPlanner();
  await openPage(planner, '?plan=sample');
  await until(() => $('[data-part=frame]'));
});
afterAll(() => stopPlanner(planner));

const png = (name: string) => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type: 'image/png' });

/** A file as big as `bytes` says, without the bytes */
function sized(name: string, bytes: number): File {
  const file = new File(['x'], name, { type: 'video/mp4' });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}

/** Picks files with the paperclip's input, as the file dialog would */
function pick(files: File[]): void {
  const input = must('[data-part=composer] [data-part=attach-input]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  fireEvent.change(input);
}

describe('attachments', () => {
  test('picked files show in the row; a too-big one is left out and the box says so', async () => {
    expect(must('[data-part=attach]').dataset.tip).toContain('20 MB');
    pick([
      png('shot.png'),
      new File(['boom'], 'server.log', { type: 'text/plain' }),
      sized('rec.mp4', MAX_ATTACHMENT_BYTES + 1),
    ]);
    await until(() => $$('[data-part=composer] [data-part=attachment]').length === 2, 'two tiles');
    expect($$('[data-part=composer] [data-part=attachment]').map((tile) => tile.dataset.kind)).toEqual([
      'image',
      'file',
    ]);
    expect(text('[data-part=attach-refused]')).toBe('rec.mp4 is 20.0 MB, over the 20 MB limit: not attached');
    expect(state(planner).attachments.map((one) => [one.name, one.for])).toEqual([
      ['shot.png', 'message'],
      ['server.log', 'message'],
    ]);
    await click('[data-part=attach-refused] button');
    expect($('[data-part=attach-refused]')).toBeNull();
  });

  test('× takes one back', async () => {
    await click($$('[data-part=composer] [data-part=remove-attachment]')[1]!);
    await until(() => state(planner).attachments.length === 1, 'the log removed');
    await until(() => $$('[data-part=composer] [data-part=attachment]').length === 1, 'one tile');
  });

  test('a paste with a file attaches it to the comment being written, not the message', async () => {
    await fromSdk({ type: 'pick', target: { selector: '#goal', label: 'Goal', quote: null } });
    expect($$('[data-part=composer] [data-part=attachment]')).toHaveLength(0);
    fireEvent.paste(must('[name=pick-text]'), { clipboardData: { files: [png('here.png')], types: ['Files'] } });
    await until(() => state(planner).attachments.some((one) => one.for === 'pick'), 'the pick’s file');
    await type('[name=pick-text]', 'Wrap this.');
    await key('[name=pick-text]', 'Enter');
    await until(() => state(planner).queue[0]?.attachments?.[0]?.name === 'here.png', 'on the comment');
    expect(state(planner).attachments.map((one) => one.name)).toEqual(['shot.png']);
  });

  test('a send with only the message’s attachment and the comment goes; the chat shows both; a click opens the lightbox', async () => {
    await click('[data-part=send]');
    await until(() => state(planner).outbox.length === 1, 'the send');
    expect(state(planner).outbox[0]!.attachments?.map((one) => one.name)).toEqual(['shot.png']);
    expect(state(planner).attachments).toEqual([]);
    if (!$('[data-part=drawer]')) await click('#drawer-chat');
    const sent = await until(() => $('[data-part=user-send]'), 'the bubble');
    await until(() => sent.textContent?.includes('1 attachment'), 'the attachments header');
    expect($$('[data-part=user-send] [data-part=sent-attachments]')).toHaveLength(2);
    expect(text('[data-part=lightbox]')).toBe('');
    await click(must('[data-part=user-send] [data-part=attachment] button'));
    await until(() => $('[data-part=lightbox] img'), 'the lightbox');
    expect(must('[data-part=lightbox] img').getAttribute('src')).toContain('/api/plans/sample/attachments/');
    await click('[data-part=lightbox-close]');
    await until(() => !$('[data-part=lightbox] img'), 'closed');
  });
});
