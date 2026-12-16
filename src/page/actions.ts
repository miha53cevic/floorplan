// Everything that changes the page's state or talks to the server.
import { flushSync } from 'react-dom';
import {
  crossFade,
  dropAway,
  flip,
  flyInto,
  foldInto,
  launch,
  places,
  sinkAway,
  slideIn,
  slideOut,
  stay,
} from '../ui/motion.ts';
import { cssPx } from '../ui/zoom.ts';
import { changedAnswers, hasAnswer } from '../shared/answers.ts';
import { MAX_ATTACHMENT_BYTES, tooBig } from '../shared/attachments.ts';
import { shiftSpans } from '../shared/voice.ts';
import { DEFAULT_SETTINGS, clampDrawerWidth, steppedZoom, type Settings } from '../shared/settings.ts';
import { isClosed } from '../shared/status.ts';
import { ago, issueUrl, reportBody, reportTitle, type ErrorWhere, type ReportEnv } from '../shared/report.ts';
import { errorOf } from '../shared/text.ts';
import { themeNamed } from '../shared/theme.ts';
import type {
  Answer,
  Answers,
  ClearKindInfo,
  ClearScope,
  Comment,
  FromSdk,
  PlanSummary,
  PlanView,
  SendKind,
  Stamp,
  ToSdk,
} from '../shared/types.ts';
import { getState, update, type DrawerTab, type PageState, type ReportForm, type VoiceBox } from './store.ts';
import { addTiming, frameReady as timeFrameReady, timeLoad } from './timings.ts';

const enc = encodeURIComponent;

/** A call to the server. Every change carries `x-planner`, which a plan's frame can't send. */
export async function api<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method,
    signal,
    headers: body === undefined ? { 'x-planner': '1' } : { 'x-planner': '1', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await errorOf(response));
  return (await response.json()) as T;
}

/** Runs a change; its failure goes to the banner instead of being lost. */
async function guard(work: () => Promise<unknown>): Promise<boolean> {
  try {
    await work();
    update({ error: null });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    update({ error: message });
    recordError('save', error);
    return false;
  }
}

const planPath = (name: string): string => `/api/plans/${enc(name)}`;
const agentReplies = (view: PlanView | null): number =>
  view?.state.conversation.filter((entry) => entry.from === 'agent').length ?? 0;

// ---- loading ----

let lastStamp = '';
/** The bundle this page runs (the server's `build`, handed over in #planner-data) */
let pageBuild = '';
export const setPageBuild = (build: string): void => {
  pageBuild = build;
};
/**
 * From a checkout the server rebuilds the page when its sources change: a page on an older build
 * reloads, but not over a message or a comment being written (it waits for the next stamp).
 */
function reloadIfRebuilt(build: string | undefined): boolean {
  if (!build || !pageBuild || build === pageBuild) return false;
  const { message, pick, editing, voice } = getState();
  // nor over a take being recorded or transcribed
  if (message.trim() || pick?.text.trim() || editing || voice.phase !== 'idle') return false;
  // the reload keeps where each plan was scrolled to, so the reader isn't put back at the top
  history.replaceState({ ...history.state, scrolled: Object.fromEntries(scrolled) }, '');
  location.reload();
  return true;
}
// the held stamp names the plan this tab shows (so the agent's `reply` knows whether anyone sees
// it); switching plans asks again at once under the new name
let heldStamp: AbortController | null = null;

/**
 * Asks for the stamp, and reloads the list and the open plan when it moved. `held`: the server
 * answers only once it differs from the last one seen (or after a while), so a change shows at once.
 */
export async function checkStamp(held = false): Promise<boolean> {
  try {
    const query = new URLSearchParams();
    if (held && lastStamp) query.set('since', lastStamp);
    const plan = getState().name ?? new URLSearchParams(location.search).get('plan');
    if (plan) query.set('plan', plan);
    const controller = new AbortController();
    if (held) heldStamp = controller;
    const {
      stamp,
      build,
      update: newRelease,
    } = await api<Stamp>('GET', `/api/stamp?${query}`, undefined, controller.signal).catch(
      (error): Partial<Stamp> & { stamp: string } => {
        if (controller.signal.aborted) return { stamp: lastStamp };
        throw error;
      },
    );
    if (reloadIfRebuilt(build)) return true;
    if (getState().gone) update({ gone: false });
    // in every answer, the stamp moved or not: another repository's server may have done the day's check
    if (newRelease !== undefined && newRelease !== getState().newRelease) update({ newRelease });
    if (stamp === lastStamp) return true;
    lastStamp = stamp;
    await refresh();
    return true;
  } catch {
    update({ gone: true });
    return false;
  }
}

/** The page's watch on the server: a held stamp, asked again as soon as it answers; a second's pause when it's gone. */
export async function watchStamp(): Promise<void> {
  for (;;) {
    if (!(await checkStamp(true))) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

export async function refresh(again = true): Promise<void> {
  const plans = await api<PlanSummary[]>('GET', '/api/plans');
  let { name } = getState();
  if (!name || !plans.some((plan) => plan.name === name)) {
    const wanted = new URLSearchParams(location.search).get('plan');
    name = plans.find((plan) => plan.name === wanted)?.name ?? plans[0]?.name ?? null;
  }
  const view = name ? await api<PlanView>('GET', planPath(name)).catch(() => null) : null;
  // the plan went between the list and its own request (cleared, deleted): the next list won't have it
  if (name && !view && again) return refresh(false);
  const before = getState();
  const samePlan = Boolean(view && before.view && view.name === before.view.name);
  // a new reply from the agent: marked where the reader isn't looking
  const replies = samePlan ? agentReplies(view) - agentReplies(before.view) : 0;
  const replied = replies > 0;
  // the dock's peek counts the replies the chat didn't show as they came
  const chatShown = before.settings.railOpen && before.drawerTab === 'chat';
  update({
    plans,
    loaded: true,
    name: view ? name : null,
    view,
    // the page is the only writer of answers: the server's are read when a plan is first shown, and after that
    // a refresh never puts older ones back over a pick
    answers: samePlan ? before.answers : (view?.state.answers ?? {}),
    // once the plan's SDK has said what it has, those stand: a view fetched before its reload would put back
    // decisions the new revision removed
    ...(samePlan && before.decisionsRead
      ? {}
      : { decisions: view?.state.decisions ?? [], defaults: view?.state.defaults ?? {} }),
    ...(replied && !chatShown ? { unseenReplies: before.unseenReplies + replies } : {}),
    ...(samePlan ? {} : { unseenReplies: 0 }),
    ...(replied && document.visibilityState === 'hidden' ? { tabUnseen: true } : {}),
  }); // the first answer: the page is on screen with what it shows
  // a reply to read peeks over the composer: a folded one comes back up for it
  if (replied && !chatShown) unfoldDock();
  if (!before.loaded) timeLoad(view ? `${view.name} rev ${view.state.revision}` : 'no plan');
}

/**
 * Switches to another plan. What's shown stays until the new plan arrives (refresh swaps it whole),
 * and its frame until the new one is ready (PlanFrame): no empty pane, no drawer that comes and goes.
 */
export function openPlan(name: string): void {
  if (getState().name === name) return;
  // a take in progress would land in the other plan's message: the reader says first (ConfirmDialog)
  if (getState().voice.phase !== 'idle') {
    update({ confirm: 'voice', pendingPlan: name });
    return;
  }
  update({
    name,
    pick: null,
    editing: null,
    message: '',
    marks: null,
    openMark: null,
    dictated: {},
    drawerTab: 'chat',
    changes: null,
    decisionsRead: false,
  });
  history.replaceState(null, '', `?plan=${enc(name)}`);
  heldStamp?.abort();
  void guard(refresh);
}

/** This browser tab is in front again: what the agent said is seen. */
export function onVisible(): void {
  if (document.visibilityState === 'visible' && getState().tabUnseen) update({ tabUnseen: false });
}

// ---- the plan's frame ----

/**
 * Where each plan was scrolled to, so a new revision opens where the reader was (a resource, not
 * state). A rebuilt page's reload hands it over in `history.state` (reloadIfRebuilt).
 */
const scrolled = new Map<string, number>(
  Object.entries((history.state as { scrolled?: Record<string, unknown> } | null)?.scrolled ?? {}).flatMap(
    ([name, y]): [string, number][] => (typeof y === 'number' && Number.isFinite(y) ? [[name, y]] : []),
  ),
);

const frame = (): HTMLIFrameElement | null => document.querySelector<HTMLIFrameElement>('[data-part=frame]');

export function toSdk(message: ToSdk): void {
  frame()?.contentWindow?.postMessage(message, '*');
}

/** The theme the page is in, for the plan to wear too. */
export const currentTheme = () => themeNamed(getState().settings.theme);

/** A message from the open plan's frame (not a frame on its way out, nor anything else). */
export const fromPlan = (event: MessageEvent): boolean =>
  getState().view !== null && event.source === frame()?.contentWindow;

/**
 * The revision to mark changes against, and the plan's file as it is now, which is what the frame shows (sdk.ts
 * markChanged). Saved since the last revision (mid-round): everything since the agent's last reply; not: that whole
 * round, against the one before.
 */
async function changeTexts(
  name: string,
  revision: number,
  edited: boolean,
): Promise<{ previous: string | null; current: string | null }> {
  const since = edited ? revision : revision - 1;
  if (since < 1) return { previous: null, current: null };
  const text = async (url: string) => {
    const response = await fetch(url);
    return response.ok ? await response.text() : null;
  };
  const [previous, current] = await Promise.all([
    text(`${planPath(name)}/revisions/${since}`),
    text(`/plan/${encodeURIComponent(name)}.html`),
  ]);
  return { previous, current };
}

export async function onFrameMessage(event: MessageEvent<FromSdk>): Promise<void> {
  const { view } = getState();
  if (!view || !fromPlan(event)) return;
  const message = event.data;
  const readOnly = closed(view);
  if (message.type === 'ready') {
    const ids = new Set(message.decisions.map((decision) => decision.id));
    // the reader's own answers, for the decisions the plan still has; its pre-picks are only defaults. The page's
    // own, not the view's: a pick is there at once, the view only once a refresh brings it back (and a reload in
    // between would save the older answers over it)
    const answers = Object.fromEntries(Object.entries(getState().answers).filter(([id]) => ids.has(id)));
    update({ decisions: message.decisions, decisionsRead: true, defaults: message.answers, answers, changes: null });
    // the frame stays unseen until it has applied these and painted (PlanFrame)
    const { previous, current } = await changeTexts(view.name, view.state.revision, view.edited);
    toSdk({
      type: 'init',
      // the reader's own: the plan shows its pre-picks as recommendations (sdk.ts markRecommended)
      answers,
      readOnly,
      commenting: getState().commenting,
      scrollY: scrolled.get(view.name) ?? 0,
      previous,
      current,
      theme: currentTheme(),
    });
    pinsToSdk();
    if (!readOnly) await saveAnswers();
  } else if (message.type === 'painted') {
    // set up and drawn: PlanFrame shows it now, never before
    const key = frame()?.dataset.key ?? null;
    update({ frameReady: key });
    timeFrameReady(key ?? '', `${view.name} rev ${view.state.revision}`);
  } else if (message.type === 'answers' && !readOnly) {
    const answers: Answers = { ...getState().answers };
    for (const id of message.changed) {
      const answer = message.answers[id];
      if (answer === undefined) delete answers[id];
      else answers[id] = answer;
    }
    update({ answers });
    await saveAnswers();
  } else if (message.type === 'pick' && !readOnly) {
    // an edit under way is saved first, so nothing typed is lost; then the composer takes the new comment
    if (getState().editing) await saveEdit();
    update((state) => ({ pick: { target: message.target, text: '' }, ...dropTake(state, 'pick') }));
    focusComposer('pick-text');
  } else if (message.type === 'comment-edit' && !readOnly) {
    // a pin clicked: its comment in the composer, its row shown; an edit in progress is kept first, as a pick does
    const editing = getState().editing;
    if (editing && editing.id !== message.id) await saveEdit();
    startEdit(message.id);
    setTrayOpen(true);
  } else if (message.type === 'scroll') {
    scrolled.set(view.name, message.y);
  } else if (message.type === 'timing') {
    addTiming({ side: 'plan', name: message.name, ms: message.ms, detail: message.detail });
  } else if (message.type === 'changes') {
    update({ changes: { count: message.count, at: -1 } });
  }
}

/** Steps to the next (1) or previous (-1) changed block, wrapping at either end; 0 goes to the first. */
export function stepChange(by: -1 | 0 | 1): void {
  const { changes } = getState();
  if (!changes || changes.count === 0) return;
  const at =
    by === 0
      ? 0
      : changes.at < 0
        ? by > 0
          ? 0
          : changes.count - 1
        : (changes.at + by + changes.count) % changes.count;
  update({ changes: { ...changes, at } });
  toSdk({ type: 'step', index: at });
}

async function saveAnswers(): Promise<void> {
  const { view, decisions, answers, defaults } = getState();
  if (!view) return;
  await guard(() => api('POST', `${planPath(view.name)}/answers`, { decisions, answers, defaults }));
}

/** The queued comments, as the plan's pins (sdk.ts drawPins): sent whenever they or the one being edited change. */
export function pinsToSdk(): void {
  const { view, editing } = getState();
  const queue = view && !closed(view) ? view.state.queue : [];
  const pins = queue.flatMap((comment, at) =>
    comment.target.selector
      ? [
          {
            id: comment.id,
            n: at + 1,
            selector: comment.target.selector,
            label: comment.target.label,
            text: comment.text,
          },
        ]
      : [],
  );
  toSdk({ type: 'comments', pins, editing: editing?.id ?? null });
}

/** Focuses the composer's box once React has drawn it in its new mode. */
function focusComposer(name: 'message' | 'pick-text' | 'edit-text'): void {
  unfoldDock();
  requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`[name=${name}]`)?.focus());
}

export function reveal(selector: string | null): void {
  if (selector) toSdk({ type: 'reveal', selector });
}

export function setCommenting(on: boolean): void {
  if (on) unfoldDock();
  update({ commenting: on });
  toSdk({ type: 'commenting', on });
}

/** A built or ended plan takes nothing more until `floorplan open` reopens it. */
export const closed = (view: PlanView | null): boolean => isClosed(view?.state.status);

/** An answer picked in the drawer: saved, and the plan's inputs follow. */
export async function setAnswer(id: string, answer: Answer | undefined): Promise<void> {
  const { view } = getState();
  if (!view || closed(view)) return;
  const answers: Answers = { ...getState().answers };
  if (answer === undefined || !hasAnswer(answer)) delete answers[id];
  else answers[id] = answer;
  update({ answers });
  toSdk({ type: 'answers', answers });
  await saveAnswers();
}

/** A queued comment, from its pin or its row in the composer's list, opens in the composer to edit; a new one being written is dropped. */
export function startEdit(id: string): void {
  const comment = getState().view?.state.queue.find((queued) => queued.id === id);
  if (!comment) return;
  const hadPick = getState().pick !== null;
  update((state) => ({
    editing: { id, text: comment.text },
    pick: null,
    attachRefused: null,
    ...dropTake(state, 'edit', 'pick'),
  }));
  if (hadPick) void dropPickAttachments();
  focusComposer('edit-text');
}

export const setEditText = (text: string): void => {
  const { editing } = getState();
  if (editing) update({ editing: { ...editing, text }, ...shiftMarks('edit', editing.text, text) });
};

export const cancelEdit = (): void =>
  update((state) => ({ editing: null, attachRefused: null, ...dropTake(state, 'edit') }));

export async function saveEdit(): Promise<void> {
  const { view, editing } = getState();
  if (!view || !editing) return;
  if (!editing.text.trim()) return removeComment(editing.id);
  await guard(async () => {
    await api('PATCH', `${planPath(view.name)}/comments/${enc(editing.id)}`, {
      text: editing.text.trim(),
      dictated: getState().dictated.edit === true,
    });
    update((state) => ({ editing: null, ...dropTake(state, 'edit') }));
    await refresh();
  });
}

// ---- the drawer: Chat or Decisions, over the plan ----

const drawer = (): HTMLElement | null => document.getElementById('drawer');

/** Opens the drawer on a side (or switches to it); the chat shown, its replies are seen. */
export function showDrawer(side: DrawerTab): void {
  const opening = !getState().settings.railOpen;
  update(side === 'chat' ? { drawerTab: side, unseenReplies: 0 } : { drawerTab: side });
  if (!opening) return;
  void saveSettings({ railOpen: true });
  // after React has drawn it
  requestAnimationFrame(() => slideIn(drawer(), 'right'));
}

/** Closes the drawer, sliding it out. */
export function closeDrawer(): void {
  if (!getState().settings.railOpen) return;
  const element = drawer();
  // pressed again while it slides out: it stays
  if (stay(element)) return;
  slideOut(element, 'right', () => void saveSettings({ railOpen: false }));
}

/** 1 and 2, and the top bar's pair: a side opens the drawer on it, or closes it when it's the one shown. */
export function toggleDrawer(side: DrawerTab): void {
  const { settings, drawerTab } = getState();
  if (settings.railOpen && drawerTab === side) closeDrawer();
  else showDrawer(side);
}

/** [ and ], and the edge's keys: the drawer narrower or wider, within its limits, saved. */
export function setDrawerWidth(width: number): void {
  const railWidth = clampDrawerWidth(width);
  if (railWidth !== getState().settings.railWidth) void saveSettings({ railWidth });
}

export const resizeDrawer = (by: number): void => setDrawerWidth(getState().settings.railWidth + by);

/**
 * h, a click on the agent's tab, and a click on the dock's handle: the composer hops and drops past the pane's bottom
 * edge, leaving a see-through handle there, or comes back up. Saved.
 */
export function toggleDock(): void {
  if (getState().settings.dockFolded) unfoldDock();
  else foldDock();
}

function foldDock(): void {
  const column = document.querySelector('[data-part="dock-column"]');
  const pane = document.querySelector('[data-part="pane"]');
  const save = () => void saveSettings({ dockFolded: true });
  if (!column || !pane) return save();
  // past the bottom edge, with room for the card's shadow
  dropAway(column, cssPx(pane.getBoundingClientRect().bottom - column.getBoundingClientRect().top) + 8, save);
}

/** What needs the composer (writing to the agent, commenting, a reply to read) brings it back: the handle sinks first. */
function unfoldDock(): void {
  if (!getState().settings.dockFolded) return;
  sinkAway(document.querySelector('[data-part="dock-sheet"]'), () => void saveSettings({ dockFolded: false }));
}

/** The peek's ×: the replies stay in the chat, the notice goes. */
export const dismissPeek = (): void => update({ unseenReplies: 0 });

/**
 * Where the agent's tab last stood, on screen: what a reply grows out of and folds back into. And whether the
 * tab that mounts next is a reply folding back (it's in place already, so it doesn't rise in).
 */
export const tabPlace: { box: { left: number; width: number; height: number } | null; folded: boolean } = {
  box: null,
  folded: false,
};

/**
 * The reply card folds back into the agent's tab: the reply is dismissed at once (the tab mounts under the card's
 * copy, to morph into), and `after` runs once the fold has landed (the chat opens then, so the dock holds still).
 */
export function foldPeek(after?: () => void): void {
  const card = document.querySelector('[data-part="reply-peek"]');
  if (!card) {
    dismissPeek();
    return after?.();
  }
  foldInto(
    card,
    () => {
      tabPlace.folded = true;
      dismissPeek();
    },
    () => document.querySelector<HTMLElement>('[data-part="status"]'),
    after,
  );
}

export const setTrayOpen = (trayOpen: boolean): void => update({ trayOpen });

// ---- comments and sends ----

export function setPickText(text: string): void {
  const { pick } = getState();
  if (pick) update({ pick: { ...pick, text }, ...shiftMarks('pick', pick.text, text) });
}

export const cancelPick = (): void => {
  update((state) => ({ pick: null, attachRefused: null, ...dropTake(state, 'pick') }));
  void dropPickAttachments();
};

/** Typing in a box with a take's marks: the marks after the edit move, one it went through goes */
function shiftMarks(box: VoiceBox, before: string, after: string): Partial<PageState> {
  const { marks, openMark } = getState();
  if (marks?.box !== box || before === after) return {};
  const list = shiftSpans(marks.list, before, after);
  return {
    marks: list.length ? { box, list } : null,
    openMark: list.some((mark) => mark.id === openMark) ? openMark : null,
  };
}

/** Boxes sent, added or closed: their take's marks and their dictated flags go */
function dropTake(state: PageState, ...boxes: VoiceBox[]): Partial<PageState> {
  const dictated = { ...state.dictated };
  for (const box of boxes) delete dictated[box];
  return state.marks && boxes.includes(state.marks.box) ? { marks: null, openMark: null, dictated } : { dictated };
}

export async function addComment(): Promise<void> {
  const { view, pick } = getState();
  if (!view || !pick || !pick.text.trim()) return;
  const name = view.name;
  await guard(async () => {
    await api<Comment>('POST', `${planPath(name)}/comments`, {
      target: pick.target,
      text: pick.text.trim(),
      dictated: getState().dictated.pick === true,
    });
    update((state) => ({ pick: null, attachRefused: null, ...dropTake(state, 'pick') }));
    await refresh();
  });
}

/** The tray's comments and the composer under them: what moves when a comment leaves. */
const trayRows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-part="queued-comment"]')];
const trayKey = (element: HTMLElement): string | undefined => element.dataset.commentId;

export async function removeComment(id: string): Promise<void> {
  const { view } = getState();
  if (!view) return;
  await guard(async () => {
    await api('DELETE', `${planPath(view.name)}/comments/${enc(id)}`);
    // the comment being edited goes with its edit, however it was removed; the message stays as typed
    if (getState().editing?.id === id) cancelEdit();
    const before = places(trayRows(), trayKey);
    await refresh();
    // drawn now, so the rest close the gap from where they stood and the removed one drops away
    flushSync(() => {});
    flip(trayRows(), trayKey, before, document.querySelector<HTMLElement>('[data-part="comment-ghosts"]'));
  });
}

// ---- attachments: uploaded as they're attached, so the browser keeps none of them ----

/** Where the composer's attachments go: the message's, the new comment's, or straight onto the comment being edited */
export type AttachTo = 'message' | 'pick' | { comment: string };

/** The composer's mode as an attachment target */
export function attachTarget(): AttachTo {
  const { editing, pick } = getState();
  return editing ? { comment: editing.id } : pick ? 'pick' : 'message';
}

/** An attachment's file, as the page shows it (an image's thumbnail and lightbox, any other file's download) */
export const attachmentUrl = (name: string, id: string): string => `${planPath(name)}/attachments/${enc(id)}`;

/** Files pasted, dropped or picked: each up to the limit is uploaded, one by one; the box says what was too big. */
export async function attachFiles(files: File[], to: AttachTo = attachTarget()): Promise<void> {
  const { view } = getState();
  if (!view || closed(view) || !files.length) return;
  const big = files.filter((file) => file.size > MAX_ATTACHMENT_BYTES);
  update({ attachRefused: big.length ? tooBig(big) : null });
  const query = typeof to === 'string' ? `for=${to}` : `comment=${enc(to.comment)}`;
  await guard(async () => {
    for (const file of files.filter((one) => one.size <= MAX_ATTACHMENT_BYTES)) {
      const response = await fetch(`${planPath(view.name)}/attachments?${query}`, {
        method: 'POST',
        headers: {
          'x-planner': '1',
          'content-type': file.type || 'application/octet-stream',
          'x-filename': enc(file.name || 'pasted'),
        },
        body: file,
      });
      if (!response.ok) throw new Error(await errorOf(response));
    }
    await refresh();
  });
}

export async function removeAttachment(id: string): Promise<void> {
  const { view } = getState();
  if (!view) return;
  await guard(async () => {
    await api('DELETE', attachmentUrl(view.name, id));
    await refresh();
  });
}

/** The comment being written is dropped: what was attached to it goes too */
async function dropPickAttachments(): Promise<void> {
  const picks = getState().view?.state.attachments.filter((pending) => pending.for === 'pick') ?? [];
  for (const pending of picks) await removeAttachment(pending.id);
}

export const dismissRefused = (): void => update({ attachRefused: null });
export const openLightbox = (url: string): void => update({ lightbox: url });
export const closeLightbox = (): void => update({ lightbox: null });

export const setMessage = (message: string): void =>
  update({ message, ...shiftMarks('message', getState().message, message) });

/** What Send feedback would send: nothing when there's no comment, answer or message. */
export function hasFeedback({ view, message, decisions, answers }: PageState): boolean {
  return (
    (view?.state.queue.length ?? 0) > 0 ||
    Boolean(message.trim()) ||
    (view?.state.attachments ?? []).some((pending) => pending.for === 'message') ||
    changedAnswers(decisions, answers, view?.state.sentAnswers ?? {}).length > 0
  );
}

export async function send(kind: SendKind): Promise<void> {
  const { view, busy, message } = getState();
  if (!view || busy) return;
  if (kind === 'feedback' && !hasFeedback(getState())) return;
  update({ busy: true, confirm: null });
  // a reply showing is answered by this: its card folds back into the tab, and the send flies to where the tab
  // stands under it (on the card's bottom edge)
  const peek = document.querySelector('[data-part="reply-peek"]')?.getBoundingClientRect();
  const tab = peek && tabPlace.box;
  if (getState().unseenReplies > 0) foldPeek();
  // what goes with it (the message, the chips) flies into the agent's tab; the message stays hidden in the box,
  // and is back (emptied, or as typed if it failed) once through
  flyInto(
    [
      document.querySelector('[data-part="composer"] textarea[name="message"]'),
      ...document.querySelectorAll('[data-part="send-chips"] > *'),
    ],
    peek && tab
      ? new DOMRect(tab.left, peek.bottom - tab.height, tab.width, tab.height)
      : document.querySelector('[data-part="status"]'),
  );
  const back = launch(
    document.querySelector('[data-part="composer"] textarea[name="message"]'),
    document.querySelector('[data-part="send"] svg'),
  );
  // a comment being written with no text yet isn't sent: what was attached to it goes with it
  const hadPick = getState().pick !== null;
  const sent = await guard(async () => {
    await api('POST', `${planPath(view.name)}/send`, { kind, message, dictated: getState().dictated.message === true });
    update((state) => ({ message: '', pick: null, attachRefused: null, ...dropTake(state, 'message', 'pick') }));
    await refresh();
    if (hadPick) await dropPickAttachments();
  });
  update({ busy: false });
  back();
  // what was sent, and the agent's answer to it, are in Chat: an open drawer turns to it
  if (sent && kind !== 'end' && getState().settings.railOpen) showDrawer('chat');
}

export const askConfirm = (confirm: 'build' | 'end' | null): void => update({ confirm, pendingPlan: null });

/** The Build it dialog's Answer: to the decision, in the Decisions tab and in the plan. */
export function answerDecision(id: string): void {
  askConfirm(null);
  showDrawer('decisions');
  reveal(`[data-decision="${CSS.escape(id)}"]`);
  requestAnimationFrame(() =>
    document.querySelector(`[data-decision-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }),
  );
}

/** ⋯ → Export plan: the browser downloads the plan as one self-contained file (cli/export.ts). */
export function exportPlan(): void {
  const { view } = getState();
  if (!view) return;
  const link = document.createElement('a');
  link.href = `/api/plans/${encodeURIComponent(view.name)}/export`;
  link.download = `${view.name}.html`;
  link.click();
}

// ---- settings: the theme and the drawer ----

export async function saveSettings(change: Partial<Settings>): Promise<void> {
  update((state) => ({ settings: { ...state.settings, ...change } }));
  await guard(async () => {
    const settings = await api<Settings>('POST', '/api/settings', change);
    update({ settings });
  });
}

/** A theme picked: the page cross-fades into it, the plan repainting inside the fade. */
export function pickTheme(theme: Settings['theme']): void {
  crossFade(() => flushSync(() => update((state) => ({ settings: { ...state.settings, theme } }))));
  void saveSettings({ theme });
}

/** The drawer's width for the pointer: measured on screen, set in CSS px (they differ once the page is zoomed). */
export const drawerWidthAt = (event: PointerEvent, panel: HTMLElement): number =>
  clampDrawerWidth(cssPx(panel.getBoundingClientRect().right - event.clientX));

/** The page's size a step bigger (1) or smaller (-1), or back to 100% (0). */
export function stepZoom(by: -1 | 0 | 1): void {
  const uiZoom = by === 0 ? DEFAULT_SETTINGS.uiZoom : steppedZoom(getState().settings.uiZoom, by);
  if (uiZoom !== getState().settings.uiZoom) void saveSettings({ uiZoom });
}

/** Plans' mocks mount real components first, or fit the decision (the default): read by `floorplan guide`. */
export function setLiveMocks(liveMocks: boolean): void {
  void saveSettings({ liveMocks });
}

export function setUpdateCheck(updateCheck: boolean): void {
  void saveSettings({ updateCheck });
}

/** The ⋯ menu's update item: the command goes to the clipboard, as running it would stop this page's server */
export async function copyUpdateCommand(): Promise<void> {
  await guard(() => navigator.clipboard.writeText('floorplan update'));
}

// ---- the keys' actions (keys.ts) ----

/** To the composer, in whatever it's writing now. */
export function focusMessage(): void {
  const { pick, editing } = getState();
  focusComposer(editing ? 'edit-text' : pick ? 'pick-text' : 'message');
}

export const showKeys = (keysOpen: boolean): void => update({ keysOpen });

// ---- clear saved data (cli/clear.ts) ----

/** ⋯ → Clear saved data…: what each kind holds now, for the plan this tab shows. */
export async function openClear(): Promise<void> {
  const { name } = getState();
  await guard(async () => {
    const query = name ? `?plan=${enc(name)}` : '';
    const kinds = await api<ClearKindInfo[]>('GET', `/api/clear${query}`);
    update({ clearInfo: { kinds, opened: Date.now() } });
  });
}

export const closeClear = (): void => update({ clearInfo: null });

/** Clears the picked kinds; the open plan cleared, the tab moves to the newest one left. */
export async function clearData(picks: Record<string, ClearScope>): Promise<void> {
  const { name } = getState();
  if (getState().busy) return;
  update({ busy: true });
  const cleared = await guard(async () => {
    await api('POST', '/api/clear', { plan: name, picks });
    await refresh();
  });
  update({ busy: false, ...(cleared ? { clearInfo: null } : {}) });
  const now = getState().name;
  if (cleared && now !== name) history.replaceState(history.state, '', now ? `?plan=${enc(now)}` : location.pathname);
}

/** ⌘↵: a comment being written goes in first, an edit is saved, then everything is sent. */
export async function sendNow(): Promise<void> {
  if (getState().editing) await saveEdit();
  if (getState().pick?.text.trim()) await addComment();
  await send('feedback');
}

// ---- reports (⋯ → Report an issue…, the banner's and the crash panel's Report it) ----

/** Keeps the page's last error for a report, with when and where it happened. */
export function recordError(where: ErrorWhere, error: unknown): void {
  const message = error instanceof Error ? error.message || error.name : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  update({ lastError: { message, ...(stack && { stack }), at: Date.now(), where } });
}

/** What the server says for a report; null when it can't be asked (the report goes without it) */
async function loadReportEnv(): Promise<ReportEnv | null> {
  try {
    return await api<ReportEnv>('GET', '/api/report');
  } catch {
    return null;
  }
}

export function openReport(): void {
  const opened = Date.now();
  update({ report: { opened, env: null, what: '', include: { error: true, env: true, log: false } } });
  void loadReportEnv().then((env) => {
    const { report } = getState();
    // still the same opening
    if (report?.opened === opened) update({ report: { ...report, env } });
  });
}

/** A change to the open report's form */
export function editReport(
  change: Partial<Pick<ReportForm, 'what'>> & { include?: Partial<ReportForm['include']> },
): void {
  const { report } = getState();
  if (!report) return;
  update({
    report: {
      ...report,
      ...(change.what !== undefined && { what: change.what }),
      include: { ...report.include, ...change.include },
    },
  });
}

/** The open report's issue body: the form, the page's last error and what the server said */
export function reportText(state: PageState): string {
  const report = state.report;
  if (!report) return '';
  const { include, env } = report;
  return reportBody({
    what: report.what,
    error: include.error ? state.lastError : null,
    env: include.env ? env : null,
    browser: navigator.userAgent,
    log: include.log ? (env?.log ?? null) : null,
  });
}

export const closeReport = (): void => update({ report: null });

/** “2 min ago”, for the dialog's error row */
export const errorAgo = (at: number): string => ago(at, Date.now());

/**
 * Opens the report as a new issue on github.com, in a new tab. A body too long for the link goes on the clipboard
 * first. Returns the link, for the dialog to show in case a blocker stopped the tab.
 */
export async function openIssue(what: string, body: string): Promise<string> {
  const { url, fits } = issueUrl(reportTitle(what), body);
  // opened before the clipboard's await, while the click still counts as the reader's
  window.open(url, '_blank', 'noopener');
  if (!fits) await navigator.clipboard?.writeText(body).catch(() => undefined);
  return url;
}

/**
 * The crash panel's Report it: the page is gone, so no dialog. The tab opens at once (a blank one, while the click
 * counts), then goes to the issue once the server has said what it knows.
 */
export async function reportCrash(error: Error): Promise<void> {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  const env = await loadReportEnv();
  const what = `The planner crashed: ${error.message || error.name}`;
  const body = reportBody({
    what,
    error: {
      message: error.message || error.name,
      ...(error.stack && { stack: error.stack }),
      at: Date.now(),
      where: 'render',
    },
    env,
    browser: navigator.userAgent,
  });
  const { url, fits } = issueUrl(reportTitle(what), body);
  if (!fits) await navigator.clipboard?.writeText(body).catch(() => undefined);
  if (tab) tab.location.href = url;
  else window.open(url, '_blank', 'noopener');
}
