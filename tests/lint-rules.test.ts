import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: `${import.meta.dirname}/..` });

/** Lints code as if it were in a package, and returns the import and network problems. */
async function problems(packageName: string, code: string) {
  const [result] = await eslint.lintText(code, {
    filePath: `packages/${packageName}/src/index.ts`,
  });
  const messages = result?.messages ?? [];
  expect(messages.filter((m) => m.fatal)).toEqual([]);
  return messages.filter((m) => m.ruleId?.startsWith("no-restricted-")).map((m) => m.message);
}

const sides = ["sealed", "window", "courier"];

describe("packages that must not import each other", () => {
  for (const from of sides) {
    for (const to of sides.filter((side) => side !== from)) {
      it.each([`@airlock/${to}`, `../../${to}/src/index.js`, `../../../packages/${to}/src/x.js`])(
        `${from} cannot import %s`,
        async (path) => {
          expect(await problems(from, `import "${path}";`)).toHaveLength(1);
        },
      );
    }
    it(`${from} can import protocol and its own files`, async () => {
      const code = `import "@airlock/protocol"; import "./window/table.js"; import "../sealed.js";`;
      expect(await problems(from, code)).toEqual([]);
    });
    it(`protocol cannot import ${from}`, async () => {
      expect(await problems("protocol", `import "@airlock/${from}";`)).toHaveLength(1);
    });
  }
});

describe("packages with no network", () => {
  const attempts = [
    `import "node:http";`,
    `import https from "https";`,
    `import "node:dns/promises";`,
    `import { request } from "undici";`,
    `export * from "node:net";`,
    `export { connect } from "node:tls";`,
    `await import("node:http2");`,
    `import dgram = require("node:dgram");`,
    `require("ws");`,
    `process.getBuiltinModule("node:net");`,
    `const name = "node:" + "net"; await import(name);`,
    `await fetch("https://example.com");`,
    `await globalThis.fetch("https://example.com");`,
    `new WebSocket("wss://example.com");`,
  ];
  for (const from of ["protocol", "sealed", "window"]) {
    it.each(attempts)(`${from} cannot run %s`, async (code) => {
      expect(await problems(from, code)).not.toEqual([]);
    });
  }

  it("courier can use the network", async () => {
    expect(
      await problems("courier", `import "node:https"; await fetch("https://a.test");`),
    ).toEqual([]);
  });

  it("allows similar module names", async () => {
    expect(await problems("sealed", `import "node:fs"; import "./net-worth.js";`)).toEqual([]);
  });
});
