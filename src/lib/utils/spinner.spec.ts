import { afterEach, describe, expect, it, vi } from "vitest";

import { getSpinner } from "@lib/ui";

import { withSpinner } from "./spinner";

vi.mock("@lib/ui", () => ({ getSpinner: vi.fn() }));

const fakeSpinner = () => {
  const spinner = { start: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
  vi.mocked(getSpinner).mockReturnValue(spinner as unknown as ReturnType<typeof getSpinner>);
  return spinner;
};

const failing = () => Promise.reject(new Error("boom"));

describe("withSpinner", () => {
  afterEach(() => vi.clearAllMocks());

  it("names the failed step with the loading text when no failure message is given", async () => {
    const spinner = fakeSpinner();

    const result = await withSpinner(failing, "Install NanoForge packages");

    expect(result).toMatchObject({ success: false, error: new Error("boom") });
    expect(spinner.fail).toHaveBeenCalledWith(
      expect.stringContaining("Install NanoForge packages"),
    );
  });

  it("prints the failure message when one is given", async () => {
    const spinner = fakeSpinner();

    await withSpinner(failing, "Installing", undefined, "Install failed");

    expect(spinner.fail).toHaveBeenCalledWith(expect.stringContaining("Install failed"));
    expect(spinner.fail).not.toHaveBeenCalledWith(expect.stringContaining("Installing"));
  });
});
