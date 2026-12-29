// The real courier, sending to a test server on this computer instead of a provider.
import { answerLines, createCourier } from "../../../packages/courier/dist/index.js";

const address = `http://127.0.0.1:${process.argv[2] ?? ""}`;
await answerLines(
  createCourier({ claude: address, chatgpt: address }),
  process.stdin,
  process.stdout,
);
