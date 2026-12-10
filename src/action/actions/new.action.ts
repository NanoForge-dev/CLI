import { LOCK_FILE, ProjectPackages } from "@nanoforge-dev/registry";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { GitRunner } from "@lib/git/git-runner";
import {
  type Input,
  getBooleanInputWithDefault,
  getDirectoryInput,
  getEditorInput,
  getNewAgentsInput,
  getNewDockerOrAsk,
  getNewLanguageInputOrAsk,
  getNewNameInputOrAsk,
  getNewPackageManagerInputOrAsk,
  getNewServerOrAsk,
  getNewSkipInstallOrAsk,
  getNewStrictOrAsk,
  getPathInput,
  getStringInput,
} from "@lib/input";
import { getNewGitRemoteInputOrAsk } from "@lib/input/inputs/new/git-remote.input";
import { getNewGitOrAsk } from "@lib/input/inputs/new/git.input";
import { PackageManagerFactory } from "@lib/package-manager";
import { createRegistry } from "@lib/registry";
import { Collection, CollectionFactory } from "@lib/schematics";
import { type TemplateRef, fetchTemplate, parseTemplateRef } from "@lib/template";
import { Messages } from "@lib/ui";

import { CLIError, getErrorMessage } from "@utils/errors";
import { withSpinner } from "@utils/spinner";

import { AbstractAction, type HandleResult } from "../abstract.action";
import { executeSchematic } from "../common/schematics";

interface NewValues {
  name: string;
  directory: string;
  packageManager: string;
  language: string;
  strict: boolean;
  multiplayer: boolean;
  skipInstall: boolean;
  docker: boolean;
  agents: boolean;
  editor: boolean;
  git: boolean;
  gitRemote: string | null;
}

export class NewAction extends AbstractAction {
  protected startMessage = Messages.NEW_START;
  protected successMessage = Messages.NEW_SUCCESS;
  protected failureMessage = Messages.NEW_FAILED;

  public async handle(_args: Input, options: Input): Promise<HandleResult> {
    const cwdDirectory = getDirectoryInput(options);
    const templateInput = getStringInput(options, "template");
    // Parsed before the questions: a malformed template fails before anything is asked.
    const template = templateInput === undefined ? undefined : parseTemplateRef(templateInput);
    const values = await this.collectValues(options, template !== undefined);

    await this.scaffold(values, cwdDirectory, template);

    let res = true;
    let error: unknown;

    const distDir = join(cwdDirectory, values.directory);

    if (!values.skipInstall) {
      res = await this.installDependencies(values.packageManager, distDir);
      // A template may ship its registry packages: restored as `nf install` does, npm deps not needed.
      if (existsSync(join(distDir, LOCK_FILE))) {
        error = await this.restorePackages(distDir);
        res = !error && res;
      }
    }

    if (values.git) res = (await this.setupGitRepository(values.gitRemote, distDir)) && res;

    return { success: res, error };
  }

  // A template picks its own files: the server and docker questions are skipped, their flags still reach it.
  private async collectValues(inputs: Input, fromTemplate = false): Promise<NewValues> {
    const values: Omit<NewValues, "directory" | "gitRemote"> = {
      name: await getNewNameInputOrAsk(inputs),
      packageManager: await getNewPackageManagerInputOrAsk(inputs),
      language: await getNewLanguageInputOrAsk(inputs),
      strict: await getNewStrictOrAsk(inputs),
      multiplayer: fromTemplate
        ? getBooleanInputWithDefault(inputs, "server", false)
        : await getNewServerOrAsk(inputs),
      skipInstall: await getNewSkipInstallOrAsk(inputs),
      docker: fromTemplate
        ? getBooleanInputWithDefault(inputs, "docker", false)
        : await getNewDockerOrAsk(inputs),
      agents: getNewAgentsInput(inputs),
      editor: getEditorInput(inputs),
      git: await getNewGitOrAsk(inputs),
    };

    return {
      ...values,
      directory: getPathInput(inputs) ?? values.name,
      gitRemote: values.git ? (await getNewGitRemoteInputOrAsk(inputs)) || null : null,
    };
  }

  private async scaffold(
    values: NewValues,
    directory: string,
    template?: TemplateRef,
  ): Promise<void> {
    const collection = CollectionFactory.create(Collection.NANOFORGE, directory);

    console.info();
    console.info(Messages.NEW_GENERATION_START);
    console.info();

    if (template) {
      await this.generateFromTemplate(collection, values, template);
    } else if (values.multiplayer) {
      await this.generateWorkspace(collection, values);
      await this.generateClientProject(collection, values);
      await this.generateServerProject(collection, values);
    } else {
      await this.generateClientProject(collection, values);
    }
  }

  private generateWorkspace(
    collection: ReturnType<typeof CollectionFactory.create>,
    values: NewValues,
  ) {
    return executeSchematic("Workspace", collection, "workspace", {
      name: values.name,
      directory: values.directory,
      language: values.language,
      strict: values.strict,
      packageManager: values.packageManager,
      docker: values.docker,
      agents: values.agents,
    });
  }

  // Downloaded after the questions: a Ctrl+C at a prompt leaves no temporary folder behind.
  private async generateFromTemplate(
    collection: ReturnType<typeof CollectionFactory.create>,
    values: NewValues,
    template: TemplateRef,
  ) {
    const { source, cleanup } = await fetchTemplate(template);
    try {
      await this.renderTemplate(collection, values, source);
    } finally {
      await cleanup();
    }
  }

  private renderTemplate(
    collection: ReturnType<typeof CollectionFactory.create>,
    values: NewValues,
    source: string,
  ) {
    return executeSchematic("Template", collection, "template", {
      source,
      name: values.name,
      directory: values.directory,
      language: values.language,
      strict: values.strict,
      packageManager: values.packageManager,
      server: values.multiplayer,
      docker: values.docker,
      editor: values.editor,
      agents: values.agents,
    });
  }

  private generateClientProject(
    collection: ReturnType<typeof CollectionFactory.create>,
    values: NewValues,
  ) {
    return executeSchematic("Client project", collection, "project", {
      ...this.projectOptions(values, "client"),
      hasServer: values.multiplayer,
    });
  }

  private generateServerProject(
    collection: ReturnType<typeof CollectionFactory.create>,
    values: NewValues,
  ) {
    return executeSchematic(
      "Server project",
      collection,
      "project",
      this.projectOptions(values, "server"),
    );
  }

  private projectOptions(values: NewValues, part: "client" | "server") {
    return {
      part,
      workspaceName: values.multiplayer ? values.name : undefined,
      name: values.multiplayer ? part : values.name,
      directory: values.multiplayer ? join(values.directory, "apps", part) : values.directory,
      language: values.language,
      strict: values.strict,
      packageManager: values.packageManager,
      workspace: values.multiplayer,
      docker: values.docker,
      editor: values.editor,
      agents: values.agents,
    };
  }

  private async installDependencies(
    packageManagerName: string,
    directory: string,
  ): Promise<boolean> {
    const packageManager = PackageManagerFactory.create(packageManagerName);
    return await packageManager.install(directory);
  }

  /** Installs what the project's lock lists into `nf_modules`; returns the error, if any. */
  private async restorePackages(directory: string): Promise<CLIError | undefined> {
    const { success, error } = await withSpinner(
      () => new ProjectPackages(directory, createRegistry()).restore(),
      Messages.INSTALL_PACKAGES_IN_PROGRESS,
    );
    if (success) return undefined;
    return new CLIError(
      `The NanoForge packages could not be installed: ${getErrorMessage(error)}`,
      `Run 'nf install' in ${directory} once the cause is fixed.`,
    );
  }

  private async setupGitRepository(gitRemote: string | null, dir: string): Promise<boolean> {
    const runner = new GitRunner();
    let res;

    res = await runner.init(dir);
    if (res && gitRemote) res = await runner.addRemote(dir, gitRemote);
    return res;
  }
}
