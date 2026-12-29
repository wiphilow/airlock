# protocol

The messages that may pass between the sealed side and the courier. This package is the doorway, so small changes here matter most.

- Types and validators only. No file, network or provider code, and no dependency beyond the validator.
- Validators reject unknown fields. They do not strip them silently.
- Prefer numbers and fixed lists. Every free-text field needs a length limit and a comment saying who wrote the text and why it is safe.
- Never add a field that could hold rows, file text, file names, query results or error messages.
- A change to an outgoing message needs a leak test and an update to `docs/architecture.md`.
