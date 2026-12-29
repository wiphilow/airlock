#!/bin/sh
# Checks every commit and added line between two points, such as: check-changes.sh origin/main HEAD
set -u
here=$(dirname "$0")
base=$1
head=$2
failed=0

for commit in $(git rev-list "$base..$head"); do
  if ! git log -1 --format=%B "$commit" | "$here/check-commit-message.sh"; then
    echo "  in commit $(git rev-parse --short "$commit")" >&2
    failed=1
  fi
  # Look at each commit, because a link removed later still stays in the history.
  if ! git show --format= --unified=0 "$commit" | grep '^+' | sed 's/^+//' | "$here/check-private-links.sh" "files"; then
    echo "  in commit $(git rev-parse --short "$commit")" >&2
    failed=1
  fi
done

limit=1000000
git diff --name-only --diff-filter=AM "$base...$head" | {
  big=0
  while IFS= read -r file; do
    size=$(git cat-file -s "$head:$file")
    if [ "$size" -gt "$limit" ]; then
      echo "File over 1 MB: $file" >&2
      big=1
    fi
  done
  exit $big
} || failed=1

exit $failed
