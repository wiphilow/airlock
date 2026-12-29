# courier

The only part with internet access. It sends approved messages to a provider and downloads local models.

- Never ask for or accept a path to a user file.
- Accept only messages that pass the `protocol` validators and carry the user's approval. Refuse everything else.
- Contact only the chosen provider and the model download host. Keep the list of hosts in one file.
- Keys and sign-in tokens live in the operating system's encrypted storage. Never log them or return them to another part.
- Claude uses an API key. Do not add Claude.ai login, which Anthropic does not permit in other apps.
- Never retry a message on your own. Rule 8 says every send needs approval.
- Return provider errors as an error type.
