# lens planner

**Plan with your agent before it builds.**

Your agent writes the plan as a page. You answer its decisions, comment on any part of it, and send.
Nothing gets built until you press **Build it**. Part of the [lens](https://github.com/miha53cevic/lens) family.

## Install

macOS (Apple silicon):

```bash
curl -fsSL https://raw.githubusercontent.com/miha53cevic/lens-plan/main/install.sh | sh
```

Installs the `lens-plan` command and the `/lens-plan` skill. Update later with `lens-plan update`.

## Use it

In your agent, in the repository you're planning for:

```
/lens-plan add a keyboard shortcut for the theme menu
```

The plan opens in your browser. Plans live in `.lens-plan/`, which git ignores.

## Commands

| Command                  | What it does                                        |
| ------------------------ | --------------------------------------------------- |
| `lens-plan open <plan>`  | show a plan (reopens a closed one)                  |
| `lens-plan list`         | this repository's plans                             |
| `lens-plan ps`           | every running planner, its plans and agents         |
| `lens-plan stop [--all]` | stop this repository's planner (`--all`: every one) |
| `lens-plan timings`      | how long each step took (`--repo <name>`, `--json`) |
| `lens-plan update`       | install the latest release                          |
| `lens-plan --version`    | the version                                         |

The agent uses `open --listen`, `listen`, `reply`, `end` and `guide`; `lens-plan help` lists them all.

Each step's time goes to `~/.lens-plan/timings.jsonl`, to hand over when something is slow
(`"timings": false` in `~/.lens-plan/settings.json` turns it off).

## Development

Needs [Bun](https://bun.com) 1.4+.

```bash
bun install
bun run install-local     # link this checkout's command and skill (uninstall-local removes them)
bun run planner …         # run the live source (the page rebuilds as you edit it; lens-plan ps
                          # says when the server's own code changed and it needs a restart)
bun run test              # typecheck, format check, tests
bun run release minor     # from a Mac: test, bump, build, tag, push, GitHub release (patch | minor | major)
```

## License

[AGPL-3.0](LICENSE).
