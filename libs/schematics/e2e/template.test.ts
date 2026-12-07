import { SchematicTestRunner, type UnitTestTree } from "@angular-devkit/schematics/testing";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { EOL, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const collectionPath = resolve(__dirname, "../dist/collection.json");

describe("template schematic", () => {
  const runner = new SchematicTestRunner("schematics", collectionPath);
  const source = mkdtempSync(join(tmpdir(), "nf-template-e2e-"));
  let tree: UnitTestTree;

  beforeAll(async () => {
    mkdirSync(join(source, "src"), { recursive: true });
    writeFileSync(
      join(source, "package.json.template"),
      '{ "name": "<%= name %>", "pm": "<%= packageManager %>" }\n',
    );
    writeFileSync(
      join(source, "src", "main.__language__.template"),
      "<% if (server) { %>server<% } else { %>solo<% } %> <%= classify(name) %>\n",
    );
    writeFileSync(join(source, "__dot__gitignore"), "node_modules\n");
    writeFileSync(join(source, "README.md"), "# <%= name %>\n");

    tree = await runner.runSchematic("template", {
      source,
      name: "my-game",
      directory: "my-game",
      language: "ts",
      packageManager: "pnpm",
      server: true,
    });
  });

  afterAll(() => rmSync(source, { recursive: true, force: true }));

  it("renders the template variables in contents and paths", () => {
    expect(JSON.parse(tree.readContent("/my-game/package.json"))).toEqual({
      name: "my-game",
      pm: "pnpm",
    });
    expect(tree.readContent("/my-game/src/main.ts")).toBe(`server MyGame${EOL}`);
  });

  it("names dot files with __dot__", () => {
    expect(tree.files).toContain("/my-game/.gitignore");
  });

  it("renders files without the .template suffix too", () => {
    expect(tree.readContent("/my-game/README.md")).toBe(`# my-game${EOL}`);
  });

  it("writes nothing outside the project directory", () => {
    expect(tree.files.every((file) => file.startsWith("/my-game/"))).toBe(true);
  });
});
