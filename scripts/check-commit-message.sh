#!/bin/sh
# Checks one commit message, read from standard input.
here=$(dirname "$0")
message=$(cat)
subject=$(printf '%s\n' "$message" | head -n 1)

case $subject in
  "Merge "* | "Revert "*) ;;
  *)
    if ! printf '%s\n' "$subject" | grep -qE '^(feat|fix|docs|test|refactor|chore)(\([a-z-]+\))?!?: .+'; then
      echo "Start the commit message with a type, such as 'feat: add CSV loader'." >&2
      echo "Types: feat, fix, docs, test, refactor, chore." >&2
      exit 1
    fi
    ;;
esac
printf '%s\n' "$message" | "$here/check-private-links.sh" "commit message"
