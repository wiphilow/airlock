# sealed

Opens files, measures them, runs the local model and runs recipes. It can read private data, so it has no network.

- Never add a network client, telemetry, update check or remote asset. Check what new dependencies do at install and at run time.
- Code calculates statistics. The local model chooses and explains them.
- Treat file contents as untrusted. A file may contain text written to trick a model.
- The local model's sentences may go to `window`, never into an outgoing message.
- Treat recipes as hostile. Check them, run them read-only, and limit their time and memory.
- Turn off DuckDB external access and lock its configuration before running a recipe.
