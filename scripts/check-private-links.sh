#!/bin/sh
# Reads text on standard input. Fails if it links to a private chat or session.
# Prints line numbers only, so the link is not copied into public logs.
pattern='claude\.ai/(code|chat|project|artifact|share)/|chatgpt\.com/(c|g|share)/|^claude-session:'
found=$(grep -niE "$pattern" | cut -d: -f1 | tr '\n' ' ')
if [ -n "$found" ]; then
  echo "Private chat link in ${1:-text}, line(s): $found" >&2
  exit 1
fi
