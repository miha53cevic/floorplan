// The settings file, ~/.lens-plan/settings.json (LENS_PLAN_HOME moves the folder; tests do).
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, parseSettings, type Settings } from '../shared/settings.ts';

export const plannerHome = (): string => process.env.LENS_PLAN_HOME || join(homedir(), '.lens-plan');
const settingsFile = (): string => join(plannerHome(), 'settings.json');

/** Before the rename, settings were in ~/.lens-planner/: taken over once. */
function adoptOldSettings(): void {
  if (process.env.LENS_PLAN_HOME) return;
  const old = join(homedir(), '.lens-planner', 'settings.json');
  if (existsSync(settingsFile()) || !existsSync(old)) return;
  mkdirSync(plannerHome(), { recursive: true });
  copyFileSync(old, settingsFile());
}

export function readSettings(): Settings {
  adoptOldSettings();
  const file = settingsFile();
  if (!existsSync(file)) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...parseSettings(JSON.parse(readFileSync(file, 'utf8'))) };
  } catch {
    // a broken file is the reader's to fix; the page opens with the defaults meanwhile
    return { ...DEFAULT_SETTINGS };
  }
}

/** Merges `change` (only its valid fields) into the file and returns the result. */
export function saveSettings(change: unknown): Settings {
  const next = { ...readSettings(), ...parseSettings(change) };
  mkdirSync(plannerHome(), { recursive: true });
  const file = settingsFile();
  writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2));
  renameSync(`${file}.tmp`, file);
  return next;
}
