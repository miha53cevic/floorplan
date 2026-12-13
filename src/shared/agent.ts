// What a plan's agent is doing, from what the server knows: waiting in `listen`, working on a send it
// took, gone quiet on one, or nowhere. Pure: the page and `floorplan ps` both say it.
// `listening`: a `listen` is held. `working`: `state.taken`, a send handed over and no reply yet, for up to
// WORKING_FOR_MS. `quiet`: taken longer ago than that. A long build and a dead agent look the same from here,
// so it says only that nothing was heard; it lasts until a listen, reply, end or reopen clears `taken`.
// A fresh `listen` clears `taken` (the agent is back), and `reply --listen` counts as listening for the
// grace until its listen arrives. One `listen` per plan: each process sends an `id` (and `again` on a
// re-ask); a new one takes over and the older prints STOPPED; a re-ask never takes over.
import type { PlanState } from './types.ts';

/** What it's worked out from: a plan's view, or its line in the list */
type Seen = { listening: boolean; state?: Pick<PlanState, 'taken'>; taken?: string | null } | null;
const takenOf = (seen: Seen): string | null => seen?.state?.taken ?? seen?.taken ?? null;

export type AgentState = 'listening' | 'working' | 'quiet' | 'none';

/** An agent that took a send and hasn't replied in this long is `quiet`: maybe still at it, maybe gone */
const WORKING_FOR_MS = 15 * 60_000;

export function agentState(seen: Seen, now: number): AgentState {
  if (!seen) return 'none';
  if (seen.listening) return 'listening';
  const taken = takenOf(seen);
  if (!taken) return 'none';
  return now - Date.parse(taken) < WORKING_FOR_MS ? 'working' : 'quiet';
}

/** Seconds since the agent took the send, for "agent working · 14s" (and "no word for 16m 30s") */
export const workingFor = (seen: Seen, now: number): number => {
  const taken = takenOf(seen);
  return taken ? Math.max(0, Math.round((now - Date.parse(taken)) / 1000)) : 0;
};

/** Working, or quiet: the agent took a send and hasn't replied, so a send now waits in line */
export const onIt = (agent: AgentState): boolean => agent === 'working' || agent === 'quiet';

/** "14s", "16m 30s"; past an hour (a quiet agent's wait) "3h 10m", the seconds no longer worth saying */
export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
  return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
}
