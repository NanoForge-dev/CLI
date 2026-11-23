import { randomBytes } from "node:crypto";
import { lstat, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { RegistryError } from "../registry/registry.exception";

/** Folders set aside while packages change (`<folder>.nf-old-<id>`); swept when found later. */
const ASIDE = ".nf-";

/** Moves a folder out of the way, to put it back if the change fails. */
export const setAside = async (folder: string): Promise<string> => {
  const aside = `${folder}${ASIDE}old-${randomBytes(4).toString("hex")}`;
  await rename(folder, aside);
  return aside;
};

/** Refuses a symbolic link (or a Windows junction): reading or writing it leaves the project. */
export const assertNotLink = async (path: string): Promise<void> => {
  if ((await lstat(path).catch(() => undefined))?.isSymbolicLink())
    throw new RegistryError("INVALID", `${path} is a symbolic link: refusing to change it`);
};

/**
 * Refuses a symbolic link (or a Windows junction) as `nf_modules`, one of its scopes or one of
 * their entries: removing or writing through it would change files outside the project.
 */
export const assertNoLinks = async (modules: string): Promise<void> => {
  await assertNotLink(modules);
  for (const scope of await readdir(modules).catch(() => [])) {
    await assertNotLink(join(modules, scope));
    for (const entry of await readdir(join(modules, scope)).catch(() => []))
      await assertNotLink(join(modules, scope, entry));
  }
};

/** Removes the folders an interrupted change left set aside in `nf_modules`. */
export const sweepAside = async (modules: string): Promise<void> => {
  for (const scope of await readdir(modules).catch(() => [])) {
    for (const entry of await readdir(join(modules, scope)).catch(() => [])) {
      if (entry.includes(ASIDE))
        await rm(join(modules, scope, entry), { recursive: true, force: true });
    }
  }
};

/** Names of the packages present in `nf_modules`. */
export const installedNames = async (modules: string): Promise<string[]> => {
  const names: string[] = [];
  for (const scope of await readdir(modules).catch(() => [])) {
    if (!scope.startsWith("@")) continue;
    for (const entry of await readdir(join(modules, scope)).catch(() => [])) {
      if (!entry.includes(ASIDE)) names.push(`${scope}/${entry}`);
    }
  }
  return names;
};

/** Writes a whole file or nothing (a temporary file, then a rename). */
export const writeAtomically = async (path: string, text: string): Promise<void> => {
  const temp = `${path}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(temp, text, { flag: "wx" });
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
};
