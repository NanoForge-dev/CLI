import { InvalidCommandArgumentError } from "@utils/errors";

export const DEFAULT_TEMPLATE = "default";

/** A template given to `nf new -t`: `org/repo/template`, or `org/repo` for its `default` template. */
export interface TemplateRef {
  owner: string;
  repo: string;
  template: string;
}

// Kept strict: owner and repo go into a GitHub URL.
const SEGMENT = /^[\w.-]+$/;

export const parseTemplateRef = (value: string): TemplateRef => {
  const parts = value.split("/");
  if (
    parts.length < 2 ||
    parts.length > 3 ||
    parts.some((part) => !SEGMENT.test(part) || part === "." || part === "..")
  )
    throw new InvalidCommandArgumentError("--template", "org/repo or org/repo/template");
  const [owner, repo, template = DEFAULT_TEMPLATE] = parts as [string, string, string?];
  return { owner, repo, template };
};
