# Shared by pm-page.sh and pm-page-restart.sh (sourced, not run).
# Local settings of the PO page, outside the repository (machine names are not committed):
#   ${PM_PAGE_CONFIG:-$HOME/.config/aiassistant/$(basename "$PWD").env}
# one KEY=value per line; only PM_ALLOW_HOST is read (read as text, never executed). An environment
# variable wins over the file.

PM_PAGE_CONFIG="${PM_PAGE_CONFIG:-$HOME/.config/aiassistant/$(basename "$PWD").env}"
if [ -z "${PM_ALLOW_HOST:-}" ] && [ -f "$PM_PAGE_CONFIG" ]; then
  PM_ALLOW_HOST="$(sed -n 's/^PM_ALLOW_HOST=//p' "$PM_PAGE_CONFIG" | tail -1 | tr -d '"'"'"' \r')"
fi
PORT="${PM_PORT:-$(node tools/pm.mjs config port)}"   # PM_PORT only for tests
URL="http://127.0.0.1:$PORT/"

listening() { ss -ltn 2>/dev/null | grep -q "127.0.0.1:$PORT "; }

# The pid listening on 127.0.0.1:$PORT, empty when none (only our own processes are visible).
listener_pid() { ss -ltnp 2>/dev/null | grep "127.0.0.1:$PORT " | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2; }

# Arguments of `pm serve` for this page.
serve_args() {
  local ref="${1:-}"
  args=(serve --port "$PORT")
  [ -n "$ref" ] && args+=(--ref "$ref")
  [ -n "${PM_ALLOW_HOST:-}" ] && args+=(--allow-host "$PM_ALLOW_HOST")
  [ "${PM_NO_FETCH:-}" = 1 ] && args+=(--no-fetch)   # tests only
  return 0
}
