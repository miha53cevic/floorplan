# lens planner

**Plan with your agent before it builds.**

Your agent writes the plan as a page. You read it in the browser, answer its decisions, click
any part of it to comment, and send. The agent updates the plan, the page shows what changed,
and nothing gets built until you press **Build it**.

Part of the [lens](https://github.com/miha53cevic/lens) family, standalone: it needs only Bun.

## Install

Needs [Bun](https://bun.com) 1.4+.

```bash
bun install
bun run install-local     # links lens-plan onto your PATH and /lens-plan into ~/.claude/skills
```

`bun run uninstall-local` removes both links. Both are links to this checkout, so a `git pull`
updates them. The command goes in the first writable folder on your PATH among
`/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/.bun/bin`; `LENS_PLAN_BIN_DIR` picks
another.

## Use it

In your agent, in the repository you're planning for:

```
/lens-plan add a keyboard shortcut for the theme menu
```

The plan opens in your browser. Answer the decisions in the plan, click or select anything to
comment on it (turn on **Comment**), then send: the button says what goes. **Build it…** starts the
work and closes the plan; **End plan** (in the ⋯ menu) closes it without building. `open` reopens one. Each plan opens in its own browser tab; the plan's name in the top bar switches to another.

Plans live in `.lens-plan/`, which ignores itself in git.

## Command line

| Command                                         | What it does                                                |
| ----------------------------------------------- | ----------------------------------------------------------- |
| `lens-plan open <plan> [--no-open]`             | show a plan in the planner (reopens a closed one)           |
| `lens-plan listen <plan>`                       | wait for the next send and print it (for the agent)         |
| `lens-plan reply <plan> <text \| -> [--listen]` | show the agent's reply in the planner (an ended plan takes none) |
| `lens-plan end <plan>`                          | end a plan                                                  |
| `lens-plan list`                                | this repository's plans                                     |
| `lens-plan ps`                                  | every planner running on this machine, its plans and agents |
| `lens-plan stop [--all]`                        | stop this repository's planner (`--all`: every one)         |
| `lens-plan guide`                               | how to write a plan (for agents)                            |

`<plan>` is a name (`editor-layout`) or the file (`.lens-plan/editor-layout.html`). The server
starts on its own, listens on loopback only, and stops after 30 minutes without use. Stopping it
tells any agent listening on it to stop too.

The planner's theme and the rail's state and width are saved per machine in `~/.lens-plan/settings.json`.

## Development

```bash
bun run planner …   # the live source
bun run test        # typecheck, format check, tests
```

## License

[AGPL-3.0](LICENSE). A modified lens-plan that you distribute, or run for others over a network, must share its
source under the same license.
