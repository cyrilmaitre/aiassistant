#!/usr/bin/env bash
# Restarts the PO page of the lots (tools/pm.mjs serve on 127.0.0.1, the port of aiassistant.json), for example after a merge that
# changed its code, or to add a host name. Only on the PO's request (skill pm-page).
#
#   tools/pm-page-restart.sh          reads the main branch
#   tools/pm-page-restart.sh <ref>    reads another ref
#
# It stops only a `node tools/pm.mjs serve` listening on the port, by its pid, and refuses anything else.
# The new page runs detached (it survives the session that started it), with PM_ALLOW_HOST from the
# environment or from ~/.config/aiassistant/<project folder>.env. It checks the page answers 200 on
# 127.0.0.1 and on each allowed name, and 403 on an unknown name. No browser is opened.
set -u
export PATH="$HOME/.local/bin:$PATH"
cd "$(dirname "$(readlink -f "$0")")/.." || exit 1
# shellcheck source=pm-page-common.sh
. tools/pm-page-common.sh
LOG="${PM_PAGE_LOG:-$HOME/.cache/pm-page-$(basename "$PWD").log}"
REF="${1:-}"

code() { curl -s -o /dev/null -w '%{http_code}' -H "Host: $1" "$URL"; }

old="$(listener_pid)"
if listening && [ -z "$old" ]; then
  echo "refused: something listens on 127.0.0.1:$PORT but its process is not ours"; exit 2
fi
if [ -n "$old" ]; then
  cmd="$(tr '\0' ' ' < "/proc/$old/cmdline" 2>/dev/null)"
  case "$cmd" in
    *"tools/pm.mjs serve"*) ;;
    *) echo "refused: pid $old on port $PORT is not the PO page ($cmd)"; exit 2 ;;
  esac
  kill "$old"
  for _ in $(seq 1 20); do listening || break; sleep 0.5; done
  if listening; then echo "the old page (pid $old) did not stop"; exit 1; fi
  echo "stopped the old page (pid $old)"
fi

serve_args "$REF"
mkdir -p "$(dirname "$LOG")"
setsid nohup node tools/pm.mjs "${args[@]}" >"$LOG" 2>&1 < /dev/null &
for _ in $(seq 1 120); do listening && break; sleep 0.5; done
if ! listening; then echo "the page did not start, see $LOG"; exit 1; fi

bad=0
[ "$(code "127.0.0.1:$PORT")" = 200 ] || { echo "FAIL: 127.0.0.1:$PORT does not answer 200"; bad=1; }
IFS=',' read -r -a hosts <<< "${PM_ALLOW_HOST:-}"
for h in "${hosts[@]}"; do
  [ -z "$h" ] && continue
  [ "$(code "$h")" = 200 ] || { echo "FAIL: $h does not answer 200"; bad=1; }
done
[ "$(code unknown.invalid)" = 403 ] || { echo "FAIL: an unknown host name is not refused (403)"; bad=1; }
[ $bad -eq 0 ] || { echo "see $LOG"; exit 1; }
echo "ok: page restarted (pid $(listener_pid)), answers 127.0.0.1:$PORT${PM_ALLOW_HOST:+ and $PM_ALLOW_HOST}; log $LOG"
