// A plan's state on disk. Everything is synchronous: the server is one process, so one mutation
// runs whole before the next starts, with no locks. Attached files live beside the state, in
// `attachments/<id>[.<ext>]`: waiting in `attachments` (the message's, or the comment being written's),
// on a queued comment, then in a delivery and the conversation once sent. They stay until a clear.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  Answers,
  AttachFor,
  Attachment,
  Comment,
  Decision,
  Delivery,
  PlanState,
  PendingAttachment,
  PlanSummary,
  SendKind,
  Target,
} from '../shared/types.ts';
import { answerLabel, changedAnswers, openRequired } from '../shared/answers.ts';
import { MAX_ATTACHMENT_BYTES } from '../shared/attachments.ts';
import { isClosed } from '../shared/status.ts';
import { checkName, inside, planFile, PlannerError, plansDir, relPath, stateDir } from './paths.ts';

const emptyState = (): PlanState => ({
  version: 1,
  status: 'draft',
  revision: 0,
  decisions: [],
  answers: {},
  defaults: {},
  queue: [],
  attachments: [],
  outbox: [],
  handing: [],
  conversation: [],
  taken: null,
  sentAnswers: {},
  guideLiveMocks: null,
});

const stateFile = (root: string, name: string): string => join(stateDir(root, name), 'state.json');
const snapshotFile = (root: string, name: string, revision: number): string =>
  join(stateDir(root, name), 'revisions', `${revision}.html`);

const newId = (): string => randomUUID().slice(0, 8);
const now = (): string => new Date().toISOString();

export function readState(root: string, name: string): PlanState {
  const file = stateFile(root, name);
  if (!existsSync(file)) return emptyState();
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as PlanState;
  if (parsed.version !== 1) throw new PlannerError(`${file} is from a newer floorplan`);
  return { ...emptyState(), ...parsed };
}

function writeState(root: string, name: string, state: PlanState): void {
  const file = stateFile(root, name);
  mkdirSync(stateDir(root, name), { recursive: true });
  // a rename is atomic, so a crash mid-write never leaves half a file for the next read
  writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2));
  renameSync(`${file}.tmp`, file);
}

function change(root: string, name: string, edit: (state: PlanState) => void): PlanState {
  requirePlan(root, name);
  const state = readState(root, name);
  edit(state);
  writeState(root, name, state);
  return state;
}

const IGNORE = '# floorplan working files: never commit\n*\n';

/** `.floorplan/` with its own `*` .gitignore, as lens's `.lens/` has: nothing to add to the repo's, nothing in git. */
export function ensurePlansDir(root: string): void {
  const dir = plansDir(root);
  mkdirSync(dir, { recursive: true });
  const ignore = join(dir, '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, IGNORE);
}

function planExists(root: string, name: string): boolean {
  return existsSync(planFile(root, name));
}

export function requirePlan(root: string, name: string): void {
  if (!planExists(root, name)) throw new PlannerError(`no plan named ${name} in .floorplan/`);
}

/**
 * Snapshots the plan's file into `state` when it differs from the last snapshot. Taken when the agent's
 * round is done (reply, open, end), never on a read: an agent makes several saves a round, and one round is
 * one revision, so the page marks all of it. True when it took one: the caller writes the state.
 */
function snapshot(root: string, name: string, state: PlanState): boolean {
  if (!editedSinceRevision(root, name, state.revision)) return false;
  state.revision += 1;
  mkdirSync(join(stateDir(root, name), 'revisions'), { recursive: true });
  writeFileSync(snapshotFile(root, name, state.revision), readFileSync(planFile(root, name), 'utf8'));
  return true;
}

/** The plan's file differs from its last revision (or has none yet): the agent has saved since its reply. */
export function editedSinceRevision(root: string, name: string, revision: number): boolean {
  const last = revision > 0 ? snapshotFile(root, name, revision) : null;
  return !last || !existsSync(last) || readFileSync(last, 'utf8') !== readFileSync(planFile(root, name), 'utf8');
}

/** The plan's state, with a new revision when its file changed since the last snapshot. */
export function syncRevision(root: string, name: string): PlanState {
  requirePlan(root, name);
  const state = readState(root, name);
  if (snapshot(root, name, state)) writeState(root, name, state);
  return state;
}

/** A saved revision's HTML, or null when there's no such snapshot. */
export function revisionHtml(root: string, name: string, revision: number): string | null {
  if (!Number.isInteger(revision) || revision < 1) return null;
  const file = snapshotFile(root, name, revision);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

export function setAnswers(
  root: string,
  name: string,
  decisions: Decision[],
  answers: Answers,
  defaults: Answers,
): PlanState {
  return change(root, name, (state) => {
    state.decisions = decisions;
    state.answers = answers;
    state.defaults = defaults;
  });
}

/** A built or ended plan takes nothing more; `floorplan open` reopens it. */
function requireOpen(root: string, name: string): void {
  requirePlan(root, name);
  const { status } = readState(root, name);
  if (isClosed(status)) {
    throw new PlannerError(`this plan is ${status}: run floorplan open ${name} to reopen it`);
  }
}

/** A new comment; what was attached while it was written (`for: 'pick'`) goes onto it. */
export function addComment(root: string, name: string, target: Target, text: string, dictated = false): Comment {
  requireOpen(root, name);
  let comment: Comment = { id: newId(), target, text, at: now(), ...(dictated && { dictated: true as const }) };
  change(root, name, (state) => {
    const attachments = state.attachments.filter((pending) => pending.for === 'pick').map(sent);
    if (attachments.length) comment = { ...comment, attachments };
    state.attachments = state.attachments.filter((pending) => pending.for !== 'pick');
    state.queue.push(comment);
  });
  return comment;
}

/** A queued comment, rewritten before it's sent. A sent one is the agent's and stays as it was. */
/** `dictated`: the rewrite took a take; a comment once dictated stays so */
export function editComment(root: string, name: string, id: string, text: string, dictated = false): Comment {
  requireOpen(root, name);
  const comment = readState(root, name).queue.find((queued) => queued.id === id);
  if (!comment) throw new PlannerError('no such comment waiting to be sent');
  const next: Comment = { ...comment, text, ...(dictated && { dictated: true as const }) };
  change(root, name, (state) => {
    state.queue = state.queue.map((queued) => (queued.id === id ? next : queued));
  });
  return next;
}

export function removeComment(root: string, name: string, id: string): PlanState {
  requireOpen(root, name);
  return change(root, name, (state) => {
    for (const attachment of state.queue.find((comment) => comment.id === id)?.attachments ?? []) {
      dropFile(root, name, attachment);
    }
    state.queue = state.queue.filter((comment) => comment.id !== id);
  });
}

const attachmentsDir = (root: string, name: string): string => join(stateDir(root, name), 'attachments');

/** The reader's file name's extension when it's plain (1–10 letters or digits), so the agent's tools know the kind */
function extensionOf(filename: string): string {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(filename);
  return match ? `.${match[1]!.toLowerCase()}` : '';
}

/** A pending attachment as it's sent: without what it waited for */
const sent = ({ for: _for, ...attachment }: PendingAttachment): Attachment => attachment;

/** An attachment's file, only ever inside its plan's attachments folder */
function attachmentFile(root: string, name: string, attachment: Attachment): string | null {
  return inside(attachmentsDir(root, name), attachment.file.split('/').pop() ?? '');
}

function dropFile(root: string, name: string, attachment: Attachment): void {
  const file = attachmentFile(root, name, attachment);
  if (file) rmSync(file, { force: true });
}

/**
 * A file the reader attached: written to the plan's attachments folder, then waiting for the message or the
 * comment being written (`to` a kind), or added to a queued comment at once (`to` its id).
 */
export function addAttachment(
  root: string,
  name: string,
  data: Uint8Array,
  type: string,
  filename: string,
  to: AttachFor | { comment: string },
): Attachment {
  requireOpen(root, name);
  const shown = filename.trim().slice(0, 200) || 'file';
  if (data.byteLength === 0) throw new PlannerError(`${shown} is empty`);
  if (data.byteLength > MAX_ATTACHMENT_BYTES) throw new PlannerError(`${shown} is over the 20 MB limit`);
  if (typeof to !== 'string' && !readState(root, name).queue.some((comment) => comment.id === to.comment)) {
    throw new PlannerError('no such comment waiting to be sent');
  }
  const id = newId();
  const dir = attachmentsDir(root, name);
  const file = join(dir, `${id}${extensionOf(shown)}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, data);
  const attachment: Attachment = {
    id,
    name: shown,
    type: type.slice(0, 100) || 'application/octet-stream',
    bytes: data.byteLength,
    file: relPath(root, file),
  };
  change(root, name, (state) => {
    if (typeof to === 'string') state.attachments.push({ ...attachment, for: to });
    else
      state.queue = state.queue.map((comment) =>
        comment.id === to.comment ? { ...comment, attachments: [...(comment.attachments ?? []), attachment] } : comment,
      );
  });
  return attachment;
}

/** An attachment not sent yet, taken back: from the waiting ones or a queued comment, and its file deleted. */
export function removeAttachment(root: string, name: string, id: string): PlanState {
  requireOpen(root, name);
  const state = readState(root, name);
  const attachment = [...state.attachments, ...state.queue.flatMap((comment) => comment.attachments ?? [])].find(
    (one) => one.id === id,
  );
  if (!attachment) throw new PlannerError('no such attachment waiting to be sent');
  dropFile(root, name, attachment);
  return change(root, name, (next) => {
    next.attachments = next.attachments.filter((one) => one.id !== id);
    next.queue = next.queue.map((comment) =>
      comment.attachments?.some((one) => one.id === id)
        ? { ...comment, attachments: comment.attachments.filter((one) => one.id !== id) }
        : comment,
    );
  });
}

/** Where an attachment of the plan's is on disk, sent or not; null when there's no such one (or its file is gone). */
export function findAttachment(
  root: string,
  name: string,
  id: string,
): { attachment: Attachment; path: string } | null {
  requirePlan(root, name);
  const state = readState(root, name);
  const all: Attachment[] = [
    ...state.attachments,
    ...state.queue.flatMap((comment) => comment.attachments ?? []),
    ...state.conversation.flatMap((entry) =>
      entry.from === 'user'
        ? [...(entry.attachments ?? []), ...entry.comments.flatMap((comment) => comment.attachments ?? [])]
        : [],
    ),
  ];
  const attachment = all.find((one) => one.id === id);
  const path = attachment && attachmentFile(root, name, attachment);
  return attachment && path && existsSync(path) ? { attachment, path } : null;
}

/**
 * Turns what the page has queued into one delivery for `listen`. Answers go along with every
 * send, so the agent always sees the decisions as they stand.
 */
export function send(root: string, name: string, kind: SendKind, message: string, dictated = false): Delivery {
  // ending is always allowed: it's how a built plan is closed for good
  if (kind === 'end') requirePlan(root, name);
  else requireOpen(root, name);
  // a plan never opened has no revision yet: the one the reader answered is the first
  const state = readState(root, name).revision === 0 ? syncRevision(root, name) : readState(root, name);
  const text = message.trim();
  const changed = changedAnswers(state.decisions, state.answers, state.sentAnswers);
  const attachments = state.attachments.filter((pending) => pending.for === 'message').map(sent);
  if (kind === 'feedback' && !text && state.queue.length === 0 && changed.length === 0 && !attachments.length) {
    throw new PlannerError('nothing new to send: add a comment, change an answer, write a message or attach a file');
  }
  // only a build waits on them: talking a required decision through, or ending, never does
  const open = kind === 'build' ? openRequired(state.decisions, state.answers) : [];
  if (open.length > 0) {
    throw new PlannerError(`answer first: ${open.map((decision) => decision.title).join('; ')} (required)`);
  }
  const delivery: Delivery = {
    id: newId(),
    kind,
    revision: state.revision,
    decisions: state.decisions,
    answers: state.answers,
    defaults: state.defaults,
    comments: state.queue,
    message: text,
    ...(dictated && text && { dictated: true as const }),
    ...(attachments.length > 0 && { attachments }),
    at: now(),
  };
  change(root, name, (next) => {
    next.queue = [];
    next.attachments = next.attachments.filter((pending) => pending.for !== 'message');
    next.sentAnswers = state.answers;
    next.outbox.push(delivery);
    next.status = kind === 'build' ? 'built' : kind === 'end' ? 'ended' : 'open';
    // an ended plan has no agent working on it: one still building reports in its own chat
    if (kind === 'end') next.taken = null;
    next.conversation.push({
      from: 'user',
      kind,
      at: delivery.at,
      revision: state.revision,
      // only what changed since the last send, as Send counted it: the rest the chat showed already
      decided: changed.flatMap((decision) => {
        const raw = state.answers[decision.id];
        if (decision.kind === 'text' && typeof raw === 'string') {
          return [{ id: decision.id, title: decision.title, answer: raw.trim(), free: true }];
        }
        const answer = answerLabel(decision, raw);
        return answer ? [{ id: decision.id, title: decision.title, answer }] : [];
      }),
      comments: state.queue,
      message: text,
      ...(delivery.dictated && { dictated: true as const }),
      ...(delivery.attachments && { attachments: delivery.attachments }),
    });
  });
  return delivery;
}

/** Sends a `listen` starting now would hand over: the ones an earlier listen took with no reply since, then the waiting ones. */
export function pendingSends(state: PlanState): Delivery[] {
  return [...state.handing, ...state.outbox];
}

/**
 * Hands the waiting deliveries over. They stay in `handing` until the agent's reply confirms it got them, so a
 * `listen` killed before it printed them, or whose answer never arrived, loses nothing: a listen that starts before
 * the reply gets them again (`again`; an agent that listens again without replying sees them twice: seen twice beats
 * never seen). A listen that was already waiting takes only new ones: what was handed meanwhile went to another. An
 * end needs no reply, so nothing waits for one.
 */
export function takeOutbox(root: string, name: string, again = false): Delivery[] {
  const state = readState(root, name);
  const deliveries = again ? pendingSends(state) : state.outbox;
  if (deliveries.length === 0) return [];
  const ended = deliveries.at(-1)!.kind === 'end';
  change(root, name, (next) => {
    next.outbox = [];
    next.handing = ended ? [] : again ? deliveries : [...state.handing, ...deliveries];
    // the agent goes off to work on it, unless it was told to stop
    next.taken = ended ? null : now();
  });
  return deliveries;
}

/** A listen is the agent back: whatever it took, it isn't working on it any more. Writes only when it was. */
export function clearTaken(root: string, name: string): void {
  if (readState(root, name).taken === null) return;
  change(root, name, (state) => {
    state.taken = null;
  });
}

/**
 * The Live mocks setting when it differs from the one the agent's guide was printed with, noted as
 * told so it's said once; null when it hasn't changed, or no `open` recorded it.
 */
export function takeLiveMocks(root: string, name: string, liveMocks: boolean): boolean | null {
  const known = readState(root, name).guideLiveMocks;
  if (known === null || known === liveMocks) return null;
  change(root, name, (state) => {
    state.guideLiveMocks = liveMocks;
  });
  return liveMocks;
}

/**
 * The agent's reply, shown in the planner. An ended plan takes none: the user has left it, so the
 * agent tells them in its own chat instead. Null then, and nothing is written.
 */
export function reply(root: string, name: string, text: string): PlanState | null {
  const body = text.trim();
  if (!body) throw new PlannerError('an empty reply');
  requirePlan(root, name);
  const state = readState(root, name);
  if (state.status === 'ended') return null;
  // the plan as the agent left it is the revision the reply is about
  snapshot(root, name, state);
  state.conversation.push({ from: 'agent', text: body, revision: state.revision, at: now() });
  state.taken = null;
  // the agent got what it was handed: no listen needs it again
  state.handing = [];
  writeState(root, name, state);
  return state;
}

/**
 * `liveMocks`: the setting as `open` found it, so a listen can tell the agent when it has changed since.
 * `droppedBuild`: a reopen threw away a Build it no agent collected.
 */
export function setStatus(
  root: string,
  name: string,
  status: PlanState['status'],
  liveMocks?: boolean,
): PlanState & { droppedBuild: boolean } {
  let droppedBuild = false;
  const state = change(root, name, (state) => {
    state.status = status;
    if (liveMocks !== undefined) state.guideLiveMocks = liveMocks;
    if (status === 'ended') {
      state.taken = null;
      state.handing = [];
    }
    // reopened: an end nobody collected mustn't stop the next listen, nor a build start one on an open plan
    if (status === 'open') {
      droppedBuild = state.outbox.some((delivery) => delivery.kind === 'build');
      state.outbox = state.outbox.filter((delivery) => delivery.kind === 'feedback');
      state.handing = state.handing.filter((delivery) => delivery.kind === 'feedback');
    }
  });
  return { ...state, droppedBuild };
}

function htmlNames(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith('.html'))
    .map((file) => file.slice(0, -'.html'.length))
    .filter((name) => {
      try {
        checkName(name);
        return true;
      } catch {
        return false;
      }
    });
}

/**
 * The newest mtime (ms) of any file in a plan's `<name>.assets/`, nested ones too; 0 without the folder.
 * The page puts it in the frame's address, so a rebuilt mock reloads the plan without a new revision.
 */
export function assetsStamp(root: string, name: string): number {
  const dir = join(plansDir(root), `${checkName(name)}.assets`);
  if (!existsSync(dir)) return 0;
  let newest = 0;
  for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    try {
      const stat = statSync(join(dir, file));
      if (stat.isFile()) newest = Math.max(newest, Math.floor(stat.mtimeMs));
    } catch {
      // removed while listed: it changes nothing shown
    }
  }
  return newest;
}

/** The repo's plans, newest first. */
export function listPlans(root: string): PlanSummary[] {
  const plans: PlanSummary[] = htmlNames(plansDir(root)).map((name) => {
    const state = readState(root, name);
    return {
      name,
      listening: false,
      taken: state.taken,
      status: state.status,
      revision: state.revision,
      modified: statSync(planFile(root, name)).mtime.toISOString(),
    };
  });
  return plans.sort((a, b) => b.modified.localeCompare(a.modified));
}
