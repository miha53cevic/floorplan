#!/bin/sh
# Installs or updates lens-plan:
#
#   curl -fsSL https://raw.githubusercontent.com/miha53cevic/lens-plan/main/install.sh | sh
#
# What it does:
#   1. Downloads the lens-plan binary (macOS, Apple silicon) from the latest GitHub release of
#      miha53cevic/lens-plan, beside where it goes, and checks that it runs.
#   2. Puts it in ~/.lens-plan/bin/lens-plan, replacing an older one there.
#   3. Links it into the first writable folder on your PATH among /opt/homebrew/bin,
#      /usr/local/bin, ~/.local/bin and ~/.bun/bin (LENS_PLAN_BIN_DIR picks another). Something
#      else already there, such as a checkout's link from `bun run install-local`, is left alone.
#   4. Runs `lens-plan setup`, which writes the /lens-plan skill to ~/.claude/skills/lens-plan.
#   5. On an update, stops running planners, so the next command starts the new one.
#
# What it doesn't do: use sudo, or touch anything but those files.
#
# LENS_PLAN_INSTALL_URL overrides the download, LENS_PLAN_HOME the ~/.lens-plan folder (the tests use both).

set -eu

URL="${LENS_PLAN_INSTALL_URL:-https://github.com/miha53cevic/lens-plan/releases/latest/download/lens-plan-darwin-arm64}"
HOME_DIR="${LENS_PLAN_HOME:-$HOME/.lens-plan}"
BIN_DIR="$HOME_DIR/bin"
BIN="$BIN_DIR/lens-plan"

fail() {
  echo "lens-plan: $1" >&2
  exit 1
}

[ "$(uname -s)" = Darwin ] || fail "lens-plan is macOS-only for now"
[ "$(uname -m)" = arm64 ] || fail "lens-plan needs Apple silicon (arm64)"

# 1. Download beside where it goes, so the move is a rename
mkdir -p "$BIN_DIR"
TMP="$BIN_DIR/.lens-plan-download-$$"
trap 'rm -f "$TMP"' EXIT

echo "Downloading lens-plan…"
curl -fL --progress-bar "$URL" -o "$TMP" || fail "couldn't download $URL"
chmod 755 "$TMP"
VERSION=$("$TMP" --version 2>/dev/null) || fail "the download doesn't run"

# 2. Put it in place
UPDATING=no
[ -e "$BIN" ] && UPDATING=yes
mv -f "$TMP" "$BIN" || fail "couldn't put lens-plan in $BIN_DIR"

# 3. Link it onto the PATH
on_path() {
  case ":$PATH:" in *":$1:"*) return 0 ;; *) return 1 ;; esac
}
LINKED=""
for dir in ${LENS_PLAN_BIN_DIR:-} /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin" "$HOME/.bun/bin"; do
  [ -d "$dir" ] && [ -w "$dir" ] && on_path "$dir" || continue
  link="$dir/lens-plan"
  if [ -L "$link" ] && [ "$(readlink "$link")" = "$BIN" ]; then
    LINKED="$link"
  elif [ -e "$link" ] || [ -L "$link" ]; then
    echo "Left $link: it isn't this install's (a checkout's link? bun run uninstall-local there, then run this again)."
    LINKED="skipped"
  else
    ln -s "$BIN" "$link"
    LINKED="$link"
  fi
  break
done
[ -n "$LINKED" ] || echo "No writable folder on your PATH among the usual ones; run $BIN directly, or set LENS_PLAN_BIN_DIR and run this again."

# 4. The skill
"$BIN" setup

# 5. Running planners serve the old page until they restart
[ "$UPDATING" = yes ] && "$BIN" stop --all >/dev/null 2>&1 || true

echo "lens-plan $VERSION is in $BIN."
echo "In your agent, in a repository: /lens-plan <what to plan>. Later, lens-plan update gets the newest."
