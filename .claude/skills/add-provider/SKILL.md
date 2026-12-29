---
name: add-provider
description: Add or change a remote AI provider such as Claude or ChatGPT. Use when working on provider calls, sign-in or model lists in packages/courier.
---

# Add a provider

1. Read the provider's current official documentation. Check sign-in rules, model names and data retention, which change often. Link the pages in the pull request.
2. Confirm that the sign-in method is allowed for an open-source desktop app. If the rules are unclear, use an API key.
3. Put the provider in its own module in `packages/courier`, behind the shared provider interface. Use the official SDK when there is one.
4. Add only the hosts it needs to the host list.
5. Turn off automatic retries in the SDK, because every send needs approval.
6. Ask for a structured reply and validate it as a recipe. Handle refusals, cut-off replies, rate limits and expired sign-in as error types.
7. Store keys in the operating system's encrypted storage. Add a connection test that sends no user content.
8. Test against recorded, fake replies. Automated tests never call a paid service.
9. Tell the user in the interface how they are billed and how long the provider keeps messages.
