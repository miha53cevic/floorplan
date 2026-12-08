# floorplan: how to write a plan

You write a plan as one HTML file; the user reads it in the planner, answers its decisions,
comments on any part of it, and sends feedback. You update the plan until they press **Build it**.

## The rule

A plan is not permission to build. Until `listen` prints a line starting with `BUILD`, change
only the plan file: no project code, no dependencies, no migrations, no commits. Answers,
approvals and "looks good" are not `BUILD`.

## The loop

1. Write `.floorplan/<name>.html` (`<name>`: letters, digits, `.`, `_`, `-`).
2. `floorplan open <name> --listen`: starts the planner, shows the plan to the user, then
   listens. Run it as a background task if your harness tells you when one finishes, otherwise
   in the foreground. It prints nothing more until the user sends, then prints what they sent
   and what to do next, and exits. (`floorplan listen <name>` listens alone.)
3. Do what it says. For `FEEDBACK`: edit the plan file, then
   `floorplan reply <name> "<what changed>" --listen`. The page reloads on its own, marks
   what changed since the last revision, and keeps the user's answers.
4. `ENDED`: stop. `BUILD`: build the plan as it stands, then `floorplan reply <name> "<what you built>"`.
   The user may end the plan while you build; then `reply` prints `ENDED` and posts nothing, and
   telling them in the chat is enough.
5. If no tab shows the plan any more, `reply` prints `NOT SEEN` and doesn't listen: tell the user
   in the chat instead.

If `listen` is killed, run it again: nothing sent is lost.

## Writing the plan

- Plain HTML, self-contained. Start from:

  ```html
  <!doctype html>
  <html lang="en">
  <head><meta charset="utf-8"><title>Short name</title>
  <link rel="stylesheet" href="planner.css"></head>
  <body><main> … </main></body>
  </html>
  ```

  `planner.css` is lens's design system (in the planner it wears the user's theme) with
  plain element styles: `main`, `section`, headings, `table`, `pre`, `code`, and the classes
  `.card`, `.grid` (responsive columns), `.eyebrow`, `.muted`, `.tag`, `.note` (`.good`,
  `.risk`, `.bad`). Use its variables (`--bg`, `--surface`, `--surface-2`, `--text`, `--muted`,
  `--line`, `--accent`, `--add`, `--del`, `--risk`, `--space-1`…`--space-8`, `--radius-sm|md`)
  in your own `<style>`; no raw colors, so both themes work.

- Structure: the goal and what's true today, then the proposal (what changes, where), then
  risks. Put each decision where it's about: beside the part of the proposal it changes, or as the
  visuals themselves (below), not saved up for the end. Verify every claim about the code before writing it. Show, don't tell:
  inline SVG diagrams for flows and architecture, tables for comparisons, a mock in the
  product's own look for UI (below). Short sections with headings; no walls of prose.
- Give sections an `id` or a heading: comments and the changed-since marks find blocks by them.
- No layout that scrolls sideways: `minmax(0, 1fr)` columns, `min-width: 0`, wrap long code.
- Scripts and styles may be inline or from cdn.jsdelivr.net, cdnjs.cloudflare.com or unpkg.com;
  fonts from Google Fonts. The plan can't fetch anything. Images, stylesheets and other files go
  in `.floorplan/<name>.assets/` and are referenced by relative path (`<name>.assets/logo.svg`):
  the planner serves plans, their `.assets/` folders and `planner.css`, nothing else.

## Mocks of the project's UI

A mock must look like the project, not like the planner. Put it in `<div class="app-mock">`:
`planner.css` styles nothing inside it. Then give it the project's real look, best first:

0. What the user asked for: a look, a reference or a design they named comes first.
1. The project has components (React, Vue, …): render the real ones to static HTML (React's
   `renderToStaticMarkup`) with the project's built CSS, from a script you keep outside
   `.floorplan/`. Paste the HTML into the plan.
2. Otherwise: copy the project's stylesheet or its design tokens to `.floorplan/<name>.assets/`,
   link it, and write the mock with the project's own class names.
3. A project with no UI of its own yet: `planner.css`'s look, outside `.app-mock`.

Scope the copied CSS to the mock: rewrite its `:root` and `body` selectors to `.app-mock`, so its
tokens and base styles don't reach the rest of the plan. Never hand-draw a UI with plain boxes.

## Decisions

Each question is a `<fieldset data-decision="<id>">` with a `<legend>`. The planner lists them,
saves the answers as the user picks, and sends them with every feedback. Write no script for
them, and no Send or Build button: the planner has both.

```html
<fieldset data-decision="storage">
  <legend>Where do plans live?</legend>
  <label><input type="radio" name="storage" value="lens" checked>
    <span>.floorplan/ <span class="recommended">recommended</span>
    <small>Next to lens's data, already ignored by git.</small></span></label>
  <label><input type="radio" name="storage" value="docs">
    <span>docs/plans/ <small>Committed with the code.</small></span></label>
</fieldset>
```

- Radios: one answer. Checkboxes: several. A `<textarea>` alone: free text.
- Mark the option you recommend with `checked` and `<span class="recommended">`. A pre-checked option is
  only your recommendation: the planner unchecks it and outlines it, and the decision counts as
  answered once the user picks. A script of yours that shows the picked option should show the
  recommended one while nothing is checked. `listen` prints
  untouched ones as `not answered (the plan recommends: …)`; ask again or keep the recommendation
  visible, don't treat it as decided. On `BUILD`, build the recommendation for those.
- `<fieldset data-decision="…" data-required>`: a question with no safe default to build on. Build it
  waits until the user answers it (sends don't). Use it only for those; the rest keep a recommendation.
- When a decision is made, fold it into the plan and remove the question.
- No catch-all "Anything else?" text decision: the planner's message box is for that.
- The user can answer in the plan or in the planner's Decisions tab; both show the same answer.

### Visual options

When the options are things to look at (logos, layouts, mocks), the visual is the option: put
each inside its `<label>` as a `<figure>`, so the user clicks the one they want. `planner.css`
lays such a label out as a card with a ring when picked; the option's name is the label's text
outside the figure.

```html
<fieldset data-decision="logo">
  <legend>Which logo?</legend>
  <div class="grid">
    <label><input type="radio" name="logo" value="a">
      <figure><svg …></svg></figure>
      <span>A · Monogram <small>Reads at 16px.</small></span></label>
    <label><input type="radio" name="logo" value="b" checked>
      <figure><div class="app-mock">…</div></figure>
      <span>B · Wordmark <span class="recommended">recommended</span></span></label>
  </div>
</fieldset>
```

## Replies

Keep a reply to a sentence or two: what you changed, or what you need. The user reads it in the
planner's rail.
