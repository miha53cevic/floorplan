// A plan's state on disk. Everything is synchronous: the server is one process, so one mutation
// runs whole before the next starts, with no locks.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  Answers,
  Comment,
  Decision,
  Delivery,
  PlanState,
  PlanSummary,
  SendKind,
  Target,
} from '../shared/types.ts';
import { answerLabel, changedAnswers, hasAnswer } from '../shared/answers.ts';
import { checkName, oldPlansDir, planFile, PlannerError, plansDir, stateDir } from './paths.ts';

export const emptyState = (): PlanState => ({
  version: 1,
  status: 'draft',
  revision: 0,
  decisions: [],
  answers: {},
  defaults: {},
  queue: [],
  outbox: [],
  conversation: [],
  taken: null,
  sentAnswers: {},
});

const stateFile = (root: string, name: string): string => join(stateDir(root, name), 'state.json');
const snapshotFile = (root: string, name: string, revision: number): string =>
  join(stateDir(root, name), 'revisions', `${revision}.html`);

export const newId = (): string => randomUUID().slice(0, 8);
const now = (): string => new Date().toISOString();

export function readState(root: string, name: string): PlanState {
  const file = stateFile(root, name);
  if (!existsSync(file)) return emptyState();
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as PlanState;
  if (parsed.version !== 1) throw new PlannerError(`${file} is from a newer lens-plan`);
  // state from before sentAnswers: what's answered was sent if anything was
  if (!parsed.sentAnswers) {
    parsed.sentAnswers = parsed.conversation?.some((entry) => entry.from === 'user') ? parsed.answers : {};
  }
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
  const state = readState(root, name);
  edit(state);
  writeState(root, name, state);
  return state;
}

const IGNORE = '# lens-plan working files: never commit\n*\n';

/** `.lens-plan/` with its own `*` .gitignore, as lens's `.lens/` has: nothing to add to the repo's, nothing in git. */
export function ensurePlansDir(root: string): void {
  const dir = plansDir(root);
  mkdirSync(dir, { recursive: true });
  const ignore = join(dir, '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, IGNORE);
}

/**
 * Plans used to live in lens's folder, `.lens/plans/`. The first command in a repository that still has
 * them, and no `.lens-plan/`, moves them over whole. True when it did.
 */
export function moveFromLens(root: string): boolean {
  const old = oldPlansDir(root);
  if (!existsSync(old) || existsSync(plansDir(root))) return false;
  renameSync(old, plansDir(root));
  writeFileSync(join(plansDir(root), '.gitignore'), IGNORE);
  rmSync(join(plansDir(root), '.server.log'), { force: true });
  rmSync(join(root, '.lens', 'planner-server.json'), { force: true });
  return true;
}

export function planExists(root: string, name: string): boolean {
  return existsSync(planFile(root, name));
}

function requirePlan(root: string, name: string): void {
  if (!planExists(root, name)) throw new PlannerError(`no plan named ${name} in .lens-plan/`);
}

/**
 * Snapshots the plan's file when it differs from the last snapshot, so each version the agent
 * saves gets a number and the page can mark what changed since the one before.
 */
export function syncRevision(root: string, name: string): PlanState {
  requirePlan(root, name);
  const html = readFileSync(planFile(root, name), 'utf8');
  const state = readState(root, name);
  const last = state.revision > 0 ? snapshotFile(root, name, state.revision) : null;
  if (last && existsSync(last) && readFileSync(last, 'utf8') === html) return state;
  const revision = state.revision + 1;
  mkdirSync(join(stateDir(root, name), 'revisions'), { recursive: true });
  writeFileSync(snapshotFile(root, name, revision), html);
  return change(root, name, (next) => {
    next.revision = revision;
  });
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
  requirePlan(root, name);
  return change(root, name, (state) => {
    state.decisions = decisions;
    state.answers = answers;
    state.defaults = defaults;
  });
}

/** A built or ended plan takes nothing more; `lens-plan open` reopens it. */
function requireOpen(root: string, name: string): void {
  const { status } = readState(root, name);
  if (status === 'built' || status === 'ended') {
    throw new PlannerError(`this plan is ${status}: run lens-plan open ${name} to reopen it`);
  }
}

export function addComment(root: string, name: string, target: Target, text: string): Comment {
  requirePlan(root, name);
  requireOpen(root, name);
  const comment: Comment = { id: newId(), target, text, at: now() };
  change(root, name, (state) => {
    state.queue.push(comment);
  });
  return comment;
}

/** A queued comment, rewritten before it's sent. A sent one is the agent's and stays as it was. */
export function editComment(root: string, name: string, id: string, text: string): Comment {
  requirePlan(root, name);
  const comment = readState(root, name).queue.find((queued) => queued.id === id);
  if (!comment) throw new PlannerError('no such comment waiting to be sent');
  change(root, name, (state) => {
    state.queue = state.queue.map((queued) => (queued.id === id ? { ...queued, text } : queued));
  });
  return { ...comment, text };
}

export function removeComment(root: string, name: string, id: string): PlanState {
  return change(root, name, (state) => {
    state.queue = state.queue.filter((comment) => comment.id !== id);
  });
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * Turns what the page has queued into one delivery for `listen`. Answers go along with every
 * send, so the agent always sees the decisions as they stand.
 */
export function send(root: string, name: string, kind: SendKind, message: string): Delivery {
  requirePlan(root, name);
  // ending is always allowed: it's how a built plan is closed for good
  if (kind !== 'end') requireOpen(root, name);
  const state = readState(root, name);
  const text = message.trim();
  const answered = state.decisions.filter((decision) => hasAnswer(state.answers[decision.id])).length;
  const changed = changedAnswers(state.decisions, state.answers, state.sentAnswers).length;
  if (kind === 'feedback' && !text && state.queue.length === 0 && changed === 0) {
    throw new PlannerError('nothing new to send: add a comment, change an answer or write a message');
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
    at: now(),
  };
  const summary =
    kind === 'build'
      ? 'Build it'
      : kind === 'end'
        ? 'Ended the plan'
        : [
            state.queue.length ? plural(state.queue.length, 'comment') : '',
            changed ? plural(changed, answered > changed ? 'changed answer' : 'answer') : '',
            text ? `“${text.length > 80 ? `${text.slice(0, 80)}…` : text}”` : '',
          ]
            .filter(Boolean)
            .join(' · ');
  change(root, name, (next) => {
    next.queue = [];
    next.sentAnswers = state.answers;
    next.outbox.push(delivery);
    next.status = kind === 'build' ? 'built' : kind === 'end' ? 'ended' : 'open';
    next.conversation.push({
      from: 'user',
      kind,
      summary,
      at: delivery.at,
      revision: state.revision,
      decided: state.decisions.flatMap((decision) => {
        const answer = answerLabel(decision, state.answers[decision.id]);
        return answer ? [{ id: decision.id, title: decision.title, answer }] : [];
      }),
      comments: state.queue,
      message: text,
    });
  });
  return delivery;
}

/** Hands the waiting deliveries over, removing them: each goes to one agent once. */
export function takeOutbox(root: string, name: string): Delivery[] {
  const state = readState(root, name);
  if (state.outbox.length === 0) return [];
  change(root, name, (next) => {
    next.outbox = [];
    // the agent goes off to work on it, unless it was told to stop
    next.taken = state.outbox.at(-1)!.kind === 'end' ? null : now();
  });
  return state.outbox;
}

export function reply(root: string, name: string, text: string): PlanState {
  requirePlan(root, name);
  const body = text.trim();
  if (!body) throw new PlannerError('an empty reply');
  const revision = syncRevision(root, name).revision;
  return change(root, name, (state) => {
    state.conversation.push({ from: 'agent', text: body, revision, at: now() });
    state.taken = null;
  });
}

export function setStatus(root: string, name: string, status: PlanState['status']): PlanState {
  requirePlan(root, name);
  return change(root, name, (state) => {
    state.status = status;
  });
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
