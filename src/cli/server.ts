// The planner's server: one per repository, on loopback. It serves the page, the plans (each with
// the SDK injected, in a frame that can't reach the API), and the API the page and `listen`/`reply`
// use. All state is on disk (store.ts), so a restart loses nothing but who's listening.
import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import { extname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { Answers, Decision, PlanView, SendKind, Target } from '../shared/types.ts';
import { faviconHref } from '../shared/mark.ts';
import { bundles, isBinary, type Bundles } from './bundle.ts';
import { checkName, inside, PlannerError, planFile, plansDir, relPath } from './paths.ts';
import {
  addComment,
  editComment,
  ensurePlansDir,
  listPlans,
  readState,
  removeComment,
  reply,
  requirePlan,
  revisionHtml,
  send,
  setAnswers,
  setStatus,
  syncRevision,
  takeOutbox,
} from './store.ts';
import { readSettings, saveSettings } from './settings.ts';
import { plannerCss } from './theme.ts';
import { record, recordAll, TIMING_SIDES, type TimingSide } from './timings.ts';

export const VERSION = 1;

/** How long one `listen` (or held stamp) request is held before it answers and is asked again. */
const HOLD_MS = 25_000;
/** An editor's save can be several file events (write, rename): they bump once. */
const WATCH_DEBOUNCE_MS = 10;
/** A save in the page's sources is often several files (a formatter, a branch switch): one rebuild */
const SOURCE_DEBOUNCE_MS = 150;
/** The sources the page and the SDK are bundled from: rebuilt when they change, from a checkout */
const PAGE_SOURCES = ['page', 'ui', 'shared'].map((dir) => join(import.meta.dir, '..', dir));
/** A gap between two `listen` requests shorter than this still counts as listening. */
const LISTEN_GRACE_MS = 4_000;
/**
 * A gap between two held stamps from a page showing a plan shorter than this still counts as a tab
 * showing it; so do the first moments after the server starts, while open pages reconnect.
 */
const VIEW_GRACE_MS = 4_000;

// "</script" in the code would end the inline script early, "</style" the inline style; "<\/" means
// the same in strings, template literals and regexes alike
const inlineScript = (code: string): string => code.replace(/<\/script/gi, '<\\/script');
const inlineStyle = (css: string): string => css.replace(/<\/style/gi, '<\\/style');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

// what a plan may load: itself and its folder, inline script and style, and the CDNs and font
// hosts the guide names. It can't connect anywhere, and only the planner may frame it.
const CDNS = 'https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com';
function planCsp(origin: string): string {
  return [
    `default-src ${origin} data: blob:`,
    `script-src ${origin} 'unsafe-inline' ${CDNS}`,
    `style-src ${origin} 'unsafe-inline' https://fonts.googleapis.com ${CDNS}`,
    `font-src ${origin} data: https://fonts.gstatic.com ${CDNS}`,
    `img-src ${origin} data: blob: https:`,
    `connect-src 'none'`,
    `frame-ancestors ${origin}`,
    `form-action 'none'`,
    `base-uri 'none'`,
  ].join('; ');
}

const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "frame-src 'self'",
  "connect-src 'self'",
  // the page may be framed by another loopback page (lens's app, later), nothing else
  'frame-ancestors http://127.0.0.1:* http://localhost:*',
].join('; ');

function injectSdk(html: string, sdk: string): string {
  // the bundle is already safe to inline (inlineScript)
  const tag = `<script>${sdk}</script>`;
  const at = html.search(/<\/body\s*>/i);
  return at >= 0 ? `${html.slice(0, at)}${tag}${html.slice(at)}` : `${html}${tag}`;
}

/** A URL's path segment decoded; a malformed `%` is the caller's mistake (400), not the server's. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    throw new PlannerError('a malformed URL');
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const fail = (message: string, status = 400): Response => json({ error: message }, status);

async function body<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new PlannerError('the body is not JSON');
  }
}

const isString = (value: unknown): value is string => typeof value === 'string';

function commentText(value: unknown): string {
  const text = isString(value) ? value.trim().slice(0, 8000) : '';
  if (!text) throw new PlannerError('an empty comment');
  return text;
}

function parseTarget(value: unknown): Target {
  const target = value as Partial<Target> | null;
  if (!target || !isString(target.label) || !(target.selector === null || isString(target.selector))) {
    throw new PlannerError('a comment needs a target');
  }
  return {
    selector: target.selector?.slice(0, 500) ?? null,
    label: target.label.slice(0, 200),
    quote: isString(target.quote) ? target.quote.slice(0, 500) : null,
  };
}

function parseDecisions(value: unknown): Decision[] {
  if (!Array.isArray(value)) throw new PlannerError('decisions must be a list');
  return value.slice(0, 50).map((item: Partial<Decision>) => {
    if (!isString(item.id) || !isString(item.title) || !['choice', 'multi', 'text'].includes(item.kind ?? '')) {
      throw new PlannerError('a decision needs an id, a title and a kind');
    }
    const options = Array.isArray(item.options) ? item.options : [];
    return {
      id: item.id.slice(0, 100),
      title: item.title.slice(0, 200),
      kind: item.kind as Decision['kind'],
      options: options
        .filter((option) => isString(option?.value) && isString(option?.label))
        .slice(0, 30)
        .map((option) => ({
          value: option.value.slice(0, 200),
          label: option.label.slice(0, 200),
          ...(isString(option.hint) && option.hint ? { hint: option.hint.slice(0, 300) } : {}),
        })),
    };
  });
}

function parseAnswers(value: unknown, decisions: Decision[]): Answers {
  const raw = (value ?? {}) as Record<string, unknown>;
  const answers: Answers = {};
  for (const decision of decisions) {
    const answer = raw[decision.id];
    if (isString(answer)) answers[decision.id] = answer.slice(0, 4000);
    else if (Array.isArray(answer)) answers[decision.id] = answer.filter(isString).map((item) => item.slice(0, 200));
  }
  return answers;
}

const SEND_KINDS: SendKind[] = ['feedback', 'build', 'end'];

/** The page's posted timings: its own and its plan's steps only, a batch at most, names and details short. */
function parseTimings(value: unknown): { side: TimingSide; name: string; ms: number; detail?: string }[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).flatMap((raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;
    const side = TIMING_SIDES.find((known) => known === item.side && (known === 'page' || known === 'plan'));
    if (!side || !isString(item.name) || typeof item.ms !== 'number' || !Number.isFinite(item.ms) || item.ms < 0)
      return [];
    return [
      {
        side,
        name: item.name.slice(0, 60),
        ms: item.ms,
        ...(isString(item.detail) && { detail: item.detail.slice(0, 200) }),
      },
    ];
  });
}

export type PlannerServer = { port: number; url: string; stop: () => void };

export async function startServer(
  root: string,
  options: {
    port?: number;
    idleMs?: number;
    viewGraceMs?: number;
    /** From a checkout, rebuild the page when its sources change (on unless false; tests turn it off) */
    watchSources?: boolean;
    onStop?: () => void;
  } = {},
): Promise<PlannerServer> {
  const startedMs = performance.now();
  ensurePlansDir(root);
  let pageBundle = { script: '', css: '' };
  let sdkJs = '';
  /** Names the bundle the page runs: a page that sees another in the stamp reloads */
  let build = '';
  const useBundles = (built: Bundles): void => {
    pageBundle = { script: inlineScript(built.pageScript), css: inlineStyle(built.pageCss) };
    sdkJs = inlineScript(built.sdk);
    build = Bun.hash(built.pageScript + built.pageCss + built.sdk).toString(36);
  };
  const bundleStart = performance.now();
  useBundles(await bundles());
  record(root, 'server', 'bundle', performance.now() - bundleStart, isBinary() ? 'prebuilt' : 'from source');

  // bumped on every change the page should notice; the plans' own files are in the stamp by mtime
  let version = 0;
  // pages holding `GET /api/stamp?since=`, answered on the next bump
  const stampWaiters = new Set<() => void>();
  const bump = (): void => {
    version++;
    for (const resolve of stampWaiters) resolve();
  };
  const waiters = new Map<string, Set<() => void>>();
  // for the timings: when a send went to a waiting `listen`, and a reply to a page that will ask for it
  const sentAt = new Map<string, number>();
  const repliedAt = new Map<string, number>();
  const lastListen = new Map<string, number>();
  let lastRequest = Date.now();
  // pages holding a stamp, by the plan they show: a closed tab's request aborts, so it drops at once
  const viewers = new Map<string, number>();
  const lastViewed = new Map<string, number>();
  const startedAt = Date.now();
  const viewGraceMs = options.viewGraceMs ?? VIEW_GRACE_MS;
  const viewing = (name: string): boolean =>
    (viewers.get(name) ?? 0) > 0 || Date.now() - (lastViewed.get(name) ?? startedAt) < viewGraceMs;
  let stopping = false;

  const wake = (name: string): void => {
    for (const resolve of waiters.get(name) ?? []) resolve();
  };
  const listening = (name: string): boolean =>
    (waiters.get(name)?.size ?? 0) > 0 || Date.now() - (lastListen.get(name) ?? 0) < LISTEN_GRACE_MS;

  function stamp(): string {
    const plans = listPlans(root)
      .map((plan) => `${plan.name}@${plan.modified}`)
      .join('|');
    const listeners = [...waiters.entries()]
      .filter(([name]) => listening(name))
      .map(([name]) => name)
      .join(',');
    return `${version}:${Bun.hash(`${plans}#${listeners}`)}`;
  }

  function view(name: string): PlanView {
    requirePlan(root, name);
    return {
      name,
      file: relPath(root, planFile(root, name)),
      state: syncRevision(root, name),
      listening: listening(name),
    };
  }

  async function listen(name: string, request: Request): Promise<Response> {
    requirePlan(root, name);
    const was = listening(name);
    let handedOver = false;
    let resolveWait: () => void = () => {};
    const woken = new Promise<void>((resolve) => {
      resolveWait = resolve;
    });
    const set = waiters.get(name) ?? new Set();
    waiters.set(name, set.add(resolveWait));
    if (!was) bump();
    try {
      if (!stopping && readState(root, name).outbox.length === 0) {
        const timer = setTimeout(resolveWait, HOLD_MS);
        request.signal.addEventListener('abort', resolveWait);
        await woken;
        clearTimeout(timer);
      }
      // a CLI that went away mustn't take the deliveries with it
      if (request.signal.aborted) return new Response(null, { status: 204 });
      if (stopping) return json({ stopped: true });
      const deliveries = takeOutbox(root, name);
      handedOver = deliveries.length > 0;
      const sent = sentAt.get(name);
      if (handedOver && sent !== undefined) record(root, 'server', 'send → listen', performance.now() - sent, name);
      sentAt.delete(name);
      return handedOver ? json({ deliveries }) : new Response(null, { status: 204 });
    } finally {
      set.delete(resolveWait);
      // a listen that timed out is asked again at once; one that handed a send over has ended: its agent is working
      if (handedOver) lastListen.delete(name);
      else {
        lastListen.set(name, Date.now());
        // no listen comes back within the grace: the agent stopped listening, which the page shows
        setTimeout(() => {
          if (!listening(name)) bump();
        }, LISTEN_GRACE_MS + 10).unref();
      }
      bump();
    }
  }

  /**
   * The stamp; with `since`, held until it differs from that (or HOLD_MS passes), so the page hears a
   * change as it happens instead of on its next poll.
   */
  async function heldStamp(since: string | null, plan: string | null, request: Request): Promise<Response> {
    if (plan) viewers.set(plan, (viewers.get(plan) ?? 0) + 1);
    try {
      return await holdStamp(since, request);
    } finally {
      if (plan) {
        const left = (viewers.get(plan) ?? 1) - 1;
        if (left > 0) viewers.set(plan, left);
        else viewers.delete(plan);
        lastViewed.set(plan, Date.now());
      }
    }
  }

  async function holdStamp(since: string | null, request: Request): Promise<Response> {
    if (since !== null && since === stamp() && !stopping) {
      let resolveWait: () => void = () => {};
      const woken = new Promise<void>((resolve) => {
        resolveWait = resolve;
      });
      stampWaiters.add(resolveWait);
      const timer = setTimeout(resolveWait, HOLD_MS);
      request.signal.addEventListener('abort', resolveWait);
      try {
        await woken;
      } finally {
        clearTimeout(timer);
        stampWaiters.delete(resolveWait);
      }
    }
    return json({ stamp: stamp(), build });
  }

  async function api(request: Request, url: URL): Promise<Response> {
    const method = request.method;
    const parts = url.pathname.split('/').slice(2).map(decode);
    const [first, rawName, action, id] = parts;

    if (method === 'GET' && first === 'stamp') {
      return heldStamp(url.searchParams.get('since'), url.searchParams.get('plan'), request);
    }
    if (method === 'GET' && first === 'plans' && parts.length === 1) {
      return json(listPlans(root).map((plan) => ({ ...plan, listening: listening(plan.name) })));
    }
    if (method === 'POST' && first === 'settings') return json(saveSettings(await body<unknown>(request)));
    if (method === 'POST' && first === 'timings') {
      recordAll(root, parseTimings((await body<{ timings: unknown }>(request)).timings));
      return json({ ok: true });
    }
    if (method === 'POST' && first === 'stop') {
      const told = [...waiters.values()].reduce((count, set) => count + set.size, 0);
      setTimeout(() => stop(), 50);
      return json({ ok: true, told });
    }
    if (first !== 'plans' || !rawName) return fail('not found', 404);
    const name = checkName(rawName);

    if (method === 'GET' && !action) {
      const replied = repliedAt.get(name);
      repliedAt.delete(name);
      const answer = json(view(name));
      if (replied !== undefined) record(root, 'server', 'reply → page', performance.now() - replied, name);
      return answer;
    }

    if (method === 'GET' && action === 'revisions' && id) {
      const html = revisionHtml(root, name, Number(id));
      return html === null
        ? fail('no such revision', 404)
        : new Response(html, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if (method === 'GET' && action === 'listen') return listen(name, request);

    if (method === 'POST' && action === 'answers') {
      const input = await body<{ decisions: unknown; answers: unknown; defaults: unknown }>(request);
      const decisions = parseDecisions(input.decisions);
      setAnswers(
        root,
        name,
        decisions,
        parseAnswers(input.answers, decisions),
        parseAnswers(input.defaults, decisions),
      );
      bump();
      return json({ ok: true });
    }
    if (method === 'POST' && action === 'comments') {
      const input = await body<{ target: unknown; text: unknown }>(request);
      const comment = addComment(root, name, parseTarget(input.target), commentText(input.text));
      bump();
      return json(comment);
    }
    if (method === 'PATCH' && action === 'comments' && id) {
      const input = await body<{ text: unknown }>(request);
      const comment = editComment(root, name, id, commentText(input.text));
      bump();
      return json(comment);
    }
    if (method === 'DELETE' && action === 'comments' && id) {
      removeComment(root, name, id);
      bump();
      return json({ ok: true });
    }
    if (method === 'POST' && action === 'send') {
      const input = await body<{ kind: unknown; message: unknown }>(request);
      const kind = SEND_KINDS.find((known) => known === input.kind);
      if (!kind) throw new PlannerError('kind must be feedback, build or end');
      const delivery = send(root, name, kind, isString(input.message) ? input.message.slice(0, 20000) : '');
      // timed only when an agent waits for it: otherwise it's the agent's absence that's measured
      if ((waiters.get(name)?.size ?? 0) > 0) sentAt.set(name, performance.now());
      bump();
      wake(name);
      return json({ id: delivery.id });
    }
    if (method === 'POST' && action === 'reply') {
      const input = await body<{ text: unknown }>(request);
      const posted = reply(root, name, isString(input.text) ? input.text.slice(0, 20000) : '');
      if (posted && viewing(name)) repliedAt.set(name, performance.now());
      bump();
      return json(posted ? { ok: true, viewing: viewing(name) } : { ended: true });
    }
    if (method === 'POST' && action === 'status') {
      const input = await body<{ status: unknown }>(request);
      if (input.status !== 'open' && input.status !== 'ended') throw new PlannerError('status must be open or ended');
      syncRevision(root, name);
      setStatus(root, name, input.status);
      bump();
      return json({ ok: true });
    }
    return fail('not found', 404);
  }

  function serveFile(rest: string, origin: string): Response {
    const dir = plansDir(root);
    // only what a plan may use: plans, their <name>.assets/ folders, and planner.css. Never the server's
    // file or log, the .gitignore, or a plan's state folder (answers, snapshots)
    const path = decode(rest);
    const [top = '', ...under] = path.split('/');
    const allowed = under.length ? top.endsWith('.assets') : top.endsWith('.html') || top === 'planner.css';
    if (!allowed) return fail('not found', 404);
    // an asset stays inside its own <name>.assets/: `..` can't climb out to a state folder beside it
    const file = under.length ? inside(join(dir, top), under.join('/')) : inside(dir, top);
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
      if (path === 'planner.css') return new Response(plannerCss, { headers: { 'content-type': TYPES['.css']! } });
      return fail('not found', 404);
    }
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    const headers: Record<string, string> = {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    };
    if (type.startsWith('text/html')) {
      headers['content-security-policy'] = planCsp(origin);
      return new Response(injectSdk(readFileSync(file, 'utf8'), sdkJs), { headers });
    }
    return new Response(Bun.file(file), { headers });
  }

  // the settings go in with the page, so it opens in its theme, at its size and with its panels as they were
  const page = (): string => {
    const settings = readSettings();
    // as lens: the page arrives zoomed, and main.tsx keeps it so
    const zoom =
      settings.uiZoom === 100 ? '' : ` style="zoom:${settings.uiZoom / 100};--ui-zoom:${settings.uiZoom / 100}"`;
    return `<!doctype html>
<html lang="en"${zoom}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>floorplan</title>
<link rel="icon" href="${faviconHref}">
<style>${pageBundle.css}</style>
<script id="planner-data" type="application/json">${JSON.stringify({ settings, build }).replace(/</g, '\\u003c')}</script>
</head>
<body>
<div id="root"></div>
<script>${pageBundle.script}</script>
</body>
</html>`;
  };

  const server: Bun.Server<undefined> = Bun.serve({
    hostname: '127.0.0.1',
    port: options.port ?? 0,
    // a listen is held for HOLD_MS; the socket must outlive it
    idleTimeout: Math.ceil(HOLD_MS / 1000) + 15,
    async fetch(request): Promise<Response> {
      const url = new URL(request.url);
      // `floorplan ps` asking how idle it is isn't using it
      if (url.pathname !== '/health') lastRequest = Date.now();
      // DNS rebinding: answer only to the loopback names
      const host = request.headers.get('host') ?? '';
      if (host !== `127.0.0.1:${server.port}` && host !== `localhost:${server.port}`) {
        return fail('forbidden host', 403);
      }
      const origin: string = `http://${host}`;
      try {
        if (url.pathname.startsWith('/api/')) {
          // every change carries this header: a plan's frame (opaque origin) can't send it
          // without a CORS preflight, which is never answered
          if (request.method !== 'GET' && request.headers.get('x-planner') !== '1') return fail('forbidden', 403);
          return await api(request, url);
        }
        if (url.pathname === '/health') {
          return json({ ok: true, root, version: VERSION, pid: process.pid, idleMs: Date.now() - lastRequest });
        }
        if (url.pathname.startsWith('/plan/')) return serveFile(url.pathname.slice('/plan/'.length), origin);
        if (url.pathname === '/') {
          return new Response(page(), {
            headers: {
              'content-type': TYPES['.html']!,
              'content-security-policy': PAGE_CSP,
              'cache-control': 'no-store',
            },
          });
        }
        return fail('not found', 404);
      } catch (error) {
        if (error instanceof PlannerError) return fail(error.message);
        console.error(error);
        return fail(error instanceof Error ? error.message : String(error), 500);
      }
    },
  });

  // an agent's edit to a plan (or a new plan) reaches held stamps at once; the stamp sees it by mtime
  let watchTimer: ReturnType<typeof setTimeout> | undefined;
  const watcher = watch(plansDir(root), (_event, file) => {
    if (!file?.endsWith('.html')) return;
    clearTimeout(watchTimer);
    watchTimer = setTimeout(bump, WATCH_DEBOUNCE_MS);
  });

  // from a checkout, the page's own sources: a change rebuilds it, and open pages reload (the stamp's
  // build). The server's code (src/cli) needs a restart; `floorplan ps` says when.
  let sourceTimer: ReturnType<typeof setTimeout> | undefined;
  const rebuild = async (changed: string): Promise<void> => {
    const start = performance.now();
    try {
      useBundles(await bundles());
      record(root, 'server', 'rebundle', performance.now() - start, changed);
      bump();
    } catch (error) {
      // a file saved half-way: the page keeps the last bundle that built
      console.error(`floorplan: the page didn't rebuild after ${changed} changed:`, error);
    }
  };
  const sourceWatchers =
    isBinary() || options.watchSources === false
      ? []
      : PAGE_SOURCES.filter((dir) => existsSync(dir)).map((dir) =>
          watch(dir, { recursive: true }, (_event, file) => {
            if (!file || !/\.(tsx?|css)$/.test(file)) return;
            clearTimeout(sourceTimer);
            sourceTimer = setTimeout(() => void rebuild(file), SOURCE_DEBOUNCE_MS);
          }),
        );

  const idleMs = options.idleMs;
  const idleTimer = idleMs
    ? setInterval(() => {
        const someoneWaits = [...waiters.values()].some((set) => set.size > 0);
        if (!someoneWaits && Date.now() - lastRequest > idleMs) stop();
      }, 30_000)
    : null;

  /**
   * Agents waiting in `listen` are told it stopped, so they don't start it again; their answers get a
   * moment to go out before the sockets close.
   */
  function stop(): void {
    if (stopping) return;
    stopping = true;
    if (idleTimer) clearInterval(idleTimer);
    watcher.close();
    clearTimeout(watchTimer);
    for (const sourceWatcher of sourceWatchers) sourceWatcher.close();
    clearTimeout(sourceTimer);
    for (const resolve of stampWaiters) resolve();
    const anyone = waiters.size > 0;
    for (const name of waiters.keys()) wake(name);
    setTimeout(
      () => {
        server.stop(true);
        options.onStop?.();
      },
      anyone ? 300 : 0,
    );
  }

  const port = server.port ?? 0;
  record(root, 'server', 'start', performance.now() - startedMs);
  return { port, url: `http://127.0.0.1:${port}`, stop };
}
