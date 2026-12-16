// Attached files: kept on disk beside the plan's state, waiting for the message or the comment being written, sent
// with it, printed for the agent by path, and served to the page (images inline, anything else as a download).
import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatDelivery, mergeDeliveries } from '../src/cli/format.ts';
import { startServer, type PlannerServer } from '../src/cli/server.ts';
import {
  addAttachment,
  addComment,
  findAttachment,
  readState,
  removeAttachment,
  removeComment,
  send,
  setStatus,
} from '../src/cli/store.ts';
import { MAX_ATTACHMENT_BYTES, tooBig } from '../src/shared/attachments.ts';
import type { Attachment, PlanView } from '../src/shared/types.ts';
import { tempRoot } from './helpers.ts';

process.env.FLOORPLAN_HOME = join(tempRoot(), '.home');

const TARGET = { selector: '#goal > p', label: 'Goal', quote: null };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const text = (value: string) => new TextEncoder().encode(value);

describe('the store', () => {
  test("the message's attachments go with the next send, and the agent gets their absolute paths", () => {
    const root = tempRoot();
    const shot = addAttachment(root, 'sample', PNG, 'image/png', 'screen shot.PNG', 'message');
    const log = addAttachment(root, 'sample', text('boom\n'), 'text/plain', 'server.log', 'message');
    expect(shot.file).toMatch(/^\.floorplan\/sample\/attachments\/[0-9a-f]{8}\.png$/);
    expect(log.file).toEndWith('.log');
    expect(readFileSync(join(root, log.file), 'utf8')).toBe('boom\n');
    expect(readState(root, 'sample').attachments.map((one) => one.for)).toEqual(['message', 'message']);

    // attachments alone are something to send
    const delivery = send(root, 'sample', 'feedback', '');
    expect(delivery.attachments?.map((one) => one.id)).toEqual([shot.id, log.id]);
    const state = readState(root, 'sample');
    expect(state.attachments).toEqual([]);
    expect(state.conversation.at(-1)).toMatchObject({ from: 'user', attachments: [{ id: shot.id }, { id: log.id }] });

    const printed = formatDelivery(delivery, 'sample', 'x', undefined, root);
    expect(printed).toContain(
      `## Attachments\nFiles the user attached; open each one:\n- ${join(root, shot.file)} (screen shot.PNG)\n- ${join(root, log.file)} (server.log)`,
    );
    // sent files stay: the chat still shows them
    expect(findAttachment(root, 'sample', shot.id)?.path).toBe(join(root, shot.file));
  });

  test("a name's odd extension is left off; the name itself is only shown", () => {
    const root = tempRoot();
    expect(addAttachment(root, 'sample', PNG, 'image/png', '../../evil', 'message').file).toMatch(
      /attachments\/[0-9a-f]{8}$/,
    );
    expect(addAttachment(root, 'sample', PNG, '', 'a.verylongextension', 'message')).toMatchObject({
      type: 'application/octet-stream',
    });
  });

  test("the pick's attachments go onto the new comment, not the message, and print under it", () => {
    const root = tempRoot();
    const mine = addAttachment(root, 'sample', PNG, 'image/png', 'here.png', 'pick');
    const message = addAttachment(root, 'sample', PNG, 'image/png', 'msg.png', 'message');
    const comment = addComment(root, 'sample', TARGET, 'Wrap this row.');
    expect(comment.attachments?.map((one) => one.id)).toEqual([mine.id]);
    expect(readState(root, 'sample').attachments.map((one) => one.id)).toEqual([message.id]);

    // an edited comment takes files straight onto it
    const later = addAttachment(root, 'sample', text('x'), 'text/plain', 'later.txt', { comment: comment.id });
    expect(readState(root, 'sample').queue[0]!.attachments?.map((one) => one.id)).toEqual([mine.id, later.id]);

    const printed = formatDelivery(send(root, 'sample', 'feedback', ''), 'sample', 'x');
    expect(printed).toContain(
      `1. On “Goal” (\`#goal > p\`):\n   Wrap this row.\n   Attached: ${mine.file} (here.png)\n   Attached: ${later.file} (later.txt)`,
    );
  });

  test('taking one back, or removing its comment, deletes the file', () => {
    const root = tempRoot();
    const one = addAttachment(root, 'sample', PNG, 'image/png', 'a.png', 'message');
    removeAttachment(root, 'sample', one.id);
    expect(existsSync(join(root, one.file))).toBe(false);
    expect(readState(root, 'sample').attachments).toEqual([]);
    expect(() => removeAttachment(root, 'sample', one.id)).toThrow('no such attachment');

    addAttachment(root, 'sample', PNG, 'image/png', 'b.png', 'pick');
    const comment = addComment(root, 'sample', TARGET, 'x');
    const onComment = comment.attachments![0]!;
    removeComment(root, 'sample', comment.id);
    expect(existsSync(join(root, onComment.file))).toBe(false);
  });

  test('empty, too big, an unknown comment or a closed plan are refused', () => {
    const root = tempRoot();
    expect(() => addAttachment(root, 'sample', new Uint8Array(), 'text/plain', 'e.txt', 'message')).toThrow('empty');
    expect(() =>
      addAttachment(root, 'sample', new Uint8Array(MAX_ATTACHMENT_BYTES + 1), 'video/mp4', 'big.mp4', 'message'),
    ).toThrow('over the 20 MB limit');
    expect(() => addAttachment(root, 'sample', PNG, 'image/png', 'a.png', { comment: 'nope' })).toThrow(
      'no such comment',
    );
    setStatus(root, 'sample', 'ended');
    expect(() => addAttachment(root, 'sample', PNG, 'image/png', 'a.png', 'message')).toThrow('ended');
  });

  test('merged sends keep every attachment', () => {
    const root = tempRoot();
    addAttachment(root, 'sample', PNG, 'image/png', 'a.png', 'message');
    const first = send(root, 'sample', 'feedback', 'one');
    const second = send(root, 'sample', 'feedback', 'two');
    expect(mergeDeliveries([first, second]).attachments).toHaveLength(1);
    expect(mergeDeliveries([second]).attachments).toBeUndefined();
  });

  test("the box's refusal names one file with its size, or counts several", () => {
    expect(tooBig([{ name: 'rec.mov', size: 48_300_000 }])).toBe(
      'rec.mov is 46.1 MB, over the 20 MB limit: not attached',
    );
    expect(
      tooBig([
        { name: 'a.mov', size: 3e7 },
        { name: 'b.zip', size: 3e7 },
      ]),
    ).toBe('2 files are over the 20 MB limit: not attached (a.mov, b.zip)');
  });
});

describe('the routes', () => {
  let running: PlannerServer[] = [];
  afterEach(() => {
    for (const server of running) server.stop();
    running = [];
  });

  async function serve(): Promise<{ root: string; plan: string }> {
    const root = tempRoot();
    const server = await startServer(root, {});
    running.push(server);
    return { root, plan: `${server.url}/api/plans/sample` };
  }

  const upload = (plan: string, query: string, body: Uint8Array, type: string, name: string) =>
    fetch(`${plan}/attachments?${query}`, {
      method: 'POST',
      headers: { 'x-planner': '1', 'content-type': type, 'x-filename': encodeURIComponent(name) },
      body: new Blob([body as BlobPart]),
    });

  test('upload, view, serve and delete', async () => {
    const { plan } = await serve();
    const response = await upload(plan, 'for=message', PNG, 'image/png', 'Bildschirmfoto ü.png');
    expect(response.status).toBe(200);
    const image = (await response.json()) as Attachment;
    expect(image.name).toBe('Bildschirmfoto ü.png');
    const log = (await (await upload(plan, 'for=message', text('x'), 'text/plain', 'a.log')).json()) as Attachment;

    const view = (await (await fetch(plan)).json()) as PlanView;
    expect(view.state.attachments.map((one) => one.id)).toEqual([image.id, log.id]);

    const served = await fetch(`${plan}/attachments/${image.id}`);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('content-disposition')).toBeNull();
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
    expect(served.headers.get('content-security-policy')).toContain('sandbox');
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG);

    // anything but an image is a download, never rendered
    const file = await fetch(`${plan}/attachments/${log.id}`);
    expect(file.headers.get('content-type')).toBe('application/octet-stream');
    expect(file.headers.get('content-disposition')).toBe("attachment; filename*=UTF-8''a.log");

    const removed = await fetch(`${plan}/attachments/${image.id}`, { method: 'DELETE', headers: { 'x-planner': '1' } });
    expect(removed.status).toBe(200);
    expect((await fetch(`${plan}/attachments/${image.id}`)).status).toBe(404);
  });

  test('a change without x-planner, a bad target or a too-big body is refused', async () => {
    const { plan } = await serve();
    const bare = await fetch(`${plan}/attachments?for=message`, { method: 'POST', body: new Blob([PNG as BlobPart]) });
    expect(bare.status).toBe(403);
    expect((await upload(plan, 'for=other', PNG, 'image/png', 'a.png')).status).toBe(400);
    const big = await upload(plan, 'for=message', new Uint8Array(MAX_ATTACHMENT_BYTES + 1), 'video/mp4', 'big.mp4');
    expect(big.status).toBe(400);
    expect(((await big.json()) as { error: string }).error).toContain('20 MB');
  });

  test('an svg is served as an image, under a policy that runs nothing', async () => {
    const { plan } = await serve();
    const svg = text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const { id } = (await (await upload(plan, 'for=message', svg, 'image/svg+xml', 'x.svg')).json()) as Attachment;
    const served = await fetch(`${plan}/attachments/${id}`);
    expect(served.headers.get('content-type')).toBe('image/svg+xml');
    expect(served.headers.get('content-security-policy')).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );
  });
});
