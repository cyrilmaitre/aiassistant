#!/usr/bin/env bash
# Opens the PO page of the lots (tools/pm.mjs serve) in Firefox; starts the page first if needed.
#
#   tools/pm-page.sh            reads the main branch (default)
#   tools/pm-page.sh <ref>      reads another ref, e.g. a lot branch to review
#
# Double-click it in the file manager (choose "Execute"), or run it from a terminal.
# The page listens on 127.0.0.1, the port of aiassistant.json only and always runs from the main worktree (the first of
# `git worktree list`), never from a lot folder that may be deleted later. When something already
# listens on the port, the script inspects it before touching anything:
#   - a `tools/pm.mjs serve` whose folder no longer exists is stopped (by its pid) and replaced by a
#     fresh page started from the main worktree;
#   - a page whose folder is still there is kept: a healthy one (fetchOk true) as is, and one whose
#     fetchOk is false or unreadable keeps its banner — never a restart loop, never a kill on a
#     network error;
#   - anything else on the port is refused (exit 2) and left running.
# PM_ALLOW_HOST=<name>[,<name>] also lets the page answer those host names (a host name published by
# `tailscale serve`, for the phone): passed to `pm serve --allow-host`, never a wildcard. Without the variable it
# is read from ~/.config/aiassistant/<project folder>.env (see pm-page-common.sh). To restart a running page with
# new code or settings: pm-page-restart.sh.
set -u
export PATH="$HOME/.local/bin:$PATH"   # node lives here, not in the PATH of a file-manager launch
cd "$(dirname "$(readlink -f "$0")")/.." || exit 1

# shellcheck source=pm-page-common.sh
. tools/pm-page-common.sh
LOG="${TMPDIR:-/tmp}/pm-page-$(basename "$PWD").log"
REF="${1:-}"

# The main worktree (first path of `git worktree list --porcelain`), so the page does not depend on a
# lot folder. Empty when git or the list is unavailable: the script root is the fallback.
main_worktree() { git worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p' | head -1; }

root="$(main_worktree)"
if [ -n "$root" ] && [ -d "$root" ]; then
  cd "$root" || exit 1
fi

# Starts the page from the current directory (the main worktree) and waits for it to answer.
start_page() {
  serve_args "$REF"
  nohup node tools/pm.mjs "${args[@]}" >"$LOG" 2>&1 &
  echo "page started (pid $!, log $LOG)"
  for _ in $(seq 1 60); do listening && break; sleep 0.5; done
  if ! listening; then
    echo "the page did not start, see $LOG"
    command -v notify-send >/dev/null && notify-send "PO page" "It did not start, see $LOG"
    exit 1
  fi
}

# True when the running page answers /api/version with "fetchOk": true (bounded curl, JSON parsed by
# node). A network error, a timeout or an unparsable answer is "not healthy": never a reason to kill.
page_fetch_ok() {
  local body
  body="$(curl -s --max-time 5 "${URL}api/version" 2>/dev/null)" || return 1
  [ -n "$body" ] || return 1
  printf '%s' "$body" | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      try { process.exit(JSON.parse(s).fetchOk === true ? 0 : 1); } catch { process.exit(1); }
    });'
}

if listening; then
  pid="$(listener_pid)"
  if [ -z "$pid" ]; then
    echo "refused: something listens on 127.0.0.1:$PORT but its process is not visible"; exit 2
  fi
  cmd="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null)"
  case "$cmd" in
    *"tools/pm.mjs serve"*) ;;
    *) echo "refused: pid $pid on port $PORT is not the PO page (${cmd:-unreadable})"; exit 2 ;;
  esac
  cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null)"; cwd="${cwd%" (deleted)"}"
  if [ -n "$cwd" ] && [ ! -d "$cwd" ]; then
    # The page was started from a folder that no longer exists: replace it from the main worktree.
    echo "replacing the stale page (pid $pid): its folder $cwd is gone"
    kill "$pid"
    for _ in $(seq 1 20); do listening || break; sleep 0.5; done
    if listening; then echo "the old page (pid $pid) did not stop"; exit 1; fi
    start_page
  elif [ -n "$REF" ]; then
    echo "a page already runs on port $PORT: stop it first to read another ref ($REF)"
  elif page_fetch_ok; then
    echo "the page on port $PORT is healthy (pid $pid): kept"
  else
    echo "the page on port $PORT (pid $pid) is kept with its banner: fetchOk is not true (no restart loop)"
  fi
else
  start_page
fi

if command -v firefox >/dev/null; then
  nohup firefox --new-tab "$URL" >/dev/null 2>&1 &
elif command -v flatpak >/dev/null && flatpak info org.mozilla.firefox >/dev/null 2>&1; then
  nohup flatpak run org.mozilla.firefox --new-tab "$URL" >/dev/null 2>&1 &
else
  xdg-open "$URL" >/dev/null 2>&1 &
fi
