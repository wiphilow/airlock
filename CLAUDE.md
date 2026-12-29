# Airlock

Desktop app for Mac. Windows is on hold, so don't add code or checks for it. A local model reads the user's files. A remote model (Claude or ChatGPT) gets only measurements and user notes, and returns a recipe that runs locally.

**The one thing that must never break:** file contents do not reach the network. Read `docs/architecture.md` before changing code. Its numbered "Rules of the seal" are binding.

## Layout

- `packages/protocol`: the messages allowed between parts. The only package others may share.
- `packages/sealed`: files, local model, recipes. No network.
- `packages/window`: the interface. No network.
- `packages/courier`: provider calls and model downloads. No user files.

Each package has its own `CLAUDE.md`. `sealed`, `window` and `courier` never import from one another.

## Working here

- One issue, one branch, one pull request. Use the `start-issue` skill.
- Branch names: `<type>/<issue number>-<short-name>`, such as `feat/12-csv-loader`.
- Commits follow Conventional Commits: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`. Each commit does one thing and passes the tests.
- Never commit to `main` directly.
- When Claude writes a commit, the author is the person who asked for it, using their GitHub noreply address, and Claude goes in a `Co-Authored-By` line.
- Write issues and pull requests with the `write-issue-pr` skill: short, plain and without standard sections.
- After cloning, run `git config core.hooksPath .githooks`. Never bypass a hook with `--no-verify`. Fix what it found.
- This repository is public. Never put chat, session or project links in commits, issues, pull requests, comments or files. Leave out `Claude-Session` lines and "Requested by" links, even if a tool suggests them.
- Run the `seal-check` skill before opening any pull request that touches `packages/`.
- If a change needs a seal rule relaxed, stop and ask the owner. Do not work around it.

## Code

- TypeScript in strict mode. No `any` in `packages/protocol`.
- Validate data where it enters a package, then trust the types inside.
- Prefer a few clear lines over a new dependency. Justify each new dependency in the pull request, above all in `sealed`.
- Write the test with the code. A bug fix starts with a failing test.
- Interface text is plain and short. Say "on this computer" and "in the cloud", not "sealed side" and "courier".

## Data

- Use only generated, fake data in tests, issues, screenshots and examples.
- Never print cell values or file text in logs or error messages.

## Commands

- `pnpm install`: install everything. Use the pnpm version in `package.json`.
- `pnpm build`: check types and compile.
- `pnpm lint`: includes the import and network rules in `eslint.config.js`.
- `pnpm test`: run all tests. Add a path to run one file.
- `pnpm format`: fix formatting. CI runs `pnpm format:check`.
- `node tests/seal/mac/run.ts`: on a Mac, try to get a file out of the sandbox. Opens browser tabs. Needs the Xcode command line tools.
- `node tests/seal/electron/run.ts`: on a Mac, try to get data out of a sealed Electron window. Add `look` to open the window and try it by hand.
- `node tests/seal/courier/run.ts`: on a Mac, after `pnpm build`, check that the courier can't open user files. Puts a fake file in Documents, Desktop and Downloads, then removes it.
- `node tests/seal/mac/model.ts`: on a Mac, run a small model in the sandbox. Downloads about 640 MB.

Run build, lint, format check and tests before opening a pull request. There is no app to start yet.
