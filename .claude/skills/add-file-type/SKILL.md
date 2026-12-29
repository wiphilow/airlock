---
name: add-file-type
description: Add support for reading a new kind of file. Use when adding or extending a file reader in packages/sealed.
---

# Add a file type

1. Decide the group. **Tables** become DuckDB tables. **Documents** become text with pages and sections. **Anything else** shows name, size and type only.
2. Choose a parser that works offline. Check its license against Apache 2.0, and check that it does not download models or data when it runs.
3. Detect the type from the file's contents, not only its extension.
4. Write the reader in `packages/sealed`. Limit file size, time and memory, because files can be broken or hostile.
5. List its measurements. Mark each as **shown locally** or **may be sent**, and explain each "may be sent" using the seal rules.
6. Add generated test files: a normal one, an empty one, a damaged one, a very large one, and one with a planted marker value.
7. Add a leak test showing that the marker never reaches the courier.
8. Update the file type table in `README.md`.
