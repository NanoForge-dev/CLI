export interface TemplateSchema {
  /**
   * Absolute path of the template folder to render
   */
  source: string;

  /**
   * Name of the project
   */
  name: string;

  /**
   * Destination path of the project
   */
  directory: string;

  /**
   * NanoForge project language
   */
  language: "ts" | "js";

  /**
   * With strict mode
   */
  strict: boolean;

  /**
   * The used package manager
   */
  packageManager: "npm" | "yarn" | "pnpm" | "bun";

  /**
   * Whether the project has a server
   */
  server: boolean;

  /**
   * Whether to generate docker files
   */
  docker: boolean;

  /**
   * Add editor dependencies
   */
  editor: boolean;

  /**
   * Generate AGENTS.md and CLAUDE.md files for AI coding agents
   */
  agents: boolean;
}
