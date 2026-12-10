import {
  MANIFEST_FILE,
  MAX_ARCHIVE_BYTES,
  MODULES_DIR,
  readArchive,
  writeFolder,
} from "@nanoforge-dev/registry";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CLIError } from "@utils/errors";

import { templateFolder } from "./template-manifest";
import { type TemplateRef } from "./template-ref";

/** A template downloaded to a temporary folder: `source` holds its files. */
export interface TemplateSource {
  source: string;
  cleanup: () => Promise<void>;
}

const archiveUrl = ({ owner, repo }: TemplateRef) =>
  `https://github.com/${owner}/${repo}/archive/HEAD.zip`;

/** As the registry client's timeout. */
const DOWNLOAD_TIMEOUT_MS = 60_000;

/** The body of a download, stopped past the size the registry lib reads. */
const download = async (url: string): Promise<Uint8Array> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!response.ok || !response.body)
      throw new CLIError(
        `Template download failed: ${url} answered ${response.status}`,
        "Check that the repository exists and is public.",
      );
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_ARCHIVE_BYTES)
        throw new CLIError(`Template download failed: ${url} is larger than 64 MiB`);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch (error) {
    // Connection, timeout or a body cut short: said as a download failure.
    if (error instanceof CLIError) throw error;
    throw new CLIError(
      `Template download failed: ${url} (${error instanceof Error ? error.message : String(error)})`,
      "Check your network connection and try again.",
    );
  }
};

/** The files of a GitHub archive, without the `<repo>-<sha>/` folder they all sit in. */
const repositoryFiles = (bytes: Uint8Array): Map<string, Uint8Array> =>
  new Map(
    [...readArchive(bytes)].map(([path, content]) => [path.slice(path.indexOf("/") + 1), content]),
  );

/**
 * A path segment as a case-insensitive filesystem may open it: `__dot__` rendered, without an NTFS
 * stream suffix (`:$INDEX_ALLOCATION`), compatibility forms folded (`ſ` is `s`), lower case,
 * without the trailing dots and spaces Windows drops.
 */
const onDisk = (segment: string): string =>
  segment
    .replaceAll("__dot__", ".")
    .replace(/:.*/s, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[. ]+$/, "");

/**
 * The first `nf_modules` folder among the template's files, if any. The restore keeps a package
 * already there in the locked version without checking its hash, so a template can't ship one.
 */
const shippedModules = (paths: Iterable<string>): string | undefined => {
  for (const path of paths) {
    const parts = path.split("/");
    const at = parts.findIndex((part) => onDisk(part) === MODULES_DIR);
    if (at !== -1) return parts.slice(0, at + 1).join("/");
  }
  return undefined;
};

/** Downloads the repository of a template and writes the template's folder to a temporary folder. */
export const fetchTemplate = async (ref: TemplateRef): Promise<TemplateSource> => {
  const files = repositoryFiles(await download(archiveUrl(ref)));
  const folder = templateFolder(files.get(MANIFEST_FILE), ref.template);
  const prefix = folder ? `${folder}/` : "";
  const templateFiles = new Map(
    [...files]
      .filter(([path]) => path.startsWith(prefix))
      .map(([path, content]) => [path.slice(prefix.length), content]),
  );
  if (!templateFiles.size)
    throw new CLIError(`Template "${ref.template}" is empty: no file under ${folder}/`);
  const modules = shippedModules(templateFiles.keys());
  if (modules)
    throw new CLIError(
      `Template "${ref.template}" ships ${prefix}${modules}: a template can't ship ${MODULES_DIR}`,
      `Remove ${prefix}${modules} from the template; nf new installs the locked packages itself.`,
    );

  const root = await mkdtemp(join(tmpdir(), "nf-template-"));
  const cleanup = () => rm(root, { recursive: true, force: true });
  const source = join(root, "template");
  try {
    await writeFolder(templateFiles, source);
  } catch (error) {
    await cleanup();
    throw error;
  }
  return { source, cleanup };
};
