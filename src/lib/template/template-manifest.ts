import { MANIFEST_FILE } from "@nanoforge-dev/registry";
import { posix } from "node:path";

import { ManifestError } from "@utils/errors";

/** One template of a template repository: its name and the folder of its files. */
export interface TemplateEntry {
  name: string;
  path: string;
}

const isEntry = (value: unknown): value is TemplateEntry =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as TemplateEntry).name === "string" &&
  typeof (value as TemplateEntry).path === "string";

/**
 * The folder of a template, from the root of its repository (`templates/basic`, `""` for the root),
 * read from the repository's `nanoforge.manifest.json`: `{ "type": "template", "templates": [...] }`.
 */
export const templateFolder = (raw: Uint8Array | undefined, name: string): string => {
  if (!raw) throw new ManifestError(`The template repository has no ${MANIFEST_FILE}`);
  let manifest: { type?: unknown; templates?: unknown };
  try {
    manifest = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new ManifestError(`${MANIFEST_FILE} of the template repository is not valid JSON`);
  }
  if (manifest?.type !== "template" || !Array.isArray(manifest.templates))
    throw new ManifestError(
      `${MANIFEST_FILE} of the template repository is not a template manifest`,
      'Set "type": "template" and list the templates in "templates".',
    );
  const templates = manifest.templates.filter(isEntry);
  const entry = templates.find((template) => template.name === name);
  if (!entry)
    throw new ManifestError(
      // Names come from the network: quoted (no line breaks), in the message the error printer cleans.
      `The template repository has no template named "${name}" (available: ${templates.map((template) => JSON.stringify(template.name)).join(", ") || "none"})`,
      "Pick one of the available templates: org/repo/<template>.",
    );
  const folder = posix.normalize(entry.path).replace(/\/+$/, "");
  if (
    folder.startsWith("/") ||
    folder === ".." ||
    folder.startsWith("../") ||
    /^[A-Za-z]:/.test(folder) ||
    folder.includes("\\")
  )
    throw new ManifestError(`The path of template "${name}" leaves its repository: ${entry.path}`);
  return folder === "." ? "" : folder;
};
