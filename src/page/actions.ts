// Everything that changes the page's state or talks to the server.
import { slideIn, slideOut, stay } from '../ui/motion.ts';
import { changedAnswers, hasAnswer } from '../shared/answers.ts';
import { RAIL_WIDTH, type Settings } from '../shared/settings.ts';
import { themeNamed } from '../shared/theme.ts';
import type {
  Answer,
  Answers,
  Comment,
  FromSdk,
  PlanSummary,
  PlanView,
  SendKind,
  Stamp,
  ToSdk,
} from '../shared/types.ts';
import { getState, update, type RailTab } from './store.ts';

const enc = encodeURIComponent;

/** A call to the server. Every change carries `x-planner`, which a plan's frame can't send. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? { 'x-planner': '1' } : { 'x-planner': '1', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? text;
    } catch {}
    throw new Error(message || `the server answered ${response.status}`);
  }
  return (await response.json()) as T;
}

/** Runs a change; its failure goes to the status bar instead of being lost. */
async function guard(work: () => Promise<unknown>): Promise<boolean> {
  try {
    await work();
    update({ error: null });
    return true;
  } catch (error) {
    update({ error: error instanceof Error ? error.message : String(error) });
    return false;
  }
}

const planPath = (name: string): string => `/api/plans/${enc(name)}`;
const agentReplies = (view: PlanView | null): number =>
  view?.state.conversation.filter((entry) => entry.from === 'agent').length ?? 0;

// ---- loading ----

let lastStamp = '';

/** The poll's turn: asks for the stamp, and reloads the list and the open plan when it moved. */
export async function checkStamp(): Promise<void> {
  try {
    const { stamp } = await api<Stamp>('GET', '/api/stamp');
    if (getState().gone) update({ gone: false });
    if (stamp === lastStamp) return;
    lastStamp = stamp;
    await refresh();
  } catch {
    update({ gone: true });
  }
}

export async function refresh(): Promise<void> {
  const plans = await api<PlanSummary[]>('GET', '/api/plans');
  let { name } = getState();
  if (!name || !plans.some((plan) => plan.name === name)) {
    const wanted = new URLSearchParams(location.search).get('plan');
    name = plans.find((plan) => plan.name === wanted)?.name ?? plans[0]?.name ?? null;
  }
  const view = name ? await api<PlanView>('GET', planPath(name)).catch(() => null) : null;
  const before = getState();
  const samePlan = Boolean(view && before.view && view.name === before.view.name);
  // a new reply from the agent: marked where the reader isn't looking
  const replied = samePlan && agentReplies(view) > agentReplies(before.view);
  update({
    plans,
    name: view ? name : null,
    view,
    answers: view?.state.answers ?? {},
    ...(samePlan && before.decisions.length > 0
      ? {}
      : { decisions: view?.state.decisions ?? [], defaults: view?.state.defaults ?? {} }),
    ...(replied && before.railTab !== 'chat' ? { chatUnseen: true } : {}),
    ...(replied && document.visibilityState === 'hidden' ? { tabUnseen: true } : {}),
  });
}

export function openPlan(name: string): void {
  if (getState().name === name) return;
  update({
    name,
    view: null,
    decisions: [],
    answers: {},
    defaults: {},
    pick: null,
    message: '',
    railTab: 'chat',
    changes: null,
  });
  history.replaceState(null, '', `?plan=${enc(name)}`);
  void guard(refresh);
}

/** This browser tab is in front again: what the agent said is seen. */
export function onVisible(): void {
  if (document.visibilityState === 'visible' && getState().tabUnseen) update({ tabUnseen: false });
}

// ---- the plan's frame ----

/** Where each plan was scrolled to, so a new revision opens where the reader was (a resource, not state). */
const scrolled = new Map<string, number>();

const frame = (): HTMLIFrameElement | null => document.querySelector<HTMLIFrameElement>('[data-part=frame]');

export function toSdk(message: ToSdk): void {
  frame()?.contentWindow?.postMessage(message, '*');
}

/** The theme the page is in, for the plan to wear too. */
export const currentTheme = () => themeNamed(getState().settings.theme);

export async function onFrameMessage(event: MessageEvent<FromSdk>): Promise<void> {
  const { view } = getState();
  if (!view || event.source !== frame()?.contentWindow) return;
  const message = event.data;
  const readOnly = closed(view);
  if (message.type === 'ready') {
    const ids = new Set(message.decisions.map((decision) => decision.id));
    // the reader's own answers, for the decisions the plan still has; its pre-picks are only defaults
    const answers = Object.fromEntries(Object.entries(view.state.answers).filter(([id]) => ids.has(id)));
    update({ decisions: message.decisions, defaults: message.answers, answers, changes: null });
    let previous: string | null = null;
    if (view.state.revision > 1) {
      const response = await fetch(`${planPath(view.name)}/revisions/${view.state.revision - 1}`);
      previous = response.ok ? await response.text() : null;
    }
    toSdk({
      type: 'init',
      answers: { ...message.answers, ...answers },
      readOnly,
      commenting: getState().commenting,
      scrollY: scrolled.get(view.name) ?? 0,
      previous,
      theme: currentTheme(),
    });
    if (!readOnly) await saveAnswers();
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
    update({ pick: { target: message.target, text: '' } });
    showRailTab('chat');
    if (!getState().settings.railOpen) togglePanel('rail');
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[name=pick-text]')?.focus());
  } else if (message.type === 'scroll') {
    scrolled.set(view.name, message.y);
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

/** Takes the plan's recommendation as the reader's answer. */
export async function acceptRecommendation(id: string): Promise<void> {
  const { defaults, answers } = getState();
  const recommended = defaults[id];
  if (recommended === undefined || !hasAnswer(recommended)) return;
  update({ answers: { ...answers, [id]: recommended } });
  await saveAnswers();
}

export function reveal(selector: string | null): void {
  if (selector) toSdk({ type: 'reveal', selector });
}

export function setCommenting(on: boolean): void {
  update({ commenting: on });
  toSdk({ type: 'commenting', on });
}

/** A built or ended plan takes nothing more until `lens-plan open` reopens it. */
export const closed = (view: PlanView | null): boolean =>
  view?.state.status === 'built' || view?.state.status === 'ended';

/** An answer picked in the rail: saved, and the plan's inputs follow. */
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

export function startEdit(id: string): void {
  const comment = getState().view?.state.queue.find((queued) => queued.id === id);
  if (comment) update({ editing: { id, text: comment.text } });
}

export const setEditText = (text: string): void => {
  const { editing } = getState();
  if (editing) update({ editing: { ...editing, text } });
};

export const cancelEdit = (): void => update({ editing: null });

export async function saveEdit(): Promise<void> {
  const { view, editing } = getState();
  if (!view || !editing) return;
  if (!editing.text.trim()) return removeComment(editing.id).then(cancelEdit);
  await guard(async () => {
    await api('PATCH', `${planPath(view.name)}/comments/${enc(editing.id)}`, { text: editing.text.trim() });
    update({ editing: null });
    await refresh();
  });
}

export function showRailTab(railTab: RailTab): void {
  update(railTab === 'chat' ? { railTab, chatUnseen: false } : { railTab });
}

// ---- comments and sends ----

export function setPickText(text: string): void {
  const { pick } = getState();
  if (pick) update({ pick: { ...pick, text } });
}

export const cancelPick = (): void => update({ pick: null });

export async function addComment(): Promise<void> {
  const { view, pick } = getState();
  if (!view || !pick || !pick.text.trim()) return;
  const name = view.name;
  await guard(async () => {
    await api<Comment>('POST', `${planPath(name)}/comments`, { target: pick.target, text: pick.text.trim() });
    update({ pick: null });
    await refresh();
  });
}

export async function removeComment(id: string): Promise<void> {
  const { view } = getState();
  if (!view) return;
  await guard(async () => {
    await api('DELETE', `${planPath(view.name)}/comments/${enc(id)}`);
    await refresh();
  });
}

export const setMessage = (message: string): void => update({ message });

/** What Send feedback would send: nothing when there's no comment, answer or message. */
export function hasFeedback(): boolean {
  const { view, message, decisions, answers } = getState();
  return (
    (view?.state.queue.length ?? 0) > 0 ||
    Boolean(message.trim()) ||
    changedAnswers(decisions, answers, view?.state.sentAnswers ?? {}).length > 0
  );
}

export async function send(kind: SendKind): Promise<void> {
  const { view, busy, message } = getState();
  if (!view || busy) return;
  if (kind === 'feedback' && !hasFeedback()) return;
  update({ busy: true, confirm: null });
  const sent = await guard(async () => {
    await api('POST', `${planPath(view.name)}/send`, { kind, message });
    update({ message: '', pick: null });
    await refresh();
  });
  update({ busy: false });
  // what was sent, and the agent's answer to it, are in Chat
  if (sent && kind !== 'end') showRailTab('chat');
}

export const askConfirm = (confirm: 'build' | 'end' | null): void => update({ confirm });

export async function copyPlanPath(): Promise<void> {
  const { view } = getState();
  if (view) await guard(() => navigator.clipboard.writeText(view.file));
}

// ---- settings: the theme and the rail ----

export async function saveSettings(change: Partial<Settings>): Promise<void> {
  update((state) => ({ settings: { ...state.settings, ...change } }));
  await guard(async () => {
    const settings = await api<Settings>('POST', '/api/settings', change);
    update({ settings });
  });
}

export function pickTheme(theme: string): void {
  void saveSettings({ theme });
}

/** Opens or closes the rail, sliding it as lens's Ask rail does. */
export function togglePanel(panel: 'rail'): void {
  const element = document.getElementById(panel);
  // pressed again while it slides out: it stays
  if (stay(element)) return;
  if (getState().settings.railOpen) return slideOut(element, 'right', () => void saveSettings({ railOpen: false }));
  void saveSettings({ railOpen: true });
  // after React has drawn it
  requestAnimationFrame(() => slideIn(document.getElementById(panel), 'right'));
}

export const railWidthAt = (event: PointerEvent, panel: HTMLElement): number =>
  Math.round(Math.min(RAIL_WIDTH.max, Math.max(RAIL_WIDTH.min, panel.getBoundingClientRect().right - event.clientX)));
