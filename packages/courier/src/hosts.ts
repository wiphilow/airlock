import type { Request } from "@airlock/protocol";

/** One fixed address for each provider. No message can hold an address or choose another one. */
export type Hosts = Record<Request["provider"], string>;

export const hosts: Hosts = {
  claude: "https://api.anthropic.com",
  chatgpt: "https://api.openai.com",
};
