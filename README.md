# Airlock

Ask Claude or ChatGPT about your files without sending them the files.

Airlock is a desktop app for Mac that puts two AI models side by side. A **local model** on your computer reads your data. A **remote model** you choose, Claude or ChatGPT, does the hard thinking. The remote model gets measurements such as column names, types and row counts, plus any notes you add. It never gets the rows or the file contents.

> **Status: early development.** There is nothing to install yet. The first job is to prove that the seal described below holds on a Mac. Windows may come later.

## How it works

1. You add a file. The sealed side opens and measures it.
2. The local model flags private columns and picks useful statistics.
3. You add notes for either model.
4. Airlock shows you the exact message for the remote model. **Nothing is sent until you approve it, every time.**
5. The remote model replies with a recipe, such as an SQL query.
6. The recipe runs on your computer, and you see the answer there.

## How your data stays closed off

Airlock is split into two parts, and neither can leak a file alone.

| Part | Can open your files | Can use the internet |
| --- | --- | --- |
| Sealed side: files, local model, answers | Yes | No |
| Courier: talks to Claude or ChatGPT | No | Yes |

The design relies on the operating system to enforce both limits, so it does not depend on either model behaving well. Only a small fixed form passes between the two parts, and that form has no field for rows.

**What this does not promise:** measurements come from your data, so they reveal something about it. A "Notes only" setting will send nothing except what you type. Airlock cannot protect a computer that already has malware.

Read [docs/architecture.md](docs/architecture.md) for the full design.

## Planned file types

| Stage | Files |
| --- | --- |
| First | CSV, Excel, Parquet, JSON, SQLite |
| Next | PDF, Word, PowerPoint, HTML, Markdown, text, code, images and scans |
| Later | Audio and video |

CSV can be read so far. Any other file can be added, but Airlock will show only its name, size and type.

## Connecting models

- **Local:** choose a model that fits your computer's memory. It runs inside the sealed side, with no account.
- **ChatGPT:** sign in with a Plus or Pro plan, or use an OpenAI API key.
- **Claude:** use an API key from the [Claude Console](https://platform.claude.com/). Anthropic does not allow other apps to offer Claude.ai login.

## Roadmap

1. Prove the seal on Mac
2. Tables, end to end
3. The full interface
4. Documents and images
5. Security review and public release
6. Audio, video, databases and more providers

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[Apache 2.0](LICENSE)
