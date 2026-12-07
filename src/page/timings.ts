// Timings (cli/timings.ts keeps them): the page measures its own steps, each until the browser has
// painted what it changed, takes its plan's SDK's as they come, and posts them to the server in
// batches. A debugging aid: a post that fails loses those timings and nothing else.
import { api } from './actions.ts';

type PageTiming = { side: 'page' | 'plan'; name: string; ms: number; detail?: string };

/** Steps are posted together, this long after the last one */
const POST_AFTER_MS = 1000;

// an outbox and its timer: nothing renders from them
let outbox: PageTiming[] = [];
let postTimer: ReturnType<typeof setTimeout> | null = null;

const round = (ms: number): number => Math.round(ms * 10) / 10;

export function addTiming(timing: PageTiming): void {
  outbox.push({ ...timing, ms: round(timing.ms) });
  if (postTimer) clearTimeout(postTimer);
  postTimer = setTimeout(post, POST_AFTER_MS);
}

function post(): void {
  postTimer = null;
  const timings = outbox.splice(0, 100);
  if (timings.length > 0) api('POST', '/api/timings', { timings }).catch(() => {});
}

/** Runs `then` once the browser has painted: a frame, then the task after it, which runs once it's drawn. */
const afterPaint = (then: () => void): void => {
  requestAnimationFrame(() => setTimeout(then));
};

/** The page's first paint with its plan, from the request that loaded it: what the reader waited for. */
export function timeLoad(detail: string): void {
  afterPaint(() => addTiming({ side: 'page', name: 'load', ms: performance.now(), detail }));
}

/** When each plan frame was put in the page, by PlanFrame's key: until its SDK says ready. */
const frameStarted = new Map<string, number>();

export function frameStart(key: string): void {
  if (!frameStarted.has(key)) frameStarted.set(key, performance.now());
}

export function frameReady(key: string, detail: string): void {
  const start = frameStarted.get(key);
  if (start === undefined) return;
  frameStarted.delete(key);
  afterPaint(() => addTiming({ side: 'page', name: 'plan ready', ms: performance.now() - start, detail }));
}
