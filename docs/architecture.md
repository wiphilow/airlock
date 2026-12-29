# Architecture

This is the source of truth for how Airlock is built. Change it in the same pull request as any code that changes the design.

## The parts

| Package | Job | Files | Network | Provider keys |
| --- | --- | --- | --- | --- |
| `packages/sealed` | Opens and measures files, runs the local model, runs recipes, builds the message | Yes, those the user picks | **No** | No |
| `packages/window` | Shows data, notes, the approval screen and answers | Only through `sealed` | **No** | Only while the user types one |
| `packages/courier` | Sends approved messages, downloads models | **No user files** | Yes | Yes |
| `packages/protocol` | Defines the only messages that may pass between the parts | None | None | None |

`window` shows real data, so it is sealed as well. A key typed into it goes straight to `courier` and is not stored on the sealed side.

```mermaid
flowchart TB
  subgraph S["Sealed side: no network"]
    F[Your files] --> T[Local tools]
    T <--> L[Local model]
    L --> G[Privacy gate and your approval]
    R[Recipe check] --> T
    T --> A[Answer on screen]
  end
  G -- fixed form --> C["Courier: cannot read your files"]
  C -- recipe --> R
  C <--> M[Claude or ChatGPT]
```

## Rules of the seal

Refer to these by number in issues, reviews and tests.

1. **No network on the sealed side.** The operating system denies it. App code alone is not enough.
2. **No user files in the courier.** The operating system denies it. The courier can write only to its own model download folder.
3. **One doorway.** The parts talk only through the messages in `packages/protocol`. The receiver validates every message and rejects unknown fields.
4. **No rows, ever.** No message to the courier may have a field meant for cell values, file text, file names or query results. There are two exceptions: category values under rule 6, and row headers such as "Revenue" when the user allows them for that table. Row headers are off by default, limited to tables of 200 rows, and private ones are still sent as placeholders.
5. **No free text from the local model.** It may choose labels from a fixed list, choose which statistics to run, and mark parts of the user's text to hide. Its own sentences are shown to the user but never placed in a message.
6. **Small groups stay private.** A category value may be sent only if at least 10 rows share it and its column is not flagged. Never send a minimum or maximum. Tables with fewer than 10 rows send structure only, plus any row headers the user allowed.
7. **Check against the source.** Text in a message is compared with the loaded files. Matches are blocked, except values allowed by rules 4 and 6.
8. **Approve every message.** The user sees the exact content before it goes. There is no "always allow", including for retries and error reports.
9. **Recipes are data, not code.** The remote model may return only read-only SQL, listed reading steps and chart descriptions. Each is checked before it runs.
10. **Errors are categories.** Send an error type, never the error message, because messages can quote data.
11. **Keep a record.** Every message sent is saved word for word on the computer.

## The messages

All of them are in `packages/protocol`. A message with an unknown field is refused whole, and the only reason given is a fixed word.

| Message | Direction | Carries |
| --- | --- | --- |
| `approved-request` | To the courier | The exact text the user approved, and its hash |
| `download` | To the courier | A model from a fixed list |
| `recipe` | From the courier | SQL and chart steps, and an explanation to show as plain text |
| `error` | From the courier | An error type |
| `download-progress`, `download-done` | From the courier | Byte counts |

The approved text is a request. It holds:

- the user's question and notes
- the chosen provider and model
- for each table, a number instead of its name, and how many rows it has
- for each column, its type, and unless the user flagged it, its name, counts, average, spread and common categories
- which column holds row headers, if any, and the headers themselves only if the user allowed it

There is no median, because it is often a real cell value. Tables and groups under 10 rows are refused by the validator, not only by the code that builds the message.

### Placeholders

A column name, category or row header can be private in itself, such as a patient's name. It is then sent as a kind from a fixed list and a number, shown as "person 1". The same text gets the same number throughout a request, so the remote model can still tell people apart.

- The list of what each placeholder means stays on the sealed side. No message has a field for it.
- Numbers are given out in random order, so they don't reveal the order in the file.
- When a recipe comes back, the sealed side swaps the real values in before running it, and in the answer on screen.
- Fixed checks and the local model decide what becomes a placeholder. Either can add one, and only the user can remove one. A file that tricks the model can't undo what the checks found.

The local model can miss a name, so the approval screen shows every real name that would be sent. Placeholders are not a legal guarantee that data is anonymous.

The hash shows that the text did not change after approval. It does not prove that a person approved it, because any code on the sealed side can make a hash. The validator also can't know whether a name or note matches private data. Rules 6 and 7 need code on the sealed side for that.

## How each system enforces rules 1 and 2

Anything marked "Not tested" is a plan until a phase 1 issue proves it. Record the results here.

| System | Mechanism | State |
| --- | --- | --- |
| Mac, sealed side | Our own strict sandbox profile, applied before the helper starts | Tested, see below |
| Mac, window | The same idea, with the extra access a window needs (`tests/seal/electron/window.sb`) | Tested, see below |
| Mac, courier | A sandbox profile that refuses the user's files (`tests/seal/courier/courier.sb`) | Tested, see below |
| Windows | On hold until the Mac version works | Not planned yet |

### Mac results

`tests/seal/mac/run.ts` gives a helper an open file and has it try to get the contents out. It runs each attempt three ways. The run with no sandbox shows that the attempt really works.

| Attempt | No sandbox | Apple's App Sandbox | Our strict profile |
| --- | --- | --- | --- |
| TCP and UDP, to the internet and to localhost | Gets out | Blocked | Blocked |
| DNS lookup | Gets out | Blocked | Blocked |
| Mac web request (`URLSession`) | Gets out | Blocked | Blocked |
| Starting `curl` | Gets out | Blocked | Blocked |
| Opening a web address in the browser | Gets out | **Gets out** | Blocked |
| Telling Finder to open an address | Gets out | Blocked | Blocked |

So the App Sandbox alone breaks rule 1. A helper with no network permission can put data in a web address and ask the browser to open it. The sealed side uses `strict.sb` instead, which refuses everything that isn't listed.

A small model runs through `node-llama-cpp` inside the strict profile, and it can use the graphics chip (`tests/seal/mac/model.ts`).

These results are from GitHub's virtual Macs on macOS 26.7 and from one physical Mac with Apple silicon. Intel Macs are not tested.

What this doesn't settle:

- The file was opened by another process and handed over. Choosing one in a real file picker is not tested.
- The builds were signed without an Apple developer account.
- Apple calls the `sandbox-exec` command deprecated and doesn't document the profile language. A macOS update could change it, so these tests must pass on each new version before we support it.

### Window results

`tests/seal/electron/run.ts` starts Electron inside a strict profile with no network. The page, a table and a chart, draws normally and uses the graphics chip. These all get out with no sandbox and are blocked inside it:

- from the page: an image, `fetch`, a WebSocket, a link and a new window
- from Electron itself: Node and Chromium web requests, opening the browser, `open`, `curl` and asking Finder to open an address

So the window is built with Electron. Two things follow:

- Chromium can't set up its own sandbox inside ours, so it runs with `no-sandbox`. Our profile covers all of its processes, but they are no longer walled off from each other. The page must therefore only ever show our own code, with file contents as plain text.
- The profile allows the clipboard, so that people can copy and paste. Code in the window could put data there for another app to read.

These results are also from GitHub's virtual Macs and one physical Mac. File pickers, drag and drop, printing and screen readers are not tested. A picker can run outside the window and hand over an open file.

### Courier results

`tests/seal/courier/run.ts` puts a fake file in Documents, Desktop, Downloads, the home folder and the temporary folder. With no sandbox every attempt to read them works. In the courier's profile all of them are refused:

- opening the file, or listing its folder
- going through another path, a link in the models folder, or `cat`
- changing a file outside the models folder

It can still make secure web requests and write to the models folder. It can't make unencrypted requests or open a port.

These results are also from GitHub's virtual Macs and one physical Mac.

The system limits the courier to port 443, but not to certain hosts. The list of hosts is in `packages/courier/src/hosts.ts` and only our own code enforces it. No message can name a host, and redirects aren't followed. The courier also forgets which approvals it has used when it restarts, so the sealed side has to check its saved record before sending.

### How the two sides talk

A small launcher starts both programs and joins them with two pipes, one each way. There is no port and no shared file, and neither side gains a permission. Each message is one line of JSON. The launcher only connects the pipes and doesn't read them.

## Technology

| Need | Choice |
| --- | --- |
| Language | TypeScript, plus small native code where the operating system's sandbox needs it |
| Window | Electron and React. Electron passed the seal tests on Mac |
| Tables | DuckDB, with its external access turned off as a second layer. CSV files are read by our own small reader, which has no access to paths |
| Local model | llama.cpp through `node-llama-cpp`. Not Ollama, which is a separate program that Airlock cannot seal |
| Documents | Docling, run as a sealed helper |
| Keys | The operating system's encrypted storage, used by `courier` only |

## Test data

All test data is generated and fake. `tests/leaks.test.ts` plants a different random marker in every place private text can be, builds a message and sends it through the real courier to a test server. It then searches everything the courier received, sent and logged. It also finds markers that are reversed, split up, or written as hex, base64 or URL codes.

The planted tables go through real CSV files. Still to add: sheet names, once there is a reader for them, file names, once the app opens files itself, and a hostile recipe, once recipes can run.

## Limits we state openly

- Measurements reveal something about the data they describe.
- A user can type private facts into a note in words that match no file.
- Rule 7 finds whole cells and names that were copied, not parts of a longer cell or reworded facts. It skips values shorter than 4 letters, because they turn up in ordinary sentences.
- A tricked local model could hide a few facts in which columns it marks as private and which kinds it picks.
- Malware on the computer can read files without Airlock.
