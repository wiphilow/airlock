---
name: write-issue-pr
description: Write or edit GitHub issues, pull request descriptions and review replies for this repository. Use every time one is created or changed.
---

# Writing issues and pull requests

Write the way you would explain it to a teammate in chat. Most need one to three short paragraphs.

**Issues** say what we want and why, plus anything already known that would save time: a likely trap, an open question, a decision already made. End with "Needs #4" if it depends on something.

**Pull requests** are a cover note for the reviewer. Say what changed and why, then point to the part that deserves a close look. Mention testing only when it tells them something the checks don't, such as "only tried on Mac". The diff already shows the file list.

- No standard sections. No Summary, Motivation, Acceptance criteria, Out of scope or Test plan headings. Use a heading only when the text is long enough to get lost in.
- Use a list only for things that really are a list, such as steps to reproduce.
- If "done" isn't obvious, say what done looks like in a sentence.
- Titles are short and plain: "Add leak tests", not "Implement comprehensive leak detection framework".
- Leave out anything the reader would skip. A one-line fix gets a one-line description.
- Skip filler such as "robust", "comprehensive", "seamless", "leverage" and "this ensures that". No emoji, no bold labels at the start of each line.
- Say what you don't know or didn't test.

A bug needs what happened, what you expected, and how to reproduce it. Use fake data.

## Example

> **CSV loader drops the last row**
>
> If a file doesn't end with a newline, the last row goes missing. Easy to see with a three-line CSV saved from Excel on Windows: the app says 2 rows.
>
> Probably the chunk reader in `packages/sealed`, which only emits a row when it sees a line break.
