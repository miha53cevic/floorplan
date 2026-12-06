// A plan's status, as the server, the CLI and the page read it. Pure.
import type { PlanStatus } from './types.ts';

/** A built or ended plan takes nothing more until `lens-plan open` reopens it. */
export const isClosed = (status: PlanStatus | undefined): boolean => status === 'built' || status === 'ended';
