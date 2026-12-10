import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Input } from "@lib/input";

import { NewAction } from "./new.action";

type Internals = Record<
  "collectValues" | "scaffold" | "installDependencies" | "restorePackages" | "setupGitRepository",
  () => unknown
>;

const proto = NewAction.prototype as unknown as Internals;

const run = (values: { git: boolean; skipInstall: boolean }, install: boolean, git: boolean) => {
  vi.spyOn(proto, "collectValues").mockResolvedValue({
    ...values,
    directory: "app",
    gitRemote: "git@example.com:me/app.git",
  });
  vi.spyOn(proto, "scaffold").mockResolvedValue(undefined);
  vi.spyOn(proto, "installDependencies").mockResolvedValue(install);
  const setupGit = vi.spyOn(proto, "setupGitRepository").mockResolvedValue(git);
  return { result: new NewAction().handle(new Map() as Input, new Map() as Input), setupGit };
};

describe("NewAction git setup", () => {
  afterEach(() => vi.restoreAllMocks());

  it("fails when git init or git remote add fails", async () => {
    const { result, setupGit } = run({ git: true, skipInstall: true }, true, false);
    expect(await result).toEqual({ success: false });
    expect(setupGit).toHaveBeenCalledOnce();
  });

  it("succeeds when the git setup succeeds", async () => {
    expect(await run({ git: true, skipInstall: false }, true, true).result).toEqual({
      success: true,
    });
  });

  it("still fails on a failed install when the git setup succeeds", async () => {
    expect(await run({ git: true, skipInstall: false }, false, true).result).toEqual({
      success: false,
    });
  });

  it("does not set up git without --git", async () => {
    const { result, setupGit } = run({ git: false, skipInstall: true }, true, false);
    expect(await result).toEqual({ success: true });
    expect(setupGit).not.toHaveBeenCalled();
  });
});

describe("NewAction template", () => {
  afterEach(() => vi.restoreAllMocks());

  const flags = (entries: Record<string, unknown>) =>
    new Map(
      Object.entries({
        name: "app",
        packageManager: "npm",
        language: "ts",
        strict: true,
        skipInstall: true,
        git: false,
        ...entries,
      }).map(([key, value]) => [key, { value }]),
    ) as Input;
  const collect = (inputs: Input, fromTemplate: boolean) =>
    (
      NewAction.prototype as unknown as {
        collectValues: (inputs: Input, fromTemplate: boolean) => Promise<Record<string, unknown>>;
      }
    ).collectValues(inputs, fromTemplate);

  it("does not ask the server and docker questions for a template", async () => {
    expect(await collect(flags({}), true)).toMatchObject({ multiplayer: false, docker: false });
  });

  it("still passes --server and --docker to a template", async () => {
    expect(await collect(flags({ server: true, docker: true }), true)).toMatchObject({
      multiplayer: true,
      docker: true,
    });
  });

  it("still asks the server question without a template", async () => {
    await expect(collect(flags({}), false)).rejects.toThrow("--server or --no-server");
  });

  it("refuses an empty --template before any question", async () => {
    const collect = vi.spyOn(proto, "collectValues");
    const options = new Map([["template", { value: "" }]]) as Input;

    await expect(new NewAction().handle(new Map() as Input, options)).rejects.toThrow("--template");
    expect(collect).not.toHaveBeenCalled();
  });
});

describe("NewAction registry packages", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "nf-new-spec-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  const restoreRun = (
    skipInstall: boolean,
    lock: boolean,
    {
      failure,
      installed = true,
      git = false,
    }: { failure?: Error; installed?: boolean; git?: boolean } = {},
  ) => {
    if (lock) writeFileSync(join(dir, "nanoforge.packages.lock.json"), "{}");
    vi.spyOn(proto, "collectValues").mockResolvedValue({
      git,
      skipInstall,
      directory: ".",
      gitRemote: null,
    });
    vi.spyOn(proto, "scaffold").mockResolvedValue(undefined);
    const install = vi.spyOn(proto, "installDependencies").mockResolvedValue(installed);
    const restore = vi.spyOn(proto, "restorePackages").mockResolvedValue(failure);
    const setupGit = vi.spyOn(proto, "setupGitRepository").mockResolvedValue(true);
    const options = new Map([["directory", { value: dir }]]) as Input;
    return {
      result: new NewAction().handle(new Map() as Input, options),
      install,
      restore,
      setupGit,
    };
  };

  it("restores the packages after the install when the project has a lock", async () => {
    const { result, install, restore } = restoreRun(false, true);
    expect(await result).toEqual({ success: true });
    expect(restore).toHaveBeenCalledWith(dir);
    expect(install).toHaveBeenCalledBefore(restore);
  });

  it("does not touch the registry without a lock", async () => {
    const { result, restore } = restoreRun(false, false);
    expect(await result).toEqual({ success: true });
    expect(restore).not.toHaveBeenCalled();
  });

  it("does not restore with --skip-install", async () => {
    const { result, restore } = restoreRun(true, true);
    expect(await result).toEqual({ success: true });
    expect(restore).not.toHaveBeenCalled();
  });

  it("fails with the restore error", async () => {
    const failure = new Error("hash mismatch");
    expect(await restoreRun(false, true, { failure }).result).toEqual({
      success: false,
      error: failure,
    });
  });

  it("still restores the packages when the package manager's install fails", async () => {
    const { result, restore } = restoreRun(false, true, { installed: false });
    expect(await result).toEqual({ success: false });
    expect(restore).toHaveBeenCalledOnce();
  });

  it("still sets up git when the restore fails", async () => {
    const failure = new Error("hash mismatch");
    const { result, setupGit } = restoreRun(false, true, { failure, git: true });
    expect(await result).toEqual({ success: false, error: failure });
    expect(setupGit).toHaveBeenCalledOnce();
  });
});
