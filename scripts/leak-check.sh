#!/usr/bin/env bash
# Run before every push (the pre-push hook calls it). Fails on:
#  1. any term of a PRIVATE denylist kept OUTSIDE this repo (default ~/.config/pinthread/denylist, regex per line, case-insensitive),
#     searched in the working tree AND the whole git history;
#  2. gitleaks findings (secrets) in the history;
#  3. commit authors/committers that are not a noreply address.
# The history check starts after a baseline commit (kept outside the repo): history that is already public is not rewritten.
# In CI only 2 and 3 run (the denylist is not in the repo on purpose).
set -euo pipefail
cd "$(dirname "$0")/.."
fail=0
DENY="${PINTHREAD_DENYLIST:-$HOME/.config/pinthread/denylist}"
if [ -f "$DENY" ]; then
  pattern="$(grep -v '^\s*$' "$DENY" | paste -sd'|' -)"
  if git grep -nIiE "$pattern" -- . ':!pnpm-lock.yaml' >/tmp/.pinthread-leak 2>/dev/null; then
    echo "LEAK: denylist term in the working tree:"; head -5 /tmp/.pinthread-leak; fail=1
  fi
  base="$(cat "${PINTHREAD_HISTORY_BASELINE:-$HOME/.config/pinthread/history-baseline}" 2>/dev/null || true)"
  range="--all"
  [ -n "$base" ] && range="$base..HEAD"
  if git log -p $range | grep -E '^\+[^+]' | grep -iE "$pattern" | grep -v '^[-+ ]*$' >/tmp/.pinthread-leak 2>/dev/null; then
    echo "LEAK: denylist term in the git history:"; head -5 /tmp/.pinthread-leak; fail=1
  fi
  rm -f /tmp/.pinthread-leak
else
  echo "note: no denylist at $DENY, skipping the term check"
fi
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --source . --log-opts="--all" --no-banner --redact >/dev/null 2>&1 || { echo "LEAK: gitleaks found secrets"; fail=1; }
else
  echo "note: gitleaks not installed, skipping secret scan"
fi
bad="$(git log --all --format='%ae%n%ce' | sort -u | grep -v 'users.noreply.github.com' | grep -v '^$' || true)"
if [ -n "$bad" ]; then echo "LEAK: non-noreply commit email in history: $bad"; fail=1; fi
[ "$fail" = 0 ] && echo "leak check passed"
exit "$fail"
