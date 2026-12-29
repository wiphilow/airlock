#!/bin/sh
# Tests for the check scripts. Links are built from parts so this file passes its own check.
here=$(cd "$(dirname "$0")" && pwd)
failed=0
expect() { # expect <pass|fail> <name> <script> <text>
  if printf '%b\n' "$4" | "$here/$3" >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" != "$1" ]; then echo "FAILED: $2 (expected $1, got $got)"; failed=1; fi
}
host=claude.ai
gpt=chatgpt.com

expect fail "session link" check-private-links.sh "see https://$host/code/session_123"
expect fail "chat link" check-private-links.sh "see https://$host/chat/123"
expect fail "ChatGPT link" check-private-links.sh "see https://$gpt/c/123"
expect pass "ordinary text" check-private-links.sh "Claude and ChatGPT are supported"
expect pass "provider site" check-private-links.sh "https://platform.claude.com/"
expect pass "good commit" check-commit-message.sh "feat(sealed): count blank cells"
expect pass "co-author" check-commit-message.sh "fix: keep last row\n\nCo-Authored-By: Someone <a@example.com>"
expect fail "no type" check-commit-message.sh "Update stuff"
expect fail "session line" check-commit-message.sh "feat: add loader\n\nClaude-Session: x"

# A link added in one commit and removed in the next must still fail.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
(
  cd "$work" || exit 1
  git init -q -b main
  git config user.name Test
  git config user.email test@example.com
  git config commit.gpgsign false
  echo start > a.txt && git add . && git commit -qm "chore: start"
  git checkout -qb work
  echo "https://$host/code/session_123" > b.txt && git add . && git commit -qm "docs: add note"
  git rm -q b.txt && git commit -qm "docs: remove note"
  git checkout -qb clean main
  echo fine > c.txt && git add . && git commit -qm "docs: add file"
  git checkout -qb big main
  head -c 1000001 /dev/zero > big.bin && git add . && git commit -qm "docs: add big file"
) || { echo "FAILED: could not create the test repository"; exit 1; }
cd "$work" || exit 1
"$here/check-changes.sh" main work >/dev/null 2>&1 && { echo "FAILED: link in history was missed"; failed=1; }
"$here/check-changes.sh" main big >/dev/null 2>&1 && { echo "FAILED: large file was missed"; failed=1; }
"$here/check-changes.sh" main clean >/dev/null 2>&1 || { echo "FAILED: clean branch was refused"; failed=1; }

[ $failed -eq 0 ] && echo "All checks work"
exit $failed
