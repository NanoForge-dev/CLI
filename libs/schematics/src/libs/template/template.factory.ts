import { normalize, strings, virtualFs } from "@angular-devkit/core";
import { NodeJsSyncHost } from "@angular-devkit/core/node";
import {
  HostCreateTree,
  type Rule,
  type Source,
  apply,
  mergeWith,
  move,
  renameTemplateFiles,
  template,
} from "@angular-devkit/schematics";

import { type TemplateSchema } from "./template.schema";

/** `url()` resolves from the schematic's own folder and refuses a Windows drive path: reads the folder as it does. */
const readFolder =
  (folder: string): Source =>
  () =>
    new HostCreateTree(new virtualFs.ScopedHost(new NodeJsSyncHost(), normalize(folder)));

export const main = ({ source, directory, ...options }: TemplateSchema): Rule =>
  mergeWith(
    apply(readFolder(source), [
      template({ dot: ".", ...strings, ...options }),
      renameTemplateFiles(),
      move(normalize(directory)),
    ]),
  );
