// ⋯ → Report an issue…: what a report says, and the github.com link that opens it as a new issue. Pure, so the
// page (ReportDialog, the crash panel's Report it) and the tests share it. Nothing is sent from here: the reader's
// browser opens the link and the reader submits the issue on github.com. A body too long for a URL goes to the
// clipboard, and the link asks for it to be pasted.

/** Where reports go: the repository's new-issue page */
export const ISSUES_URL = 'https://github.com/miha53cevic/floorplan/issues/new';
/** Past about this many characters GitHub answers 414; the body goes to the clipboard instead */
export const MAX_URL = 8000;
/** Lines of `.floorplan/server.log` a report can include */
export const LOG_LINES = 20;
/** The body of an issue whose report is on the clipboard */
export const PASTE_BODY = '<!-- The report was too long for the link: it is on your clipboard. Paste it here. -->\n';

/** What the server tells a report: GET /api/report */
export type ReportEnv = {
  version: string;
  /** binary: a release · checkout: run from the sources */
  source: 'binary' | 'checkout';
  /** process.platform and os.release(): `darwin 24.6.0` */
  os: string;
  arch: string;
  bun: string;
  liveMocks: boolean;
  /** Whisper's setup state, or null when it couldn't be told */
  voice: string | null;
  /** The last lines of the server's log, the home folder as `~` */
  log: string[];
};

/** Where the page saw an error: save: a request to the server (the banner) · render: the crash panel · script: uncaught */
export type ErrorWhere = 'save' | 'render' | 'script';

/** The page's last error, kept in memory until the tab reloads */
export type PageError = { message: string; stack?: string; at: number; where: ErrorWhere };

export type ReportParts = {
  what: string;
  error?: PageError | null;
  env?: ReportEnv | null;
  /** navigator.userAgent, with the environment */
  browser?: string;
  log?: string[] | null;
};

const WHERE: Record<ErrorWhere, string> = {
  save: 'a request to the planner failed (the “Not saved” banner)',
  render: 'the page crashed while drawing',
  script: 'an uncaught error in the page',
};

/** The home folder as `~`, wherever it shows in `text` */
export const homeAsTilde = (text: string, home: string): string => (home ? text.split(home).join('~') : text);

/** “just now”, “3 min ago”, “2 h ago” */
export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ago`;
}

/** The issue's title: the first line of what happened, cut at 80 characters */
export function reportTitle(what: string): string {
  const line = what.trim().split('\n')[0]!.trim();
  return line.length > 80 ? line.slice(0, 79) + '…' : line;
}

const fence = (text: string): string => '```\n' + text.replace(/```/g, '` ` `') + '\n```';

/** The issue's body, in Markdown: what happened, then each part included */
export function reportBody({ what, error, env, browser, log }: ReportParts): string {
  const parts = [`### What happened\n\n${what.trim() || '_…_'}`];
  if (error) {
    const text =
      error.stack && !error.stack.includes(error.message)
        ? `${error.message}\n${error.stack}`
        : (error.stack ?? error.message);
    parts.push(`### Error on the page\n\nWhere: ${WHERE[error.where]}\n\n${fence(text)}`);
  }
  if (env) {
    const lines = [
      `- floorplan ${env.version} (${env.source})`,
      `- ${env.os} · ${env.arch} · Bun ${env.bun}`,
      ...(browser ? [`- ${browser}`] : []),
      `- Live mocks ${env.liveMocks ? 'on' : 'off'} · voice ${env.voice ?? 'unknown'}`,
    ];
    parts.push(`### Environment\n\n${lines.join('\n')}`);
  }
  if (log && log.length > 0) parts.push(`### Server log (last ${log.length} lines)\n\n${fence(log.join('\n'))}`);
  return parts.join('\n\n') + '\n';
}

/**
 * The new-issue link. `fits`: the body is in it; otherwise the link carries PASTE_BODY and the caller puts the body on
 * the clipboard.
 */
export function issueUrl(title: string, body: string): { url: string; fits: boolean } {
  const link = (text: string) =>
    `${ISSUES_URL}?${new URLSearchParams({ title, body: text, labels: 'bug' }).toString().replace(/\+/g, '%20')}`;
  const full = link(body);
  return full.length <= MAX_URL ? { url: full, fits: true } : { url: link(PASTE_BODY), fits: false };
}
