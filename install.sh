#!/bin/sh
# Installs or updates floorplan:
#
#   curl -fsSL https://raw.githubusercontent.com/miha53cevic/floorplan/main/install.sh | sh
#
# What it does:
#   1. Downloads the floorplan binary (macOS, Apple silicon) from the latest GitHub release of
#      miha53cevic/floorplan, beside where it goes, and checks that it runs.
#   2. Puts it in ~/.floorplan/bin/floorplan, replacing an older one there.
#   3. Links it into the first writable folder on your PATH among /opt/homebrew/bin,
#      /usr/local/bin, ~/.local/bin and ~/.bun/bin (FLOORPLAN_BIN_DIR picks another). Something
#      else already there, such as a checkout's link from `bun run install-local`, is left alone.
#   4. Runs `floorplan setup`, which writes the /floorplan skill to ~/.claude/skills/floorplan and
#      ~/.agents/skills/floorplan (the shared folder other agents read).
#   5. On an update, stops running planners, so the next command starts the new one.
#
# What it doesn't do: use sudo, or touch anything but those files. `floorplan uninstall` removes them.
#
# FLOORPLAN_INSTALL_URL overrides the download, FLOORPLAN_HOME the ~/.floorplan folder (the tests use both).

set -eu

URL="${FLOORPLAN_INSTALL_URL:-https://github.com/miha53cevic/floorplan/releases/latest/download/floorplan-darwin-arm64}"
HOME_DIR="${FLOORPLAN_HOME:-$HOME/.floorplan}"
BIN_DIR="$HOME_DIR/bin"
BIN="$BIN_DIR/floorplan"

fail() {
  echo "floorplan: $1" >&2
  exit 1
}

[ "$(uname -s)" = Darwin ] || fail "floorplan is macOS-only for now"
[ "$(uname -m)" = arm64 ] || fail "floorplan needs Apple silicon (arm64)"

# 1. Download beside where it goes, so the move is a rename
mkdir -p "$BIN_DIR"
TMP="$BIN_DIR/.floorplan-download-$$"
trap 'rm -f "$TMP"' EXIT

echo "Downloading floorplan…"
curl -fL --progress-bar "$URL" -o "$TMP" || fail "couldn't download $URL"
chmod 755 "$TMP"
VERSION=$("$TMP" --version 2>/dev/null) || fail "the download doesn't run"

# 2. Put it in place
UPDATING=no
[ -e "$BIN" ] && UPDATING=yes
mv -f "$TMP" "$BIN" || fail "couldn't put floorplan in $BIN_DIR"

# 3. Link it onto the PATH
on_path() {
  case ":$PATH:" in *":$1:"*) return 0 ;; *) return 1 ;; esac
}
LINKED=""
for dir in ${FLOORPLAN_BIN_DIR:-} /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin" "$HOME/.bun/bin"; do
  [ -d "$dir" ] && [ -w "$dir" ] && on_path "$dir" || continue
  link="$dir/floorplan"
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
[ -n "$LINKED" ] || echo "No writable folder on your PATH among the usual ones; run $BIN directly, or set FLOORPLAN_BIN_DIR and run this again."

# 4. The skill
"$BIN" setup

# 5. Running planners serve the old page until they restart
[ "$UPDATING" = yes ] && "$BIN" stop --all >/dev/null 2>&1 || true

echo "floorplan $VERSION is in $BIN."
echo "In your agent, in a repository: /floorplan <what to plan>. Later, floorplan update gets the newest."
