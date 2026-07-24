import { afterEach, describe, expect, it, vi } from "vitest";
import { execute } from "../../src/server/execute.js";

const {
  runAdapterExecutionTargetProcess,
  ensureAdapterExecutionTargetCommandResolvable,
  resolveAdapterExecutionTargetCommandForLogs,
  ensureAbsoluteDirectory,
} = vi.hoisted(() => ({
  runAdapterExecutionTargetProcess: vi.fn(async () => ({
    exitCode: 0,
    signal: null,
    timedOut: false,
    stdout: "Success",
    stderr: "",
    pid: 123,
    startedAt: new Date().toISOString(),
  })),
  ensureAdapterExecutionTargetCommandResolvable: vi.fn(async () => undefined),
  resolveAdapterExecutionTargetCommandForLogs: vi.fn(async () => "/usr/local/bin/agy"),
  ensureAbsoluteDirectory: vi.fn(async () => undefined),
}));

vi.mock("@paperclipai/adapter-utils/execution-target", async () => {
  const actual = await vi.importActual<typeof import("@paperclipai/adapter-utils/execution-target")>(
    "@paperclipai/adapter-utils/execution-target",
  );
  return {
    ...actual,
    runAdapterExecutionTargetProcess,
    ensureAdapterExecutionTargetCommandResolvable,
    resolveAdapterExecutionTargetCommandForLogs,
  };
});

vi.mock("@paperclipai/adapter-utils/server-utils", async () => {
  const actual = await vi.importActual<typeof import("@paperclipai/adapter-utils/server-utils")>(
    "@paperclipai/adapter-utils/server-utils",
  );
  return {
    ...actual,
    ensureAbsoluteDirectory,
  };
});

async function executeWithConfig(
  config: Record<string, unknown>,
  overrides: {
    onSpawn?: (pid: number) => void;
    context?: Record<string, unknown>;
  } = {},
) {
  return execute({
    runId: "run-local",
    agent: {
      id: "agent-1",
      companyId: "company-1",
      name: "Antigravity CEO",
      adapterType: "antigravity_local",
      adapterConfig: {},
    },
    runtime: {
      sessionId: null,
      sessionParams: null,
      sessionDisplayId: null,
      taskKey: null,
    },
    config,
    context: overrides.context ?? {
      paperclipWorkspace: {
        cwd: "/home/user/workspace",
        source: "project_primary",
      },
    },
    onSpawn: overrides.onSpawn,
    onLog: async () => {},
  });
}

describe("antigravity local execution", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("passes governed flags before the final prompt without bypassing permissions", async () => {
    const result = await executeWithConfig({ command: "agy" });

    expect(result.exitCode).toBe(0);
    expect(result.summary).toBe("Success");
    expect(runAdapterExecutionTargetProcess).toHaveBeenCalledTimes(1);

    const callArgs = runAdapterExecutionTargetProcess.mock.calls[0] as unknown as [
      string,
      unknown,
      string,
      string[],
    ];
    const cliArgs = callArgs[3];
    expect(cliArgs.slice(0, 2)).toEqual(["--model", "gemini-3.1-pro-high"]);
    expect(cliArgs.at(-2)).toBe("--print");
    expect(cliArgs.at(-1)).toEqual(expect.any(String));
    expect(cliArgs).not.toContain("--dangerously-skip-permissions");
  });

  it("reasserts the selected model after user environment merging", async () => {
    await executeWithConfig({
      command: "agy",
      model: "claude-sonnet-4-6",
      env: {
        ANTIGRAVITY_MODEL: "gpt-oss-120b-medium",
      },
    });

    const callArgs = runAdapterExecutionTargetProcess.mock.calls[0] as unknown as [
      string,
      unknown,
      string,
      string[],
      { env: Record<string, string> },
    ];
    const cliArgs = callArgs[3];
    const options = callArgs[4];

    expect(cliArgs.slice(0, 2)).toEqual(["--model", "claude-sonnet-4-6"]);
    expect(options.env.ANTIGRAVITY_MODEL).toBe("claude-sonnet-4-6");
  });

  it("enables the canonical permission bypass only through the named gate", async () => {
    await executeWithConfig({
      command: "agy",
      dangerouslySkipPermissions: true,
    });

    const cliArgs = runAdapterExecutionTargetProcess.mock.calls[0]![3] as string[];
    expect(cliArgs.filter((arg) => arg === "--dangerously-skip-permissions")).toHaveLength(1);
  });

  it("preserves process spawn and grace period integration", async () => {
    const onSpawn = vi.fn();
    await executeWithConfig({ command: "agy", graceSec: 27 }, { onSpawn });

    const options = runAdapterExecutionTargetProcess.mock.calls[0]![4] as {
      graceSec: number;
      onSpawn?: (pid: number) => void;
    };
    expect(options.graceSec).toBe(27);
    expect(options.onSpawn).toBe(onSpawn);
  });

  it("appends multiple workspaces using repeatable --add-dir CLI flags", async () => {
    await executeWithConfig(
      { command: "agy" },
      {
        context: {
          paperclipWorkspace: {
            cwd: "/home/user/workspace-1",
            source: "project_primary",
          },
          paperclipWorkspaces: [
            { cwd: "/home/user/workspace-1" },
            { cwd: "/home/user/workspace-2" },
          ],
        },
      },
    );

    const callArgs = runAdapterExecutionTargetProcess.mock.calls[0] as unknown as [
      string,
      unknown,
      string,
      string[],
    ];
    const cliArgs = callArgs[3];

    const addDirIndices: number[] = [];
    cliArgs.forEach((arg, idx) => {
      if (arg === "--add-dir") addDirIndices.push(idx);
    });

    expect(addDirIndices.length).toBe(2);
    expect(cliArgs[addDirIndices[0]! + 1]).toBe("/home/user/workspace-1");
    expect(cliArgs[addDirIndices[1]! + 1]).toBe("/home/user/workspace-2");
  });

  const modelOverrides = [
    ["--model", "gpt-oss-120b-medium"],
    ["--model=gpt-oss-120b-medium"],
    ["-model", "gpt-oss-120b-medium"],
    ["-model=gpt-oss-120b-medium"],
  ];

  for (const source of ["extraArgs", "args"] as const) {
    it.each(modelOverrides)(
      `rejects ${source} model override %j before governed side effects`,
      async (...overrideArgs) => {
        await expect(
          executeWithConfig({
            command: "agy",
            [source]: overrideArgs,
          }),
        ).rejects.toThrow(/model argument/i);

        expect(ensureAbsoluteDirectory).not.toHaveBeenCalled();
        expect(ensureAdapterExecutionTargetCommandResolvable).not.toHaveBeenCalled();
        expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
      },
    );
  }

  const permissionBypasses = [
    ["--dangerously-skip-permissions"],
    ["--dangerously-skip-permissions=true"],
    ["-dangerously-skip-permissions"],
    ["-dangerously-skip-permissions=true"],
  ];

  for (const source of ["extraArgs", "args"] as const) {
    it.each(permissionBypasses)(
      `rejects ${source} permission bypass %j before governed side effects`,
      async (...bypassArgs) => {
        await expect(
          executeWithConfig({
            command: "agy",
            [source]: bypassArgs,
          }),
        ).rejects.toThrow(/permission bypass argument/i);

        expect(ensureAbsoluteDirectory).not.toHaveBeenCalled();
        expect(ensureAdapterExecutionTargetCommandResolvable).not.toHaveBeenCalled();
        expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
      },
    );
  }

  it("rejects an unsupported configured model before governed side effects", async () => {
    await expect(
      executeWithConfig({
        command: "agy",
        model: "gemini-3.5-flash",
      }),
    ).rejects.toThrow(/unsupported Antigravity model/i);

    expect(ensureAbsoluteDirectory).not.toHaveBeenCalled();
    expect(ensureAdapterExecutionTargetCommandResolvable).not.toHaveBeenCalled();
    expect(runAdapterExecutionTargetProcess).not.toHaveBeenCalled();
  });
});
