import eslint from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// These rules catch mistakes early. They are not the seal: the operating
// system has to block access as well. See docs/architecture.md.

const networkModules =
  "^(node:)?(net|tls|https?|http2|dgram|dns|inspector)(\\x2F.*)?$|^(axios|got|node-fetch|undici|ws)(\\x2F.*)?$";
const networkGlobals = ["fetch", "WebSocket", "EventSource", "XMLHttpRequest"];

const otherPackages = (names) =>
  `^(@airlock|(\\.\\.\\x2F){2,}(packages)?)\\x2F?(${names.join("|")})(\\x2F.*)?$`;

/** Blocks a module however it is loaded: import, export from, import() or require(). */
const blockModules = (pattern, message) => [
  {
    selector: `:matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression, TSImportType)[source.value=/${pattern}/]`,
    message,
  },
  {
    selector: `TSExternalModuleReference[expression.value=/${pattern}/]`,
    message,
  },
  {
    selector: `CallExpression[callee.name="require"][arguments.0.value=/${pattern}/]`,
    message,
  },
  {
    selector: `CallExpression[callee.property.name="getBuiltinModule"][arguments.0.value=/${pattern}/]`,
    message,
  },
];

const packageRules = (name, { mayUseNetwork, mustNotImport }) => ({
  files: [`packages/${name}/**/*.{ts,tsx,js}`],
  rules: {
    "no-restricted-syntax": [
      "error",
      ...blockModules(
        otherPackages(mustNotImport),
        `${name} must not import this package. Pass a message from packages/protocol instead (rule 3).`,
      ),
      {
        selector: 'ImportExpression[source.type!="Literal"]',
        message: "Write the module name out, so it can be checked.",
      },
      ...(mayUseNetwork
        ? []
        : blockModules(networkModules, `${name} has no network access (rule 1).`)),
    ],
    ...(mayUseNetwork
      ? {}
      : {
          "no-restricted-globals": [
            "error",
            {
              globals: networkGlobals.map((global) => ({
                name: global,
                message: `${name} has no network access (rule 1).`,
              })),
              checkGlobalObject: true,
            },
          ],
        }),
  },
});

export default defineConfig(
  globalIgnores(["**/dist/", "coverage/"]),
  eslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  packageRules("protocol", {
    mayUseNetwork: false,
    mustNotImport: ["sealed", "window", "courier"],
  }),
  packageRules("sealed", { mayUseNetwork: false, mustNotImport: ["window", "courier"] }),
  packageRules("window", { mayUseNetwork: false, mustNotImport: ["sealed", "courier"] }),
  packageRules("courier", { mayUseNetwork: true, mustNotImport: ["sealed", "window"] }),
);
