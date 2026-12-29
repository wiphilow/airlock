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
4. **No rows, ever.** No message to the courier may have a field meant for cell values, file text, file names or query results. The one exception is category values under rule 6.
5. **No free text from the local model.** It may choose labels from a fixed list, choose which statistics to run, and mark parts of the user's text to hide. Its own sentences are shown to the user but never placed in a message.
6. **Small groups stay private.** A category value may be sent only if at least 10 rows share it and its column is not flagged. Never send a minimum or maximum. Tables with fewer than 10 rows send structure only.
7. **Check against the source.** Text in a message is compared with the loaded files. Matches are blocked, except values allowed by rule 6.
8. **Approve every message.** The user sees the exact content before it goes. There is no "always allow", including for retries and error reports.
9. **Recipes are data, not code.** The remote model may return only read-only SQL, listed reading steps and chart descriptions. Each is checked before it runs.
10. **Errors are categories.** Send an error type, never the error message, because messages can quote data.
11. **Keep a record.** Every message sent is saved word for word on the computer.

## How each system enforces rules 1 and 2

These are plans until the phase 1 issues prove them. Record the results here.

| System | Mechanism to test |
| --- | --- |
| Mac | App Sandbox, with a separate sandbox for each helper program |
| Windows | AppContainer, with no internet capability for the sealed side |

## Technology

| Need | Choice |
| --- | --- |
| Language | TypeScript, plus small native code where the operating system's sandbox needs it |
| Window | Electron and React, if Electron passes the seal tests. Otherwise a native window |
| Tables | DuckDB, with its external access turned off as a second layer |
| Local model | llama.cpp through `node-llama-cpp`. Not Ollama, which is a separate program that Airlock cannot seal |
| Documents | Docling, run as a sealed helper |
| Keys | The operating system's encrypted storage, used by `courier` only |

## Test data

All test data is generated and fake. Leak tests plant unique marker values in files, then search everything the courier receives and sends for those markers.

## Limits we state openly

- Measurements reveal something about the data they describe.
- A user can type private facts into a note in words that match no file.
- Rule 7 finds copied text, not reworded facts.
- Malware on the computer can read files without Airlock.
