<div align="center">
    <br />
    <p>
        <a href="https://github.com/NanoForge-dev"><img src="https://github.com/NanoForge-dev/CLI/blob/main/.github/logo.png" width="546" alt="NanoForge" /></a>
    </p>
    <br />
    <p>
        <a href="https://www.npmjs.com/package/@nanoforge-dev/cli"><img src="https://img.shields.io/npm/v/@nanoforge-dev/cli.svg?maxAge=3600" alt="npm version" /></a>
        <a href="https://www.npmjs.com/package/@nanoforge-dev/cli"><img src="https://img.shields.io/npm/dt/@nanoforge-dev/cli.svg?maxAge=3600" alt="npm downloads" /></a>
        <a href="https://github.com/NanoForge-dev/CLI/actions/workflows/tests.yml"><img src="https://github.com/NanoForge-dev/CLI/actions/workflows/tests.yml/badge.svg" alt="Tests status" /></a>
        <a href="https://github.com/NanoForge-dev/CLI/actions/workflows/release.yml"><img src="https://github.com/NanoForge-dev/CLI/actions/workflows/release.yml/badge.svg" alt="Release status" /></a>
        <a href="https://github.com/NanoForge-dev/CLI/commits/main"><img src="https://img.shields.io/github/last-commit/NanoForge-dev/CLI.svg?logo=github&logoColor=ffffff" alt="Last commit" /></a>
        <a href="https://github.com/NanoForge-dev/CLI/graphs/contributors"><img src="https://img.shields.io/github/contributors/NanoForge-dev/CLI.svg?maxAge=3600&logo=github&logoColor=fff&color=00c7be" alt="Contributors" /></a>
    </p>
</div>

## About

This repository contains the CLI of NanoForge. Check [releases][github-releases] to see versions of the CLI. Nanoforge is a powerful game engine for web browser.

## Usage

To use Nanoforge CLI, please refer to the [CLI documentation][cli-source] !

First, install the CLI :

```bash
npm install -g @nanoforge-dev/cli
```

And then create a new project :

```bash
nf new
```

## Documentation

The documentation for nanoforge cli can be found at : [https://nanoforge-dev.github.io/docs/cli](https://nanoforge-dev.github.io/docs/cli)

## Commands

The nanoforge client interface has multiple commands usable :

```sh
nf [command] [options]
```

### `build`

Used to build your nanoforge project.

- `-d, --directory <directory>` specify the working directory of the command.
- `--client-entry <clientEntry>` specify the entry file of the client.
- `--server-entry <serverEntry>` specify the entry file of the server.
- `--client-static-dir <clientStaticDir>` specify the static directory of the client.
- `--server-static-dir <serverStaticDir>` specify the static directory of the server.
- `--client-out-dir <clientOutDir>` specify the output directory of the client.
- `--server-out-dir <serverOutDir>` specify the output directory of the server.
- `--editor` build with editor config.
- `--watch` build app in watching mode. (default: `false`)

### `create`

Used to create nanoforge components or systems.

`nf create plugin` creates an **editor plugin** instead: a small working plugin (a panel, a command, a setting, an undoable action) in a folder of its own. It needs no project around it.

```sh
nf create plugin --name @acme/counter   # writes ./counter
nf create plugin --name @acme/forest --template theme   # a color theme, no code
```

`--name` is the plugin's registry name (`@scope/name`), and `--path` the folder to write (default: the name without its scope). The new folder's README says how to run it in the editor.

- `<type>` the type to create (component, system or plugin).
- `-d, --directory <directory>` specify the working directory of the command.
- `-n, --name <name>` name of the component/system, or @scope/name of the plugin.
- `-p, --path <path>` path to the component/system folder (default: <part>/<components|systems>), or the folder of the new plugin (default: its name).
- `-t, --template <template>` what a plugin starts from: panel (a panel, a command and a setting) or theme (a color theme, no code).

### `dev`

Used to run your nanoforge project in dev mode.

- `-d, --directory <directory>` specify the working directory of the command.
- `-c, --config <config>` path to the config file.
- `-e, --editor` run the editor.

### `editor`

Used to start the nanoforge editor.

- `[path]` path to the project to open in the editor.
- `-d, --directory <directory>` specify the working directory of the command.
- `--open` open the editor in the default web browser (default: `true` if path is specified, `false` otherwise).
- `--no-open` do not open the editor in the default web browser.
- `-p, --port <port>` port of the editor (default: 5173).

### `install` or `add`

Used to add NanoForge registry packages, or npm libraries, to your project.

- `[names...]` registry packages to install into `nf_modules`, `@scope/name` or `@scope/name@<range>` (npm names with `--lib`). Without names, installs what `nanoforge.packages.lock.json` lists.
- `-d, --directory <directory>` specify the working directory of the command.
- `-l, --lib` install npm libraries with the package manager instead. (default: `false`)

### `login`

Used to log in to the Nanoforge registry.

- `-d, --directory <directory>` specify the working directory of the command.
- `-l, --local` log in only for the current project. (default: `false`)
- `-k, --api-key <key>` API key for the Nanoforge registry.

### `logout`

Used to log out from the Nanoforge registry.

- `-d, --directory <directory>` specify the working directory of the command.
- `-l, --local` log out only for the current project.

### `new`

Used to create a new nanoforge project.

- `-d, --directory <directory>` specify the working directory of the command.
- `--name <name>` specify the name of your project.
- `-t, --template <template>` create the project from a template of a GitHub repository: `org/repo/template`, or `org/repo` for its `default` template. The server and docker questions are then skipped; `--server` and `--docker` only set template variables.
- `--path <path>` specify the relative path where your project will be created (default: name of the project).
- `--package-manager <packageManager>` specify the package manager of your project.
- `--language <language>` specify the language of your project.
- `--strict` use strict mode.
- `--no-strict` do not use strict mode.
- `--server` create a server.
- `--no-server` do not create a server.
- `--skip-install` skip installing dependencies (and the registry packages a template locks in `nanoforge.packages.lock.json`, otherwise installed after them).
- `--no-skip-install` do not skip installing dependencies.
- `--docker` generate docker files.
- `--no-docker` do not generate docker files.
- `--no-agents` do not generate the `AGENTS.md` and `CLAUDE.md` files for AI coding agents.
- `--editor` add editor dependencies.
- `--git` generate a git repository.
- `--no-git` do not generate a git repository.
- `--git-remote <gitRemote>` set up a git remote (required if `--git` is used).
- `--no-git-remote` do not set up a git remote.

### `publish`

Used to publish a package to the NanoForge registry: zips what its `nanoforge.manifest.json` names (its `contents` paths, sub-manifests, readme, a plugin's build output next to its entry, and the root's `README*`, `LICENSE*` and `CHANGELOG*`), without secrets such as `.env*`, `.npmrc`, `.nanoforgerc`, credentials and keys, nor `.git`, `node_modules` and `nf_modules`, lists the packed files, and publishes it as the manifest's version.

- `-d, --directory <directory>` specify the working directory of the command.
- `--dry-run` list the files to publish, and publish nothing. (default: `false`)

### `start`

Used to start your nanoforge project.

- `-d, --directory <directory>` specify the working directory of the command.
- `-p, --port <port>` specify the port of the loader (the website to load the game).
- `--client-dir <clientDirectory>` specify the directory of the client.
- `--server-dir <serverDirectory>` specify the directory of the server.
- `--watch` run app in watching mode. (default: `false`)
- `--cert <cert>` path to the TLS certificate for HTTPS.
- `--key <key>` path to the TLS key for HTTPS.

### `unpublish`

Used to unpublish the version named in `nanoforge.manifest.json` from the NanoForge registry.

- `-d, --directory <directory>` specify the working directory of the command.

## Environment Variables

When running a NanoForge game with `nf start`, environment variables can be passed to the client and server applications via a `.env` file at the root of your project or directly in the environment.

```dotenv
NANOFORGE_CLIENT_SERVER_TCP_PORT=4445
NANOFORGE_CLIENT_SERVER_UDP_PORT=4444
NANOFORGE_CLIENT_SERVER_ADDRESS=127.0.0.1
```

Variables are scoped by prefix:

| Prefix              | Availability                        |
| :------------------ | :---------------------------------- |
| `NANOFORGE_CLIENT_` | Available in the client only        |
| `NANOFORGE_SERVER_` | Available in the server only        |
| `NANOFORGE_`        | Available in both client and server |

> **Note:** Prefixes are stripped before the variable is exposed to libraries.

For full documentation on how libraries consume these variables, see [@nanoforge-dev/config](https://github.com/NanoForge-dev/CLI/tree/main/libs/config).

## Contributing

Please read through our [contribution guidelines][contributing] before starting a pull request. We welcome contributions of all kinds, not just code! If you're stuck for ideas, look for the [good first issue][good-first-issue] label on issues in the repository. If you have any questions about the project, feel free to ask them on [Discussions][discussions]. Before creating your own issue or pull request, always check to see if one already exists! Don't rush contributions, take your time and ensure you're doing it correctly.

## Help

If you don't understand something in the documentation, you are experiencing problems, or you just need a gentle nudge in the right direction, please ask on [Discussions][discussions].

[contributing]: https://github.com/NanoForge-dev/CLI/blob/main/.github/CONTRIBUTING.md
[discussions]: https://github.com/NanoForge-dev/CLI/discussions
[cli-source]: https://github.com/NanoForge-dev/CLI
[github-releases]: https://github.com/NanoForge-dev/CLI/releases
[good-first-issue]: https://github.com/NanoForge-dev/CLI/contribute

The config file schema can be found at : [https://docs.nanoforge.eu/docs/cli/config.schema.json](https://docs.nanoforge.eu/docs/cli/config.schema.json)
