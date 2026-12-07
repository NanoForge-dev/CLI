import { normalize, strings, virtualFs } from "@angular-devkit/core";
import { NodeJsSyncHost } from "@angular-devkit/core/node";
import {
  HostCreateTree,
  type Rule,
  type Source,
  apply,
  applyContentTemplate,
  forEach,
  mergeWith,
  move,
  renameTemplateFiles,
  when,
} from "@angular-devkit/schematics";

import { type TemplateSchema } from "./template.schema";

/** `url()` resolves from the schematic's own folder and refuses a Windows drive path: reads the folder as it does. */
const readFolder =
  (folder: string): Source =>
  () =>
    new HostCreateTree(new virtualFs.ScopedHost(new NodeJsSyncHost(), normalize(folder)));

/**
 * `__name__` in a path becomes the option's value. Other names (`__tests__`, `__mocks__`) stay as
 * written: Angular's path template throws on them, and templates of JS projects hold such folders.
 */
const renamePaths = (data: Record<string, unknown>): Rule =>
  forEach((entry) => {
    const path = entry.path.replace(/__(\w+?)__/g, (match, key: string) =>
      Object.hasOwn(data, key) ? String(data[key]) : match,
    );
    return path === entry.path ? entry : { path: normalize(path), content: entry.content };
  });

export const main = ({ source, directory, ...options }: TemplateSchema): Rule =>
  mergeWith(
    apply(readFolder(source), [
      // Only `.template` files are rendered: other files may hold `<%` that is not a template.
      forEach(
        when(
          (path) => path.endsWith(".template"),
          applyContentTemplate({ dot: ".", ...strings, ...options }),
        ),
      ),
      renamePaths({ dot: ".", ...options }),
      renameTemplateFiles(),
      move(normalize(directory)),
    ]),
  );
