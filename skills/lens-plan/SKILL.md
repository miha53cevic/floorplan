---
name: lens-plan
description: Plan with the user in lens.plan - write the plan as an HTML page they answer and comment on in the browser, update it from their feedback, and build only when they press Build it. Use when the user runs /lens-plan or asks to plan, design or propose something before it's built.
argument-hint: <what to plan>
allowed-tools: Bash(lens-plan guide)
---

# lens plan

You write a plan as an HTML page; the user reads it in lens.plan, answers its decisions,
comments on it, and sends feedback. You never build because of a plan: only when `listen`
prints a line starting with `BUILD` (the user pressed Build it), or the user tells you to in
the chat. Answering, approving or ending a plan is not that.

1. Follow the guide below (`lens-plan guide`, from the installed planner, so it's current). It's
   the source of truth for the commands, the page's markup and its style.
2. Look into the code the plan is about first: every claim in the plan is checked against it.
3. Write `.lens-plan/<name>.html`, then run `lens-plan open <name> --listen` as a background task
   if you can (it shows the plan, then exits when the user sends).
4. Do what `listen` prints, and go back to listening, until it prints `ENDED` or `BUILD`.

If the guide below is a shell error, `lens-plan` isn't on the PATH: tell the user to run
`bun run install-local` in their lens-plan checkout.

## Guide

!`lens-plan guide`

## Request

$ARGUMENTS
