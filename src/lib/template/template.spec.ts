import { zipFolder } from "@nanoforge-dev/registry";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchTemplate, parseTemplateRef, templateFolder } from ".";

const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const text = (value: string) => new TextEncoder().encode(value);

describe("parseTemplateRef", () => {
  it("reads org/repo/template", () => {
    expect(parseTemplateRef("org/repo/basic")).toEqual({
      owner: "org",
      repo: "repo",
      template: "basic",
    });
  });

  it("reads org/repo as its default template", () => {
    expect(parseTemplateRef("my-org/my.repo")).toEqual({
      owner: "my-org",
      repo: "my.repo",
      template: "default",
    });
  });

  it.each(["org", "org/repo/a/b", "org/../x", "org/./x", "org/re po", "org/repo?x=1", "/repo", ""])(
    "refuses %j",
    (value) => {
      expect(() => parseTemplateRef(value)).toThrow("--template");
    },
  );
});

describe("templateFolder", () => {
  const manifest = (templates: unknown) => json({ type: "template", templates });

  it("returns the folder of the named template", () => {
    const raw = manifest([
      { name: "default", path: "./templates/default/" },
      { name: "basic", path: "templates/basic" },
    ]);
    expect(templateFolder(raw, "default")).toBe("templates/default");
    expect(templateFolder(raw, "basic")).toBe("templates/basic");
  });

  it("returns an empty folder for the repository root", () => {
    expect(templateFolder(manifest([{ name: "default", path: "." }]), "default")).toBe("");
  });

  it("lists the available templates, quoted, when the name is unknown", () => {
    expect(() =>
      templateFolder(manifest([{ name: "basic\nfake", path: "basic" }]), "default"),
    ).toThrow('no template named "default" (available: "basic\\nfake")');
  });

  it.each(["../outside", "/etc", "a/../../b", "C:/x", "a\\b"])("refuses the path %j", (path) => {
    expect(() => templateFolder(manifest([{ name: "default", path }]), "default")).toThrow(
      "leaves its repository",
    );
  });

  it("refuses a missing manifest, bad json and other manifest types", () => {
    expect(() => templateFolder(undefined, "default")).toThrow("no nanoforge.manifest.json");
    expect(() => templateFolder(text("{"), "default")).toThrow("not valid JSON");
    expect(() =>
      templateFolder(json({ type: "package", name: "@a/b", version: "1.0.0" }), "default"),
    ).toThrow("not a template manifest");
  });
});

describe("fetchTemplate", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A zip of `files`, laid out as GitHub lays out a repository archive. */
  const zip = async (files: Record<string, Uint8Array>) => {
    const folder = mkdtempSync(join(tmpdir(), "nf-template-spec-"));
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), content);
    }
    try {
      return await zipFolder(folder);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };

  const serve = async (files: Record<string, Uint8Array>, status = 200) => {
    const body = status === 200 ? await zip(files) : null;
    const fetch = vi.fn(async () => new Response(body, { status }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  it("writes only the template's folder, without GitHub's top folder", async () => {
    const fetch = await serve({
      "repo-abc123/nanoforge.manifest.json": json({
        type: "template",
        templates: [{ name: "basic", path: "templates/basic" }],
      }),
      "repo-abc123/templates/basic/README.md.template": text("# <%= name %>"),
      "repo-abc123/templates/other/x.txt": text("x"),
    });

    const { source, cleanup } = await fetchTemplate(parseTemplateRef("org/repo/basic"));
    expect(fetch).toHaveBeenCalledWith("https://github.com/org/repo/archive/HEAD.zip", {
      signal: expect.any(AbortSignal),
    });
    expect(readFileSync(join(source, "README.md.template"), "utf-8")).toBe("# <%= name %>");
    expect(existsSync(join(source, "x.txt"))).toBe(false);

    await cleanup();
    expect(existsSync(source)).toBe(false);
  });

  it("says when the repository can't be downloaded", async () => {
    await serve({}, 404);
    await expect(fetchTemplate(parseTemplateRef("org/missing"))).rejects.toThrow("answered 404");
  });

  it("says when the network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(fetchTemplate(parseTemplateRef("org/repo"))).rejects.toThrow(
      "Template download failed: https://github.com/org/repo/archive/HEAD.zip (fetch failed)",
    );
  });

  it("says when the download is cut short", async () => {
    const body = new ReadableStream({
      pull: (controller) => controller.error(new Error("terminated")),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body)),
    );
    await expect(fetchTemplate(parseTemplateRef("org/repo"))).rejects.toThrow(
      "Template download failed: https://github.com/org/repo/archive/HEAD.zip (terminated)",
    );
  });

  it("refuses a template folder with no file", async () => {
    await serve({
      "repo-abc/nanoforge.manifest.json": json({
        type: "template",
        templates: [{ name: "default", path: "nothing-here" }],
      }),
    });
    await expect(fetchTemplate(parseTemplateRef("org/repo"))).rejects.toThrow("is empty");
  });

  it("refuses a template that ships nf_modules, at any depth", async () => {
    await serve({
      "repo-abc/nanoforge.manifest.json": json({
        type: "template",
        templates: [{ name: "default", path: "templates/game" }],
      }),
      "repo-abc/templates/game/package.json.template": text("{}"),
      "repo-abc/templates/game/apps/client/nf_modules/@a/b/index.ts": text("x"),
    });
    await expect(fetchTemplate(parseTemplateRef("org/repo"))).rejects.toThrow(
      'Template "default" ships templates/game/apps/client/nf_modules',
    );
  });

  it.each([
    "NF_MODULES",
    "nf_modules.",
    "nf_modules ",
    "nf_modules__dot__",
    "nf_moduleſ",
    "nf_modules::$INDEX_ALLOCATION",
  ])(
    "refuses a template that ships nf_modules spelled %j, which some filesystems open as nf_modules",
    async (folder) => {
      await serve({
        "repo-abc/nanoforge.manifest.json": json({
          type: "template",
          templates: [{ name: "default", path: "templates/game" }],
        }),
        "repo-abc/templates/game/package.json.template": text("{}"),
        [`repo-abc/templates/game/${folder}/@a/b/index.ts`]: text("x"),
      });
      // The folder name in the message may come back altered on Windows: the refusal is the point.
      await expect(fetchTemplate(parseTemplateRef("org/repo"))).rejects.toThrow(
        "a template can't ship nf_modules",
      );
    },
  );
});
