# floorplan — notes for Claude

- Don't use Claude's memory feature for this project. Durable guidance goes in this file.
- This file holds only what holds across files, and why. How one module works goes in its header comment, changed in the same diff.
- README.md is for users and stays short: what it does, install, use, the commands. Update it in the same change as a command or flag.

## Running and testing

- Bun (>= 1.4) runs the `.ts` sources directly; no build step. `bun run planner …` runs the live source. From source the server bundles the page and the SDK with `Bun.build` when it starts (`cli/bundle.ts`).
- `bun run install-local` / `uninstall-local` (`scripts/link.ts`): symlinks the CLI onto the PATH and the skill into `~/.claude/skills`.
- Releases are macOS arm64 binaries made by hand with `bun run release <level>` (`scripts/release.ts`); no CI, no other platforms. In the binary `isBinary()` is true and there are no files beside it: anything the CLI reads at run time must be an import (`with { type: 'text' }`), never a path beside the sources.
- `bun run bench` (`scripts/bench.ts`): run it before a release, and to back a claimed speed-up.
- `bun run test`: typecheck, Prettier check, then `bun test test/`. Run it before calling a change done. Tests import from `bun:test`; server tests start a real server on a temp folder (`test/helpers.ts`), SDK tests run in happy-dom.
- Prettier formats all code (`.prettierrc`: 2 spaces, single quotes, 120 columns). `src/cli/guide.md` is excluded: agents read its examples as written.
- From source the server watches `src/page`, `src/ui` and `src/shared` and rebundles the page and the SDK; open pages reload. The server's own code (`src/cli`) needs `floorplan stop` and a new start; `floorplan ps` flags a server older than it.
- Timings (`cli/timings.ts`): a new step worth watching gets a `record(...)`/`timed(...)` or an `addTiming(...)`; `floorplan timings` reads them.

## Layout

```
src/cli/        the `floorplan` command, the server, state on disk
src/page/       the planner page (React + Zustand: main.tsx, store.ts, actions.ts, components/, hooks/),
                voice/ (recorder and voice actions), timings.ts, the SDK injected into plans (sdk.ts),
                plan-base.css (planner.css's element styles)
src/ui/         the design system, forked from lens's; ours now, changed here
src/shared/     wire types and pure helpers both sides use
skills/         the /floorplan skill (pastes in `floorplan guide` as it loads; embedded in the binary)
scripts/        link.ts (install-local), release.ts, bench.ts, themes.ts (regenerates src/shared/themes.json from lens)
test/           bun tests; fixtures/
install.sh      the curl | sh installer for the release binary
docs/           the README's logo
```

`src/page/` imports from `src/shared/` and `src/ui/` only. `src/cli/` never imports `src/page/`; it bundles it by path. The page is checked by `tsconfig.page.json`, the rest by `tsconfig.json`.

## Rules that hold it together

- **Plan only, until Build it.** `listen`'s first line names the kind (`FEEDBACK`, `BUILD`, `ENDED`, `format.ts`); the guide and skill say only `BUILD` permits building. Keep that wording in all three.
- **One tab is one plan.** No sidebar: `open` opens a tab per plan; the plan menu in the top bar switches. One `listen` per plan: a new one takes over (`shared/agent.ts` has the agent's states). Built and ended plans are closed: the server refuses sends and the plan is read-only until `open` reopens it; a `listen` on one prints `ENDED` at once.
- **Defaults aren't answers.** A plan's pre-checked option is stored as `defaults`; only what the reader changed (the SDK's `changed`) goes into `answers`. In the planner the SDK unchecks it and marks its label `data-lp-recommended` (outlined, as in the drawer), so a click on it is a pick; a picked radio clicked again, or the drawer's Clear, takes the answer back.
- **The browser keeps nothing.** Answers, queued comments, attachments, the outbox and the conversation are in `.floorplan/<name>/state.json` (`store.ts`, synchronous, written by rename); snapshots in `revisions/<n>.html`, attached files in `attachments/` (uploaded as they're attached, not at Send). A send survives a closed tab, a killed `listen` and a server restart.
- **Plans are untrusted HTML.** Served in a frame with `sandbox` but no `allow-same-origin`, under `planCsp` (fetches reach the guide's CDNs only, never the planner; framed only by the planner). `eval`, WebAssembly, blob workers and `allow-downloads` are allowed: inline script can already do anything they add. No `allow=` on the frame (no fullscreen, no clipboard API). The SDK talks to the page by `postMessage` only, and the page checks `event.source`. Every API change needs the `x-planner: 1` header (a plan's frame can't send it without a preflight that's never answered); every request needs a loopback `Host`. Only `*.html`, `<name>.assets/…` and `planner.css` in `.floorplan/` are served: never a state folder, `server.json`, the log, or anything above.
- **Fast where the loop waits.** Agent turns cost seconds; the CLI and server cost milliseconds. Don't add a step the agent must take (a command, a tool call, a file to read) when the planner can do it: the skill pastes in the guide, `open --listen` and `reply --listen` chain. Changes reach the agent and the page by held requests, not polling (`listen`, the page's `GET /api/stamp?since=`, woken by `bump()` and a watch on `.floorplan/*.html`). Rough marks for the loop's paths (a command against a running server ~50 ms, a cold `open` ~300 ms, a send or change reaching the agent or page ~50 ms) are what to notice, not a gate: a feature, clearer code or a simpler design wins over milliseconds, and no test asserts timings. Claim a speed-up only with a before/after measurement.
- **Fresh over fast.** Stale data is a bug the reader can't see, so weigh it before any speed-up: read from disk (or ask the server) every time unless a before/after measurement shows the cost matters. A cache, when it must exist, has one owner that updates it on every write and a test for each way the data can change; otherwise it doesn't go in. (An in-memory plan index was dropped for this: `listPlans()` took 0.38 ms for 18 plans.)
- **The guide has one switch.** `guide.md`'s mocks section has `fit` and `live` versions of a few passages between `<!-- mocks:… -->` markers; `cli/guideText.ts` picks by the reader's Live mocks setting. Edit both versions together.
- **The agent writes no plumbing.** Decisions are `<fieldset data-decision>`; Send and Build it live in the page. Don't add an SDK call a plan has to make.
- **Design**: `src/ui` started as lens's `src/ui`; it's forked and ours, with no syncing back unless the user says so. The reader's theme lives in `~/.floorplan/settings.json` and plans on `planner.css` wear it too (`cli/theme.ts`). `planner.css`'s element styles are `@scope`d to stop at `.app-mock`, where a plan's mock of the project brings its own CSS. Tooltips only where a control's look doesn't say what it does, icon-only buttons above all (their name and key); a button with words or a menu row that names itself gets none. Page and `planner.css` use tokens and lens's scales only (4px grid, closed type, radius and control-height scales), never raw colors. The SDK's few marks are the exception: they must show on any plan.
- **Mocks of the planner** (plans about floorplan): build their CSS from `tailwind.css`, `tokens.css` and `base.css` imported from JS, as `main.tsx` does, never `@import`ed into one entry (Tailwind then lowers the tokens' `color-mix()`). Leave `--code-bg`, `--code-fg` and `--theme-accent` to `<html>`, where the SDK paints the reader's theme: set on `.app-mock` they clash with any theme but the default.
- **The server is per repository** (`.floorplan/server.json`, and `~/.floorplan/servers/<pid>.json` for `ps` and `stop --all`), found by `discovery.ts`, started detached by any command that needs it, stopped after 30 idle minutes. A stopping server answers held `listen`s with `stopped`, and `listen` prints `STOPPED` and exits rather than restarting it.
- **Voice** (`cli/whisper.ts`, `shared/voice.ts`, `page/voice/`): we ship and download nothing; the reader installs `whisper-cli` and a model (⋯ → Integrations… shows the commands). Dictated text goes in at the caret and is never sent on its own; what was dictated reaches the agent marked as such, and the guide and skill say what to do with it.
- **Network**: only the binary's daily update check (`cli/updateCheck.ts`) and `floorplan update` talk to the internet, never from a checkout, never in the agent's output. Reports (⋯ → Report an issue…, `shared/report.ts`) don't break this: the page opens a prefilled github.com link the reader submits; the planner sends nothing.
- **`.floorplan/` is flat and ignores itself**: `.gitignore`, `server.json`, `server.log`, `<name>.html`, `<name>.assets/`, `<name>/` (state).

## Git

Conventional commit prefixes (`feat:`, `fix:`, `refactor:`, `chore:`). Never push: the user does that.
