import { zipFolder } from "@nanoforge-dev/registry";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runCli } from "./helpers/run-cli";

const tmpDir = resolve(__dirname, "../.tmp-e2e-new-template");
// --import needs a file URL: a raw D:\ path is rejected on Windows.
const FETCH_MOCK_PATH = pathToFileURL(resolve(__dirname, "./helpers/fetch-mock.mjs")).href;
const zipPath = resolve(tmpDir, "template.zip");

const write = (path: string, content: string) => {
  mkdirSync(resolve(path, ".."), { recursive: true });
  writeFileSync(path, content);
};

// The CLI's temporary folder, apart from the one other tests use: a leftover is this test's.
const cliTmpDir = resolve(tmpDir, "os-tmp");
const leftoverTemplates = () => readdirSync(cliTmpDir).length;

const newFromTemplate = (template: string, name: string) =>
  runCli(
    [
      "new",
      "-t",
      template,
      "--name",
      name,
      "--language",
      "ts",
      "--strict",
      "--package-manager",
      "bun",
      // No --server or --docker: a template doesn't ask them, so nothing waits on stdin.
      "--skip-install",
      "--no-git",
      "-d",
      tmpDir,
    ],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: `--import ${FETCH_MOCK_PATH}`,
        MOCK_TEMPLATE_ZIP: zipPath,
        TMPDIR: cliTmpDir,
        TEMP: cliTmpDir,
        TMP: cliTmpDir,
      },
    },
  );

beforeAll(async () => {
  mkdirSync(cliTmpDir, { recursive: true });
  // A repository archive as GitHub serves it: every file under `<repo>-<sha>/`.
  const repo = resolve(tmpDir, "repo", "templates-abc123");
  write(
    resolve(repo, "nanoforge.manifest.json"),
    JSON.stringify({
      type: "template",
      templates: [
        { name: "default", path: "templates/default" },
        { name: "basic", path: "templates/basic" },
      ],
    }),
  );
  write(resolve(repo, "templates/default/package.json.template"), '{ "name": "<%= name %>" }\n');
  write(
    resolve(repo, "templates/basic/BASIC.md.template"),
    "<%= name %> uses <%= packageManager %>\n",
  );
  writeFileSync(zipPath, await zipFolder(resolve(tmpDir, "repo")));
});

afterAll(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("nf new -t", () => {
  it("creates the project from the default template of org/repo", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates", "from-default");

    expect(exitCode, output).toBe(0);
    expect(JSON.parse(readFileSync(resolve(tmpDir, "from-default/package.json"), "utf-8"))).toEqual(
      { name: "from-default" },
    );
    expect(existsSync(resolve(tmpDir, "from-default/BASIC.md"))).toBe(false);
    expect(leftoverTemplates()).toBe(0);
  });

  it("creates the project from the named template of org/repo/template", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates/basic", "from-basic");

    expect(exitCode, output).toBe(0);
    expect(readFileSync(resolve(tmpDir, "from-basic/BASIC.md"), "utf-8")).toContain(
      "from-basic uses bun",
    );
  });

  it("fails with the available templates when the name is unknown", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates/nope", "from-nope");

    expect(exitCode, output).not.toBe(0);
    expect(output).toContain('no template named "nope"');
    expect(output).toContain('available: "default", "basic"');
    expect(existsSync(resolve(tmpDir, "from-nope"))).toBe(false);
  });

  it("refuses a malformed template before any download", async () => {
    const { exitCode, output } = await newFromTemplate("not-a-template", "from-bad");

    expect(exitCode, output).not.toBe(0);
    expect(output).toContain("--template");
  });
});
