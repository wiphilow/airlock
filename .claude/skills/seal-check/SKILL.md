---
name: seal-check
description: Review a change for ways file contents could reach the network. Use before opening or approving a pull request that touches packages/, dependencies, build settings or sandbox permissions.
---

# Seal check

Try to break the seal. Do not just confirm that the change looks fine.

1. List the changed files with `git diff --stat main...HEAD`, then read the full diff.
2. Go through the numbered "Rules of the seal" in `docs/architecture.md`. For each rule the change touches, find the code that upholds it.
3. Look for these in particular:
   - a network call, remote asset or telemetry in `sealed` or `window`, including inside a new dependency
   - a file path or file read in `courier`
   - a new or longer free-text field in `protocol`
   - cell values, file names or provider keys in a log or error
   - text written by the local model inside an outgoing message
   - a send, retry or error report without the user's approval
   - an import between `sealed`, `window` and `courier`
   - a new sandbox permission on Mac or Windows
4. Trace one planted value from file to screen. Name every place it is copied.
5. Run the leak tests if they exist. If they do not cover this change, add one.

## Report

For each finding give the file and line, the rule number, how the data would get out, and the fix. Then list the rules you checked and anything you could not check. If a Mac or Windows result was not tested on that system, say so.
