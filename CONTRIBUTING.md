# Contributing

Thanks for helping. Airlock makes a privacy promise, so changes are kept small and easy to review.

## Workflow

1. Start from an issue. Open one first if none exists.
2. Create a branch named `<type>/<issue number>-<short-name>`, such as `feat/12-csv-loader`.
3. Make small commits using [Conventional Commits](https://www.conventionalcommits.org/), such as `feat(sealed): count blank cells`.
4. Open a pull request that says `Closes #12`. One pull request closes one issue.

## Before you open a pull request

- Read the "Rules of the seal" in [docs/architecture.md](docs/architecture.md). A change that weakens a rule needs its own issue and discussion first.
- Add tests with your change.
- Use only generated, fake data. Never attach real files to issues, tests or screenshots.
- Explain any new dependency.

Contributions are licensed under [Apache 2.0](LICENSE).
