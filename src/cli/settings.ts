// The settings file, ~/.floorplan/settings.json (FLOORPLAN_HOME moves the folder; tests do).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, parseSettings, type Settings } from '../shared/settings.ts';

export const plannerHome = (): string => process.env.FLOORPLAN_HOME || join(homedir(), '.floorplan');
const settingsFile = (): string => join(plannerHome(), 'settings.json');

export function readSettings(): Settings {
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
