import { type ChildProcessWithoutNullStreams, execSync, spawn } from "node:child_process";

type ProcessTree = { [key: number]: number[] };
type ParseChildren = (output: string, parentPid: number) => number[];

/** `pgrep -P` prints one pid per line. */
const parsePgrepOutput = (output: string): number[] => output.match(/\d+/g)?.map(Number) ?? [];

/**
 * `ps -o pid,ppid` prints a header followed by `pid ppid` rows. These plain
 * columns work with both GNU procps and BusyBox ps; `--ppid` and `--no-headers`
 * are GNU-only and fail in Alpine-based CI images.
 */
const parsePsOutput: ParseChildren = (output, parentPid) => {
  const columns = output.match(/\d+/g) ?? [];
  const children: number[] = [];
  for (let i = 0; i + 1 < columns.length; i += 2) {
    if (Number(columns[i + 1]) === parentPid) children.push(Number(columns[i]));
  }
  return children;
};

const killPid = (pid: number, signal: NodeJS.Signals): void => {
  try {
    process.kill(pid, signal);
  } catch {
    // Already gone (ESRCH) or not ours to signal (EPERM): skip it, this runs from a signal handler.
  }
};

/**
 * The tree's pids in kill order: a post-order walk from the root, so children are
 * always killed before their parents (descending pid order only does that when
 * pids never wrapped around).
 */
const killOrder = (tree: ProcessTree, root: number): number[] => {
  const order: number[] = [];
  const seen = new Set<number>();
  const visit = (current: number): void => {
    if (seen.has(current)) return;
    seen.add(current);
    for (const child of tree[current] ?? []) visit(child);
    order.push(current);
  };
  visit(root);
  for (const key of Object.keys(tree)) {
    const pid = Number(key);
    if (!seen.has(pid)) {
      seen.add(pid);
      order.push(pid);
    }
  }
  return order;
};

const killAll = (tree: ProcessTree, root: number, signal: NodeJS.Signals): void => {
  for (const pid of killOrder(tree, root)) killPid(pid, signal);
};

const buildProcessTree = (
  parentPid: number,
  tree: ProcessTree,
  pidsToProcess: { [key: number]: number },
  helpers: Set<number>,
  spawnChildProcessesList: (parentPid: string) => ChildProcessWithoutNullStreams,
  parseChildren: ParseChildren,
  cb: () => void,
): void => {
  const ps = spawnChildProcessesList(parentPid.toString());
  // The listing helpers are children of this process: when the root is this process
  // (the signal handler kills its own tree) a helper would list itself as a child.
  if (ps.pid !== undefined) helpers.add(ps.pid);
  // A missing helper (ENOENT) is followed by a non-zero "close": its pid is then a leaf.
  ps.on("error", () => {});
  let allData = "";
  ps.stdout.on("data", (data: Buffer) => {
    allData += data.toString("ascii");
  });

  ps.on("close", (code: number | null) => {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete pidsToProcess[parentPid];

    if (code !== 0) {
      if (Object.keys(pidsToProcess).length === 0) cb();
      return;
    }

    for (const childPid of parseChildren(allData, parentPid)) {
      if (helpers.has(childPid)) continue;
      if (tree[parentPid] === undefined) tree[parentPid] = [];
      tree[parentPid].push(childPid);
      tree[childPid] = [];
      pidsToProcess[childPid] = 1;
      buildProcessTree(
        childPid,
        tree,
        pidsToProcess,
        helpers,
        spawnChildProcessesList,
        parseChildren,
        cb,
      );
    }
    if (Object.keys(pidsToProcess).length === 0) cb();
  });
};

export const treeKill = (pid: number, signal: NodeJS.Signals): Promise<void> =>
  new Promise((resolve) => {
    if (process.platform === "win32") {
      // taskkill throws when the process is already gone; treeKill runs from a
      // signal handler, where a throw would surface as an unhandled rejection.
      try {
        execSync(`taskkill /pid ${pid} /T /F`);
      } catch {
        // The process tree is already dead: nothing left to kill.
      }
      resolve();
      return;
    }

    const tree: ProcessTree = { [pid]: [] };
    const darwin = process.platform === "darwin";
    const listChildren = darwin
      ? (parentPid: string) => spawn("pgrep", ["-P", parentPid])
      : () => spawn("ps", ["-o", "pid,ppid"]);
    const parseChildren = darwin ? parsePgrepOutput : parsePsOutput;
    buildProcessTree(pid, tree, { [pid]: 1 }, new Set(), listChildren, parseChildren, () => {
      killAll(tree, pid, signal);
      resolve();
    });
  });
