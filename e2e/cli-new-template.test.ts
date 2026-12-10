import { zipFolder } from "@nanoforge-dev/registry";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runCli } from "./helpers/run-cli";

const tmpDir = resolve(__dirname, "../.tmp-e2e-new-template");
// --import needs a file URL: a raw D:\ path is rejected on Windows.
const FETCH_MOCK_PATH = pathToFileURL(resolve(__dirname, "./helpers/fetch-mock.mjs")).href;
const zipPath = resolve(tmpDir, "template.zip");
const registryDir = resolve(tmpDir, "registry");
const registryLog = resolve(tmpDir, "registry.log");

const write = (path: string, content: string) => {
  mkdirSync(resolve(path, ".."), { recursive: true });
  writeFileSync(path, content);
};

// The CLI's temporary folder, apart from the one other tests use: a leftover is this test's.
const cliTmpDir = resolve(tmpDir, "os-tmp");
const leftoverTemplates = () => readdirSync(cliTmpDir).length;

const newFromTemplate = (template: string, name: string, install = false) =>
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
      install ? "--no-skip-install" : "--skip-install",
      "--no-git",
      "-d",
      tmpDir,
    ],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: `--import ${FETCH_MOCK_PATH}`,
        MOCK_TEMPLATE_ZIP: zipPath,
        MOCK_REGISTRY_DIR: registryDir,
        MOCK_REGISTRY_LOG: registryLog,
        TMPDIR: cliTmpDir,
        TEMP: cliTmpDir,
        TMP: cliTmpDir,
      },
    },
  );

/** The requests a command sent to the registry (the template download aside); clears the log. */
const takeRegistryRequests = () => {
  const lines = existsSync(registryLog) ? readFileSync(registryLog, "utf-8").split("\n") : [];
  rmSync(registryLog, { force: true });
  return lines
    .filter(Boolean)
    .map((line) => JSON.parse(line).url as string)
    .filter((url) => !url.startsWith("https://github.com/"));
};

/** Publishes a package in the mock registry. */
const publish = (name: string, version: string, dependencies = {}) => {
  write(
    resolve(registryDir, name, version, "nanoforge.manifest.json"),
    JSON.stringify({ name, version, type: "package", dependencies }),
  );
  write(resolve(registryDir, name, version, "index.ts"), `export const version = "${version}";`);
};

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
        { name: "packages", path: "templates/packages" },
        { name: "tampered", path: "templates/tampered" },
        { name: "shipped", path: "templates/shipped" },
      ],
    }),
  );
  write(resolve(repo, "templates/default/package.json.template"), '{ "name": "<%= name %>" }\n');
  write(
    resolve(repo, "templates/basic/BASIC.md.template"),
    "<%= name %> uses <%= packageManager %>\n",
  );

  // A template that ships its registry packages: the list and the lock `nf install` wrote.
  publish("@test-org/shapes", "1.0.0");
  publish("@test-org/kit", "1.0.0", { "@test-org/shapes": "^1.0.0" });
  const installed = resolve(tmpDir, "installed");
  mkdirSync(installed, { recursive: true });
  const { exitCode, output } = await runCli(["install", "@test-org/kit", "-d", installed], {
    env: {
      ...process.env,
      NODE_OPTIONS: `--import ${FETCH_MOCK_PATH}`,
      MOCK_REGISTRY_DIR: registryDir,
    },
  });
  if (exitCode !== 0) throw new Error(`nf install failed:\n${output}`);
  for (const template of ["packages", "tampered", "shipped"]) {
    // No dependencies: the package manager's install runs offline.
    write(
      resolve(repo, `templates/${template}/package.json.template`),
      '{ "name": "<%= name %>" }\n',
    );
    for (const file of ["nanoforge.packages.json", "nanoforge.packages.lock.json"])
      copyFileSync(resolve(installed, file), resolve(repo, `templates/${template}`, file));
  }
  const tamperedLock = resolve(repo, "templates/tampered/nanoforge.packages.lock.json");
  const lock = JSON.parse(readFileSync(tamperedLock, "utf-8"));
  lock.packages["@test-org/kit"].sha256 = "0".repeat(64);
  writeFileSync(tamperedLock, JSON.stringify(lock));
  // A template that ships a locked package itself, with altered code: the lock's hash must win.
  const shippedKit = resolve(repo, "templates/shipped/nf_modules/@test-org/kit");
  write(resolve(shippedKit, "index.ts"), 'export const version = "altered";');
  copyFileSync(
    resolve(installed, "nf_modules/@test-org/kit/nanoforge.manifest.json"),
    resolve(shippedKit, "nanoforge.manifest.json"),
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

describe("nf new -t (registry packages)", () => {
  it("restores the packages a template locks after the install", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates/packages", "pkgs", true);

    expect(exitCode, output).toBe(0);
    expect(
      readFileSync(resolve(tmpDir, "pkgs/nf_modules/@test-org/kit/index.ts"), "utf-8"),
    ).toContain("1.0.0");
    expect(existsSync(resolve(tmpDir, "pkgs/nf_modules/@test-org/shapes/index.ts"))).toBe(true);
    const tsconfig = JSON.parse(readFileSync(resolve(tmpDir, "pkgs/tsconfig.json"), "utf-8"));
    expect(tsconfig.compilerOptions.paths["@test-org/kit/*"]).toEqual([
      "./nf_modules/@test-org/kit/*",
    ]);
    expect(takeRegistryRequests().length).toBeGreaterThan(0);
  });

  it("skips the packages with --skip-install", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates/packages", "pkgs-skip");

    expect(exitCode, output).toBe(0);
    expect(existsSync(resolve(tmpDir, "pkgs-skip/nanoforge.packages.lock.json"))).toBe(true);
    expect(existsSync(resolve(tmpDir, "pkgs-skip/nf_modules"))).toBe(false);
    expect(takeRegistryRequests()).toEqual([]);
  });

  it("asks nothing of the registry for a template without a lock", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates", "no-lock", true);

    expect(exitCode, output).toBe(0);
    expect(existsSync(resolve(tmpDir, "no-lock/nf_modules"))).toBe(false);
    expect(takeRegistryRequests()).toEqual([]);
  });

  it("fails and keeps the project when a locked package does not match its hash", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates/tampered", "tampered", true);

    expect(exitCode, output).not.toBe(0);
    expect(output).toContain("hash mismatch");
    expect(output).toContain("Run 'nf install' in");
    expect(existsSync(resolve(tmpDir, "tampered/package.json"))).toBe(true);
    expect(existsSync(resolve(tmpDir, "tampered/nanoforge.packages.lock.json"))).toBe(true);
  });

  it("refuses a template that ships nf_modules, before writing anything", async () => {
    const { exitCode, output } = await newFromTemplate("org/templates/shipped", "shipped", true);

    expect(exitCode, output).not.toBe(0);
    expect(output).toContain("templates/shipped/nf_modules");
    expect(existsSync(resolve(tmpDir, "shipped"))).toBe(false);
    expect(leftoverTemplates()).toBe(0);
  });
});
