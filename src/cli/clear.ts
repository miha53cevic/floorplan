// What floorplan keeps on disk that the reader can clear, as lens's clear.ts: one entry per kind in
// CLEAR_KINDS. The page's Clear saved data dialog and `floorplan clear` both list them, so a new kind
// is one more entry here and shows in both. Settings aren't data: nothing here touches them.
import { existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { agentState, formatSeconds, workingFor } from '../shared/agent.ts';
import { isClosed } from '../shared/status.ts';
import type { ClearKindInfo, ClearPlan, ClearScope } from '../shared/types.ts';
import { PlannerError, plansDir, relPath, stateDir, toPosix } from './paths.ts';
import { listPlans } from './store.ts';
import { readTimings, timingsPath } from './timings.ts';

export type ClearContext = {
  /** The repository: .floorplan/ is here */
  root: string;
  /** The plan the tab shows, null when none (`floorplan clear` alone) */
  plan: string | null;
};

type ClearKind = {
  id: string;
  label: string;
  unit: [string, string];
  /** The scopes it offers here: "this" only when there's a plan it applies to */
  scopes(at: ClearContext): ClearScope[];
  describe(at: ClearContext, scope: ClearScope): ClearPlan;
  clear(at: ClearContext, scope: ClearScope): ClearPlan;
  warning?(at: ClearContext): string | null;
};

/** `~/…` for a path in the home folder, as the CLI prints them */
const tilde = (path: string): string => {
  const home = homedir();
  return toPosix(path.startsWith(home + '/') ? '~' + path.slice(home.length) : path);
};

/** The built and ended plans in the scope: an open plan isn't offered (end it first). */
function closedPlans(at: ClearContext, scope: ClearScope) {
  const closed = listPlans(at.root).filter((plan) => isClosed(plan.status));
  return scope === 'all' ? closed : closed.filter((plan) => plan.name === at.plan);
}

/** A plan's file, its assets and its state folder (answers, conversation, snapshots): what there is of them. */
function planPaths(root: string, name: string): string[] {
  const dir = plansDir(root);
  return [join(dir, `${name}.html`), join(dir, `${name}.assets`), stateDir(root, name)].filter((path) =>
    existsSync(path),
  );
}

function plansPlan(at: ClearContext, scope: ClearScope): ClearPlan {
  const plans = closedPlans(at, scope);
  return {
    count: plans.length,
    paths: plans.flatMap((plan) =>
      planPaths(at.root, plan.name).map((path) => relPath(at.root, path) + (path.endsWith('.html') ? '' : '/')),
    ),
  };
}

/** Built and ended plans, whole: the file, its assets and its state. */
const plans: ClearKind = {
  id: 'plans',
  label: 'Closed plans',
  unit: ['plan', 'plans'],
  scopes: (at) => (closedPlans(at, 'this').length > 0 ? ['this', 'all'] : ['all']),
  describe: plansPlan,
  clear(at, scope) {
    const cleared = plansPlan(at, scope);
    for (const plan of closedPlans(at, scope)) {
      for (const path of planPaths(at.root, plan.name)) rmSync(path, { recursive: true, force: true });
    }
    return cleared;
  },
  // a built plan's agent may still be building: said, not refused, as lens says an unfinished run. One gone
  // quiet may be too, or may be gone: said as that
  warning(at) {
    const now = Date.now();
    const plans = closedPlans(at, 'all');
    const working = plans.filter((plan) => agentState(plan, now) === 'working').map((plan) => plan.name);
    const quiet = plans.filter((plan) => agentState(plan, now) === 'quiet');
    const lines = [
      ...(working.length ? [`An agent is still building ${working.join(', ')}: its reply will find no plan.`] : []),
      ...quiet.map(
        (plan) =>
          `No word for ${formatSeconds(workingFor(plan, now))} from the agent building ${plan.name}: if it's still at it, its reply will find no plan.`,
      ),
    ];
    return lines.length ? lines.join(' ') : null;
  },
};

/** How long floorplan's steps took: one file for the machine, every repository's. */
const timings: ClearKind = {
  id: 'timings',
  label: 'Timings',
  unit: ['timing', 'timings'],
  scopes: () => ['all'],
  describe() {
    const count = readTimings().timings.length;
    return { count, paths: existsSync(timingsPath()) ? [tilde(timingsPath())] : [] };
  },
  clear(at) {
    const cleared = timings.describe(at, 'all');
    rmSync(timingsPath(), { force: true });
    return cleared;
  },
};

const CLEAR_KINDS: ClearKind[] = [plans, timings];

export function describeKinds(at: ClearContext): ClearKindInfo[] {
  return CLEAR_KINDS.map((kind) => ({
    id: kind.id,
    label: kind.label,
    unit: kind.unit,
    plans: Object.fromEntries(kind.scopes(at).map((scope) => [scope, kind.describe(at, scope)])),
    warning: kind.warning?.(at) ?? null,
  }));
}

/**
 * Clears the picked kinds, each in its scope. A kind or a scope it doesn't offer is an error
 * before anything is removed.
 */
export function clearKinds(at: ClearContext, picks: Record<string, unknown>): Record<string, ClearPlan> {
  const chosen = Object.entries(picks).map(([id, scope]) => {
    const kind = CLEAR_KINDS.find((known) => known.id === id);
    if (!kind) throw new PlannerError(`nothing called "${id}" to clear`);
    if (!kind.scopes(at).includes(scope as ClearScope)) {
      if (kind === plans && scope === 'this' && at.plan) {
        throw new PlannerError(`${at.plan} isn't built or ended: end it first (floorplan end ${at.plan})`);
      }
      throw new PlannerError(`${kind.label.toLowerCase()} can't be cleared for "${String(scope)}" here`);
    }
    return { kind, scope: scope as ClearScope };
  });
  return Object.fromEntries(chosen.map(({ kind, scope }) => [kind.id, kind.clear(at, scope)]));
}

const countText = (unit: [string, string], count: number): string =>
  count === 1 ? `1 ${unit[0]}` : `${count} ${unit[1]}`;

/** `floorplan clear` with no kind: what each holds. */
export function clearListing(kinds: ClearKindInfo[]): string {
  const width = Math.max(...kinds.map((kind) => kind.id.length));
  const lines = kinds.flatMap((kind) => {
    const all = kind.plans.all ?? { count: 0, paths: [] };
    return [
      `${kind.id.padEnd(width)}  ${countText(kind.unit, all.count)}`,
      ...all.paths.map((path) => `  ${path}`),
      ...(kind.warning ? [`  ! ${kind.warning}`] : []),
    ];
  });
  return [
    ...lines,
    '',
    'floorplan clear <kind> --all     clear all of it (plans: every built or ended plan)',
    'floorplan clear plans <plan>     clear one built or ended plan',
  ].join('\n');
}

/** What `floorplan clear <kind> …` cleared. */
export function clearedText(kind: string, cleared: ClearPlan): string {
  const unit = CLEAR_KINDS.find((known) => known.id === kind)?.unit ?? ['item', 'items'];
  return [`Cleared ${countText(unit, cleared.count)}.`, ...cleared.paths.map((path) => `  - ${path}`)].join('\n');
}

/** The pick `floorplan clear <kind> [<plan>] [--all]` asks for, checked before anything is removed. */
export function clearPick(args: string[], all: boolean): { kind: string; plan: string | null } {
  const [kind, plan, ...extra] = args;
  if (!kind) throw new PlannerError('clear needs a kind: floorplan clear lists them');
  if (!CLEAR_KINDS.some((known) => known.id === kind)) {
    throw new PlannerError(`nothing called "${kind}" to clear; floorplan clear lists what there is`);
  }
  if (extra.length > 0 || (all && plan) || (!all && !plan) || (plan && kind !== 'plans')) {
    throw new PlannerError(
      kind === 'plans' ? 'floorplan clear plans takes --all, or one plan' : `floorplan clear ${kind} takes --all`,
    );
  }
  return { kind, plan: plan ?? null };
}
