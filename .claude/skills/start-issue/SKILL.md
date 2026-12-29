---
name: start-issue
description: Take a GitHub issue from branch to draft pull request. Use when asked to start, build, work on or fix an issue in this repository.
---

# Start an issue

1. Read the whole issue, its comments and the issues it depends on. If a dependency is still open, say so and stop.
2. Read `docs/architecture.md` and the `CLAUDE.md` of each package you will touch.
3. Work out what done looks like. If that is unclear or conflicts with a seal rule, ask before coding.
4. Update `main`, then create `<type>/<issue number>-<short-name>`.
5. Work in small commits. Each one does one thing, includes its tests and has a Conventional Commit message.
6. Run the checks listed in the root `CLAUDE.md`. Report failures as they are. Never skip or weaken a test to pass.
7. If anything under `packages/` changed, run the `seal-check` skill.
8. Open a draft pull request with `Closes #<number>`, written with the `write-issue-pr` skill. Say if something was not tested on Mac or Windows.

Keep to the issue. Open a new issue for anything else you find.
